# Vela 手机测试版 · 2026-11-30

管理端仅支持 Telegram 小程序登录。面板和订阅服务使用本机回环监听。首页配置和常用弹窗适配 Telegram 安全区，并统一下载、上传和节点状态颜色。节点证书用 DNS-01 验证。

升级包适用于已配置 Telegram 管理员和同机 HTTPS Tunnel 的 Vela 测试版，目标系统为 Linux x86_64、systemd 和本机 SQLite。包内脚本会检查现有二进制、Telegram 配置和包校验值。升级时备份旧程序及数据库，启动失败时恢复旧程序。

`vela-source.tar.gz` 提供对应 Vela 源码，许可证见 `LICENSE`。
