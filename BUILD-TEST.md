# 构建 Vela App 59 测试版

使用 Node.js 26.10.0、随附的 npm 11.19.1、Go 1.27.4 和 Linux amd64 C 工具链。前端和 Go 依赖分别由 `frontend/package-lock.json`、`go.mod` 和 `go.sum` 固定。

```sh
cd frontend
npm ci --ignore-scripts --no-audit --no-fund
npm run typecheck
npm run build
cd ..
CGO_ENABLED=1 GOOS=linux GOARCH=amd64 go build -mod=readonly -trimpath -buildvcs=false \
  -ldflags '-s -w -X github.com/mhsanaei/3x-ui/v3/internal/config.buildCommit=velapp59 -linkmode external -extldflags -static' \
  -o x-ui .
./x-ui -v
python3 -B tests/installer/vela_install_test.py
go test -mod=readonly ./internal/web/notifications ./internal/web/service/tgbot ./internal/web/controller ./internal/web/mcp
go test -mod=readonly ./internal/web/service -run '^TestVelaQuota'
```

版本应显示 `dev+velapp59`。重新打包时，将编译所得 `x-ui` 的 SHA-256 写入 `scripts/vela-app59-upgrade-wrapper.sh` 的 `expected`。把脚本头部（含单独成行的 `__VELA_GZIP_PAYLOAD__` 标记）和 `gzip -n -9 -c x-ui` 的输出依次写入升级包，再生成整个包的 SHA-256。

升级程序在已有 Linux x86_64 Vela 测试安装上运行，核对运行程序、Telegram 登录配置和 SQLite 数据目录。它在替换程序前备份程序和数据库，并在服务启动校验失败时自动回滚。
