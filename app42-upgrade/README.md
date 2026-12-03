# Vela App 42 测试升级

适用于运行第 5 版新机包或 App 39 至 App 41 的 Linux x86_64 VPS。脚本会备份程序和 SQLite 数据库，新服务未通过启动检查时会自动回滚。

```sh
sha256sum --strict -c vela-app-upgrade-linux-amd64.sh.sha256
bash ./vela-app-upgrade-linux-amd64.sh
```

在 VPS 的 root SSH 终端执行。成功时会显示 `Vela dev+velapp42 已启动，原有监听已恢复。`。随后关闭并重新打开 Telegram 小程序。手动回退可在同一台 VPS 输入 `vela`，选择「从备份回滚 Vela」。

## 订阅和节点

Cloudflare Tunnel 可把公开 HTTPS 域名转发到 Vela 订阅服务的本地监听端口。Vela「设置」→「订阅」中的订阅 URL 填 Cloudflare 的完整 HTTPS 域名和现有订阅路径，末尾保留 `/`。公网链接使用 HTTPS 默认端口，复制的订阅 URL 可以省略端口。JSON 和 Clash 如启用且没有单独填写公开 URL，会沿用同一个公开域名。保持 Tunnel 对应格式的路径可达。 [Cloudflare Tunnel 文档](https://developers.cloudflare.com/tunnel/concepts/routing/)

Trojan TCP/TLS 节点按入站的分享配置导出地址。通配监听、没有显式地址或可用节点地址时，使用托管证书的域名。端口仍取 Trojan 入站端口。默认节点名显示入站备注，保留国旗。

## 手机端

「基本」页内点一下入站即可关联。点击「创建」或「保存」提交。入站列表对齐国旗后的名称和协议，隐藏有备注入站的展示编号。用户卡在线时显示实时速率，离线时隐藏速度文字，卡片高度保持稳定。本机 Xray 速率约每秒更新，累计流量约每 5 秒记账。

[对应源码](vela-app42-corresponding-source.tar.gz) · [源码 SHA-256](vela-app42-corresponding-source.tar.gz.sha256) · [前端 GitHub Actions](https://github.com/smgsp6/Vela/actions/runs/47202976095)
