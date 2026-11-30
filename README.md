# Vela 手机修复测试版 · 2026-11-30

`dev+velaui01` 修复手机页面滚动、入站编辑器分区布局、单行输入控件尺寸和首页「整体速度」的下载蓝／上传紫配色。

`vela-upgrade-amd64.tar.gz` 适用于从 `dev+vela1130` 升级的 Linux x86_64、systemd、SQLite 安装。升级前后检查现有 HTTPS 地址和临时 `24535` 转发，启动或校验失败时恢复旧程序。浏览器里的 Telegram 验收需要使用原域名和原路径。

## Cloudflare Tunnel

1. 在 Cloudflare 创建远程管理的 Tunnel。在「发布的应用程序路由」添加新子域名，服务类型为 HTTPS，地址为 `127.0.0.1:24535`，路径留空。
2. 在路由的 TLS 设置中，把 Origin Server Name 填为面板现有证书上的旧域名，保留 TLS 校验，HTTP Host Header 留空。设过面板访问域名时，请让面板接受 Cloudflare 路由的域名。Cloudflare 侧需已有可使用的域名和有效边缘证书。
3. 在 VPS 的 root 终端运行经 SHA-256 校验的 `vela-tunnel.sh`，按提示输入新域名、旧证书域名和 Cloudflare Tunnel 连接令牌。使用 GitHub 上的 Cloudflare 官方固定版本 cloudflared，并校验发布页公布的 SHA-256。令牌由 systemd 私下传给服务。
4. 使用脚本输出的 HTTPS 完整地址更新 Telegram 菜单。确认小程序能打开，再停临时转发并关闭为验收开放的入站端口。Tunnel 自身使用出站连接。

`vela-source.tar.gz` 提供此版本的 Vela 源码。Vela 的许可证在 `LICENSE`。cloudflared 版权与许可证见 Cloudflare 官方仓库。

## 全新 VPS 安装

`vela-fresh-amd64-bundle.tar.gz` 用于全新 Linux x86_64、systemd VPS。解包后运行 `fresh-setup.sh`。自动 Cloudflare 接入可选，使用安装者自己的 Cloudflare Token 创建 Tunnel 和 DNS，无需从后台手动创建 Tunnel。可独立运行 `vela-cloudflare.py` 为已安装的 Vela 获得 HTTPS 入口。过程说明见包内 `README.zh-CN.md`。
