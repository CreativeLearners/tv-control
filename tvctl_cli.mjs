// Command-line client for the local TVControl service.
// Run `tvctl help` for the full command list.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'config.json'), 'utf8'));
const expand = s => String(s || '').replace(/%([^%]+)%/g, (_, k) => process.env[k] || '');
const PORT = Number(process.env.TVCTL_PORT || cfg.port || 8765);
const TOKEN_FILE = expand(process.env.TVCTL_TOKEN_FILE || cfg.tokenFile || '%LOCALAPPDATA%\\TVControl\\token.txt');

const argv = process.argv.slice(2);
const cmd = argv[0] || 'status';
let route = cmd, body = {};

if (cmd === 'status' || cmd === 'tools') route = '/' + cmd;
else if (cmd === 'channel') body = { channel: argv.slice(1).join(' ') };
else if (cmd === 'play') body = { url: argv[1] };
else if (cmd === 'probe') body = { url: argv[1] };
else if (cmd === 'adapt') body = { url: argv[1], apply: true };
else if (cmd === 'pause') body = { action: 'pause' };
else if (cmd === 'resume') body = { action: 'play' };
else if (cmd === 'stop') body = { action: 'stop' };
else if (cmd === 'seek') body = { action: argv[1]?.startsWith('+') || argv[1]?.startsWith('-') ? 'seekBy' : 'seek', value: Number(argv[1]) };
else if (cmd === 'rate') body = { action: 'rate', value: Number(argv[1]) };
else if (cmd === 'control') body = { action: argv[1], value: argv[2] !== undefined ? Number(argv[2]) : undefined };
else if (cmd === 'exit-fullscreen') route = '/tv_exit_fullscreen';
else if (cmd === 'home') route = '/tv_home';
else if (cmd === 'fullscreen' || cmd === 'minimize') body = {};
else if (cmd === 'vod') body = { program: argv[1], date: argv[2] };
else if (cmd === 'volume') body = argv[1]?.startsWith('+') || argv[1]?.startsWith('-') ? { delta: Number(argv[1]) } : { level: Number(argv[1]) };
else if (cmd === 'sites') { route = '/tv_sites'; body = argv[1] ? { host: argv[1], selectors: argv.slice(2) } : {}; }
else if (cmd === 'bookmark') {
  route = '/tv_bookmark';
  const act = argv[1] || 'list';
  body = act === 'add' ? { action: 'add', name: argv[2], url: argv[3] } : act === 'remove' ? { action: 'remove', name: argv[2] } : { action: 'list' };
}
else if (cmd === 'help' || cmd === '-h') {
  console.log([
    'tvctl status | tools',
    'tvctl channel <name>             换台，如 中央一台 / 五台 / 13台 / 欧洲',
    'tvctl play <url|书签>            播放任意网址或书签名并全屏',
    'tvctl pause | resume | stop      播放控制',
    'tvctl seek <秒|+秒|-秒>          跳转进度',
    'tvctl rate <倍速>                播放倍速',
    'tvctl volume <0-100|+n|-n>       音量',
    'tvctl fullscreen | exit-fullscreen | home | minimize',
    'tvctl vod <xwlb|jrsf> [YYYY-MM-DD]',
    'tvctl probe <url>                探测站点全屏按钮',
    'tvctl adapt <url>                自动适配并写入 sites.json',
    'tvctl sites [host selectors...]  查看/设置站点选择器',
    'tvctl bookmark add <名> <url> | list | remove <名>'
  ].join('\n'));
  process.exit(0);
} else { console.error('UNKNOWN_COMMAND: ' + cmd); process.exit(2); }

let token = '';
try { token = fs.readFileSync(TOKEN_FILE, 'utf8').trim(); } catch (e) {}
if (!token) { console.error('NO_TOKEN: run install.ps1 first'); process.exit(1); }

const method = (cmd === 'status' || cmd === 'tools') ? 'GET' : 'POST';
const url = `http://127.0.0.1:${PORT}/${route.replace(/^\//, '')}`;
try {
  const r = await fetch(url, {
    method,
    headers: { 'X-TVCTL-Token': token, 'Content-Type': 'application/json' },
    body: method === 'POST' ? JSON.stringify(body) : undefined
  });
  const data = await r.json();
  console.log(JSON.stringify(data, null, 2));
  if (!r.ok) process.exit(1);
} catch (e) {
  console.error('SERVICE_UNAVAILABLE: ' + e.message);
  process.exit(1);
}
