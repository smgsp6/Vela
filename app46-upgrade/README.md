# Vela App 46 测试升级

HY2 在「QUIC 参数」里选择 Force Brutal 后，Brutal Up 和 Brutal Down 可以直接填数字。界面显示 Mbps，保存时自动附上单位。Force Brutal 的发送速率必填。Vela 在写入之前检查速率，接受的配置才会交给 Xray。

在没有优先使用的显式地址时，采用 Vela 托管证书的 HY2、MASQUE、TUIC 和直连 TLS/TCP 入站会优先使用证书域名。HTTPS 订阅仍可走 Cloudflare，返回的节点保留自己的端口和 TLS 名称。现有的自定义分享地址、节点地址和显式监听地址继续按各自优先级处理。

App 46 带有收件箱顶部新消息提示和下拉刷新。点通知提示会打开对应消息。

适用于 Vela Linux x86_64 测试 VPS。升级前备份现有程序和 SQLite 数据库。启动检查失败时自动回滚。

```sh
sha256sum --strict -c vela-app-upgrade-linux-amd64.sh.sha256
bash ./vela-app-upgrade-linux-amd64.sh
```

看到 `Vela dev+velapp46 已启动，原有监听已恢复。` 后关闭并重开 Telegram 小程序。手动回滚可在同一台 VPS 运行 `vela`，选择「从备份回滚 Vela」。

深浅截图使用 iPhone 14 尺寸的浏览器模拟和合成数据。测试 VPS 上的升级和 iPhone 真机连接由主人验收。GitHub Actions 当前在仓库禁用。

[深色 QUIC 参数](dark-transport-quic-params.png) · [浅色 QUIC 参数](light-transport-quic-params.png) · [对应源码](vela-app46-corresponding-source.tar.gz) · [源码 SHA-256](vela-app46-corresponding-source.tar.gz.sha256)
