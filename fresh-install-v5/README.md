# Vela Cloudflare 新机安装测试 5

适用于使用 systemd 的 Linux x86_64 新 VPS。在 VPS 的 root SSH 终端粘贴下方对应的一行命令。

## 新 VPS 一键安装

本版包含重做的手机端搜索、管理入口图标和新版面板安全提示。默认本机端口 2053 无需开放入站。

按中文向导填写空闲的小程序子域名、Cloudflare API 令牌、Telegram 机器人令牌和管理员数字 ID。安装器会创建 Tunnel 和 DNS，并在公网 HTTPS 返回 Vela 页面后设置 Telegram 菜单。

```bash
bash -c 'set -eu; umask 077; url="$1"; sha="$2"; shift 2; tmp_dir=$(mktemp -d "${VELA_INSTALL_TMPDIR:-/var/tmp}/vela-install.XXXXXXXX"); cleanup() { rm -rf -- "$tmp_dir"; }; trap cleanup EXIT; trap "exit 130" INT; trap "exit 143" TERM; cd -P "$tmp_dir"; tmp_dir="$PWD"; curl -q -fsSL --proto "=https" --proto-redir "=https" --connect-timeout 15 --max-time 180 --max-filesize 67108864 --retry 2 "$url" -o vela.tar.gz || { echo "安装包下载失败，安装已停止。" >&2; exit 1; }; printf "%s  vela.tar.gz\n" "$sha" | sha256sum -c --status || { echo "安装包校验失败，安装已停止。" >&2; exit 1; }; tar --no-same-owner --no-same-permissions -xzf vela.tar.gz; bash ./vela-fresh-install/install.sh "$@"' vela-install https://raw.githubusercontent.com/smgsp6/Vela/refs/heads/test/vela-fresh-install-download-v1/fresh-install-v5/vela-fresh-install-linux-amd64.tar.gz 89222c1030c23bd7023ab4a127404436a01298797efc182891f518de37bf241c --access tunnel
```

当 VPS 的本机 DNS 暂时不能解析目标域名时，安装器会用 Cloudflare 公共 DNS 查询此域名，并按原域名验证 TLS 证书和 Vela 页面。

## 已安装到最后一步的 VPS

用下方一行读取已配置的本机记录，完成 HTTPS 校验与 Telegram 菜单设置。本机已有的 Tunnel、DNS 和 Vela 安装可继续使用。

```bash
bash -c 'set -eu; umask 077; url="$1"; sha="$2"; shift 2; d=$(mktemp -d "${VELA_INSTALL_TMPDIR:-/var/tmp}/vela-finish.XXXXXXXX"); cleanup() { rm -rf -- "$d"; }; trap cleanup EXIT; cd -P "$d"; d="$PWD"; curl -q -fsSL --proto "=https" --proto-redir "=https" --max-time 30 --max-filesize 262144 "$url" -o vela-install.py; printf "%s  vela-install.py\n" "$sha" | sha256sum -c --status || { echo "续办脚本校验失败。" >&2; exit 1; }; python3 ./vela-install.py --finish-tunnel "$@"' vela-finish https://raw.githubusercontent.com/smgsp6/Vela/refs/heads/test/vela-fresh-install-download-v1/fresh-install-v5/vela-install.py 72ee485254ffbe325ba71938c3966f4dc571b82f1b442f83f7deeecf6326d934
```

## 清理旧测试 VPS 的 Cloudflare 入口

这条命令在旧 Cloudflare 测试 VPS 的 root SSH 终端运行。它读取本机安装记录，核对 CNAME 和 Tunnel，只处理这一个测试入口。使用原来的 Cloudflare API 令牌，终端会隐藏输入。核对打印的域名后输入该域名确认。脚本停止本机的 Vela Tunnel 服务，然后清理对应的 CNAME 和 Tunnel。

```bash
bash -c 'set -eu; umask 077; url="$1"; sha="$2"; shift 2; d=$(mktemp -d "${VELA_INSTALL_TMPDIR:-/var/tmp}/vela-clean.XXXXXXXX"); cleanup() { rm -rf -- "$d"; }; trap cleanup EXIT; cd -P "$d"; d="$PWD"; curl -q -fsSL --proto "=https" --proto-redir "=https" --max-time 30 --max-filesize 262144 "$url" -o vela-install.py; printf "%s  vela-install.py\n" "$sha" | sha256sum -c --status || { echo "清理脚本校验失败。" >&2; exit 1; }; python3 ./vela-install.py --clean-test-tunnel "$@"' vela-clean https://raw.githubusercontent.com/smgsp6/Vela/refs/heads/test/vela-fresh-install-download-v1/fresh-install-v5/vela-install.py 72ee485254ffbe325ba71938c3966f4dc571b82f1b442f83f7deeecf6326d934
```

看到两项都清理完，就可以在新 VPS 用原来的测试子域名安装。换用空闲的新测试子域名时，可直接使用新机命令。

[安装包](vela-fresh-install-linux-amd64.tar.gz) · [安装包校验值](vela-fresh-install-linux-amd64.tar.gz.sha256) · [完整对应源码](vela-fresh-install-corresponding-source.tar.gz) · [源码校验值](vela-fresh-install-corresponding-source.tar.gz.sha256) · [续办脚本校验值](vela-install.py.sha256)

[官方 Xray 发行包与源码](https://github.com/XTLS/Xray-core/releases/tag/v26.11.9) · [自动化验证](https://github.com/smgsp6/Vela/actions/runs/47171247157)
