# Vela VPS 预览版

适用于 amd64 Linux systemd VPS。安装包包含 Vela、[Xray v26.11.9](https://github.com/XTLS/Xray-core/releases/tag/v26.11.9) 和 [mtg-multi v1.16.1](https://github.com/MHSanaei/mtg-multi/releases/tag/v1.16.1)。

全新 VPS 使用 `get-vela.sh`，已有 Vela 预览版使用 `upgrade-vela.sh`。两个脚本都接受本发布的完整 Git 提交号。升级脚本校验安装版本与更新包，保存旧文件，若服务重启失败则恢复。用 `SHA256SUMS` 校验本次安装和升级文件。

本版源码为 `vela-forms-source.tar.gz`。Vela 基于 3x-ui，许可证见 LICENSE。

本版调整了 iPhone 表单和移动底栏。Telegram 登录每次重新验证启动签名，会话自登录起最多 8 小时。配置 Telegram 后禁用网页密码登录。请从 Telegram 退出小程序并重新打开。

本次手机界面预览包含新版入站、客户端和节点编辑器、「更多」底部弹层、分组和主机卡片，以及设置、出站、路由和 Xray 高级配置的分组导航与固定保存栏。
