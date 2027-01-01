// TVControl portable local API + MCP server.
// All paths are relative to this directory; no hardcoded username or workspace path.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const cfgPath = path.join(ROOT, 'config.json');
const sitesPath = path.join(ROOT, 'sites.json');
const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
const PORT = Number(process.env.TVCTL_PORT || cfg.port || 8765);
const HOST = process.env.TVCTL_HOST || cfg.host || '0.0.0.0';
const CDP_PORT = Number(process.env.TVCTL_CDP_PORT || cfg.cdpPort || 9222);
const NODE = process.execPath;

function expandEnv(s) {
  return String(s || '').replace(/%([^%]+)%/g, (_, k) => process.env[k] || '');
}
const TOKEN_FILE = expandEnv(process.env.TVCTL_TOKEN_FILE || cfg.tokenFile || '%LOCALAPPDATA%\\TVControl\\token.txt');

function getToken() {
  try { const t = fs.readFileSync(TOKEN_FILE, 'utf8').trim(); if (t) return t; } catch (e) {}
  fs.mkdirSync(path.dirname(TOKEN_FILE), { recursive: true });
  const t = crypto.randomBytes(24).toString('hex');
  fs.writeFileSync(TOKEN_FILE, t, { encoding: 'utf8', mode: 0o600 });
  return t;
}
const TOKEN = getToken();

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
const getStatus = async () => ({ service: 'TVControl', version: '2.0', cdp: await cdpState(), audio: await audioStatus() });

const VALID = {
  channel: s => typeof s === 'string' && /^[\u4e00-\u9fa5A-Za-z0-9+\- ]{1,30}$/.test(s.trim()),
  url: s => typeof s === 'string' && /^https?:\/\/[^\s"'<>]{1,500}$/.test(s.trim()),
  name: s => typeof s === 'string' && /^[\u4e00-\u9fa5A-Za-z0-9_\-]{1,40}$/.test(s.trim()),
  date: s => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s.trim()),
  num: v => typeof v === 'number' && Number.isFinite(v)
};
const readSites = () => JSON.parse(fs.readFileSync(sitesPath, 'utf8'));
const writeSites = s => fs.writeFileSync(sitesPath, JSON.stringify(s, null, 2), 'utf8');
function resolveUrl(raw) {
  const s = String(raw || '').trim();
  if (VALID.url(s)) return s;
  const sites = readSites();
  return sites._bookmarks?.[s] || null;
}

async function execute(name, args = {}) {
  switch (name) {
    case 'tv_status': return await getStatus();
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
    default: throw new Error('UNKNOWN_TOOL: ' + name);
  }
}

const TOOLS = [
  { name: 'tv_status', description: '获取现场电视的播放网址、全屏状态与音量', inputSchema: { type: 'object', properties: {} } },
  { name: 'tv_channel', description: '切换央视直播频道并原生全屏，如 中央一台、五台、13台、欧洲', inputSchema: { type: 'object', properties: { channel: { type: 'string' } }, required: ['channel'] } },
  { name: 'tv_play_url', description: '在现场电视上全屏播放任意网址或收藏书签名', inputSchema: { type: 'object', properties: { url: { type: 'string' } }, required: ['url'] } },
  { name: 'tv_probe', description: '探测或自动适配某网站播放器全屏按钮；apply=true 时自动写入 sites.json', inputSchema: { type: 'object', properties: { url: { type: 'string' }, apply: { type: 'boolean' } }, required: ['url'] } },
  { name: 'tv_control', description: '播放控制：play/pause/stop/seek/seekBy/rate', inputSchema: { type: 'object', properties: { action: { type: 'string', enum: ['play', 'pause', 'stop', 'seek', 'seekBy', 'rate'] }, value: { type: 'number' } }, required: ['action'] } },
  { name: 'tv_exit_fullscreen', description: '退出全屏', inputSchema: { type: 'object', properties: {} } },
  { name: 'tv_home', description: '回到默认央视直播首页并全屏', inputSchema: { type: 'object', properties: {} } },
  { name: 'tv_vod', description: '按日期播放新闻联播或今日说法完整版', inputSchema: { type: 'object', properties: { program: { type: 'string', enum: ['xwlb', 'jrsf'] }, date: { type: 'string' } }, required: ['program'] } },
  { name: 'tv_volume', description: '设置音量或增减音量并取消静音', inputSchema: { type: 'object', properties: { level: { type: 'number' }, delta: { type: 'number' }, unmute: { type: 'boolean' } } } },
  { name: 'tv_fullscreen', description: '让当前播放器重新进入原生全屏，失败时自动适配', inputSchema: { type: 'object', properties: {} } },
  { name: 'tv_minimize', description: '最小化 WorkBuddy 窗口避免遮挡电视', inputSchema: { type: 'object', properties: {} } },
  { name: 'tv_sites', description: '查看或添加站点的全屏按钮选择器', inputSchema: { type: 'object', properties: { host: { type: 'string' }, selectors: { type: 'array', items: { type: 'string' } }, allowF11: { type: 'boolean' } } } },
  { name: 'tv_bookmark', description: '查看、添加或删除收藏书签', inputSchema: { type: 'object', properties: { action: { type: 'string', enum: ['list', 'add', 'remove'] }, name: { type: 'string' }, url: { type: 'string' } } } }
];

function tokenOk(req, url) {
  const got = (req.headers['x-tvctl-token'] || (req.headers.authorization || '').replace(/^Bearer\s+/i, '') || url.searchParams.get('token') || '').trim();
  const a = Buffer.from(got), b = Buffer.from(TOKEN);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function send(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-TVCTL-Token', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' });
  res.end(JSON.stringify(obj));
}
async function readBody(req) {
  let s = ''; for await (const c of req) s += c;
  return s ? JSON.parse(s) : {};
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || 'localhost'}`);
  if (req.method === 'OPTIONS') { res.writeHead(204, { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': 'Content-Type,Authorization,X-TVCTL-Token', 'Access-Control-Allow-Methods': 'GET,POST,OPTIONS' }); return res.end(); }
  if (url.pathname === '/health' && req.method === 'GET') return send(res, 200, { ok: true, service: 'TVControl', version: '2.0' });
  if (!tokenOk(req, url)) return send(res, 401, { error: 'UNAUTHORIZED' });
  try {
    if (req.method === 'GET' && url.pathname === '/status') return send(res, 200, await getStatus());
    if (req.method === 'GET' && url.pathname === '/tools') return send(res, 200, { tools: TOOLS });
    if (req.method === 'POST' && url.pathname === '/mcp') {
      const rpc = await readBody(req);
      if (rpc.jsonrpc !== '2.0' || !rpc.method) return send(res, 400, { jsonrpc: '2.0', id: rpc.id ?? null, error: { code: -32600, message: 'INVALID_REQUEST' } });
      if (rpc.method === 'initialize') return send(res, 200, { jsonrpc: '2.0', id: rpc.id, result: { protocolVersion: '2025-03-26', capabilities: { tools: {} }, serverInfo: { name: 'tvctl', version: '2.0' } } });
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
      return send(res, 200, await execute(url.pathname.slice(1), await readBody(req)));
    }
    return send(res, 404, { error: 'NOT_FOUND' });
  } catch (e) { return send(res, 400, { error: e.message || 'BAD_REQUEST' }); }
});
server.listen(PORT, HOST, () => console.log(`TVControl v2.0 on http://${HOST}:${PORT} token=${TOKEN_FILE} root=${ROOT}`));
