#!/usr/bin/env bash
set -Eeuo pipefail
umask 077
export PATH=/usr/sbin:/usr/bin:/sbin:/bin

fail() { printf '%s\n' "$*" >&2; exit 1; }
node_only=false
korea=false
if [[ $# == 1 && $1 == --korea ]]; then
  node_only=true
  korea=true
elif [[ $# == 1 && $1 == --node-only ]]; then
  node_only=true
elif [[ $# != 0 ]]; then
  fail '用法为 bash 升级文件。韩国节点请加 --korea，标准安装纯节点请加 --node-only。'
fi
[[ $EUID == 0 && "$(uname -s):$(uname -m)" == Linux:x86_64 ]] ||
  fail '此包适用于已有 Vela 的 Linux x86_64，请从 root 终端运行。'
[[ "$(ps -p 1 -o comm=)" == systemd ]] || fail '当前系统没有以 systemd 作为 PID 1，已停止。'
for cmd in awk chown cmp cp flock gzip install mktemp mv readlink sha256sum sort ss stat systemctl tail timeout tr; do
  command -v "$cmd" >/dev/null || fail "缺少系统命令 $cmd，已停止。"
done

app=/usr/local/x-ui
unit=x-ui.service
gateway=
if [[ "$korea" == true ]]; then
  app=/usr/local/lib/vela-kr
  unit=vela-kr.service
  gateway=vela-kr-api.service
  [[ $(systemctl show -p User --value "$unit") == vela-kr ]] || fail '未识别到韩国 Vela 服务账号。'
fi
target="$app/x-ui"
services=("$unit")
if [[ -n "$gateway" ]]; then services+=("$gateway"); fi
package=${BASH_SOURCE[0]}
version='dev+velapp57'
expected='cfb715ccb5f5707cacb25e7b0323044d97f37a0fc7bc8c8ec0f625a8a8f077a7'

[[ -d "$app" && ! -L "$app" && -f "$target" && ! -L "$target" && -x "$target" ]] ||
  fail '未找到预期路径上的 Vela 安装。'
for path in "$app" "$target"; do
  mode=$(stat -c %a -- "$path")
  (( (8#$mode & 022) == 0 )) || fail 'Vela 程序或目录允许其他用户写入，已停止。'
done
exec 9>/run/lock/vela-app-upgrade.lock
flock -n 9 || fail '另一个 Vela 升级正在运行。'
[[ -r "$package" && -f "$package" ]] || fail '请先保存完整的升级脚本，再从文件运行。'

running_pid() {
  local pid
  pid=$(systemctl show -p MainPID --value "$unit") || return 1
  [[ "$pid" =~ ^[1-9][0-9]*$ ]] || return 1
  [[ "$(readlink -- "/proc/$pid/exe")" == "$target" ]] || return 1
  printf '%s\n' "$pid"
}
listeners() {
  ss -H -ltnp | awk -v pid="$1" '$0 ~ ("pid=" pid "[,)]") { print $4 }' | LC_ALL=C sort -u
}

gateway_listeners() {
  local pid
  systemctl is-active --quiet "$gateway" || return 1
  pid=$(systemctl show -p MainPID --value "$gateway") || return 1
  [[ "$pid" =~ ^[1-9][0-9]*$ ]] || return 1
  listeners "$pid"
}

contains_listeners() {
  local observed=$1 expected=$2 address
  while IFS= read -r address; do
    [[ $'\n'"$observed"$'\n' == *$'\n'"$address"$'\n'* ]] || return 1
  done <<< "$expected"
  return 0
}

gateway_ready() {
  local observed
  [[ -n "$gateway" ]] || return 0
  observed=$(gateway_listeners) && contains_listeners "$observed" "$old_gateway_listeners"
}

systemctl is-active --quiet "$unit" || fail '现有 Vela 服务未运行，已停止。'
if [[ -n "$gateway" ]]; then
  old_gateway_listeners=$(gateway_listeners) && [[ -n "$old_gateway_listeners" ]] ||
    fail '韩国私网网关未运行或没有可核对的 TCP 监听，已停止。'
fi
old_pid=$(running_pid) || fail '现有服务的运行程序与预期路径不符。'
old_listeners=$(listeners "$old_pid")
[[ -n "$old_listeners" ]] || fail '现有 Vela 服务没有可核对的 TCP 监听。'
installed=$(sha256sum -- "$target")
legacy_owner=false
if [[ "$(stat -c %u -- "$app")" != 0 || "$(stat -c %u -- "$target")" != 0 ]]; then
  [[ -z "$(systemctl show -p User --value "$unit")" || "$(systemctl show -p User --value "$unit")" == root ]] ||
    fail '现有安装使用独立服务用户，保留原归属，已停止。'
  [[ "$(systemctl show -p DynamicUser --value "$unit")" == no ]] ||
    fail '现有安装使用动态服务用户，已停止。'
  [[ "$(stat -c %u -- /usr/local)" == 0 ]] || fail '安装父目录的归属不符合预期。'
  parent_mode=$(stat -c %a -- /usr/local)
  (( (8#$parent_mode & 022) == 0 )) || fail '安装父目录允许其他用户写入，已停止。'
  case "${installed%% *}" in
    fed4069878cc66c4b25d7f952e09703ec323ee432d4fb0509286157463275e17|f593d9cac7f34d9c614f149f7ddc68f22e30a0d817d34340955fbfd3e56fce23|3bc8033bad3bcbf36d74f473ed864ef175d272cc8690e3a830986583d23ca1c7|26c2021e868f3be7e2c893f0a39582a5c958fe31fef11812cf8412275a33a54c|099b773d92b004bd8638421d5c1ae53583b31d9c4c5a99fe72f1dff06d59de27) ;;
    *) fail '现有程序归属不是 root，且校验值与已发布的旧版 Vela 不匹配，未修改文件。' ;;
  esac
  legacy_owner=true
else
  current=$(timeout 8 "$target" -v 2>/dev/null) || fail '无法核对现有 Vela 版本。'
  [[ "$current" =~ ^dev\+vela[[:alnum:].-]+$ ]] || fail '未识别为支持的 Vela 测试版，已停止。'
fi

if [[ "${installed%% *}" == "$expected" ]]; then
  echo '这一版 Vela 已在运行。'
  exit 0
fi

telegram_configured=false
telegram_token=false
telegram_admin=false
db_dir=/etc/x-ui
db_type=sqlite
while IFS= read -r -d '' setting; do
  case "$setting" in
    VELA_TELEGRAM_BOT_TOKEN=*)
      if [[ -n "${setting#*=}" ]]; then telegram_configured=true; fi
      if [[ "${setting#*=}" =~ ^[[:space:]]*[0-9]+:[A-Za-z0-9_-]+[[:space:]]*$ ]]; then telegram_token=true; fi ;;
    VELA_TELEGRAM_ADMIN_IDS=*)
      if [[ -n "${setting#*=}" ]]; then telegram_configured=true; fi
      if [[ "${setting#*=}" =~ ^[[:space:]]*[1-9][0-9]*([[:space:]]*,[[:space:]]*[1-9][0-9]*)*[[:space:]]*$ ]]; then telegram_admin=true; fi ;;
    XUI_DB_FOLDER=?*) db_dir=${setting#*=} ;;
    XUI_DB_TYPE=?*) db_type=${setting#*=} ;;
  esac
done < "/proc/$old_pid/environ"
unset setting
if [[ "$node_only" == true ]]; then
  [[ "$telegram_configured" == false ]] ||
    fail '这台 Vela 仍有 Telegram 配置，请使用管理机升级模式。'
else
  [[ "$telegram_token" == true && "$telegram_admin" == true ]] ||
    fail '现有服务的 Telegram 管理员登录配置不齐全，已停止，旧面板仍在运行。'
fi
db_type=$(printf '%s' "$db_type" | tr '[:upper:]' '[:lower:]' | tr -d '[:space:]')
[[ "$db_type" == sqlite ]] || fail '此升级包适用于本机 SQLite，当前数据库类型需要独立升级方案。'
if [[ "$korea" == true ]]; then
  [[ "$db_dir" == /var/lib/vela-kr && ! -L "$db_dir" ]] || fail '未识别到韩国 Vela 数据目录。'
fi
[[ "$db_dir" == /* && -d "$db_dir" && -f "$db_dir/x-ui.db" && ! -L "$db_dir/x-ui.db" ]] ||
  fail '无法定位可备份的 SQLite 数据库。'

files=(x-ui.db x-ui.db-wal x-ui.db-shm x-ui.db-journal)
check_db_paths() {
  local name
  for name in "${files[@]}"; do
    [[ ! -L "$db_dir/$name" && ( ! -e "$db_dir/$name" || -f "$db_dir/$name" ) ]] || return 1
  done
  return 0
}
check_db_paths || fail '数据库文件类型不符合预期，已停止。'

if [[ "$legacy_owner" == true ]]; then
  # The running unit and known binary have been verified before changing ownership.
  chown --no-dereference root -- "$app"
  [[ -d "$app" && ! -L "$app" && "$(stat -c %u -- "$app")" == 0 ]] ||
    fail '安装目录归属修正失败。'
  [[ -f "$target" && ! -L "$target" ]] || fail '主程序路径发生变化，已停止。'
  chown --no-dereference root -- "$target"
  [[ "$(sha256sum -- "$target")" == "$installed" && "$(running_pid)" == "$old_pid" ]] ||
    fail '主程序在核对过程中出现变化，已停止。'
  echo '已兼容旧版安装归属。'
fi

staged=$(mktemp "$app/.vela-app-upgrade.XXXXXX")
backup=
restart_needed=false
switched=false
helper_dir=
helper_unit_dir=/etc/systemd/system
installed_helpers=()
enabled_helpers=()
started_helpers=()

prepare_helpers() {
  [[ "$node_only" == false ]] || return 0
  [[ "$(systemctl show -p User --value "$unit")" == vela ]] || return 0
  helper_dir=$(mktemp -d "$app/.vela-helper-units.XXXXXX")
  if [[ -x /usr/bin/timedatectl ]]; then
    "$staged" vela-clock-socket-unit > "$helper_dir/vela-system-clock.socket"
    "$staged" vela-clock-service-unit > "$helper_dir/vela-system-clock@.service"
  fi
  if [[ -x /usr/bin/journalctl ]] && getent group systemd-journal >/dev/null; then
    "$staged" vela-ssh-notice-socket-unit > "$helper_dir/vela-ssh-notices.socket"
    "$staged" vela-ssh-notice-service-unit > "$helper_dir/vela-ssh-notices@.service"
  fi
  local file target_unit
  for file in "$helper_dir"/vela-*; do
    [[ -f "$file" ]] || continue
    target_unit="$helper_unit_dir/${file##*/}"
    if [[ -e "$target_unit" || -L "$target_unit" ]]; then
      [[ -f "$target_unit" && ! -L "$target_unit" && "$(stat -c %u -- "$target_unit")" == 0 ]] &&
        cmp -s -- "$file" "$target_unit" || fail "发现不同的 ${file##*/}，已保留原服务配置。"
    fi
  done
}

start_helpers() {
  [[ -n "$helper_dir" ]] || return 0
  local file target_unit socket_name
  for file in "$helper_dir"/vela-*; do
    [[ -f "$file" ]] || continue
    target_unit="$helper_unit_dir/${file##*/}"
    if [[ ! -e "$target_unit" ]]; then
      installed_helpers+=("$target_unit")
      install -m 644 -- "$file" "$target_unit"
    fi
  done
  if (( ${#installed_helpers[@]} )); then systemctl daemon-reload; fi
  for file in "$helper_dir"/*.socket; do
    [[ -f "$file" ]] || continue
    socket_name=${file##*/}
    if ! systemctl is-enabled --quiet "$socket_name"; then
      enabled_helpers+=("$socket_name")
      systemctl enable "$socket_name"
    fi
    if ! systemctl is-active --quiet "$socket_name"; then
      started_helpers+=("$socket_name")
      systemctl start "$socket_name"
    fi
    systemctl is-active --quiet "$socket_name"
  done
}

restore_helpers() {
  local name
  for name in "${started_helpers[@]}"; do systemctl stop "$name"; done
  for name in "${enabled_helpers[@]}"; do systemctl disable "$name"; done
  if (( ${#installed_helpers[@]} )); then
    rm -f -- "${installed_helpers[@]}"
    systemctl daemon-reload
  fi
}

health_check() {
  local attempt pid first_pid= listening
  for ((attempt=0; attempt<30; attempt++)); do
    if systemctl is-active --quiet "$unit" && pid=$(running_pid) && listening=$(listeners "$pid") &&
      contains_listeners "$listening" "$old_listeners" && gateway_ready; then
      if [[ "$first_pid" == "$pid" ]]; then return 0; fi
      first_pid=$pid
    else
      first_pid=
    fi
    sleep 1
  done
  return 1
}

restore_files() {
  local name temp
  check_db_paths || return 1
  for name in "${files[@]}"; do
    if [[ -f "$backup/$name" ]]; then
      temp=$(mktemp "$db_dir/.vela-db-restore.XXXXXX") || return 1
      if ! cp -aT -- "$backup/$name" "$temp" || ! mv -fT -- "$temp" "$db_dir/$name"; then
        rm -f -- "$temp"
        return 1
      fi
    else
      rm -f -- "$db_dir/$name" || return 1
    fi
  done
  cp -aT -- "$backup/x-ui" "$staged" && mv -fT -- "$staged" "$target"
}

finish() {
  local status=$?
  trap - EXIT
  trap '' INT TERM
  set +e
  if [[ "$restart_needed" == true ]]; then
    if [[ "$switched" == true ]]; then
      if ! systemctl stop "${services[@]}" || ! restore_files; then
        echo "自动回滚未完成，旧程序和数据库快照位于 $backup" >&2
        rm -f -- "$staged"
        exit 1
      fi
    fi
    restore_helpers
    if systemctl start "${services[@]}" && health_check; then
      echo "升级未完成，旧版 Vela 已恢复运行。备份位于 $backup" >&2
    else
      echo "旧服务未通过启动检查，备份位于 $backup" >&2
    fi
    status=1
  fi
  if [[ -n "$helper_dir" ]]; then rm -rf -- "$helper_dir"; fi
  rm -f -- "$staged"
  exit "$status"
}
trap finish EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

echo '正在解包并验证程序，现有服务继续运行。'
line=$(awk '/^__VELA_GZIP_PAYLOAD__$/{print NR+1;exit}' "$package")
[[ "$line" =~ ^[1-9][0-9]*$ ]] || fail '升级脚本不完整。'
tail -n "+$line" -- "$package" | gzip -dc > "$staged"
printf '%s  %s\n' "$expected" "$staged" | sha256sum --strict -c - >/dev/null ||
  fail '升级程序校验失败。'
chmod 755 -- "$staged"
[[ "$(timeout 8 "$staged" -v 2>/dev/null)" == "$version" ]] || fail '升级程序的版本检查失败。'
prepare_helpers

backup=$(mktemp -d "$app/vela-backup-app.XXXXXX")
cp -a -- "$target" "$backup/x-ui"
restart_needed=true
echo '正在短暂停止服务并备份 SQLite。'
systemctl stop "${services[@]}"
check_db_paths && [[ -f "$db_dir/x-ui.db" ]] || fail '停机后未找到可备份的数据库。'
for name in "${files[@]}"; do
  if [[ -f "$db_dir/$name" ]]; then
    cp -a -- "$db_dir/$name" "$backup/$name"
    cmp -s -- "$db_dir/$name" "$backup/$name" || fail '数据库备份校验失败。'
  fi
done
switched=true
mv -fT -- "$staged" "$target"
start_helpers
systemctl start "${services[@]}"
health_check || fail '新服务未在原有监听地址稳定启动，正在回滚。'
restart_needed=false
printf 'Vela %s 已启动，原有监听已恢复。\n旧程序和数据库备份位于 %s\n' "$version" "$backup"
exit 0
