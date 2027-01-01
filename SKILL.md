---
name: tv-control
description: 在任意 Windows 电脑上用自然语言命令操控本机浏览器播放电视直播、节目点播与在线电影，支持央视换台、原生全屏、回看、音量与自定义电影网站适配。触发词：换台、看电视、播放电影、新闻联播、今日说法、音量、全屏、CCTV、中央一台、jianpian、kkys25。
---

# TVControl · 现场电脑电视操控

让任意 AI agent 通过统一命令控制「它所在的那台电脑」播放电视直播、节目点播与在线电影。不绑定特定电脑、Windows 账号或 AI agent：换一台电脑，把本目录复制过去运行一次安装脚本即可。

## 工作原理

- 通过 Edge 独立用户目录 + `--remote-debugging-port=9222` 连接本机浏览器；使用 CDP `Page.bringToFront` 与真实鼠标点击触发播放器**原生全屏**（不是 F11 网页全屏）。
- 常驻一个轻量本地服务（HTTP API + MCP），把「换台、播放任意网址、回看、音量、全屏、站点探测」暴露给任何支持 HTTP 或 MCP 的 AI agent。
- 所有路径相对本目录，运行时优先使用自带 `runtime\node.exe`，没有则自动下载 Node 22，无需手工配置环境变量。

## 首次安装（每台电脑、每个 Windows 账号一次）

在 PowerShell 中进入本目录后执行：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\install.ps1 -StartNow
```

如需从手机或其他局域网设备调用，增加 `-OpenLAN`：

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\install.ps1 -OpenLAN -StartNow
```

安装脚本会把程序复制到 `%LOCALAPPDATA%\TVControl`，生成 token（`%LOCALAPPDATA%\TVControl\token.txt`）、创建隐藏登录自启任务 `TVControl-API`，并输出命令行入口 `tvctl.cmd`。卸载运行 `uninstall.ps1`。

## 自然语言到命令的对应关系

| 用户说法 | 执行命令 |
| --- | --- |
| 换到中央一台 / 五台 / 13台 / 欧洲 | `tvctl.cmd channel 中央一台` |
| 看昨天的新闻联播 | `tvctl.cmd vod xwlb` |
| 看 2026-12-30 的新闻联播 | `tvctl.cmd vod xwlb 2026-12-30` |
| 看前天的今日说法 | `tvctl.cmd vod jrsf` |
| 播放 https://h5.jianpian.tv/... | `tvctl.cmd play <url>` |
| 音量开到 50 / 音量小一点 | `tvctl.cmd volume 50` / `tvctl.cmd volume -10` |
| 重新全屏 / 最小化 WorkBuddy | `tvctl.cmd fullscreen` / `tvctl.cmd minimize` |
| 查看当前播放状态 | `tvctl.cmd status` |

央视频道支持 1–17、5+、欧洲/美洲，以及中文数字（「五台」「十三台」）与频道别名（综合、财经、体育、新闻、纪录、少儿、音乐、欧洲、美洲等）。

## 新增电影网站适配

各站播放器按钮不同，首次接入一个网站时：

1. `tvctl.cmd probe <url>` 探测页面上的全屏按钮（输出 id / class / title / 坐标）。
2. 把命中的选择器写入 `sites.json` 对应域名下，或调用：
   `tvctl.cmd sites <host> <selector1> <selector2>`（等价于 `POST /tv_sites`）。
3. 之后 `tvctl.cmd play <url>` 就会按该站选择器点击原生全屏；未知站点会走通用选择器库与 `<video>.requestFullscreen()`。
4. 若该站必须登录或开通会员，请在独立 Edge profile（EdgeProfile）中人工登录一次，后续自动化复用登录态；不绕过登录、会员校验或版权保护。

## 给其他 AI agent 调用

- **HTTP**：服务监听 `127.0.0.1:8765`（`-OpenLAN` 时监听局域网），除 `/health` 外需请求头 `X-TVCTL-Token: <token.txt 内容>`。
  - `GET /status`、`POST /channel {"channel":"中央一台"}`、`POST /play {"url":"..."}`、`POST /probe {"url":"..."}`、`POST /vod {"program":"xwlb","date":"YYYY-MM-DD"}`、`POST /volume {"level":50}`、`POST /fullscreen`、`POST /minimize`、`POST /tv_sites {"host":"...","selectors":[...]}`
- **MCP**：`POST /mcp`（Streamable HTTP JSON-RPC 2.0，同样带 `X-TVCTL-Token`），工具名 `tv_status`、`tv_channel`、`tv_play_url`、`tv_probe`、`tv_vod`、`tv_volume`、`tv_fullscreen`、`tv_minimize`、`tv_sites`。

## 注意事项

- 全屏与声音发生在现场电脑当前登录的桌面会话内，因此每台当电视用的电脑各装一份，而不是一台服务器远程控制别的电脑屏幕。
- 仅播放本机有权访问的内容；token 不要泄露到公网，建议仅在本机或可信局域网使用。
- 网站改版导致全屏失效时，重新执行 `probe` 更新 `sites.json` 即可。
