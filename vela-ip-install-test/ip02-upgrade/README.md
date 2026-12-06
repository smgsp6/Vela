源码 975904764d770ed0d9099327b42f586eb1180708
程序版本 dev+velaip02

仅供已安装 dev+velaip01 的 Linux x86_64 公网 IP 反代测试 VPS。

隔离环境验证了前端构建、安装器、证书接口权限和敏感信息扫描。
Xray 换证后继续通过原 Trojan 连接传输，新连接使用新证书。
TUIC 通过 QUIC 握手验证新证书和原连接状态。
Caddy 通过两个合成主机名验证 HTTP-01 转发。
升级模拟验证了重复执行、旧版本恢复和 SQLite 回滚。

GitHub Actions 在该仓库禁用。公网 CA 复验和 iPhone Shadowrocket 待测。
