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

## 给其他 AI agent 调用

- **HTTP**：默认从 `9955` 起（`port.txt` 记录实际端口），除 `/health` 与 `/console` 外带 `X-TVCTL-Token: <token.txt 内容>`。路由：`/console`、`/qr`、`/info`、`/cast`、`/airplay/cast`、`/cast/history`、`/tabs`、`/update/check`、`/update/apply`、`/status`、`/tools`、`/channel`、`/play`、`/probe`、`/control`、`/exit-fullscreen`、`/home`、`/vod`、`/volume`、`/fullscreen`、`/minimize`、`/tv_sites`、`/tv_bookmark`。
- **MCP**：`POST /mcp`（Streamable HTTP JSON-RPC 2.0，同样带 token），工具 `tv_status`、`tv_channel`、`tv_play_url`、`tv_cast`、`tv_probe`、`tv_control`、`tv_exit_fullscreen`、`tv_home`、`tv_vod`、`tv_volume`、`tv_fullscreen`、`tv_minimize`、`tv_sites`、`tv_bookmark`、`tv_tabs`、`tv_system_info`、`tv_update_check`。

## 注意事项

- 全屏与声音发生在现场电脑当前登录的桌面会话内，每台电视电脑各装一份。
- 仅播放本机有权访问的内容；token 与二维码链接不要暴露到公网，仅在可信局域网使用。
- 更新仅在控制台手动确认后下载并校验 SHA-256，无启动弹窗、无强制更新。
- 网站改版导致全屏失效时，重新执行 `probe` / `adapt` 更新 `sites.json` 即可。
