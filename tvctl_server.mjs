// TVControl v3 portable local API + MCP server + LAN web console.
// All paths are relative to this directory; no hardcoded username or workspace path.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { qrSvg } from './lib/qr.mjs';
import { startMdns } from './lib/mdns.mjs';
import { renderConsole } from './lib/web_console.mjs';
import { checkUpdate, applyUpdate } from './lib/update.mjs';

const VERSION = '3.0.0';
const ROOT = path.dirname(fileURLToPath(import.meta.url));
const cfgPath = path.join(ROOT, 'config.json');
const sitesPath = path.join(ROOT, 'sites.json');
const versionPath = path.join(ROOT, 'version.json');
const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
const CDP_PORT = Number(process.env.TVCTL_CDP_PORT || cfg.cdpPort || 9222);
const NODE = process.execPath;

function expandEnv(s) {
  return String(s || '').replace(/%([^%]+)%/g, (_, k) => process.env[k] || '');
}
const TOKEN_FILE = expandEnv(process.env.TVCTL_TOKEN_FILE || cfg.tokenFile || '%LOCALAPPDATA%\\TVControl\\token.txt');
const DATA_DIR = path.dirname(TOKEN_FILE);
const PORT_FILE = path.join(DATA_DIR, 'port.txt');
const HISTORY_FILE = path.join(DATA_DIR, 'cast_history.json');

function getToken() {
  try { const t = fs.readFileSync(TOKEN_FILE, 'utf8').trim(); if (t) return t; } catch (e) {}
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const t = crypto.randomBytes(24).toString('hex');
  fs.writeFileSync(TOKEN_FILE, t, { encoding: 'utf8', mode: 0o600 });
  return t;
}
const TOKEN = getToken();

function lanIpv4() {
  const nets = os.networkInterfaces();
  for (const list of Object.values(nets)) {
    for (const n of list || []) if (n.family === 'IPv4' && !n.internal) return n.address;
  }
  return '127.0.0.1';
}

function run(cmd, args, timeoutMs = 120000) {
  return new Promise(resolve => {
    let child;
    try { child = spawn(cmd, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }); }
    catch (e) { return resolve({ code: 1, out: 'SPAWN_ERROR: ' + e.message }); }
    let out = '';
    const timer = setTimeout(() => { try { child.kill(); } catch (e) {} }, timeoutMs);
    child.stdout.on('data', d => { out += d.toString(); });
    child.stderr.on('data', d => { out += d.toString(); });
    child.on('error', e => { clearTimeout(timer); resolve({ code: 1, out: 'SPAWN_ERROR: ' + e.message }); });
    child.on('close', code => { clearTimeout(timer); resolve({ code: code || 0, out: out.trim() }); });
  });
}
const ps = (name, args = []) => run('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(ROOT, 'lib', 'ps', name), ...args]);
const js = (name, args = []) => run(NODE, [path.join(ROOT, 'lib', name), ...args]);
const minimize = () => ps('minimize_workbuddy.ps1', ['-WaitSeconds', '2']);

async function cdpState() {
  try {
    const targets = await (await fetch(`http://127.0.0.1:${CDP_PORT}/json/list`)).json();
    const page = targets.find(t => t.type === 'page' && t.url.includes('http'));
    if (!page) return { cdp: false };
    const ws = new WebSocket(page.webSocketDebuggerUrl);
    await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
    const val = await new Promise((res, rej) => {
      const timer = setTimeout(() => rej(new Error('CDP_TIMEOUT')), 4000);
      ws.onmessage = ev => {
        const m = JSON.parse(ev.data);
        if (m.id === 1) { clearTimeout(timer); res(m.result?.result?.value); }
      };
      ws.send(JSON.stringify({
        id: 1, method: 'Runtime.evaluate',
        params: { expression: `(() => { const v = document.querySelector('video'); const f = document.fullscreenElement; return {href: location.href, title: document.title.slice(0,120), fullscreen: !!f, fsId: f ? f.id : null, paused: v ? v.paused : null, time: v ? Math.round(v.currentTime) : null}; })()`, returnByValue: true }
      }));
    });
    ws.close();
    return { cdp: true, ...val };
  } catch (e) { return { cdp: false, error: e.message }; }
}

async function audioStatus() {
  const r = await ps('audio_ctl.ps1');
  const m = r.out.match(/MUTE=(\w+)\s+LEVEL=([\d.]+)%/);
  return m ? { mute: m[1] === 'True', level: Number(m[2]) } : { raw: r.out, code: r.code };
}

const VALID = {
  channel: s => typeof s === 'string' && /^[\u4e00-\u9fa5A-Za-z0-9+\- ]{1,30}$/.test(s.trim()),
  url: s => typeof s === 'string' && /^https?:\/\/[^\s"'<>]{1,500}$/.test(s.trim()),
  name: s => typeof s === 'string' && /^[\u4e00-\u9fa5A-Za-z0-9_\-]{1,40}$/.test(s.trim()),
  date: s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.trim()),
  num: v => typeof v === 'number' && Number.isFinite(v)
};
const readJson = (p, fallback) => { try { return JSON.parse(fs.readFileSync(p, 'utf8')); } catch (e) { return fallback; } };
const readSites = () => readJson(sitesPath, { _bookmarks: {} });
const writeSites = s => fs.writeFileSync(sitesPath, JSON.stringify(s, null, 2), 'utf8');
function resolveUrl(raw) {
  const s = String(raw || '').trim();
  if (VALID.url(s)) return s;
  return readSites()._bookmarks?.[s] || null;
}

let ACTUAL_PORT = Number(process.env.TVCTL_PORT || cfg.webPort || cfg.port || 9955);
let mdnsHandle = null;
function getInfo() {
  const ip = lanIpv4();
  const urls = [`http://127.0.0.1:${ACTUAL_PORT}/console`, `http://${ip}:${ACTUAL_PORT}/console`];
  return {
    service: 'TVControl', version: VERSION, port: ACTUAL_PORT, cdpPort: CDP_PORT,
    host: cfg.host || '0.0.0.0', localUrls: urls,
    qrUrl: `http://${ip}:${ACTUAL_PORT}/console?token=${TOKEN}`,
    tokenFile: TOKEN_FILE, dataDir: DATA_DIR,
    mdns: mdnsHandle ? mdnsHandle.state : { running: false }
  };
}

function recordCast(entry) {
  try {
    const list = readJson(HISTORY_FILE, []);
    list.unshift({ at: new Date().toISOString(), ...entry });
    fs.writeFileSync(HISTORY_FILE, JSON.stringify(list.slice(0, 20), null, 2), 'utf8');
  } catch (e) {}
}

async function execute(name, args = {}, meta = {}) {
  switch (name) {
    case 'tv_status': return await getStatus();
    case 'tv_system_info': return { ...getInfo(), cdp: await cdpState(), audio: await audioStatus() };
    case 'tv_channel': {
      if (!VALID.channel(args.channel)) throw new Error('INVALID_CHANNEL');
      const r = await ps('cctv_switch.ps1', ['-Channel', args.channel.trim()]);
      return { ok: /SUCCESS/.test(r.out), channel: args.channel.trim(), output: r.out };
    }
    case 'tv_play_url': {
      const url = resolveUrl(args.url);
      if (!url) throw new Error('INVALID_URL_OR_BOOKMARK');
      const r = await js('tv_open.mjs', [url]);
      await minimize();
      return { ok: /SUCCESS/.test(r.out), url, output: r.out };
    }
    case 'tv_cast': {
      // Unified AirCast-style casting entry: url / bookmark / channel / program.
      let result, kind, target;
      if (args.channel) { kind = 'channel'; target = args.channel.trim(); result = await execute('tv_channel', { channel: target }); }
      else if (args.program) { kind = 'vod'; target = args.program + (args.date ? '@' + args.date : ''); result = await execute('tv_vod', { program: args.program, date: args.date }); }
      else {
        const raw = String(args.url || args.content || args.target || '').trim();
        if (!raw) throw new Error('INVALID_CAST_TARGET');
        const url = resolveUrl(raw);
        if (url) { kind = 'url'; target = url; result = await execute('tv_play_url', { url }); }
        else if (/^(?:cctv[-\s]?)?[\d+\-]+$|^[\u4e00-\u9fa5+\-]{1,12}$/i.test(raw)) { kind = 'channel'; target = raw; result = await execute('tv_channel', { channel: raw }); }
        else throw new Error('INVALID_URL_OR_BOOKMARK');
      }
      recordCast({ source: meta.source || 'api', kind, target, ok: !!result.ok });
      return { ok: !!result.ok, kind, target, result };
    }
    case 'tv_probe': {
      const url = resolveUrl(args.url);
      if (!url) throw new Error('INVALID_URL_OR_BOOKMARK');
      const r = await js('tv_open.mjs', [args.apply ? '--adapt' : '--probe', url]);
      return { ok: r.code === 0, url, applied: !!args.apply, output: r.out };
    }
    case 'tv_control': {
      const actions = ['play', 'pause', 'stop', 'seek', 'seekBy', 'rate'];
      if (!actions.includes(args.action)) throw new Error('INVALID_ACTION');
      const cmdArgs = ['--control', args.action];
      if (args.value !== undefined) cmdArgs.push(String(args.value));
      const r = await js('tv_open.mjs', cmdArgs);
      return { ok: /SUCCESS/.test(r.out), action: args.action, value: args.value, output: r.out };
    }
    case 'tv_exit_fullscreen': {
      const r = await js('tv_open.mjs', ['--exit-fullscreen']);
      return { ok: /SUCCESS/.test(r.out), output: r.out };
    }
    case 'tv_home': {
      const r = await js('tv_open.mjs', [cfg.homeUrl]);
      await minimize();
      return { ok: /SUCCESS/.test(r.out), url: cfg.homeUrl, output: r.out };
    }
    case 'tv_vod': {
      const script = args.program === 'xwlb' ? 'xwlb.ps1' : args.program === 'jrsf' ? 'jrsf.ps1' : null;
      if (!script) throw new Error('INVALID_PROGRAM');
      const psArgs = args.date ? ['-Date', VALID.date(args.date) ? args.date.trim() : (() => { throw new Error('INVALID_DATE'); })()] : [];
      const r = await ps(script, psArgs);
      return { ok: r.code === 0 && /SUCCESS/.test(r.out), program: args.program, date: args.date || '', output: r.out };
    }
    case 'tv_volume': {
      const psArgs = [];
      let level = args.level;
      if (VALID.num(args.delta)) {
        const st = await audioStatus();
        if (typeof st.level === 'number') level = Math.max(0, Math.min(100, st.level + args.delta));
      }
      if (level !== undefined) {
        if (!VALID.num(level) || level < 0 || level > 100) throw new Error('INVALID_LEVEL');
        psArgs.push('-Unmute', '-Level', String(Math.round(level)));
      } else if (args.unmute) psArgs.push('-Unmute');
      if (!psArgs.length) throw new Error('NO_VOLUME_ARG');
      const r = await ps('audio_ctl.ps1', psArgs);
      return { ok: r.code === 0, output: r.out };
    }
    case 'tv_fullscreen': {
      const r = await js('tv_open.mjs', ['--rescreen']);
      return { ok: /SUCCESS/.test(r.out), output: r.out };
    }
    case 'tv_minimize': {
      const r = await minimize();
      return { ok: true, output: r.out };
    }
    case 'tv_sites': {
      const sites = readSites();
      if (args.host && args.selectors) {
        sites[args.host] = { selectors: args.selectors, allowF11: !!args.allowF11 };
        writeSites(sites);
      }
      return { ok: true, sites };
    }
    case 'tv_bookmark': {
      const sites = readSites();
      sites._bookmarks = sites._bookmarks || {};
      const act = args.action || (args.url ? 'add' : 'list');
      if (act === 'add') {
        if (!VALID.name(args.name) || !VALID.url(args.url)) throw new Error('INVALID_BOOKMARK');
        sites._bookmarks[args.name.trim()] = args.url.trim();
        writeSites(sites);
      } else if (act === 'remove') {
        if (!VALID.name(args.name)) throw new Error('INVALID_NAME');
        delete sites._bookmarks[args.name.trim()];
        writeSites(sites);
      }
      return { ok: true, action: act, bookmarks: sites._bookmarks };
    }
    case 'tv_tabs': {
      const base = `http://127.0.0.1:${CDP_PORT}/json`;
      const action = args.action || 'list';
      if (action === 'list') {
        const list = await (await fetch(base + '/list')).json();
        return { ok: true, tabs: list.filter(t => t.type === 'page').map(t => ({ id: t.id, title: t.title, url: t.url })) };
      }
      if (action === 'open') {
        const url = resolveUrl(args.url);
        if (!url) throw new Error('INVALID_URL_OR_BOOKMARK');
        const r = await fetch(base + '/new?' + encodeURIComponent(url), { method: 'PUT' });
        return { ok: r.ok, tab: await r.json().catch(() => null) };
      }
      if (action === 'select') {
        if (!/^[A-Fa-f0-9]{8,40}$/.test(String(args.id || ''))) throw new Error('INVALID_TAB_ID');
        const r = await fetch(base + '/activate/' + args.id);
        await js('tv_open.mjs', ['--rescreen']);
        return { ok: r.ok, id: args.id };
      }
      if (action === 'close') {
        if (!/^[A-Fa-f0-9]{8,40}$/.test(String(args.id || ''))) throw new Error('INVALID_TAB_ID');
        const r = await fetch(base + '/close/' + args.id);
        return { ok: r.ok, id: args.id };
      }
      throw new Error('INVALID_TAB_ACTION');
    }
    case 'tv_update_check': return await checkUpdate(VERSION, { versionFile: versionPath, updateUrl: cfg.updateUrl });
    case 'tv_update_apply': return await applyUpdate(args, { installDir: DATA_DIR });
    default: throw new Error('UNKNOWN_TOOL: ' + name);
  }
}
const getStatus = async () => ({ service: 'TVControl', version: VERSION, cdp: await cdpState(), audio: await audioStatus() });

const TOOLS = [
  { name: 'tv_status', description: '获取现场电视的播放网址、全屏状态与音量', inputSchema: { type: 'object', properties: {} } },
  { name: 'tv_channel', description: '切换央视直播频道并原生全屏，如 中央一台、五台、13台、欧洲', inputSchema: { type: 'object', properties: { channel: { type: 'string' } }, required: ['channel'] } },
  { name: 'tv_play_url', description: '在现场电视上全屏播放任意网址或收藏书签名', inputSchema: { type: 'object', properties: { url: { type: 'string' } }, required: ['url'] } },
  { name: 'tv_cast', description: '统一投屏入口：投送网址、书签名、频道或回看节目，兼容 AirCast 风格调用', inputSchema: { type: 'object', properties: { url: { type: 'string' }, content: { type: 'string' }, channel: { type: 'string' }, program: { type: 'string' }, date: { type: 'string' } } } },
  { name: 'tv_probe', description: '探测或自动适配某网站播放器全屏按钮；apply=true 时自动写入 sites.json', inputSchema: { type: 'object', properties: { url: { type: 'string' }, apply: { type: 'boolean' } }, required: ['url'] } },
  { name: 'tv_control', description: '播放控制：play/pause/stop/seek/seekBy/rate', inputSchema: { type: 'object', properties: { action: { type: 'string', enum: ['play', 'pause', 'stop', 'seek', 'seekBy', 'rate'] }, value: { type: 'number' } }, required: ['action'] } },
  { name: 'tv_exit_fullscreen', description: '退出全屏', inputSchema: { type: 'object', properties: {} } },
  { name: 'tv_home', description: '回到默认央视直播首页并全屏', inputSchema: { type: 'object', properties: {} } },
  { name: 'tv_vod', description: '按日期播放新闻联播或今日说法完整版', inputSchema: { type: 'object', properties: { program: { type: 'string', enum: ['xwlb', 'jrsf'] }, date: { type: 'string' } }, required: ['program'] } },
  { name: 'tv_volume', description: '设置音量或增减音量并取消静音', inputSchema: { type: 'object', properties: { level: { type: 'number' }, delta: { type: 'number' }, unmute: { type: 'boolean' } } } },
  { name: 'tv_fullscreen', description: '让当前播放器重新进入原生全屏，失败时自动适配', inputSchema: { type: 'object', properties: {} } },
  { name: 'tv_minimize', description: '最小化 WorkBuddy 窗口避免遮挡电视', inputSchema: { type: 'object', properties: {} } },
  { name: 'tv_sites', description: '查看或添加站点的全屏按钮选择器', inputSchema: { type: 'object', properties: { host: { type: 'string' }, selectors: { type: 'array', items: { type: 'string' } }, allowF11: { type: 'boolean' } } } },
  { name: 'tv_bookmark', description: '查看、添加或删除收藏书签', inputSchema: { type: 'object', properties: { action: { type: 'string', enum: ['list', 'add', 'remove'] }, name: { type: 'string' }, url: { type: 'string' } } } },
  { name: 'tv_tabs', description: '查看、打开、切换或关闭浏览器标签页', inputSchema: { type: 'object', properties: { action: { type: 'string', enum: ['list', 'open', 'select', 'close'] }, url: { type: 'string' }, id: { type: 'string' } } } },
  { name: 'tv_system_info', description: '获取局域网控制台地址、二维码、mDNS 与系统状态', inputSchema: { type: 'object', properties: {} } },
  { name: 'tv_update_check', description: '手动检查新版本与更新说明（不会自动安装）', inputSchema: { type: 'object', properties: {} } }
];

function tokenOk(req, url) {
  const got = (req.headers['x-tvctl-token'] || (req.headers.authorization || '').replace(/^Bearer\s+/i, '') || url.searchParams.get('token') || '').trim();
  const a = Buffer.from(got), b = Buffer.from(TOKEN);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-TVCTL-Token',
  'Access-Control-Allow-Methods': 'GET,POST,PUT,OPTIONS'
};
function send(res, code, obj, extra = {}) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', ...CORS, ...extra });
  res.end(JSON.stringify(obj));
}
async function readBody(req) {
  let s = ''; for await (const c of req) s += c;
  return s ? JSON.parse(s) : {};
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (req.method === 'OPTIONS') { res.writeHead(204, CORS); return res.end(); }
  if (url.pathname === '/health' && req.method === 'GET') return send(res, 200, { ok: true, service: 'TVControl', version: VERSION, port: ACTUAL_PORT });
  if ((url.pathname === '/' || url.pathname === '/console') && req.method === 'GET') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    return res.end(renderConsole(VERSION));
  }
  if (!tokenOk(req, url)) return send(res, 401, { error: 'UNAUTHORIZED' });
  try {
    if (req.method === 'GET' && url.pathname === '/qr') {
      const info = getInfo();
      res.writeHead(200, { 'Content-Type': 'image/svg+xml; charset=utf-8', 'Cache-Control': 'no-store' });
      return res.end(qrSvg(info.qrUrl, { width: 320 }));
    }
    if (req.method === 'GET' && (url.pathname === '/info' || url.pathname === '/system')) return send(res, 200, getInfo());
    if (req.method === 'GET' && url.pathname === '/cast/history') return send(res, 200, { ok: true, history: readJson(HISTORY_FILE, []) });
    if (req.method === 'GET' && (url.pathname === '/tabs' || url.pathname === '/tv_tabs')) return send(res, 200, await execute('tv_tabs', { action: 'list' }));
    if (req.method === 'GET' && url.pathname === '/update/check') return send(res, 200, await execute('tv_update_check'));
    if (req.method === 'POST' && url.pathname === '/update/apply') return send(res, 200, await execute('tv_update_apply', await readBody(req)));
    if (req.method === 'GET' && url.pathname === '/status') return send(res, 200, await getStatus());
    if (req.method === 'GET' && url.pathname === '/tools') return send(res, 200, { tools: TOOLS });
    if (req.method === 'POST' && url.pathname === '/mcp') {
      const rpc = await readBody(req);
      if (rpc.jsonrpc !== '2.0' || !rpc.method) return send(res, 400, { jsonrpc: '2.0', id: rpc.id ?? null, error: { code: -32600, message: 'INVALID_REQUEST' } });
      if (rpc.method === 'initialize') return send(res, 200, { jsonrpc: '2.0', id: rpc.id, result: { protocolVersion: '2025-03-26', capabilities: { tools: {} }, serverInfo: { name: 'tv-control', version: VERSION } } });
      if (rpc.method === 'notifications/initialized') { res.writeHead(202); return res.end(); }
      if (rpc.method === 'tools/list') return send(res, 200, { jsonrpc: '2.0', id: rpc.id, result: { tools: TOOLS } });
      if (rpc.method === 'tools/call') {
        try {
          const result = await execute(rpc.params?.name, rpc.params?.arguments || {});
          return send(res, 200, { jsonrpc: '2.0', id: rpc.id, result: { content: [{ type: 'text', text: JSON.stringify(result) }], isError: false } });
        } catch (e) {
          return send(res, 200, { jsonrpc: '2.0', id: rpc.id, result: { content: [{ type: 'text', text: e.message }], isError: true } });
        }
      }
      return send(res, 200, { jsonrpc: '2.0', id: rpc.id, error: { code: -32601, message: 'METHOD_NOT_FOUND' } });
    }
    if (req.method === 'POST' && url.pathname.startsWith('/')) {
      const route = url.pathname.slice(1);
      const body = await readBody(req);
      if (route === 'cast' || route === 'airplay/cast') return send(res, 200, await execute('tv_cast', body, { source: route }));
      if (route === 'tabs' || route === 'tv_tabs') return send(res, 200, await execute('tv_tabs', { action: body.action || (body.url ? 'open' : 'list'), ...body }));
      if (route === 'tabs/select') return send(res, 200, await execute('tv_tabs', { action: 'select', ...body }));
      if (route === 'tabs/close') return send(res, 200, await execute('tv_tabs', { action: 'close', ...body }));
      return send(res, 200, await execute(route, body));
    }
    return send(res, 404, { error: 'NOT_FOUND' });
  } catch (e) { return send(res, 400, { error: e.message || 'BAD_REQUEST' }); }
});

function listenWithFallback(host, startPort, fallback) {
  return new Promise((resolve, reject) => {
    let port = startPort;
    const tryPort = () => {
      const s = server.listen(port, host, () => resolve({ server, port }));
      s.once('error', err => {
        if ((err.code === 'EADDRINUSE' || err.code === 'EACCES') && port < startPort + fallback) {
          port++; tryPort();
        } else reject(err);
      });
    };
    tryPort();
  });
}

(async () => {
  const host = process.env.TVCTL_HOST || cfg.host || '0.0.0.0';
  const startPort = Number(process.env.TVCTL_PORT || cfg.webPort || cfg.port || 9955);
  const fallback = Number(cfg.portFallback ?? 20);
  try {
    const bound = await listenWithFallback(host, startPort, fallback);
    ACTUAL_PORT = bound.port;
    fs.mkdirSync(DATA_DIR, { recursive: true });
    try { fs.writeFileSync(PORT_FILE, String(ACTUAL_PORT)); } catch (e) {}
    if (cfg.mdns !== false) mdnsHandle = startMdns({ port: ACTUAL_PORT, version: VERSION });
    const info = getInfo();
    console.log(`TVControl v${VERSION} on http://${host}:${ACTUAL_PORT} console=${info.localUrls[1]} token=${TOKEN_FILE} root=${ROOT} mdns=${mdnsHandle?.state.running || false}`);
  } catch (e) {
    console.error('LISTEN_FAILED', e.message);
    process.exit(1);
  }
})();
