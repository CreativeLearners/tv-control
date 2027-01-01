// Switch CCTV live channel via CDP and enter the player's native fullscreen.
// Usage: node lib/cctv_switch.mjs <channel>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { connect, enterNativeFullscreen, waitForVideo, STATE_EXPR } from './cdp.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const cfg = JSON.parse(fs.readFileSync(path.join(ROOT, 'config.json'), 'utf8'));
const PORT = Number(process.env.TVCTL_CDP_PORT || cfg.cdpPort || 9222);
const READY_FLAG = process.env.TVCTL_READY_FLAG || path.join(ROOT, 'cctv_fullscreen.ready');
const sleep = ms => new Promise(r => setTimeout(r, ms));

const ALIASES = {
  '1': 'cctv1', '2': 'cctv2', '3': 'cctv3', '4': 'cctv4', '5': 'cctv5',
  '6': 'cctv6', '7': 'cctv7', '8': 'cctv8', '9': 'cctvjilu', '10': 'cctv10',
  '11': 'cctv11', '12': 'cctv12', '13': 'cctv13', '14': 'cctvchild', '15': 'cctv15',
  '16': 'cctv16', '17': 'cctv17', '5+': 'cctv5plus', '5plus': 'cctv5plus',
  '综合': 'cctv1', '一套': 'cctv1', '财经': 'cctv2', '综艺': 'cctv3',
  '国际': 'cctv4', '中文国际': 'cctv4', '亚洲': 'cctv4', '体育': 'cctv5', '体育频道': 'cctv5',
  '五套': 'cctv5', '电影': 'cctv6', '国防': 'cctv7', '军事': 'cctv7',
  '电视剧': 'cctv8', '纪录': 'cctvjilu', '纪录片': 'cctvjilu', '科教': 'cctv10', '戏曲': 'cctv11',
  '法治': 'cctv12', '社会与法': 'cctv12', '新闻': 'cctv13', '十三套': 'cctv13',
  '少儿': 'cctvchild', '音乐': 'cctv15', '奥林匹克': 'cctv16', '农业': 'cctv17',
  '农业农村': 'cctv17', '体育赛事': 'cctv5plus', 'cctv5+': 'cctv5plus',
  '欧洲': 'cctveurope', '国际欧洲': 'cctveurope', '美洲': 'cctvamerica', '国际美洲': 'cctvamerica'
};
const CN_DIGITS = { '一': 1, '二': 2, '两': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9 };
const INDEX_ALIASES = { '18': 'cctv17', '19': 'cctveurope', '20': 'cctvamerica' };

function cnToNumber(s) {
  if (/^\d+$/.test(s)) return parseInt(s, 10);
  if (s === '十') return 10;
  if (s.startsWith('十')) { const t = CN_DIGITS[s.slice(1)]; return t ? 10 + t : null; }
  if (s.includes('十')) {
    const [head, tail] = s.split('十');
    const h = CN_DIGITS[head], t = tail ? CN_DIGITS[tail] : 0;
    if (h && t !== undefined) return h * 10 + t;
  }
  return CN_DIGITS[s] ?? null;
}

function resolveChannel(raw) {
  const original = String(raw || '').trim();
  let s = original.toLowerCase();
  s = s.replace(/^cctv[-\s]?/i, '').replace(/频道|台|套|央视|中央/g, '').replace(/[\s\-]/g, '');
  if (ALIASES[s]) return ALIASES[s];
  if (ALIASES[original]) return ALIASES[original];
  const n = cnToNumber(s);
  if (n !== null && n >= 1 && n <= 17) return ALIASES[String(n)] || ('cctv' + n);
  if (n !== null && INDEX_ALIASES[String(n)]) return INDEX_ALIASES[String(n)];
  if (/^(cctv)?\d{1,2}$/i.test(s)) {
    const d = parseInt(s.replace(/\D/g, ''), 10);
    if (d >= 1 && d <= 17) return ALIASES[String(d)] || ('cctv' + d);
    if (INDEX_ALIASES[String(d)]) return INDEX_ALIASES[String(d)];
  }
  return null;
}

async function main() {
  const target = resolveChannel(process.argv[2]);
  if (!target) {
    console.log('UNKNOWN_CHANNEL: ' + process.argv[2]);
    process.exit(2);
  }
  const url = `https://tv.cctv.com/live/${target}/`;
  let c = await connect(PORT, t => t.url.includes('tv.cctv.com'));
  if (!c) { console.log('NO_CCTV_PAGE'); process.exit(1); }

  let cur = await c.evaluate(STATE_EXPR);
  if (!cur?.href || !cur.href.includes(`/live/${target}/`)) {
    console.log(`NAVIGATE: ${cur?.href} -> ${url}`);
    if (cur?.fullscreen) await c.evaluate('document.exitFullscreen()');
    await c.send('Page.navigate', { url });
    if (!await waitForVideo(c, 40000)) { console.log('NO_VIDEO_AFTER_NAVIGATE'); c.close(); process.exit(1); }
    console.log('VIDEO_READY');
  } else if (cur?.fullscreen && cur?.fsId === 'player') {
    console.log('SUCCESS: ALREADY_ON_CHANNEL=' + target);
    c.close();
    return;
  }

  const res = await enterNativeFullscreen(c, { selectors: ['#player_fullscreen_player'], attempts: 6 });
  console.log((res.ok ? 'SUCCESS' : 'FAILED') + ': CHANNEL=' + target + ' ' + JSON.stringify(res));
  if (res.ok) {
    try { fs.writeFileSync(READY_FLAG, String(Date.now())); } catch (e) {}
    let restores = 0;
    for (let g = 0; g < 4; g++) {
      await sleep(1500);
      const st = await c.evaluate(STATE_EXPR);
      if (st?.fullscreen && st?.fsId === 'player') continue;
      if (restores >= 1) break;
      restores++;
      await enterNativeFullscreen(c, { selectors: ['#player_fullscreen_player'], attempts: 2 });
      console.log('GUARD_RESTORE: ' + JSON.stringify(await c.evaluate(STATE_EXPR)));
    }
    c.close();
    return;
  }
  c.close();
  process.exit(1);
}
main().catch(e => { console.error('ERROR:', e.message); process.exit(1); });
