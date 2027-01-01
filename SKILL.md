---
name: tv-control
description: 在任意 Windows 电脑上用自然语言命令或手机局域网网页操控本机浏览器播放电视直播、节目点播与在线电影，支持央视换台、原生全屏、投屏、多标签、播放控制、音量、回看、书签、扫码控制台、手动更新与自定义电影网站适配。触发词：换台、看电视、播放电影、投屏、新闻联播、今日说法、暂停、快进、音量、全屏、控制台、二维码、CCTV、中央一台、jianpian、kkys25。
---

# TVControl · 现场电脑电视操控（v3）

让任意 AI agent 或同网手机控制「它所在的那台电脑」播放电视直播、节目点播与在线电影。不绑定特定电脑、Windows 账号或 AI agent：换一台电脑，复制本目录并运行一次安装脚本即可。完整说明见 [README.md](README.md)。

## 工作原理

- 使用 Edge 独立用户目录 + `--remote-debugging-port=9222` 连接本机浏览器；通过 CDP `Page.bringToFront` 与真实鼠标点击触发播放器**原生全屏**（不是 F11 网页全屏）。
- 常驻轻量本地服务（网页控制台 + HTTP API + MCP，17 个工具），默认 9955 端口、占用自动顺延，实时端口写入 `%LOCALAPPDATA%\TVControl\port.txt`。
- 参考 AirCastBrowser：内置局域网网页管理台 `/console`、二维码 `/qr`、mDNS 发现（`_tvcontrol._tcp.local` / `_aircast._tcp.local`）、统一投屏 `/cast`、多标签管理与 `version.json` 手动校验更新。
- 所有路径相对本目录，运行时自带或自动下载 Node 22，无需手工配置环境变量。

## 首次安装（每台电脑、每个账号一次）

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\install.ps1 -OpenLAN -StartNow
```

脚本复制到 `%LOCALAPPDATA%\TVControl`，生成 token、注册隐藏登录自启任务 `TVControl-API`，输出 `tvctl.cmd` 与局域网控制台地址。自定义端口用 `-WebPort 9955`。卸载用 `uninstall.ps1`。

## 手机网页控制台（扫码投屏）

- 安装后运行 `tvctl.cmd console` 查看局域网地址，手机同网打开 `/console` 并输入 token；或 `tvctl.cmd qr` 输出含 token 的扫码地址，在控制台「系统信息」扫码直达。
- 网页中可直接换台、投屏网址/书签、播放控制、音量、多标签切换与手动检查更新。
- 统一投屏端点 `POST /cast`（别名 `/airplay/cast`）：`{"url":"..."}`、`{"channel":"中央五台"}`、`{"program":"xwlb","date":"2026-12-30"}`。

## 自然语言到命令

| 用户说法 | 命令 |
| --- | --- |
| 换到中央一台 / 五台 / 13台 / 欧洲 | `tvctl.cmd channel 中央一台` |
| 看昨天的新闻联播 / 前天的今日说法 | `tvctl.cmd vod xwlb` / `tvctl.cmd vod jrsf` |
| 看 2026-12-30 的新闻联播 | `tvctl.cmd vod xwlb 2026-12-30` |
| 投屏某网址 / 书签 / 频道 | `tvctl.cmd cast <url\|书签\|频道>` |
| 播放收藏的「简片」 | `tvctl.cmd play 简片` |
| 暂停 / 继续 / 停止 / 快进 10 秒 / 1.5 倍速 | `tvctl.cmd pause` / `resume` / `stop` / `seek +10` / `rate 1.5` |
| 音量开到 50 / 音量小一点 | `tvctl.cmd volume 50` / `volume -10` |
| 重新全屏 / 退出全屏 / 回直播首页 | `tvctl.cmd fullscreen` / `exit-fullscreen` / `home` |
| 查看 / 打开 / 切换标签 | `tvctl.cmd tabs` / `tabs open <url>` / `tabs select <id>` |
| 打开网页控制台 / 扫码地址 | `tvctl.cmd console` / `tvctl.cmd qr` |
| 手动检查更新 / 确认安装 | `tvctl.cmd update` / `update-apply` |
| 最小化 WorkBuddy / 查看状态 | `tvctl.cmd minimize` / `status` |

央视频道支持 1–17、5+、欧洲/美洲，以及中文数字与频道别名；从任何电影站都能一键切回直播。

## 新增电影网站适配

1. `tvctl.cmd probe <具体播放页URL>` 探测全屏按钮（id / class / title / 坐标）。
2. `tvctl.cmd adapt <具体播放页URL>` 自动尝试候选按钮并把成功选择器写入 `sites.json`；或手动 `tvctl.cmd sites <host> <selector...>`。
3. 收藏常用网址：`tvctl.cmd bookmark add 名称 <url>`，之后 `tvctl.cmd play 名称`。
4. 若站点要求登录或会员，请在独立 Edge profile 中人工登录一次；不绕过登录、会员校验或版权保护。

`h5.jianpian.tv`（SPA，需具体影片播放页）与 `www.kkys25.com`（xgplayer，需 `/play/*.html`）已预置选择器。

## 电影站实战经验（现场实测）

### 首选：荐片 `h5.jianpian.tv`

Vue Router hash 路由，无反调试锁死，实测稳定，电视屏看电影优先走这条链：

1. `tvctl.cmd play 荐片电影` 或 CDP 打开 `https://h5.jianpian.tv/#/home?channel_id=movie`（电影分类）。
2. 点击影片卡片进入 `#/vod/:id`（例如《欢迎来龙餐馆》是 `#/vod/8050`），页面自动选线路起播，无需再点播放按钮。
3. 运行 `lib/tv_open.mjs`（不传 URL），由 `<video>.requestFullscreen()` 进入原生全屏；验证 `document.fullscreenElement` 非空、`video.paused === false`。
4. 若只知道首页 `#/home`，可点顶部「电影」分类，再点具体影片卡片；不要停在首页（首页没有 video）。
5. **线路失效**：默认 CZ 线路偶发「加载失败」（`readyState=0`、`currentTime=0`）。按播放资源列表依次点可用线路（如 HN / XL / TT / XG / BF / DS），每条等 5–6 秒，直到 `video.currentTime > 1 && !video.paused` 再运行 `tv_open.mjs`。
6. **关弹幕**：点播放器内 `.apd-toggle`（`aria-label="关闭弹幕"`），同时会联动页面下方 `.detail__danmaku`；验证 `.art-danmuku` 的 `style` 变为 `opacity: 0;`、`aria-label` 变为「打开弹幕」。刷新页面会重置全屏与弹幕设置，需重新执行。

### 兜底：央视电影频道

「我想看个电影」且不限定片源时，最稳的是直接切 CCTV-6：`tvctl.cmd channel 电影`（映射 `cctv6`，URL `https://tv.cctv.com/live/cctv6/`），原生全屏、无线路失效与反调试问题。

### 避开：可可影视 `www.kkys25.com` 的反调试锁死

- 播放页是 `/play/<id>-<line>-<vid>.html`（不是 `/detail/*.html`），线路多且常失效（页面出现「网络错误 / 视频加载失败 / 切换线路」）。
- 页面加载 `disable-devtool` 脚本，检测到 CDP 会**锁死调试通道**：控制服务 `/status` 报 `cdp:false`，`Page.navigate`、`Runtime.evaluate`、换台与全屏命令全部挂起超时。此时不要反复重试 CDP 命令。
- **静默恢复**（不弹蓝色窗口、不弹 Edge 恢复提示）：先用 PowerShell 仅结束 CommandLine 含 `TVControl\EdgeProfile` 的 `msedge.exe` 进程（别动系统默认 profile 的后台 Edge），再用 `lib/ps/edge_launch.ps1 -Url <目标URL>` 静默重启（已设 `HideRestoreDialogEnabled=1` 与 `--disable-session-crashed-bubble`），最后 `lib/tv_open.mjs` 原生全屏。
- 旧版常驻服务（`8765`）在荐片 `<video>` 全屏时 `/status` 可能报 `cdp:false`，但直接 CDP 查询与画面播放均正常，以实际画面/直接 CDP 状态为准。

### 静默体验约束

全程后台静默：不弹命令行窗口、不弹 Edge 恢复提示、执行后用 `lib/ps/minimize_workbuddy.ps1` 保持 WorkBuddy 最小化不遮挡全屏；音量不擅自改动，沿用用户当前设置。用户正在正常播放时，后台调研只用 HTTP 探测，不切走当前标签页。

## 合法免费高清片源与 GitHub 项目调研（2027-01-01 现场实测）

只收录**官方免费 / 广告支持 / 公有领域 / 自建媒体库**的合法方案；不集成任何聚合抓取、破解会员、绕过 DRM 或盗版片源项目（如 LibreTV、cinepro/core、vidsrc 类），也不承诺「最新院线大片永久免费高清」。

### 本机网络实测（直接从电视屏所在电脑探测）

| 渠道 | 实测结果 | 说明 |
| --- | --- | --- |
| `www.1905.com` 电影网 | 200，0.04s | 电影频道节目中心官方站，正版免费专区与国产经典高清片，播放页 `/vod/play/<id>.shtml`；已加入书签「1905电影网」 |
| `www.yangshipin.cn` 央视频 | 200，0.04s | 官方免费直播与影视专区；已加入书签「央视频」 |
| `tv.cctv.com/live/cctv6/` CCTV-6 | 200，0.16s | 最稳的电影兜底 |
| `simondavid07.github.io/retro-cinema/` | 200，1.58s | GitHub Pages 可达，204 部公有领域经典 HD，但**视频直链全部指向 archive.org**，本机 archive.org 超时，暂不能实际起播 |
| `archive.org` / `tubitv.com` / `raw.githubusercontent.com` | 超时或连接重置 | 本机网络受限；海外广告支持平台 Tubi/Pluto/Plex Free 亦有地区限制，不作为首选 |
| `pluto.tv` | 200，5.30s | 可打开但以频道排播为主、地区覆盖不一 |

### GitHub 上值得关注的项目（均已核对仓库元数据）

- `elpit0grande/awesome-free-movies`（MIT，13★，2026-10 更新）：按国家/语言整理的**合法免费电影站清单**，适合扩充书签时人工核对。
- `amponce/archive-movie-browser`（MIT，162★，2026-12 更新）：Archive.org 公有领域电影浏览器与播放器（React + TMDB）；网络能访问 archive.org 的机器上可用。
- `Simondavid07/retro-cinema`（MIT）：204 部公有领域经典 HD 的 GitHub Pages 站点；片源走 archive.org。
- `Free-TV/IPTV`（23,006★，每日更新）：免费公开电视频道 M3U 列表，适合扩充直播源；只收录公开合法频道。
- `jellyfin/jellyfin`（61,212★，GPL-2.0）与 `mpv-player/mpv`（38,925★）：自建媒体库与本地/网络播放器，适合播自己合法拥有的影片，不含任何片源。

### 浏览器选择

现场电脑另装有 `ego (lite)` 浏览器（开始菜单快捷方式 `ego (lite).lnk`）。当前 tv-control 全部操控链基于独立 Edge profile + CDP 9222（原生全屏、音量、标签、静默恢复脚本均已验证），**保持 Edge 作为默认浏览器**；如需切换，先确认新浏览器支持 `--remote-debugging-port` 与 `<video>.requestFullscreen()`，再重新 `probe` / `adapt` 更新选择器。

## 给其他 AI agent 调用

- **HTTP**：默认从 `9955` 起（`port.txt` 记录实际端口），除 `/health` 与 `/console` 外带 `X-TVCTL-Token: <token.txt 内容>`。路由：`/console`、`/qr`、`/info`、`/cast`、`/airplay/cast`、`/cast/history`、`/tabs`、`/update/check`、`/update/apply`、`/status`、`/tools`、`/channel`、`/play`、`/probe`、`/control`、`/exit-fullscreen`、`/home`、`/vod`、`/volume`、`/fullscreen`、`/minimize`、`/tv_sites`、`/tv_bookmark`。
- **MCP**：`POST /mcp`（Streamable HTTP JSON-RPC 2.0，同样带 token），工具 `tv_status`、`tv_channel`、`tv_play_url`、`tv_cast`、`tv_probe`、`tv_control`、`tv_exit_fullscreen`、`tv_home`、`tv_vod`、`tv_volume`、`tv_fullscreen`、`tv_minimize`、`tv_sites`、`tv_bookmark`、`tv_tabs`、`tv_system_info`、`tv_update_check`。

## 注意事项

- 全屏与声音发生在现场电脑当前登录的桌面会话内，每台电视电脑各装一份。
- 仅播放本机有权访问的内容；token 与二维码链接不要暴露到公网，仅在可信局域网使用。
- 更新仅在控制台手动确认后下载并校验 SHA-256，无启动弹窗、无强制更新。
- 网站改版导致全屏失效时，重新执行 `probe` / `adapt` 更新 `sites.json` 即可。
