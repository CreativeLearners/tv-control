// Command-line client for the local TVControl service.
// Usage: tvctl status | channel <name> | play <url> | probe <url> | vod <xwlb|jrsf> [date] | volume <0-100> | fullscreen | minimize | sites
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
else if (cmd === 'vod') body = { program: argv[1], date: argv[2] };
else if (cmd === 'volume') body = argv[1]?.startsWith('+') || argv[1]?.startsWith('-') ? { delta: Number(argv[1]) } : { level: Number(argv[1]) };
else if (cmd === 'fullscreen' || cmd === 'minimize') body = {};
else if (cmd === 'sites') { route = '/tv_sites'; body = argv[1] ? { host: argv[1], selectors: argv.slice(2) } : {}; }
else if (cmd === 'help' || cmd === '-h') {
  console.log('tvctl status | channel <name> | play <url> | probe <url> | vod <xwlb|jrsf> [date] | volume <0-100|+n|-n> | fullscreen | minimize | sites [host selectors...]');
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
