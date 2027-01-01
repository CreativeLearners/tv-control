# TVControl · 现场电脑电视操控 Skill

让任意 AI agent 用自然语言命令操控**它所在的那台 Windows 电脑**播放电视直播、节目点播与在线电影。不绑定特定电脑、Windows 账号或 AI agent：换一台电脑，把本目录复制过去运行一次安装脚本即可。

## 特性

- **央视直播**：20 个直播入口，支持频道号、中文数字（「五台」「十三台」）、频道别名（综合、财经、体育、新闻、纪录、少儿、音乐、欧洲、美洲等）
- **节目回看**：《新闻联播》《今日说法》按日期自动抓取完整版并全屏播放
- **任意网址播放**：输入直播、点播或电影网站的具体播放页 URL，尝试进入播放器**原生全屏**（不是 F11 网页全屏）
- **播放控制**：播放 / 暂停 / 停止 / 进度跳转 / 快进快退 / 倍速 / 退出全屏 / 回到默认直播
- **音量与窗口**：静音取消、绝对音量与相对增减、自动最小化 WorkBuddy 避免遮挡画面
- **站点适配**：内置多策略原生全屏（站点选择器 → 通用选择器库 → `<video>.requestFullscreen()`）；提供 `probe` / `adapt` 自动探测并回写配置
- **收藏书签**：给常用网址起名字，一句话播放
- **三种调用入口**：命令行 `tvctl.cmd`、局域网 HTTP API、MCP（Streamable HTTP）
- **零环境依赖**：自带或自动下载 Node 22，自动拉起带调试端口的 Edge 独立配置，隐藏登录自启，无蓝色命令行窗口

## 工作原理

```
AI agent (手机语音 / 其他 agent)
   │  HTTP API 或 MCP（token 鉴权）
   ▼
本机常驻服务 tvctl_server.mjs  ──►  Edge 独立 profile + CDP 9222
   │                                   │
   └─► 调用 lib/*.mjs、lib/ps/*.ps1      └─► Page.bringToFront + 真实鼠标点击原生全屏
```

全屏与声音发生在现场电脑当前登录的桌面会话中，因此**每台当电视用的电脑各装一份**，而不是一台服务器远程控制别的电脑屏幕。

## 安装

在 PowerShell 中进入本目录执行：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\install.ps1 -StartNow
```

如需手机或局域网其他设备调用，增加 `-OpenLAN`：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\install.ps1 -OpenLAN -StartNow
```

安装脚本会：复制程序到 `%LOCALAPPDATA%\TVControl`，自带或自动下载 Node 22，生成 `token.txt`，注册隐藏登录自启任务 `TVControl-API`，输出命令行入口 `tvctl.cmd`。

自定义安装位置与任务名：`-InstallDir "D:\TVControl" -TaskName "MyTV-Control"`。

卸载：`powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\uninstall.ps1`（加 `-KeepData` 保留 token 与配置）。

## 快速使用

| 用户说法 | 命令 |
| --- | --- |
| 换到中央一台 / 五台 / 13台 / 欧洲 | `tvctl.cmd channel 中央一台` |
| 看昨天的新闻联播 | `tvctl.cmd vod xwlb` |
| 看 2026-12-30 的新闻联播 | `tvctl.cmd vod xwlb 2026-12-30` |
| 看前天的今日说法 | `tvctl.cmd vod jrsf` |
| 播放某网址 | `tvctl.cmd play https://...` |
| 播放收藏的「简片」 | `tvctl.cmd play 简片` |
| 暂停 / 继续 / 停止 | `tvctl.cmd pause` / `resume` / `stop` |
| 快进 10 秒 / 跳到 600 秒 / 1.5 倍速 | `tvctl.cmd seek +10` / `seek 600` / `rate 1.5` |
| 音量开到 50 / 音量小一点 | `tvctl.cmd volume 50` / `volume -10` |
| 重新全屏 / 退出全屏 / 回直播首页 | `tvctl.cmd fullscreen` / `exit-fullscreen` / `home` |
| 最小化 WorkBuddy | `tvctl.cmd minimize` |
| 查看当前状态 | `tvctl.cmd status` |
| 查看全部命令 | `tvctl.cmd help` |

## HTTP API

服务默认监听 `127.0.0.1:8765`（`-OpenLAN` 时监听局域网），除 `/health` 外所有请求需带请求头 `X-TVCTL-Token: <token.txt 内容>` 或 `Authorization: Bearer <token>`。

| 方法 | 路径 | 请求体 | 说明 |
| --- | --- | --- | --- |
| GET | `/health` | — | 探活，无需鉴权 |
| GET | `/status` | — | 当前网址、标题、全屏状态、播放/暂停、音量 |
| GET | `/tools` | — | MCP 工具清单 |
| POST | `/channel` | `{"channel":"中央一台"}` | 切换央视直播并原生全屏 |
| POST | `/play` | `{"url":"https://..."}` 或 `{"url":"简片"}` | 播放网址或书签名 |
| POST | `/probe` | `{"url":"..."}` | 探测站点全屏按钮 |
| POST | `/probe` | `{"url":"...","apply":true}` | 自动适配并写入 `sites.json` |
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
  -d '{"channel":"中央四台"}' http://127.0.0.1:8765/channel
```

## MCP 接入

`POST /mcp` 实现 MCP Streamable HTTP（JSON-RPC 2.0），同样带 `X-TVCTL-Token`。支持 `initialize`、`notifications/initialized`、`tools/list`、`tools/call`。

工具名：`tv_status`、`tv_channel`、`tv_play_url`、`tv_probe`、`tv_control`、`tv_exit_fullscreen`、`tv_home`、`tv_vod`、`tv_volume`、`tv_fullscreen`、`tv_minimize`、`tv_sites`、`tv_bookmark`。

任何支持 MCP 的 AI agent 挂载该地址即可直接用自然语言操控现场电视；不支持 MCP 的 agent 通过 HTTP API 调用即可。

## 电影网站适配

不同站点的播放器按钮不同。发现新站点时：

1. 打开该站**具体影片播放页**（不是首页/详情页），运行 `tvctl.cmd probe <播放页URL>`，查看候选按钮的 `id` / `class` / `title`。
2. 运行 `tvctl.cmd adapt <播放页URL>` 自动尝试候选按钮并把成功的选择器写入 `sites.json`；或手动 `tvctl.cmd sites <host> <selector1> <selector2>`。
3. 之后 `tvctl.cmd play <播放页URL>` 即按该站选择器进入原生全屏；从任意电影站说「换到中央一台」都能切回直播。

已预置的收藏站：

- `h5.jianpian.tv`（荐片，SPA hash 路由）：预置 xgplayer / video.js 选择器，需打开具体影片播放页。
- `www.kkys25.com`（可可影视，xgplayer 3.x）：预置 `.xgplayer-fullscreen` 等选择器，需使用 `/play/*.html` 播放页而非 `/detail/*.html` 详情页。

若站点要求登录或会员，请在独立 Edge profile（`%LOCALAPPDATA%\TVControl\EdgeProfile`）中人工登录一次，后续自动化复用登录态。本工具不绕过登录、会员校验或任何版权保护，仅播放本机有权访问的内容。

## 收藏书签

```powershell
tvctl.cmd bookmark add 我的片单 https://example.com/play/123
tvctl.cmd play 我的片单
tvctl.cmd bookmark list
tvctl.cmd bookmark remove 我的片单
```

书签保存在 `sites.json` 的 `_bookmarks` 中，默认含「简片」「jianpian」「kkys25」「央视」。

## 目录结构

```
TVControl-Portable/
├── README.md           项目说明
├── SKILL.md            WorkBuddy Skill 定义
├── install.ps1         一键安装
├── uninstall.ps1       卸载
├── tvctl.cmd           Windows 命令行入口
├── tvctl_cli.mjs       CLI 客户端
├── tvctl_server.mjs    常驻 HTTP + MCP 服务
├── config.json         端口、CDP 端口、profile 与 token 路径
├── sites.json          站点选择器与收藏书签
├── .gitignore
├── lib/
│   ├── cdp.mjs         通用 CDP 客户端、原生全屏、播放控制、自动适配
│   ├── tv_open.mjs     任意网址播放 / 探测 / 适配 / 播放控制
│   ├── cctv_switch.mjs 央视频道映射与换台
│   └── ps/             音量、最小化、Edge 启动、新闻联播/今日说法回看
└── runtime/            安装时放入 node.exe（不随仓库提交）
```

## 故障排查

- **服务未启动**：确认计划任务 `TVControl-API` 已启用（`schtasks /Query /TN TVControl-API`），或重新运行 `install.ps1 -StartNow`。
- **接口返回 401**：请求头 token 与 `%LOCALAPPDATA%\TVControl\token.txt` 不一致。
- **原生全屏失败**：浏览器未在前台聚焦时会被拒绝；运行 `tvctl.cmd fullscreen` 会重新拉前台并尝试自动适配；若该站改版，重新 `probe` / `adapt`。
- **网页全屏而不是原生全屏**：`sites.json` 中把 `allowF11` 保持 `false`，并更新该站原生全屏按钮选择器。
- **Edge 恢复提示框**：`edge_launch.ps1` 会尝试写入 Edge 策略 `HideRestoreDialogEnabled=1`；普通用户无权限写 HKLM 时，可在 profile 的 `Preferences` 中设置 `profile.exit_type=Normal`、`session.restore_on_startup=5`。
- **换 Windows 账号**：每个账号各自运行一次 `install.ps1`，各自拥有独立的 Edge profile 与 token。

## 安全

token 仅保存在本机 `%LOCALAPPDATA%\TVControl\token.txt`，默认服务只监听本机；仅在可信局域网才使用 `-OpenLAN`。不要把 token 泄露到公网或提交到仓库。
