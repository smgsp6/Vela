#!/usr/bin/env bash
set -euo pipefail
umask 077

[[ $EUID == 0 && $(uname -s) == Linux ]] ||
  { echo '请在 Linux VPS 的 root 终端运行。' >&2; exit 1; }
for cmd in curl sha256sum systemctl flock install; do
  command -v "$cmd" >/dev/null || { echo "系统缺少 $cmd。" >&2; exit 1; }
done
exec 9>/run/lock/vela-cloudflared.lock
flock -n 9 || { echo 'Tunnel 安装正在运行。' >&2; exit 1; }

version=2026.11.2
case "$(uname -m)" in
  x86_64) arch=amd64; digest=56f13335143ec0e22772963290683a84a04114a35ec64cbc794a4d39ff9bb8cf ;;
  aarch64|arm64) arch=arm64; digest=04a7b7f08bce85d56b26ffe1fdbfbb21a074495a363d16f0783c40e25b5c5281 ;;
  *) echo '当前 VPS 架构不受支持。' >&2; exit 1 ;;
esac

read -r -p 'Cloudflare 上新绑定的域名（只填域名）：' public_host </dev/tty
read -r -p 'Vela 现有证书对应的旧域名（只填域名）：' origin_host </dev/tty
domain_re='^[A-Za-z0-9][A-Za-z0-9.-]*\.[A-Za-z0-9]+$'
[[ $public_host =~ $domain_re && $origin_host =~ $domain_re ]] ||
  { echo '域名格式不正确。' >&2; exit 1; }

pid=$(systemctl show -p MainPID --value x-ui.service)
[[ $pid =~ ^[1-9][0-9]*$ && -r /proc/$pid/environ ]] ||
  { echo '请先启动 Vela。' >&2; exit 1; }
db_dir=/etc/x-ui
while IFS= read -r -d '' entry; do
  case "$entry" in XUI_DB_FOLDER=?*) db_dir=${entry#*=} ;; esac
done < "/proc/$pid/environ"
unset entry
path=$(XUI_DB_FOLDER="$db_dir" /usr/local/x-ui/x-ui setting -show true | sed -n 's/^webBasePath: //p')
[[ $path == /* && $path != *$'\n'* ]] ||
  { echo '未找到 Vela 原访问路径。' >&2; exit 1; }

if ! origin=$(curl --noproxy '*' --proto '=https' -fsS --max-time 8 \
  --resolve "$origin_host:24535:127.0.0.1" -H "Host: $public_host" \
  "https://$origin_host:24535$path") || [[ $origin != *'<title>Vela</title>'* ]]; then
  echo '本机校验失败。请核对旧证书域名，并确保 Vela 允许 Cloudflare 上的新域名。' >&2
  exit 1
fi

public_url="https://$public_host$path"
public_ready() {
  local body
  body=$(curl --proto '=https' -fsS --connect-timeout 4 --max-time 6 "$public_url" 2>/dev/null) &&
    [[ $body == *'<title>Vela</title>'* && $body == *'vendor-antd-'* ]]
}
unit=vela-cloudflared.service
unit_file="/etc/systemd/system/$unit"
config_dir=/etc/vela-cloudflared
bin=/usr/local/bin/vela-cloudflared
if systemctl is-active --quiet "$unit"; then
  public_ready || { echo 'Tunnel 服务在运行，请核对 Cloudflare 路由与源站证书名称。' >&2; exit 1; }
  printf '已验证小程序地址：%s\n' "$public_url"
  exit 0
fi
if [[ -e $unit_file || -e $config_dir || -e $bin ]] ||
   systemctl cat "$unit" >/dev/null 2>&1; then
  echo '发现已有 Vela Tunnel 配置，安装已停止。' >&2
  exit 1
fi

tmp=$(mktemp -d)
install_pending=false
cleanup() {
  local code=$?
  trap - EXIT
  set +e
  if [[ $install_pending == true ]]; then
    systemctl disable --now "$unit" >/dev/null 2>&1
    rm -f -- "$unit_file" "$bin" "$config_dir/token" "$config_dir/config.yml"
    rmdir -- "$config_dir" 2>/dev/null
    systemctl daemon-reload
  fi
  rm -rf -- "$tmp"
  exit "$code"
}
trap cleanup EXIT
trap 'exit 130' INT
trap 'exit 143' TERM
curl --proto '=https' --proto-redir '=https' --fail --silent --show-error --location \
  --max-time 120 -o "$tmp/cloudflared" \
  "https://github.com/cloudflare/cloudflared/releases/download/$version/cloudflared-linux-$arch"
printf '%s  %s\n' "$digest" "$tmp/cloudflared" | sha256sum --strict -c - >/dev/null

read -r -s -p '粘贴 Cloudflare Tunnel 的连接令牌，输入时不会显示：' token </dev/tty
printf '\n'
[[ $token =~ ^[A-Za-z0-9_+/=-]{40,2048}$ ]] ||
  { echo '请输入 Cloudflare 给出的连接令牌。' >&2; exit 1; }

mkdir -- "$config_dir"
install_pending=true
printf '%s\n' "$token" > "$config_dir/token"
unset token
printf 'no-autoupdate: true\n' > "$config_dir/config.yml"
install -m 755 -- "$tmp/cloudflared" "$bin"
cat > "$tmp/service" <<'UNIT'
[Unit]
Description=Cloudflare Tunnel for Vela
Wants=network-online.target
After=network-online.target

[Service]
DynamicUser=yes
LoadCredential=token:/etc/vela-cloudflared/token
ExecStart=/usr/local/bin/vela-cloudflared tunnel --config /etc/vela-cloudflared/config.yml --metrics 127.0.0.1:0 --no-autoupdate run --token-file %d/token
Restart=on-failure
RestartSec=5s
NoNewPrivileges=yes
PrivateTmp=yes
ProtectSystem=strict
ProtectHome=yes

[Install]
WantedBy=multi-user.target
UNIT
# An unprivileged connector must be able to read its non-secret config. The token
# remains root-only on disk and is provided to the service by systemd.
chmod 755 -- "$config_dir"
chmod 644 -- "$config_dir/config.yml"
install -m 644 -- "$tmp/service" "$unit_file"
systemctl daemon-reload
systemctl start "$unit"
for ((attempt=0; attempt<12; attempt++)); do
  if public_ready && systemctl is-active --quiet "$unit"; then
    systemctl enable "$unit"
    install_pending=false
    printf '已验证小程序地址：%s\n' "$public_url"
    exit 0
  fi
  sleep 3
done
echo '公网地址尚未通过验证，已回退本次 VPS 安装。请核对 Cloudflare 路由、DNS 和源站证书名称。' >&2
exit 1
