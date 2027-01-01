---
name: tv-control
description: 在任意 Windows 电脑上用自然语言命令操控本机浏览器播放电视直播、节目点播与在线电影，支持央视换台、原生全屏、播放控制、音量、回看、书签与自定义电影网站适配。触发词：换台、看电视、播放电影、新闻联播、今日说法、暂停、快进、音量、全屏、CCTV、中央一台、jianpian、kkys25。
---

# TVControl · 现场电脑电视操控

让任意 AI agent 通过统一命令控制「它所在的那台电脑」播放电视直播、节目点播与在线电影。不绑定特定电脑、Windows 账号或 AI agent：换一台电脑，复制本目录并运行一次安装脚本即可。完整说明见 [README.md](README.md)。

## 工作原理

- 使用 Edge 独立用户目录 + `--remote-debugging-port=9222` 连接本机浏览器；通过 CDP `Page.bringToFront` 与真实鼠标点击触发播放器**原生全屏**（不是 F11 网页全屏）。
- 常驻轻量本地服务（HTTP API + MCP，13 个工具），把换台、播放任意网址、播放控制、音量、回看、书签与站点适配暴露给任何支持 HTTP 或 MCP 的 AI agent。
- 所有路径相对本目录，运行时自带或自动下载 Node 22，无需手工配置环境变量。

## 首次安装（每台电脑、每个账号一次）

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\install.ps1 -StartNow
```

需要手机或其他局域网设备调用时加 `-OpenLAN`。脚本复制到 `%LOCALAPPDATA%\TVControl`，生成 token、注册隐藏登录自启任务 `TVControl-API`，输出 `tvctl.cmd`。卸载用 `uninstall.ps1`。

## 自然语言到命令

| 用户说法 | 命令 |
| --- | --- |
| 换到中央一台 / 五台 / 13台 / 欧洲 | `tvctl.cmd channel 中央一台` |
| 看昨天的新闻联播 / 前天的今日说法 | `tvctl.cmd vod xwlb` / `tvctl.cmd vod jrsf` |
| 看 2026-12-30 的新闻联播 | `tvctl.cmd vod xwlb 2026-12-30` |
| 播放某网址或收藏名 | `tvctl.cmd play <url\|书签>` |
| 暂停 / 继续 / 停止 / 快进 10 秒 / 1.5 倍速 | `tvctl.cmd pause` / `resume` / `stop` / `seek +10` / `rate 1.5` |
| 音量开到 50 / 音量小一点 | `tvctl.cmd volume 50` / `volume -10` |
| 重新全屏 / 退出全屏 / 回直播首页 | `tvctl.cmd fullscreen` / `exit-fullscreen` / `home` |
| 最小化 WorkBuddy / 查看状态 | `tvctl.cmd minimize` / `status` |

央视频道支持 1–17、5+、欧洲/美洲，以及中文数字与频道别名；从任何电影站都能一键切回直播。

## 新增电影网站适配

1. `tvctl.cmd probe <具体播放页URL>` 探测全屏按钮（id / class / title / 坐标）。
2. `tvctl.cmd adapt <具体播放页URL>` 自动尝试候选按钮并把成功选择器写入 `sites.json`；或手动 `tvctl.cmd sites <host> <selector...>`。
3. 收藏常用网址：`tvctl.cmd bookmark add 名称 <url>`，之后 `tvctl.cmd play 名称`。
4. 若站点要求登录或会员，请在独立 Edge profile 中人工登录一次；不绕过登录、会员校验或版权保护。

`h5.jianpian.tv`（SPA，需具体影片播放页）与 `www.kkys25.com`（xgplayer，需 `/play/*.html`）已预置选择器。

## 给其他 AI agent 调用

- **HTTP**：默认 `127.0.0.1:8765`（`-OpenLAN` 时监听局域网），除 `/health` 外带 `X-TVCTL-Token: <token.txt 内容>`。路由：`/status`、`/tools`、`/channel`、`/play`、`/probe`、`/control`、`/exit-fullscreen`、`/home`、`/vod`、`/volume`、`/fullscreen`、`/minimize`、`/tv_sites`、`/tv_bookmark`。
- **MCP**：`POST /mcp`（Streamable HTTP JSON-RPC 2.0，同样带 token），工具 `tv_status`、`tv_channel`、`tv_play_url`、`tv_probe`、`tv_control`、`tv_exit_fullscreen`、`tv_home`、`tv_vod`、`tv_volume`、`tv_fullscreen`、`tv_minimize`、`tv_sites`、`tv_bookmark`。

## 注意事项

- 全屏与声音发生在现场电脑当前登录的桌面会话内，每台电视电脑各装一份。
- 仅播放本机有权访问的内容；token 不要暴露到公网，建议仅在本机或可信局域网使用。
- 网站改版导致全屏失效时，重新执行 `probe` / `adapt` 更新 `sites.json` 即可。
