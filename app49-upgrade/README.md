# Vela App 49 测试版

- 「管理 → VPS 总流量」每秒累计公网网卡的上传和下载用量，并核对限额。达到上限时暂停 Vela 入站。可以设置每月按北京时间重置并恢复。
- 修复深色模式下流量上限和每月日期输入框的数字配色。
- Telegram 收件箱增加通知、删除和运行日报。机器人继续发送提醒和日报，备份可以从面板下载到自己的设备，也可以留在本机。
- 运行菜单采用统一弹窗样式。此测试版通过 Vela 固定校验包升级，内核和规则更新由 Vela 固定包管理。

适用于已有 Vela 的 Linux x86_64 测试 VPS，使用 systemd 和本机 SQLite。升级会短暂重启 Vela。程序先备份程序与数据库，启动检查失败时自动回滚。已在隔离环境验证从 App 48 升级、校验失败拦截、启动失败回滚和重复升级。iPhone 14 深浅浏览器模拟通过。测试 VPS 和 iPhone Telegram 真机待验。

下载脚本和校验文件到同一目录，在 root 终端运行。

```sh
sha256sum --strict -c vela-app-upgrade-linux-amd64.sh.sha256 && bash ./vela-app-upgrade-linux-amd64.sh
```

看到 `Vela dev+velapp49 已启动，原有监听已恢复。` 后，关闭再打开 Telegram 小程序。手动回滚可在测试 VPS 运行 `vela`，选择「从备份回滚 Vela」。

[对应源码](vela-app49-corresponding-source.tar.gz) · [源码 SHA-256](vela-app49-corresponding-source.tar.gz.sha256)
