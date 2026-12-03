#!/usr/bin/env bash
set -euo pipefail

fail() { printf '%s\n' "$1" >&2; exit 1; }
command -v python3 >/dev/null || fail '系统缺少 Python 3，请先通过系统软件包管理器安装。'
bundle=$(CDPATH= cd -- "$(dirname -- "${BASH_SOURCE[0]}")" 2>/dev/null && pwd) ||
  fail '无法读取 Vela 安装包目录。'
[[ -r "$bundle/vela-maintain.py" ]] || fail 'Vela 安装包不完整，缺少维护菜单文件。'
if [[ $# == 1 && $1 == --maintenance ]]; then
  exec python3 "$bundle/vela-maintain.py"
fi
[[ -r "$bundle/vela-install.py" && -r "$bundle/x-ui" ]] ||
  fail 'Vela 安装包不完整，请完整解压后再运行。'
exec python3 "$bundle/vela-install.py" \
  --vela-binary "$bundle/x-ui" --vela-sha256 '@VELA_BINARY_SHA256@' "$@"
