// Open any URL in the local Edge and enter the player's native fullscreen.
// Usage: node lib/tv_open.mjs <url> | --rescreen | --probe <url>
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { connect, enterNativeFullscreen, waitForVideo, STATE_EXPR } from './cdp.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'config.json'), 'utf8'));
const sites = JSON.parse(fs.readFileSync(path.join(ROOT, 'sites.json'), 'utf8'));
const PORT = Number(process.env.TVCTL_CDP_PORT || cfg.cdpPort || 9222);
const sleep = ms => new Promise(r => setTimeout(r, ms));

function expandEnv(s) {
  return String(s || '').replace(/%([^%]+)%/g, (_, k) => process.env[k] || '');
}

function ensureEdge(url) {
  const ps = path.join(ROOT, 'lib', 'ps', 'edge_launch.ps1');
  const r = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ps, url || cfg.homeUrl], { windowsHide: true, encoding: 'utf8' });
  if (r.status !== 0) console.log('EDGE_LAUNCH: ' + (r.stdout || r.stderr || '').trim());
}

function siteConf(url) {
  let host = '';
  try { host = new URL(url).hostname; } catch (e) {}
  const direct = sites[host];
  if (direct) return direct;
  const base = host.split('.').slice(-2).join('.');
  return sites[base] || sites['_default'] || { selectors: [], allowF11: false };
}

async function main() {
  const argv = process.argv.slice(2);
  const probe = argv[0] === '--probe';
  const rescreen = argv[0] === '--rescreen';
  const url = probe ? argv[1] : argv[0];

  let c = await connect(PORT, t => t.url.includes('http'));
  if (!c) {
    ensureEdge(url || cfg.homeUrl);
    for (let i = 0; i < 30; i++) {
      await sleep(700);
      c = await connect(PORT, t => t.url.includes('http'));
      if (c) break;
    }
  }
  if (!c) { console.log('NO_CDP_PAGE'); process.exit(1); }

  if (url) {
    const cur = await c.evaluate('location.href');
    if (!rescreen && cur !== url) {
      if (await c.evaluate('!!document.fullscreenElement')) await c.evaluate('document.exitFullscreen()');
      await c.send('Page.navigate', { url });
      console.log('NAVIGATE: ' + url);
    }
  }
  const vp = await waitForVideo(c, 30000);
  if (!vp) { console.log('NO_VIDEO'); c.close(); process.exit(1); }
  console.log('VIDEO_READY');

  if (probe) {
    const info = await c.evaluate(`(() => {
      const out = [];
      for (const el of document.querySelectorAll('[id],[class],[title],[aria-label]')) {
        const s = [el.id, String(el.className||''), el.getAttribute('title'), el.getAttribute('aria-label')].filter(Boolean).join(' ');
        if (/full|screen|全屏|放大|quanping/i.test(s)) {
          const r = el.getBoundingClientRect();
          out.push({tag: el.tagName, id: el.id, cls: String(el.className||'').slice(0,80), title: el.getAttribute('title'), aria: el.getAttribute('aria-label'), x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height)});
        }
      }
      return {href: location.href, title: document.title.slice(0,120), videos: document.querySelectorAll('video').length, candidates: out.slice(0,40)};
    })()`);
    console.log('PROBE: ' + JSON.stringify(info, null, 2));
    c.close();
    return;
  }

  const conf = siteConf(await c.evaluate('location.href'));
  const opts = {
    selectors: conf.selectors || [],
    allowF11: conf.allowF11 ?? cfg.allowF11 ?? false
  };
  const res = await enterNativeFullscreen(c, opts);
  console.log((res.ok ? 'SUCCESS' : 'FAILED') + ': ' + JSON.stringify(res));
  c.close();
  if (!res.ok) process.exit(1);
}
main().catch(e => { console.error('ERROR:', e.message); process.exit(1); });
