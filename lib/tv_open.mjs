// Open any URL in the local Edge and enter the player's native fullscreen.
// Usage:
//   node lib/tv_open.mjs <url|bookmark>
//   node lib/tv_open.mjs --rescreen | --probe <url> | --adapt <url> | --control <action> [value] | --exit-fullscreen
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { connect, enterNativeFullscreen, waitForVideo, controlVideo, exitFullscreen, probeSelectors, autoAdapt, STATE_EXPR } from './cdp.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cfgPath = path.join(ROOT, 'config.json');
const sitesPath = path.join(ROOT, 'sites.json');
const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
const sites = JSON.parse(fs.readFileSync(sitesPath, 'utf8'));
const PORT = Number(process.env.TVCTL_CDP_PORT || cfg.cdpPort || 9222);
const sleep = ms => new Promise(r => setTimeout(r, ms));

function ensureEdge(url) {
  const ps = path.join(ROOT, 'lib', 'ps', 'edge_launch.ps1');
  const r = spawnSync('powershell.exe', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', ps, url || cfg.homeUrl], { windowsHide: true, encoding: 'utf8' });
  if (r.status !== 0) console.log('EDGE_LAUNCH: ' + (r.stdout || r.stderr || '').trim());
}

function siteConf(url) {
  let host = '';
  try { host = new URL(url).hostname; } catch (e) {}
  if (sites[host]) return sites[host];
  const parts = host.split('.');
  const base = parts.length >= 2 ? parts.slice(-2).join('.') : host;
  return sites[base] || sites['_default'] || { selectors: [], allowF11: false };
}

async function saveSelector(host, selector) {
  if (!host || !selector) return;
  const cur = sites[host] || { selectors: [], allowF11: false };
  const list = Array.isArray(cur.selectors) ? cur.selectors : [];
  if (!list.includes(selector)) list.unshift(selector);
  sites[host] = { ...cur, selectors: list };
  fs.writeFileSync(sitesPath, JSON.stringify(sites, null, 2), 'utf8');
  console.log('SAVED_SELECTOR: ' + host + ' -> ' + selector);
}

async function main() {
  const argv = process.argv.slice(2);
  const mode = argv[0] || '';
  const bookmarks = sites._bookmarks || {};

  let c = await connect(PORT, t => t.url.includes('http'));
  if (!c) {
    const firstUrl = mode === '--control' || mode === '--rescreen' || mode === '--exit-fullscreen' ? cfg.homeUrl : (argv[1] || cfg.homeUrl);
    ensureEdge(firstUrl);
    for (let i = 0; i < 30; i++) {
      await sleep(700);
      c = await connect(PORT, t => t.url.includes('http'));
      if (c) break;
    }
  }
  if (!c) { console.log('NO_CDP_PAGE'); process.exit(1); }

  if (mode === '--control') {
    const res = await controlVideo(c, argv[1], argv[2]);
    console.log((res.ok ? 'SUCCESS' : 'FAILED') + ': ' + JSON.stringify(res));
    c.close();
    if (!res.ok) process.exit(1);
    return;
  }
  if (mode === '--exit-fullscreen') {
    const res = await exitFullscreen(c);
    console.log((res.ok ? 'SUCCESS' : 'FAILED') + ': ' + JSON.stringify(res));
    c.close();
    if (!res.ok) process.exit(1);
    return;
  }

  let url = null;
  if (mode === '--probe' || mode === '--adapt') url = argv[1];
  else if (mode && !mode.startsWith('--')) url = argv[0];
  if (url && !/^https?:\/\//i.test(url) && bookmarks[url]) url = bookmarks[url];
  if (url && !/^https?:\/\//i.test(url)) {
    console.log('UNKNOWN_URL_OR_BOOKMARK: ' + url);
    c.close();
    process.exit(2);
  }

  if (url) {
    const cur = await c.evaluate('location.href');
    if (mode !== '--rescreen' && cur !== url) {
      if (await c.evaluate('!!document.fullscreenElement')) await c.evaluate('document.exitFullscreen()');
      await c.send('Page.navigate', { url });
      console.log('NAVIGATE: ' + url);
      for (let i = 0; i < 20; i++) {
        await sleep(400);
        const st = await c.evaluate('document.readyState');
        if (st === 'complete') break;
      }
      await sleep(1200);
    }
  }
  if (mode === '--probe') {
    console.log('PROBE: ' + JSON.stringify(await probeSelectors(c), null, 2));
    c.close();
    return;
  }

  const vp = await waitForVideo(c, 30000);
  if (!vp) { console.log('NO_VIDEO'); c.close(); process.exit(1); }
  console.log('VIDEO_READY');
  if (mode === '--adapt') {
    const res = await autoAdapt(c, { allowF11: cfg.allowF11 ?? false });
    const host = new URL(await c.evaluate('location.href')).hostname;
    console.log((res.ok ? 'SUCCESS' : 'FAILED') + ': ' + JSON.stringify({ host, selector: res.selector, method: res.method, state: res.state, candidates: (res.probe?.candidates || []).slice(0, 15) }, null, 2));
    if (res.ok && res.selector) await saveSelector(host, res.selector);
    c.close();
    if (!res.ok) process.exit(1);
    return;
  }

  const conf = siteConf(await c.evaluate('location.href'));
  const opts = { selectors: conf.selectors || [], allowF11: conf.allowF11 ?? cfg.allowF11 ?? false };
  const res = await enterNativeFullscreen(c, opts);
  console.log((res.ok ? 'SUCCESS' : 'FAILED') + ': ' + JSON.stringify(res));
  if (!res.ok && mode === '--rescreen') {
    const adapted = await autoAdapt(c, opts);
    console.log('AUTO_ADAPT: ' + JSON.stringify({ ok: adapted.ok, selector: adapted.selector, method: adapted.method }));
    if (adapted.ok && adapted.selector) {
      const host = new URL(await c.evaluate('location.href')).hostname;
      await saveSelector(host, adapted.selector);
    }
    c.close();
    if (!adapted.ok) process.exit(1);
    return;
  }
  c.close();
  if (!res.ok) process.exit(1);
}
main().catch(e => { console.error('ERROR:', e.message); process.exit(1); });
