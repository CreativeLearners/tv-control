// LAN web management console (AirCastBrowser style), served at /console.
// Single-file HTML/CSS/JS with no CDN dependencies; token auth via ?token= or localStorage.
export function renderConsole(version = '3.0.0') {
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>TVControl · 局域网电视控制台</title>
<style>
:root{--bg:#0d1117;--panel:#161b22;--panel2:#1c2430;--line:#2b3442;--txt:#e6edf3;--sub:#8b98a9;--accent:#ff6b4a;--ok:#3fb950;--warn:#d29922}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--txt);font:15px/1.5 system-ui,-apple-system,"Segoe UI","Microsoft YaHei",sans-serif;padding-bottom:40px}
header{position:sticky;top:0;z-index:10;background:rgba(13,17,23,.94);backdrop-filter:blur(8px);border-bottom:1px solid var(--line);padding:12px 16px;display:flex;align-items:center;gap:10px;flex-wrap:wrap}
.brand{font-weight:800;font-size:18px;letter-spacing:.5px}.brand b{color:var(--accent)}
.badge{font-size:11px;padding:2px 8px;border-radius:20px;background:var(--panel2);color:var(--sub);border:1px solid var(--line)}
.dot{display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--ok);margin-right:5px}
main{max-width:980px;margin:0 auto;padding:14px}
.card{background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:14px;margin-bottom:12px}
.card h2{margin:0 0 10px;font-size:14px;color:var(--sub);font-weight:600;letter-spacing:.4px;display:flex;justify-content:space-between;align-items:center}
.row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
input,select{background:var(--bg);color:var(--txt);border:1px solid var(--line);border-radius:9px;padding:9px 11px;font-size:14px;outline:none}
input:focus,select:focus{border-color:var(--accent)}
input[type=url],input[type=text]{flex:1;min-width:180px}
button{background:var(--panel2);color:var(--txt);border:1px solid var(--line);border-radius:9px;padding:9px 13px;font-size:14px;cursor:pointer;transition:.15s;min-height:40px}
button:hover{border-color:var(--accent);color:#fff}button:active{transform:scale(.97)}
button.primary{background:var(--accent);border-color:var(--accent);color:#fff;font-weight:700}
button.danger{color:#ff7b72}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(72px,1fr));gap:7px}
.grid.wide{grid-template-columns:repeat(auto-fill,minmax(130px,1fr))}
.grid button{padding:8px 4px;min-height:42px;font-size:13px}
.status{font-size:13px;color:var(--sub);word-break:break-all}.status strong{color:var(--txt)}
.mono{font-family:ui-monospace,Consolas,monospace;font-size:12px}
.qrbox{display:flex;gap:14px;align-items:flex-start;flex-wrap:wrap}
.qrbox img{width:160px;height:160px;background:#fff;border-radius:10px;padding:6px}
.kv{font-size:13px;color:var(--sub);line-height:1.8}.kv b{color:var(--txt);font-weight:600}
.tabs{display:flex;flex-direction:column;gap:6px;max-height:210px;overflow:auto}
.tab{display:flex;gap:8px;align-items:center;justify-content:space-between;background:var(--panel2);border:1px solid var(--line);border-radius:8px;padding:7px 9px;font-size:13px}
.tab span{flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#toast{position:fixed;left:50%;bottom:20px;transform:translateX(-50%);background:#242c38;border:1px solid var(--accent);color:#fff;padding:10px 16px;border-radius:10px;font-size:13px;opacity:0;pointer-events:none;transition:.2s;z-index:99;max-width:90vw}
#toast.show{opacity:1}
#gate{max-width:420px;margin:60px auto;background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:22px}
.muted{color:var(--sub);font-size:12px}
input[type=range]{flex:1;min-width:120px;accent-color:var(--accent)}
.note{background:#1d2430;border-left:3px solid var(--warn);padding:8px 10px;border-radius:6px;font-size:12px;color:var(--sub);margin-top:8px}
</style></head><body>
<header><span class="brand">TV<b>Control</b></span><span class="badge">v${version}</span><span class="badge" id="connBadge"><span class="dot"></span>局域网控制台</span><span class="badge" id="clock"></span></header>
<main id="app" style="display:none">
  <div class="card"><h2>当前播放 <span id="fsBadge" class="badge"></span></h2>
    <div class="status" id="statusText">正在读取状态…</div></div>
  <div class="card"><h2>投屏 / 播放网址</h2>
    <div class="row"><input id="castInput" type="text" placeholder="输入网址、书签名或频道，如 中央一台 / 简片 / https://…"><button class="primary" id="castBtn">投屏播放</button></div>
    <div class="note">网址必须是具体播放页；直播与电影站均尝试播放器原生全屏。不会绕过登录、会员或版权保护。</div></div>
  <div class="card"><h2>央视直播频道</h2><div class="grid" id="channels"></div></div>
  <div class="card"><h2>节目回看</h2><div class="row">
    <button data-vod="xwlb">新闻联播</button><button data-vod="jrsf">今日说法</button>
    <input id="vodDate" type="date" style="max-width:170px"><button id="vodBtn">按日期回看</button></div></div>
  <div class="card"><h2>播放控制</h2><div class="row">
    <button id="pauseBtn">暂停 / 继续</button><button data-ctrl="seekBy" data-val="-10">快退 10s</button><button data-ctrl="seekBy" data-val="10">快进 10s</button>
    <button data-ctrl="rate" data-val="1.5">1.5 倍速</button><button data-ctrl="rate" data-val="1">原速</button>
    <button id="fsBtn" class="primary">全屏</button><button id="exitFsBtn">退出全屏</button><button id="homeBtn">回直播</button>
    <button id="minBtn">最小化助手</button></div>
    <div class="row" style="margin-top:10px"><span class="muted">音量</span><input id="volume" type="range" min="0" max="100"><span id="volVal" class="mono">--</span><button id="muteBtn">静音切换</button></div></div>
  <div class="card"><h2>收藏书签 <span class="muted" id="bookmarkCount"></span></h2><div class="grid wide" id="bookmarks"></div></div>
  <div class="card"><h2>浏览器标签页 <span class="muted">多标签切换</span></h2>
    <div class="row" style="margin-bottom:8px"><input id="newTabUrl" type="text" placeholder="在新标签打开网址"><button id="newTabBtn">新标签</button><button id="refreshTabs">刷新</button></div>
    <div class="tabs" id="tabs"></div></div>
  <div class="card"><h2>系统信息与更新 <span class="badge" id="mdnsBadge">mDNS</span></h2>
    <div class="qrbox"><img id="qr" alt="手机扫码控制电视"><div class="kv" id="sysInfo">读取中…</div></div>
    <div class="row" style="margin-top:10px"><button id="checkUpdateBtn">检查更新</button><button id="applyUpdateBtn" class="primary" style="display:none">确认下载并安装</button></div>
    <div class="status" id="updateInfo" style="margin-top:8px"></div>
    <div class="note">更新仅在手动确认后下载并校验 SHA-256，无启动弹窗、无强制更新。token 仅保存在本机，请勿泄露到公网。</div></div>
</main>
<div id="gate"><h2>需要访问令牌</h2><p class="muted">手机上首次打开请输入电脑上的 token（位于 <span class="mono">%LOCALAPPDATA%\\TVControl\\token.txt</span>），或直接用电脑生成的二维码扫码打开。</p>
  <div class="row"><input id="gateToken" type="text" placeholder="粘贴 token"><button class="primary" id="gateBtn">进入控制台</button></div></div>
<div id="toast"></div>
<script>
const VERSION='${version}';
let token = new URLSearchParams(location.search).get('token') || localStorage.getItem('tvctl_token') || '';
let pendingUpdate = null;
const $=id=>document.getElementById(id);
const toast=(m)=>{const t=$('toast');t.textContent=m;t.classList.add('show');clearTimeout(t._t);t._t=setTimeout(()=>t.classList.remove('show'),2600)};
async function api(path,body={},method=body?'POST':'GET'){
  const r=await fetch(path,{method,headers:{'X-TVCTL-Token':token,'Content-Type':'application/json'},body:method==='POST'?JSON.stringify(body):undefined});
  if(r.status===401){localStorage.removeItem('tvctl_token');showGate();throw new Error('UNAUTHORIZED')}
  return await r.json();
}
function showGate(){ $('gate').style.display='block';$('app').style.display='none' }
function enter(){localStorage.setItem('tvctl_token',token);$('gate').style.display='none';$('app').style.display='block';refresh();refreshTabs();refreshSystem()}
$('gateBtn').onclick=()=>{token=$('gateToken').value.trim();if(!token)return toast('请输入 token');enter()};
$('gateToken').addEventListener('keydown',e=>{if(e.key==='Enter')$('gateBtn').click()});
if(token) enter(); else showGate();
const CHANNELS=['中央一台','中央二台','中央三台','中央四台','中央五台','5+','中央六台','中央七台','中央八台','中央九台','中央十台','中央十一台','中央十二台','中央十三台','中央十四台','中央十五台','中央十六台','中央十七台','欧洲','美洲'];
$('channels').innerHTML=CHANNELS.map(c=>'<button data-channel="'+c+'">'+c.replace(/中央/,'')+'</button>').join('');
$('channels').onclick=e=>{const b=e.target.closest('[data-channel]');if(!b)return;act('/channel',{channel:b.dataset.channel},'切换 '+b.dataset.channel)};
async function act(path,body,label){try{const r=await api(path,body);toast((label||'执行')+(r&&r.ok===false?'失败':'完成'));await refresh()}catch(e){toast('请求失败: '+e.message)}}
$('castBtn').onclick=()=>{const v=$('castInput').value.trim();if(!v)return toast('请输入网址或名称');act('/cast',{url:v},'投屏')};
$('castInput').addEventListener('keydown',e=>{if(e.key==='Enter')$('castBtn').click()});
document.querySelectorAll('[data-vod]').forEach(b=>b.onclick=()=>act('/vod',{program:b.dataset.vod,date:$('vodDate').value||undefined},'回看'));
$('vodBtn').onclick=()=>act('/vod',{program:'xwlb',date:$('vodDate').value||undefined},'回看');
$('pauseBtn').onclick=()=>act('/control',{action:'pause'},'暂停');
document.querySelectorAll('[data-ctrl]').forEach(b=>b.onclick=()=>act('/control',{action:b.dataset.ctrl,value:Number(b.dataset.val)},b.textContent));
$('fsBtn').onclick=()=>act('/fullscreen',{},'全屏');
$('exitFsBtn').onclick=()=>act('/exit-fullscreen',{},'退出全屏');
$('homeBtn').onclick=()=>act('/home',{},'回直播');
$('minBtn').onclick=()=>act('/minimize',{},'最小化');
$('volume').oninput=e=>{$('volVal').textContent=e.target.value+'%'};
$('volume').onchange=e=>act('/volume',{level:Number(e.target.value)},'音量');
$('muteBtn').onclick=async()=>{try{const st=await api('/status');await act('/volume',st.audio?.mute?{unmute:true}:{level:0},'静音切换')}catch(e){toast(e.message)}};
async function refresh(){
  try{
    const st=await api('/status');
    const c=st.cdp||{};
    $('statusText').innerHTML='<strong>'+(c.title||'未检测到播放页面')+'</strong><br><span class="mono">'+(c.href||'—')+'</span>'+(c.paused!==null&&c.paused!==undefined?' · '+(c.paused?'已暂停':'播放中'):'')+(c.time!==null&&c.time!==undefined?' · '+Math.floor(c.time/60)+':'+String(c.time%60).padStart(2,'0'):'');
    $('fsBadge').textContent=c.fullscreen?'原生全屏':'非全屏';
    if(typeof st.audio?.level==='number'){$('volume').value=st.audio.level;$('volVal').textContent=st.audio.level+'%'}
    const bm=await api('/tv_bookmark',{action:'list'});
    const list=Object.entries(bm.bookmarks||{});
    $('bookmarkCount').textContent=list.length+' 项';
    $('bookmarks').innerHTML=list.map(([k,v])=>'<button data-bm="'+encodeURIComponent(k)+'" title="'+v.replace(/"/g,'&quot;')+'">'+k+'</button>').join('');
    $('bookmarks').onclick=e=>{const b=e.target.closest('[data-bm]');if(!b)return;act('/cast',{url:decodeURIComponent(b.dataset.bm)},'播放')};
  }catch(e){if(e.message!=='UNAUTHORIZED')$('statusText').textContent='服务暂不可用: '+e.message}
}
async function refreshTabs(){
  try{
    const r=await api('/tabs');
    $('tabs').innerHTML=(r.tabs||[]).map(t=>'<div class="tab"><span title="'+t.url.replace(/"/g,'&quot;')+'">'+t.title+'</span><button data-act="select" data-id="'+t.id+'">切换全屏</button><button class="danger" data-act="close" data-id="'+t.id+'">关闭</button></div>').join('')||'<div class="muted">暂无标签页</div>';
    $('tabs').onclick=e=>{const b=e.target.closest('[data-act]');if(!b)return;act('/tabs/'+(b.dataset.act==='select'?'select':'close'),{id:b.dataset.id},b.dataset.act==='select'?'切换标签':'关闭标签')};
  }catch(e){}
}
$('newTabBtn').onclick=()=>{const u=$('newTabUrl').value.trim();if(!u)return toast('请输入网址');act('/tabs',{url:u},'打开标签');$('newTabUrl').value='';setTimeout(refreshTabs,800)};
$('refreshTabs').onclick=refreshTabs;
async function refreshSystem(){
  try{
    const info=await api('/info');
    $('qr').src='/qr?token='+encodeURIComponent(token);
    $('mdnsBadge').textContent='mDNS: '+(info.mdns?.running?'已开启':'不可用');
    $('sysInfo').innerHTML='本机地址: <b class="mono">'+info.localUrls.join(' / ')+'</b><br>服务端口: <b>'+info.port+'</b> · 版本 <b>'+info.version+'</b><br>访问令牌: <b class="mono">'+token+'</b><br><button id="copyToken" style="padding:4px 10px;min-height:28px;margin-top:6px">复制 token</button>';
    $('copyToken').onclick=()=>{navigator.clipboard?.writeText(token).then(()=>toast('已复制 token'),()=>toast('复制失败，请手动选择'))};
  }catch(e){}
}
$('checkUpdateBtn').onclick=async()=>{
  try{
    const r=await api('/update/check');pendingUpdate=r.updateAvailable?r:null;
    $('updateInfo').textContent='当前 '+r.currentVersion+' · 最新 '+(r.latestVersion||'未知')+(r.updateAvailable?' · 有新版本':' · 已是最新')+(r.releaseNotes?'\\n'+r.releaseNotes:'');
    $('applyUpdateBtn').style.display=r.updateAvailable?'inline-block':'none';
  }catch(e){toast('检查失败: '+e.message)}
};
$('applyUpdateBtn').onclick=async()=>{if(!pendingUpdate)return;try{const r=await api('/update/apply',pendingUpdate);toast(r.ok?'更新已安装并重启':'更新失败: '+r.output);$('updateInfo').textContent=r.output}catch(e){toast('更新失败: '+e.message)}};
setInterval(refresh,8000);setInterval(()=>{$('clock').textContent=new Date().toLocaleTimeString('zh-CN',{hour12:false})},1000);
</script></body></html>`;
}
