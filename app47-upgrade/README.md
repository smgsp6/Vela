# Vela App 47 测试升级

收件箱有新消息时，通知从 Vela 标题下方浮出，页面滚动位置保持稳定。屏幕四周的红边跟着新提示音闪两下。通知提示音是独立的两声短音，先高后低。普通操作小程序后可播放提示音，系统的减少动态效果设置会关闭红边动画。

适用于 Vela Linux x86_64 测试 VPS，已检查从 App 46 升级。安装脚本先校验文件并备份程序和 SQLite 数据库。启动检查失败会自动回滚。

```sh
sha256sum --strict -c vela-app-upgrade-linux-amd64.sh.sha256
bash ./vela-app-upgrade-linux-amd64.sh
```

看到 `Vela dev+velapp47 已启动，原有监听已恢复。` 后关闭并重开 Telegram 小程序。手动回滚可在同一台 VPS 运行 `vela`，选择「从备份回滚 Vela」。

截图使用 iPhone 14 尺寸浏览器模拟和合成数据。GitHub Actions 当前在仓库禁用。测试 VPS 和 iPhone Telegram 真机待验收。

[提示音试听](vela-notification-chime.wav) · [深色红边](dark-notification-flash.png) · [浅色红边](light-notification-flash.png) · [对应源码](vela-app47-corresponding-source.tar.gz) · [源码 SHA-256](vela-app47-corresponding-source.tar.gz.sha256)
