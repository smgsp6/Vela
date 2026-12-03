# Vela App 44 测试升级

手机端用户「基本」页的「关联入站」增加选中整行底色、左侧色条和右侧实心勾。未选项显示空心圆。点整行即可添加或移除，单条和多条入站都在原页操作，点「创建」或「保存」后提交。

适用于运行第 5 版新机包或 App 39 至 App 43 的 Linux x86_64 测试 VPS。升级脚本验证程序并备份旧程序和 SQLite 数据库。启动检查失败时自动回滚。

```sh
sha256sum --strict -c vela-app-upgrade-linux-amd64.sh.sha256
bash ./vela-app-upgrade-linux-amd64.sh
```

在测试 VPS 的 root SSH 终端执行。看到 `Vela dev+velapp44 已启动，原有监听已恢复。` 后关闭并重开 Telegram 小程序。手动回滚可在同一台 VPS 输入 `vela`，选择「从备份回滚 Vela」。

[对应源码](vela-app44-corresponding-source.tar.gz) · [源码 SHA-256](vela-app44-corresponding-source.tar.gz.sha256)
