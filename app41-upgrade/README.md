# Vela App 41 测试升级

适用于运行第 5 版新机包、App 39 或 App 40 的 Linux x86_64 VPS。脚本备份程序和 SQLite 数据库，并在新服务未通过启动检查时自动回滚。

```sh
sha256sum --strict -c vela-app-upgrade-linux-amd64.sh.sha256
bash ./vela-app-upgrade-linux-amd64.sh
```

在对应 VPS 的 root SSH 终端运行。成功时显示 `Vela dev+velapp41 已启动，原有监听已恢复。`。如需回退，在同一台 VPS 输入 `vela`，选择「从备份回滚 Vela」。

在新建或编辑用户的「基本」页，点开「关联入站」，再点一下入站名称。选择直接写入当前表单并返回「基本」。点「创建」或「保存」后，关联写入数据库。

隔离的 WebKit 模拟使用真实 Vela、SQLite 和 Xray 验证了点选、提交和加载。测试禁用了浏览器历史回退。测试包已验证备份、自动回滚和重复执行。VPS 和 iPhone Telegram 待验。

[对应源码](vela-app41-corresponding-source.tar.gz) · [源码 SHA-256](vela-app41-corresponding-source.tar.gz.sha256) · [GitHub Actions](https://github.com/smgsp6/Vela/actions/runs/47192703035)
