// Lightweight mDNS / DNS-SD responder for LAN discovery of the TV control console.
// Advertises _tvcontrol._tcp.local (and _aircast._tcp.local for AirCast-style clients).
// No external dependencies; degrades silently if UDP 5353 is unavailable.
import dgram from 'node:dgram';
import os from 'node:os';

const MULTICAST = '224.0.0.251';
const MDNS_PORT = 5353;
const SERVICE_TYPES = ['_tvcontrol._tcp.local', '_aircast._tcp.local'];

function encodeName(name) {
  const parts = [];
  for (const label of String(name).split('.')) {
    if (!label) continue;
    const buf = Buffer.from(label, 'utf8');
    parts.push(Buffer.from([buf.length]), buf);
  }
  parts.push(Buffer.from([0]));
  return Buffer.concat(parts);
}

function readName(buf, offset) {
  const labels = [];
  let pos = offset, jumped = false, end = offset;
  for (let i = 0; i < 64; i++) {
    if (pos >= buf.length) break;
    const len = buf[pos];
    if (len === 0) { if (!jumped) end = pos + 1; break; }
    if ((len & 0xc0) === 0xc0) {
      if (!jumped) { end = pos + 2; jumped = true; }
      pos = ((len & 0x3f) << 8) | buf[pos + 1];
      continue;
    }
    if (len > 63) break;
    labels.push(buf.subarray(pos + 1, pos + 1 + len).toString('utf8'));
    pos += 1 + len;
    if (!jumped) end = pos;
  }
  return { name: labels.join('.').toLowerCase(), end };
}

function rr(name, type, ttl, rdata, flush = false) {
  return Buffer.concat([
    encodeName(name),
    Buffer.from([(type >> 8) & 0xff, type & 0xff, flush ? 0x81 : 0x01, 0x00]),
    Buffer.from([(ttl >>> 24) & 0xff, (ttl >>> 16) & 0xff, (ttl >>> 8) & 0xff, ttl & 0xff]),
    Buffer.from([(rdata.length >> 8) & 0xff, rdata.length & 0xff]),
    rdata
  ]);
}

function lanIpv4() {
  const nets = os.networkInterfaces();
  for (const list of Object.values(nets)) {
    for (const n of list || []) {
      if (n.family === 'IPv4' && !n.internal) return n.address;
    }
  }
  return '127.0.0.1';
}

function buildResponse(questionName, { instanceName, hostFqdn, port, ip, txt }) {
  const answers = [];
  const flush = true;
  const ptrRdata = encodeName(instanceName);
  const txtParts = Object.entries(txt || {}).map(([k, v]) => {
    const b = Buffer.from(`${k}=${v}`, 'utf8');
    return Buffer.concat([Buffer.from([b.length]), b]);
  });
  const txtRdata = Buffer.concat(txtParts.length ? txtParts : [Buffer.from([0])]);
  const srvRdata = Buffer.concat([
    Buffer.from([0, 0, (port >> 8) & 0xff, port & 0xff]),
    encodeName(hostFqdn)
  ]);
  const aRdata = Buffer.from(ip.split('.').map(Number));

  if (questionName === '_services._dns-sd._udp.local' || SERVICE_TYPES.includes(questionName)) {
    for (const st of SERVICE_TYPES) answers.push(rr(st, 12, 4500, ptrRdata, false));
  } else if (questionName.endsWith('_tvcontrol._tcp.local') || questionName.endsWith('_aircast._tcp.local')) {
    answers.push(rr(questionName, 12, 4500, ptrRdata, false));
  }
  if (questionName === instanceName || questionName === hostFqdn) {
    answers.push(rr(instanceName, 33, 120, srvRdata, flush));
    answers.push(rr(instanceName, 16, 4500, txtRdata, flush));
    answers.push(rr(hostFqdn, 1, 120, aRdata, flush));
  }
  if (!answers.length) answers.push(
    rr('_tvcontrol._tcp.local', 12, 4500, ptrRdata, false),
    rr(instanceName, 33, 120, srvRdata, flush),
    rr(instanceName, 16, 4500, txtRdata, flush),
    rr(hostFqdn, 1, 120, aRdata, flush)
  );
  const header = Buffer.from([0, 0, 0x84, 0x00, 0, 0, (answers.length >> 8) & 0xff, answers.length & 0xff, 0, 0, 0, 0]);
  return Buffer.concat([header, ...answers]);
}

export function startMdns(opts = {}) {
  const port = Number(opts.port || 9955);
  const ip = opts.ip || lanIpv4();
  const hostName = (os.hostname() || 'tvcontrol').replace(/[^a-zA-Z0-9-]/g, '-').slice(0, 40).toLowerCase();
  const hostFqdn = `${hostName}.local`;
  const instanceName = `TVControl-${hostName}._tvcontrol._tcp.local`;
  const txt = { path: '/console', version: opts.version || '3.0.0', auth: 'token' };
  const state = { running: false, serviceType: '_tvcontrol._tcp.local', instanceName, hostFqdn, port, ip, error: null };
  let socket, timer;

  try {
    socket = dgram.createSocket({ type: 'udp4', reuseAddr: true });
    socket.on('error', err => { state.error = err.message; state.running = false; });
    socket.on('message', (msg, rinfo) => {
      try {
        if (msg.length < 12) return;
        const qdcount = (msg[4] << 8) | msg[5];
        let pos = 12;
        for (let i = 0; i < qdcount && pos < msg.length; i++) {
          const q = readName(msg, pos);
          pos = q.end + 4;
          const target = q.name;
          const hit = SERVICE_TYPES.includes(target) || target === '_services._dns-sd._udp.local' ||
            target.includes('_tvcontrol._tcp.local') || target.includes('_aircast._tcp.local') ||
            target === instanceName || target.startsWith('tvcontrol-' + hostName);
          if (hit) {
            const resp = buildResponse(target, { instanceName, hostFqdn, port, ip, txt });
            socket.send(resp, rinfo.port, rinfo.address);
            break;
          }
        }
      } catch (e) { /* ignore malformed mDNS packets */ }
    });
    socket.bind(MDNS_PORT, '0.0.0.0', () => {
      try { socket.setMulticastLoopback(true); } catch (e) {}
      let joined = false;
      for (const list of Object.values(os.networkInterfaces())) {
        for (const n of list || []) {
          if (n.family !== 'IPv4' || n.internal) continue;
          try { socket.addMembership(MULTICAST, n.address); joined = true; } catch (e) { state.error = e.message; }
        }
      }
      if (!joined) { try { socket.addMembership(MULTICAST); joined = true; } catch (e) { state.error = e.message; } }
      state.running = true;
      const announce = buildResponse('_tvcontrol._tcp.local', { instanceName, hostFqdn, port, ip, txt });
      for (let i = 0; i < 2; i++) {
        try { socket.send(announce, MDNS_PORT, MULTICAST); } catch (e) {}
      }
      timer = setInterval(() => {
        try { socket.send(announce, MDNS_PORT, MULTICAST); } catch (e) {}
      }, 60000);
      timer.unref();
    });
  } catch (e) {
    state.error = e.message;
    try { socket?.close(); } catch (e) {}
  }
  return {
    state,
    stop() {
      if (timer) clearInterval(timer);
      try { socket?.close(); } catch (e) {}
      state.running = false;
    }
  };
}
