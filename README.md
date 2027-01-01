# TVControl · 现场电脑电视操控 Skill（v3）

让任意 AI agent 或同网手机用自然语言 / 网页操控**它所在的那台 Windows 电脑**播放电视直播、节目点播与在线电影。不绑定特定电脑、Windows 账号或 AI agent：换一台电脑，复制本目录运行一次安装脚本即可。

v3 参考 [AirCastBrowser](https://github.com/buhanzhe/AirCastBrowser) 的「局域网网页管理 + 二维码 + 投屏协议 + 手动校验更新」设计，把原来只面向 AI agent 的本地服务升级为**手机可直接操作的局域网电视控制台**，同时完整保留 v2 的 CLI / HTTP API / MCP 与全部命令。

## 特性

- **局域网网页控制台** `/console`：默认端口 `9955`（占用自动顺延，仿 AirCastBrowser 的 9955 端口策略），手机同网打开即可换台、投屏、播放控制、音量、多标签切换与查看系统信息，无需安装手机 App
- **扫码直达**：控制台内嵌纯 JS 生成的二维码（含 token），手机扫一扫免输入令牌
- **投屏协议兼容**：统一 `/cast`（别名 `/airplay/cast`）接收网址、书签名、频道与回看节目；mDNS/DNS-SD 公告 `_tvcontrol._tcp.local` 与 `_aircast._tcp.local`，同网设备可自动发现电视端
- **多标签管理**：查看、打开、切换、关闭 Edge 标签页，切换后自动尝试原生全屏
- **系统信息与手动更新**：仿 AirCastBrowser `version-lite.json` 的 `version.json`（版本号、下载地址、SHA-256、更新说明），仅在网页管理手动检查并确认后下载、校验 SHA-256、静默安装，**无启动弹窗、无强制更新**
- **央视直播**：20 个直播入口，支持频道号、中文数字（「五台」「十三台」）、频道别名（综合、财经、体育、新闻、纪录、少儿、音乐、欧洲、美洲等）
- **节目回看**：《新闻联播》《今日说法》按日期自动抓取完整版并全屏播放
- **任意网址播放**：输入直播、点播或电影网站的具体播放页 URL，尝试进入播放器**原生全屏**（不是 F11 网页全屏）
- **播放控制**：播放 / 暂停 / 停止 / 进度跳转 / 快进快退 / 倍速 / 退出全屏 / 回到默认直播
- **音量与窗口**：静音取消、绝对音量与相对增减、自动最小化 WorkBuddy 避免遮挡画面
- **站点适配**：内置多策略原生全屏（站点选择器 → 通用选择器库 → `<video>.requestFullscreen()`）；提供 `probe` / `adapt` 自动探测并回写配置
- **收藏书签**：给常用网址起名字，一句话播放
- **四种调用入口**：网页控制台、命令行 `tvctl.cmd`、HTTP API、MCP（Streamable HTTP）
- **零环境依赖**：自带或自动下载 Node 22，自动拉起带调试端口的 Edge 独立配置，隐藏登录自启，无蓝色命令行窗口

## 与 AirCastBrowser 的能力映射

| AirCastBrowser | tv-control v3 |
| --- | --- |
| 局域网网页管理，默认端口 9955、占用顺延、显示地址与二维码 | `/console` 网页控制台，默认 9955 顺延 20 个端口，输出局域网地址与二维码 |
| 多标签网页、媒体播放 | Edge 多标签管理 + 原生全屏播放 |
| AirPlay / 网页电视投屏协议 | `_aircast._tcp.local` / `_tvcontrol._tcp.local` mDNS 发现 + `/cast` 投屏接收 |
| `version-lite.json` + SHA-256 + 用户确认安装 | `version.json` + `/update/check` + `/update/apply`（仅手动确认） |
| 无启动更新弹窗、无强制更新 | 完全一致；后台静默运行 |

## 工作原理

```
手机浏览器 / AI agent (语音 / MCP)
   │  扫码打开 /console 或 HTTP API、MCP（token 鉴权）
   ▼
本机常驻服务 tvctl_server.mjs (9955 起顺延，mDNS 公告)
   │  ├─ 网页控制台 /console + /qr
   │  ├─ /cast 投屏、/tabs 多标签、/update 手动更新
   └─► Edge 独立 profile + CDP 9222
         └─► Page.bringToFront + 真实鼠标点击原生全屏
```

全屏与声音发生在现场电脑当前登录的桌面会话中，因此**每台当电视用的电脑各装一份**，而不是一台服务器远程控制别的电脑屏幕。

## 安装

在 PowerShell 中进入本目录执行：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\install.ps1 -StartNow
```

如需手机或局域网其他设备调用，增加 `-OpenLAN`（自动开放 9955-9975 端口）：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\install.ps1 -OpenLAN -StartNow
```

安装脚本会：复制程序到 `%LOCALAPPDATA%\TVControl`，自带或自动下载 Node 22，生成 `token.txt`，注册隐藏登录自启任务 `TVControl-API`，输出命令行入口 `tvctl.cmd` 与局域网控制台地址。

自定义安装位置、任务名与端口：`-InstallDir "D:\TVControl" -TaskName "MyTV-Control" -WebPort 9955`。

卸载：`powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\uninstall.ps1`（加 `-KeepData` 保留 token 与配置）。

> 兼容说明：旧版 `8765` 端口的用户可在安装时指定 `-WebPort 8765`；服务实际端口写入 `%LOCALAPPDATA%\TVControl\port.txt`，CLI 会自动读取，不受端口顺延影响。

## 手机投屏（网页控制台）

1. 在安装输出中拿到 `LAN_URL`（如 `http://192.168.1.100:9955/console`），或运行 `tvctl.cmd console`。
2. 同网手机打开该地址，输入电脑上的 token（或用 `tvctl.cmd qr` 获取含 token 的扫码地址，在控制台「系统信息」中扫码直达）。
3. 在网页中可直接点频道、输入网址/书签名投屏、控制播放与音量、切换标签页、检查更新。
4. 支持 AirCast 风格调用：`POST /cast` 或 `POST /airplay/cast`，请求体 `{"url":"https://..."}`、`{"channel":"中央五台"}`、`{"program":"xwlb","date":"2026-12-30"}`。

## 快速使用

| 用户说法 | 命令 |
| --- | --- |
| 换到中央一台 / 五台 / 13台 / 欧洲 | `tvctl.cmd channel 中央一台` |
| 看昨天的新闻联播 | `tvctl.cmd vod xwlb` |
| 看 2026-12-30 的新闻联播 | `tvctl.cmd vod xwlb 2026-12-30` |
| 看前天的今日说法 | `tvctl.cmd vod jrsf` |
| 投屏某网址 / 书签 / 频道 | `tvctl.cmd cast https://...` |
| 播放收藏的「简片」 | `tvctl.cmd play 简片` |
| 暂停 / 继续 / 停止 | `tvctl.cmd pause` / `resume` / `stop` |
| 快进 10 秒 / 跳到 600 秒 / 1.5 倍速 | `tvctl.cmd seek +10` / `seek 600` / `rate 1.5` |
| 音量开到 50 / 音量小一点 | `tvctl.cmd volume 50` / `volume -10` |
| 重新全屏 / 退出全屏 / 回直播首页 | `tvctl.cmd fullscreen` / `exit-fullscreen` / `home` |
| 查看/打开/切换标签 | `tvctl.cmd tabs` / `tabs open <url>` / `tabs select <id>` |
| 打开局域网控制台 / 获取扫码地址 | `tvctl.cmd console` / `tvctl.cmd qr` |
| 手动检查更新 / 确认安装 | `tvctl.cmd update` / `tvctl.cmd update-apply` |
| 最小化 WorkBuddy / 查看状态 | `tvctl.cmd minimize` / `status` |
| 查看全部命令 | `tvctl.cmd help` |

## HTTP API

服务默认从 `9955` 起监听 `0.0.0.0`（`-OpenLAN` 时开放防火墙），除 `/health` 与 `/console` 页面外，所有请求需带 `X-TVCTL-Token: <token.txt 内容>` 或 `Authorization: Bearer <token>`（也支持 `?token=` 查询参数用于二维码）。

| 方法 | 路径 | 请求体 | 说明 |
| --- | --- | --- | --- |
| GET | `/health` | — | 探活，无需鉴权 |
| GET | `/console` | — | 局域网网页控制台，无需鉴权（前端验证 token） |
| GET | `/qr` | — | 返回含 token 的控制台二维码 SVG |
| GET | `/info` | — | 局域网地址、实际端口、mDNS、token 路径 |
| GET | `/cast/history` | — | 最近 20 条投屏记录 |
| GET | `/update/check` | — | 检查 `version.json`（不自动安装） |
| POST | `/update/apply` | 更新信息 | 用户确认后下载并校验 SHA-256，静默安装 |
| POST | `/cast`（别名 `/airplay/cast`） | `{"url":"..."}` / `{"channel":"..."}` / `{"program":"xwlb"}` | 统一投屏入口 |
| GET | `/tabs` | — | 列出 Edge 标签页 |
| POST | `/tabs` / `/tabs/select` / `/tabs/close` | `{"url":"..."}` / `{"id":"..."}` | 打开、切换并全屏、关闭标签 |
| GET | `/status` | — | 当前网址、标题、全屏状态、播放/暂停、音量 |
| GET | `/tools` | — | MCP 工具清单 |
| POST | `/channel` | `{"channel":"中央一台"}` | 切换央视直播并原生全屏 |
| POST | `/play` | `{"url":"https://..."}` 或 `{"url":"简片"}` | 播放网址或书签名 |
| POST | `/probe` | `{"url":"..."}` / `{"url":"...","apply":true}` | 探测 / 自动适配全屏按钮 |
| POST | `/control` | `{"action":"pause"}` / `{"action":"seekBy","value":10}` | 播放控制 |
| POST | `/exit-fullscreen` | `{}` | 退出全屏 |
| POST | `/home` | `{}` | 回到默认直播并全屏 |
| POST | `/vod` | `{"program":"xwlb","date":"2026-12-30"}` | 回看节目（`xwlb` / `jrsf`） |
| POST | `/volume` | `{"level":50}` 或 `{"delta":-10}` | 音量 |
| POST | `/fullscreen` | `{}` | 重新原生全屏，失败时自动适配 |
| POST | `/minimize` | `{}` | 最小化 WorkBuddy |
| POST | `/tv_sites` | `{"host":"...","selectors":[...]}` | 查看/设置站点选择器 |
| POST | `/tv_bookmark` | `{"action":"add","name":"...","url":"..."}` | 书签管理（`list` / `add` / `remove`） |

示例：

```bash
curl -H "X-TVCTL-Token: <token>" -H "Content-Type: application/json" \
  -d '{"channel":"中央四台"}' http://127.0.0.1:9955/cast
```

## MCP 接入

`POST /mcp` 实现 MCP Streamable HTTP（JSON-RPC 2.0），同样带 `X-TVCTL-Token`。支持 `initialize`、`notifications/initialized`、`tools/list`、`tools/call`。

工具名（17 个）：`tv_status`、`tv_channel`、`tv_play_url`、`tv_cast`、`tv_probe`、`tv_control`、`tv_exit_fullscreen`、`tv_home`、`tv_vod`、`tv_volume`、`tv_fullscreen`、`tv_minimize`、`tv_sites`、`tv_bookmark`、`tv_tabs`、`tv_system_info`、`tv_update_check`。

任何支持 MCP 的 AI agent 挂载该地址即可直接用自然语言操控现场电视；不支持 MCP 的 agent 通过 HTTP API 调用即可。

## 电影网站适配

不同站点的播放器按钮不同。发现新站点时：

1. 打开该站**具体影片播放页**（不是首页/详情页），运行 `tvctl.cmd probe <播放页URL>`，查看候选按钮的 `id` / `class` / `title`。
2. 运行 `tvctl.cmd adapt <播放页URL>` 自动尝试候选按钮并把成功的选择器写入 `sites.json`；或手动 `tvctl.cmd sites <host> <selector1> <selector2>`。
3. 之后 `tvctl.cmd play <播放页URL>` 即按该站选择器进入原生全屏；从任意电影站说「换到中央一台」都能切回直播。

已预置的收藏站与现场实测经验：

- `h5.jianpian.tv`（荐片，Vue Router hash 路由，**电视屏看电影首选**）：预置 xgplayer / video.js 选择器。首页 `#/home`，电影分类 `#/home?channel_id=movie`，点击影片卡片进入 `#/vod/:id`（如《欢迎来龙餐馆》`#/vod/8050`）即自动起播，随后运行 `lib/tv_open.mjs` 由 `<video>.requestFullscreen()` 进入原生全屏。实测无反调试锁死、线路稳定。
- `www.kkys25.com`（可可影视，xgplayer 3.x）：预置 `.xgplayer-fullscreen` 等选择器，播放页为 `/play/<id>-<line>-<vid>.html` 而非 `/detail/*.html`。该站加载 `disable-devtool` 反调试脚本，检测到 CDP 可能锁死浏览器调试通道，且线路常失效；遇到时按下方「CDP 会话锁死」静默恢复，或改用荐片 / CCTV-6。
- 不限定片源时最稳的选择是央视电影频道：`tvctl.cmd channel 电影`（`cctv6`，`https://tv.cctv.com/live/cctv6/`）。

若站点要求登录或会员，请在独立 Edge profile（`%LOCALAPPDATA%\TVControl\EdgeProfile`）中人工登录一次，后续自动化复用登录态。本工具不绕过登录、会员校验或任何版权保护，仅播放本机有权访问的内容。

### 合法免费片源与 GitHub 项目调研（2027-01-01 现场实测）

只收录官方免费、广告支持、公有领域或自建媒体库的合法方案；**不集成**多站聚合抓取、破解会员、绕过 DRM 的项目（如 LibreTV、cinepro/core、vidsrc 类），也不承诺「最新院线大片永久免费高清」。

| 渠道 / 项目 | 本机实测 | 定位 |
| --- | --- | --- |
| `www.1905.com` 电影网 | 200 / 0.04s | 电影频道节目中心官方网站，正版免费专区与国产经典高清片，播放页 `/vod/play/<id>.shtml`；书签「1905电影网」 |
| `www.yangshipin.cn` 央视频 | 200 / 0.04s | 官方免费直播与影视专区；书签「央视频」 |
| `tv.cctv.com/live/cctv6/` | 200 / 0.16s | CCTV-6 电影频道，最稳兜底 |
| `elpit0grande/awesome-free-movies` | MIT，2026-10 更新 | 按国家/语言分类的合法免费电影站清单 |
| `amponce/archive-movie-browser` | MIT，162★，2026-12 更新 | Archive.org 公有领域电影浏览器 |
| `Simondavid07/retro-cinema` | GitHub Pages 200 / 1.58s | 204 部公有领域 HD 经典；片源走 archive.org，本机访问 archive.org 超时，暂不能直接起播 |
| `Free-TV/IPTV` | 23,006★，每日更新 | 免费公开电视频道 M3U 列表 |
| `jellyfin/jellyfin`、`mpv-player/mpv` | 61k★ / 38.9k★ | 自建媒体库与本地/网络播放器，不含片源，播放自有合法影片 |

海外广告支持平台（Tubi / Pluto TV / Plex Free / Kanopy）受地区与授权限制，本机实测 Tubi 超时、Pluto TV 可打开但按频道排播；国内直接使用 1905、央视频、CCTV-6 与主流平台「免费/限免」专区更稳妥。

现场电脑另装有 `ego (lite)` 浏览器。当前操控链基于独立 Edge profile + CDP 9222，全屏、音量、标签与静默恢复均已验证，默认保持 Edge；切换浏览器前需确认支持 `--remote-debugging-port` 和 `<video>.requestFullscreen()`，并重新 `probe` / `adapt`。

## 收藏书签

```powershell
tvctl.cmd bookmark add 我的片单 https://example.com/play/123
tvctl.cmd play 我的片单
tvctl.cmd bookmark list
tvctl.cmd bookmark remove 我的片单
```

书签保存在 `sites.json` 的 `_bookmarks` 中，默认含「简片」「荐片」「荐片电影」「jianpian」「kkys25」「电影频道」「CCTV-6」「央视」「1905电影网」「1905」「央视频」。

## 目录结构

```
tv-control/
├── README.md              项目说明
├── SKILL.md               WorkBuddy Skill 定义
├── version.json           版本与更新元数据（仿 AirCastBrowser version-lite.json）
├── install.ps1            一键安装
├── uninstall.ps1          卸载
├── build-release.ps1      打包 zip 并生成带 SHA-256 的 version.json
├── tvctl.cmd              Windows 命令行入口
├── tvctl_cli.mjs          CLI 客户端
├── tvctl_server.mjs       常驻网页控制台 + HTTP + MCP 服务
├── config.json            端口、CDP 端口、profile 与 token 路径
├── sites.json             站点选择器与收藏书签
├── .gitignore
├── lib/
│   ├── web_console.mjs    局域网网页管理台（无外部依赖）
│   ├── qr.mjs             纯 JS 二维码生成器
│   ├── mdns.mjs           mDNS / DNS-SD 服务发现
│   ├── update.mjs         手动检查、SHA-256 校验与静默安装
│   ├── cdp.mjs            通用 CDP 客户端、原生全屏、播放控制、自动适配
│   ├── tv_open.mjs        任意网址播放 / 探测 / 适配 / 播放控制
│   ├── cctv_switch.mjs    央视频道映射与换台
│   └── ps/                音量、最小化、Edge 启动、回看与更新安装脚本
└── runtime/               安装时放入 node.exe（不随仓库提交）
```

## 发布新版本

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\build-release.ps1
```

把 `output/tv-control.zip` 与 `output/version.json` 上传到同一个 GitHub Release（`latest`），网页控制台「系统信息」即可手动检查并确认更新。签名与本地 token 等敏感文件不随包发布。

## 故障排查

- **服务未启动**：确认计划任务 `TVControl-API` 已启用（`schtasks /Query /TN TVControl-API`），或重新运行 `install.ps1 -StartNow`。
- **接口返回 401**：请求头 token 与 `%LOCALAPPDATA%\TVControl\token.txt` 不一致；手机扫码可免输入。
- **找不到 9955 端口**：端口被占用时会自动顺延，实际端口见 `%LOCALAPPDATA%\TVControl\port.txt` 或 `tvctl.cmd info`。
- **原生全屏失败**：浏览器未在前台聚焦时会被拒绝；运行 `tvctl.cmd fullscreen` 会重新拉前台并尝试自动适配；若该站改版，重新 `probe` / `adapt`。
- **网页全屏而不是原生全屏**：`sites.json` 中把 `allowF11` 保持 `false`，并更新该站原生全屏按钮选择器。
- **Edge 恢复提示框**：`edge_launch.ps1` 会尝试写入 Edge 策略 `HideRestoreDialogEnabled=1`；普通用户无权限写 HKLM 时，可在 profile 的 `Preferences` 中设置 `profile.exit_type=Normal`、`session.restore_on_startup=5`。
- **CDP 会话锁死（反调试站点）**：访问带 `disable-devtool` 的站点（如 `www.kkys25.com` 播放页）后，若 `/status` 报 `cdp:false` 且换台、全屏、导航命令全部超时，说明独立 Edge profile 的 CDP 被锁死，不要反复重试。静默恢复：

  ```powershell
  # 1. 仅结束电视屏独立 profile 的 Edge（勿动系统默认 profile 的后台 Edge）
  Get-CimInstance Win32_Process -Filter "Name='msedge.exe'" |
    Where-Object { $_.CommandLine -like '*TVControl\EdgeProfile*' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }

  # 2. 静默重启到目标页（无恢复提示、无命令行窗口）
  powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\lib\ps\edge_launch.ps1 -Url "https://tv.cctv.com/live/cctv6/"
  ```

  随后运行 `lib/tv_open.mjs` 进入原生全屏，并执行 `lib/ps/minimize_workbuddy.ps1` 保持 WorkBuddy 最小化。
- **旧版 8765 服务在荐片全屏时 `/status` 报 `cdp:false`**：`<video>` 原生全屏下旧服务状态解析可能失败，但画面与直接 CDP 查询（`document.fullscreenElement`、`video.paused`）均正常，以实际播放为准。
- **荐片 CZ 线路加载失败**：`video.readyState=0`、`currentTime=0` 且页面显示「加载失败」时，在「播放资源」中依次点可用线路（HN / XL / TT / XG / BF / DS 等），每条等 5–6 秒，直到 `currentTime > 1 && !paused` 再执行 `tv_open.mjs` 全屏；刷新页面会重置全屏与弹幕设置。
- **关闭荐片弹幕**：点播放器内 `.apd-toggle`（`aria-label="关闭弹幕"`），确认 `.art-danmuku` 变为 `opacity: 0;`、`aria-label` 变为「打开弹幕」，再重新全屏。
- **换 Windows 账号**：每个账号各自运行一次 `install.ps1`，各自拥有独立的 Edge profile 与 token。

## 安全

token 仅保存在本机 `%LOCALAPPDATA%\TVControl\token.txt`，二维码 URL 内含 token，请勿转发给他人；服务默认监听所有网卡以便手机访问，仅在可信局域网使用 `-OpenLAN`。不要把 token 泄露到公网或提交到仓库。更新仅从 GitHub Releases 下载并强制校验 SHA-256。
