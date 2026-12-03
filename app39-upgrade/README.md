# Vela App 39 升级

用于已经安装 Vela 的 Linux x86_64 VPS。测试覆盖第 5 版新机包和 App 37，数据库为本机 SQLite。升级会短暂停止 Vela，备份原程序及数据库。新程序无法恢复原监听地址时会运行自动回滚。

```sh
sha256sum --strict -c vela-app-upgrade-linux-amd64.sh.sha256
bash ./vela-app-upgrade-linux-amd64.sh
```

在 VPS 的 root 终端执行。成功时显示 `Vela dev+velapp39 已启动，原有监听已恢复。` 且列出备份目录。需要手动回到旧版时，在同一台 VPS 输入 `vela`，选择「回滚」。

- 「数字证书」里的「查看证书路径」显示托管证书的完整文件路径。「选择托管证书」带入所选证书及 SNI。
- 「关联入站」可以直接点选项或勾选框。搜索时第一条结果在键盘与底栏上方可点，焦点和选中标记使用当前主题的文字色。
- 小程序实时连接断开时，用户页继续读取在线状态。在线状态来自 Xray 上报的连接与流量。
- 「IP 限制」在字段下方显示 Fail2ban 的可用状态。
- 「总流量 (GB)」输入会去掉多余的前导零。手机端短操作提示移到底部。

[对应源码](vela-app39-corresponding-source.tar.gz) · [源码 SHA-256](vela-app39-corresponding-source.tar.gz.sha256) · [GitHub Actions](https://github.com/smgsp6/Vela/actions/runs/47184879369)
