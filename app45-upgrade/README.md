# Vela App 45 测试升级

用户卡单行标题保持 52 CSS px，入站名、账号、在线状态和箭头垂直居中。首页、入站和内层统计、用户详情、用量历史、用户组、出站和现有连接统计统一下载在左、上传在右，蓝红箭头和数字对齐。用户详情沿用列表的实时推送，离线收起速率。打开出站页时约每 5 秒刷新累计量。

手机端用户「基本」页的「关联入站」选中行使用跟随主题的中性色底，左侧有对比色条，右侧有实心勾。未选项显示空心圆。点整行即可添加或移除，单条和多条入站都在原页操作，点「创建」或「保存」后提交。

用户卡在同一行显示国旗、入站名称和用户账号，名称和账号、入站列表的协议和端口都用中点分隔，两侧各留 2 CSS px。名称过长时用省略号显示，在线状态和箭头固定在右侧。入站列表和入站操作页都把国旗单列，协议和端口对齐到入站名下方。入站列表标题只显示入站名。累计用量和实时速率之间留出 12 CSS px。两列各自显示「实时」标签，离线收起整块实时区，仅显示累计用量。用户详情的「已用流量」「流量上限」「剩余」各占一行，并保留下载、上传同排。下方预览为 390 × 844 CSS px 的浏览器模拟，使用合成数据。

[深色用户卡](dark-client-online-card.png) · [浅色用户卡](light-client-online-card.png) · [离线用户卡](dark-client-offline-card.png) · [实时用户详情](light-client-detail-live.png) · [入站实时流量](light-inbound-stats.png) · [首页](dark-home-network.png) · [长名称](dark-long-name.png) · [入站列表](dark-inbound-port.png) · [深色入站操作页](dark-inbound-heading.png) · [浅色入站操作页](light-inbound-heading.png) · [详情流量预览](https://github.com/smgsp6/Vela/tree/af8ef29b25c12f1c7c01b43cb3113f2666543fe8/app45-preview) · [编辑用户关联入站](inbound-edit-dark.png)

适用于运行第 5 版新机包或 App 39 至 App 45 的 Linux x86_64 测试 VPS。升级脚本验证程序并备份旧程序和 SQLite 数据库。启动检查失败时自动回滚。

```sh
sha256sum --strict -c vela-app-upgrade-linux-amd64.sh.sha256
bash ./vela-app-upgrade-linux-amd64.sh
```

在测试 VPS 的 root SSH 终端执行。看到 `Vela dev+velapp45 已启动，原有监听已恢复。` 后关闭并重开 Telegram 小程序。手动回滚可在同一台 VPS 输入 `vela`，选择「从备份回滚 Vela」。

[对应源码](vela-app45-corresponding-source.tar.gz) · [源码 SHA-256](vela-app45-corresponding-source.tar.gz.sha256) · [前端 GitHub Actions](https://github.com/smgsp6/Vela/actions/runs/47218573961)
