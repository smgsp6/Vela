# Vela App 43 测试升级

修复手机端用户「基本」页的关联入站。新建用户时从空选择开始。单入站和多入站均在原位逐条点选，再点同一条会移除。编辑旧用户会显示原已保存的关联。创建时至少需要一条入站，缺少时消息显示在关联入站下方。提交只保存最后选中的入站。

适用于运行第 5 版新机包或 App 39 至 App 42 的 Linux x86_64 VPS。脚本验证程序、备份旧程序和 SQLite 数据库。启动检查失败时自动回滚。

```sh
sha256sum --strict -c vela-app-upgrade-linux-amd64.sh.sha256
bash ./vela-app-upgrade-linux-amd64.sh
```

在测试 VPS 的 root SSH 终端执行。看到 `Vela dev+velapp43 已启动，原有监听已恢复。` 后关闭并重开 Telegram 小程序。手动回滚可在同一台 VPS 输入 `vela`，选择「从备份回滚 Vela」。

[对应源码](vela-app43-corresponding-source.tar.gz) · [源码 SHA-256](vela-app43-corresponding-source.tar.gz.sha256)
