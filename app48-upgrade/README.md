# Vela App 48 通知修复测试版

打开 Vela 时，如果本次 Telegram 登录生成了新的收件箱消息，首页会弹出这条消息。先前已有的未读消息留在收件箱。Vela 在前台时约每 10 秒补查收件箱，即使实时连接漏掉提醒，也能显示新消息。

消息横幅浮在页面上方，屏幕红边和提示音继续随新消息触发。刚打开小程序时可直接看到横幅。用户操作过页面后，小程序可播放后续消息的声音。系统的减少动态效果设置会关闭红边动画。

适用于 Vela Linux x86_64 测试 VPS，已检查从 App 47 升级。安装脚本先校验程序并备份程序与 SQLite 数据库。启动检查失败时自动回滚。

```sh
sha256sum --strict -c vela-app-upgrade-linux-amd64.sh.sha256
bash ./vela-app-upgrade-linux-amd64.sh
```

看到 `Vela dev+velapp48 已启动，原有监听已恢复。` 后，关闭再重新打开 Telegram 小程序。Vela 在同一分钟对重复的同类登录提醒去重。手动回滚可在同一台 VPS 运行 `vela`，选择「从备份回滚 Vela」。

GitHub Actions 当前在仓库禁用。隔离服务和浏览器模拟用于本次验证，iPhone Telegram 真机及测试 VPS 待验。[对应源码](vela-app48-corresponding-source.tar.gz) · [源码 SHA-256](vela-app48-corresponding-source.tar.gz.sha256)
