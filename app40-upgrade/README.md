# Vela App 40 测试升级

适用于运行第 5 版新机包或 App 39 的 Linux x86_64 VPS。脚本使用现有 SQLite 数据库，备份旧程序和数据库，并在新版本未通过启动检查时自动回滚。

```sh
sha256sum --strict -c vela-app-upgrade-linux-amd64.sh.sha256
bash ./vela-app-upgrade-linux-amd64.sh
```

在 VPS 的 root SSH 终端运行。成功时显示 `Vela dev+velapp40 已启动，原有监听已恢复。`。需要回退时，在同一台 VPS 输入 `vela`，选择「从备份回滚 Vela」。

- 手机端用户「基本」页按账号、关联与主机规则、配额、有效期和备注分组。启用和首次使用计时为整行开关。
- 点「关联入站」进入选择页，点任一入站直接带回表单。新建、编辑和批量添加的最终提交仍使用各自的「创建」或「保存」。
- 没有可用主机规则时显示默认规则与原因。用户卡片的下载、上传保持同排，无限流量显示文字，有限流量显示实际进度。

[对应源码](vela-app40-corresponding-source.tar.gz) · [源码 SHA-256](vela-app40-corresponding-source.tar.gz.sha256) · [GitHub Actions](https://github.com/smgsp6/Vela/actions/runs/47189439057)
