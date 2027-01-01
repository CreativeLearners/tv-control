// Shared CDP client and native-fullscreen helpers.
// No hardcoded user paths; works with any Edge profile on any Windows account.
const sleep = ms => new Promise(r => setTimeout(r, ms));

export const DEFAULT_SELECTORS = [
  '#player_fullscreen_player',
  '.vjs-fullscreen-control',
  '.plyr__control--fullscreen',
  '.xgplayer-fullscreen',
  '.dplayer-full-icon',
  '.fullscreen-btn',
  '.full-screen-btn',
  '.fs-btn',
  '[title*="全屏"]',
  '[aria-label*="全屏"]',
  '[class*="fullscreen"]'
];

export const STATE_EXPR = `(() => {
  const f = document.fullscreenElement;
  const v = document.querySelector('video');
  return {fullscreen: !!f, fsId: f ? f.id : null,
          tag: f ? f.tagName : null,
          vis: document.visibilityState, focus: document.hasFocus(),
          paused: v ? v.paused : null, t: v ? Math.round(v.currentTime) : null,
          href: location.href, title: document.title.slice(0,120)};
})()`;

const BTN_EXPR = selectors => `(() => {
  const sels = ${JSON.stringify(selectors)};
  for (const sel of sels) {
    for (const el of document.querySelectorAll(sel)) {
      const cls = String(el.className || '').toLowerCase();
      const id = String(el.id || '').toLowerCase();
      if (cls.includes('pagefull') || cls.includes('webfull') || id.includes('pagefull') || id.includes('webfull')) continue;
      const r = el.getBoundingClientRect();
      if (r.width >= 10 && r.height >= 10 && r.x >= 0 && r.y >= 0 && r.x < innerWidth && r.y < innerHeight) {
        return {x: Math.round(r.x + r.width/2), y: Math.round(r.y + r.height/2), sel};
      }
    }
  }
  return null;
})()`;

const VIDEO_EXPR = `(() => {
  const vids = [...document.querySelectorAll('video')];
  for (const v of vids) {
    if (!v.videoWidth) continue;
    const r = v.getBoundingClientRect();
    if (r.width < 100 || r.height < 100) continue;
    return {x: r.x + r.width/2, y: r.y + r.height/2, id: v.id || null};
  }
  return null;
})()`;

export async function connect(port = 9222, match = null) {
  let page = null;
  for (let i = 0; i < 30; i++) {
    try {
      const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      page = targets.find(t => t.type === 'page' && (match ? match(t) : true));
      if (page) break;
    } catch (e) {}
    await sleep(300);
  }
  if (!page) return null;
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0; const pending = new Map();
  ws.onmessage = ev => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  const send = (method, params = {}) => new Promise(res => {
    const mid = ++id; pending.set(mid, res);
    ws.send(JSON.stringify({ id: mid, method, params }));
  });
  const evaluate = async expression =>
    (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }))?.result?.result?.value;
  await send('Runtime.enable');
  await send('Page.enable');
  return { page, send, evaluate, close: () => ws.close() };
}

export async function waitForVideo(c, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const vp = await c.evaluate(VIDEO_EXPR);
    if (vp) return vp;
    await sleep(500);
  }
  return null;
}

export async function moveMouse(c, x, y) {
  await c.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: Math.round(x), y: Math.round(y) });
}

export async function clickAt(c, x, y) {
  await moveMouse(c, x, y);
  await sleep(150);
  await c.send('Input.dispatchMouseEvent', { type: 'mousePressed', x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1 });
  await sleep(80);
  await c.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x: Math.round(x), y: Math.round(y), button: 'left', clickCount: 1 });
}

export async function enterNativeFullscreen(c, opts = {}) {
  const selectors = [...(opts.selectors || []), ...DEFAULT_SELECTORS];
  const attempts = opts.attempts || 5;
  const allowF11 = !!opts.allowF11;
  let last = null;

  for (let attempt = 1; attempt <= attempts; attempt++) {
    await c.send('Page.bringToFront');
    await sleep(350);
    let st = await c.evaluate(STATE_EXPR);
    if (st?.fullscreen) return { ok: true, state: st, method: 'already' };

    const vp = await waitForVideo(c, 6000);
    if (!vp) { last = st; continue; }

    let btn = null;
    for (let h = 0; h < 14; h++) {
      const jx = (h % 2 === 0 ? 1 : -1) * (h * 8);
      const jy = (h % 3 === 0 ? 1 : -1) * (h * 4);
      await moveMouse(c, Math.max(1, vp.x + jx), Math.max(1, vp.y + jy));
      await sleep(160);
      btn = await c.evaluate(BTN_EXPR(selectors));
      if (btn) break;
    }

    if (btn) {
      await clickAt(c, btn.x, btn.y);
      await sleep(800);
      st = await c.evaluate(STATE_EXPR);
      if (st?.fullscreen) return { ok: true, state: st, method: 'button:' + btn.sel };
    }

    // Strategy 2: click the video element, then ask the video element for fullscreen.
    await clickAt(c, vp.x, vp.y);
    await sleep(150);
    const vfs = await c.evaluate(`(() => {
      const v = [...document.querySelectorAll('video')].find(x => x.videoWidth > 0);
      if (!v) return 'NO_VIDEO';
      try {
        const p = v.requestFullscreen ? v.requestFullscreen() : (v.webkitEnterFullscreen ? v.webkitEnterFullscreen() : null);
        return p ? 'REQUESTED' : 'UNSUPPORTED';
      } catch (e) { return 'ERR:' + e.message; }
    })()`);
    await sleep(700);
    st = await c.evaluate(STATE_EXPR);
    if (st?.fullscreen) return { ok: true, state: st, method: 'video:' + vfs };

    if (attempt === 3 || attempt === 5) {
      await c.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await c.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'Escape', code: 'Escape', windowsVirtualKeyCode: 27 });
      await sleep(300);
    }
    last = st;
  }

  if (allowF11) {
    await c.send('Page.bringToFront');
    await c.send('Input.dispatchKeyEvent', { type: 'keyDown', key: 'F11', code: 'F11', windowsVirtualKeyCode: 122 });
    await c.send('Input.dispatchKeyEvent', { type: 'keyUp', key: 'F11', code: 'F11', windowsVirtualKeyCode: 122 });
    await sleep(700);
    const st = await c.evaluate(STATE_EXPR);
    if (st?.fullscreen) return { ok: true, state: st, method: 'F11_web' };
    last = st;
  }
  return { ok: false, state: last, method: 'failed' };
}

export async function controlVideo(c, action, value) {
  await c.send('Page.bringToFront');
  const exprs = {
    play: `(() => { const v = document.querySelector('video'); if (!v) return 'NO_VIDEO'; return v.play().then(() => 'PLAYING').catch(e => 'ERR:' + e.message); })()`,
    pause: `(() => { const v = document.querySelector('video'); if (!v) return 'NO_VIDEO'; v.pause(); return 'PAUSED'; })()`,
    stop: `(() => { const v = document.querySelector('video'); if (!v) return 'NO_VIDEO'; v.pause(); v.currentTime = 0; return 'STOPPED'; })()`,
    seek: `(() => { const v = document.querySelector('video'); if (!v) return 'NO_VIDEO'; v.currentTime = ${Number(value) || 0}; return 'SEEK:' + Math.round(v.currentTime); })()`,
    seekBy: `(() => { const v = document.querySelector('video'); if (!v) return 'NO_VIDEO'; v.currentTime = Math.max(0, (v.currentTime || 0) + (${Number(value) || 0})); return 'SEEK:' + Math.round(v.currentTime); })()`,
    rate: `(() => { const v = document.querySelector('video'); if (!v) return 'NO_VIDEO'; v.playbackRate = ${Number(value) || 1}; return 'RATE:' + v.playbackRate; })()`
  };
  const expr = exprs[action];
  if (!expr) return { ok: false, error: 'UNKNOWN_ACTION' };
  const res = await c.evaluate(expr);
  await sleep(200);
  return { ok: !String(res).startsWith('ERR') && res !== 'NO_VIDEO', action, value, result: res, state: await c.evaluate(STATE_EXPR) };
}

export async function exitFullscreen(c) {
  await c.evaluate('document.exitFullscreen && document.exitFullscreen()');
  await sleep(300);
  return { ok: !(await c.evaluate('!!document.fullscreenElement')) };
}

export async function probeSelectors(c) {
  return await c.evaluate(`(() => {
    const out = [];
    for (const el of document.querySelectorAll('[id],[class],[title],[aria-label]')) {
      const s = [el.id, String(el.className||''), el.getAttribute('title'), el.getAttribute('aria-label')].filter(Boolean).join(' ');
      if (/full|screen|全屏|放大|quanping/i.test(s)) {
        const r = el.getBoundingClientRect();
        out.push({tag: el.tagName, id: el.id, cls: String(el.className||'').slice(0,80), title: el.getAttribute('title'), aria: el.getAttribute('aria-label'), x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height),
          sel: el.id ? '#' + el.id : (String(el.className||'').trim().split(/\\s+/).filter(Boolean).map(x => '.' + x).join(''))});
      }
    }
    return {href: location.href, title: document.title.slice(0,120), videos: document.querySelectorAll('video').length, candidates: out.slice(0,40)};
  })()`);
}

export async function autoAdapt(c, opts = {}) {
  const probe = await probeSelectors(c);
  const seen = new Set();
  const selectors = [];
  for (const item of probe.candidates || []) {
    if (!item.sel || item.sel === '.' || seen.has(item.sel)) continue;
    if (/pagefull|webfull|网页全屏/i.test(item.sel + ' ' + (item.title || '') + ' ' + (item.aria || ''))) continue;
    seen.add(item.sel);
    selectors.push(item.sel);
  }
  const state0 = await c.evaluate(STATE_EXPR);
  if (state0?.fullscreen) return { ok: true, selector: null, method: 'already', probe };
  const vp = await waitForVideo(c, 8000);
  for (const sel of selectors.slice(0, 12)) {
    for (let h = 0; h < 6; h++) {
      await c.send('Page.bringToFront');
      if (vp) await moveMouse(c, Math.max(1, vp.x + (h % 2 ? 8 * h : -8 * h)), Math.max(1, vp.y + (h % 3 ? 4 * h : -4 * h)));
      await sleep(160);
      const btn = await c.evaluate(BTN_EXPR([sel]));
      if (btn) {
        await clickAt(c, btn.x, btn.y);
        await sleep(650);
        const st = await c.evaluate(STATE_EXPR);
        if (st?.fullscreen) return { ok: true, selector: sel, method: 'autoAdapt', probe, state: st };
        break;
      }
    }
  }
  const res = await enterNativeFullscreen(c, opts);
  return { ok: res.ok, selector: null, method: res.ok ? res.method : 'autoAdapt_failed', probe, state: res.state };
}
