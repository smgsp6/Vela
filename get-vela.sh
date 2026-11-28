#!/usr/bin/env bash
set -euo pipefail

revision=${1:-}
if [[ ! "$revision" =~ ^[a-f0-9]{40}$ ]]; then
    echo '需要指定 Vela 发布的完整提交号。' >&2
    exit 1
fi
if [[ "$(uname -m)" != x86_64 || ! -d /run/systemd/system ]]; then
    echo '此测试包需要 amd64 Linux 和正在运行的 systemd。' >&2
    exit 1
fi
base="https://raw.githubusercontent.com/smgsp6/Vela/$revision"
scratch=$(mktemp -d)
trap 'rm -rf -- "$scratch"' EXIT
cd "$scratch"
umask 077
for file in SHA256SUMS vela-install.sh vela-linux-amd64-vps-test.tar.gz; do
    curl -fsSL --retry 3 --connect-timeout 15 --max-time 300 -o "$file" "$base/$file"
done
awk '$2=="vela-install.sh" || $2=="vela-linux-amd64-vps-test.tar.gz"' SHA256SUMS > runtime.sum
[[ $(wc -l < runtime.sum) -eq 2 ]]
sha256sum --strict -c runtime.sum
awk '$2=="vela-linux-amd64-vps-test.tar.gz"' runtime.sum > vela-linux-amd64-vps-test.tar.gz.sha256
if (( EUID == 0 )); then
    bash ./vela-install.sh --package ./vela-linux-amd64-vps-test.tar.gz
else
    sudo bash ./vela-install.sh --package ./vela-linux-amd64-vps-test.tar.gz
fi
