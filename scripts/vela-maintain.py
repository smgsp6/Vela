#!/usr/bin/env python3
"""Vela 的本机维护菜单。"""

import json
import os
import platform
import re
import subprocess
import sys
from pathlib import Path


SYSTEMCTL = "/usr/bin/systemctl"
JOURNALCTL = "/usr/bin/journalctl"
SERVICE = "x-ui.service"
PROGRAM = Path("/usr/local/x-ui/x-ui")
INSTALL_RECORD = Path("/etc/vela-install/installed.json")

STATES = {
    "active": "正在运行", "inactive": "已停止", "failed": "启动或运行失败",
    "activating": "正在启动", "deactivating": "正在停止", "reloading": "正在重新加载",
}
AUTOSTART = {
    "enabled": "已开启", "enabled-runtime": "仅本次开机有效", "disabled": "已关闭",
    "static": "由其他服务启动", "masked": "已禁止启动",
}


class MaintenanceError(Exception):
    pass


def command(*args):
    return subprocess.run(args, check=True, capture_output=True, text=True, timeout=30).stdout.strip()


def service_property(name):
    return command(SYSTEMCTL, "show", f"--property={name}", "--value", SERVICE)


def verify_service():
    try:
        for location in (PROGRAM.parent.parent, PROGRAM.parent, PROGRAM):
            info = location.lstat()
            if location.is_symlink() or info.st_uid != 0 or info.st_mode & 0o022:
                raise MaintenanceError("Vela 程序路径或归属无法确认。")
    except FileNotFoundError:
        raise MaintenanceError("未找到 Vela 程序，请先完成安装。") from None
    if not PROGRAM.is_file() or not PROGRAM.parent.is_dir():
        raise MaintenanceError("Vela 程序文件类型不正确。")
    executable = service_property("ExecStart")
    if not re.search(rf"(?:^|[{{\s])path={re.escape(str(PROGRAM))}(?=[\s;}}]|$)", executable):
        raise MaintenanceError("系统服务和 Vela 的程序路径不一致。")
    version = command(str(PROGRAM), "-v")
    if not re.fullmatch(r"dev\+vela[a-zA-Z0-9.-]+", version):
        raise MaintenanceError("未识别为 Vela 版本。")
    return version


def show_status():
    active = STATES.get(service_property("ActiveState"), "未知")
    enabled = AUTOSTART.get(service_property("UnitFileState"), "未知")
    print(f"运行状态：{active}")
    print(f"开机启动：{enabled}")


def show_settings(version):
    print(f"程序版本：{version}")
    print(f"安装目录：{PROGRAM.parent}")
    print(f"服务名称：{SERVICE}")
    try:
        if INSTALL_RECORD.is_symlink() or not INSTALL_RECORD.is_file():
            return
        if INSTALL_RECORD.stat().st_size > 4096:
            return
        settings = json.loads(INSTALL_RECORD.read_bytes())
    except (OSError, ValueError):
        return
    if not isinstance(settings, dict):
        return
    mode = settings.get("access")
    if mode in ("tunnel", "reverse-proxy"):
        print("安装时选择的接入方式：" + ("Cloudflare 隧道" if mode == "tunnel" else "本机 HTTPS 反向代理"))
    port = settings.get("port")
    if type(port) is int and 1 <= port <= 65535:
        print(f"安装时设置的本机端口：{port}")
    path = settings.get("path")
    if isinstance(path, str) and len(path) <= 256 and re.fullmatch(r"/(?:[A-Za-z0-9_-]+/)*", path):
        print(f"安装时设置的访问路径：{path}")


def show_logs(_version):
    subprocess.run([JOURNALCTL, "--unit", SERVICE, "--lines", "50", "--no-pager", "--output=cat"],
                   check=True, timeout=30, stdin=subprocess.DEVNULL)


def restart_xray(_version):
    if service_property("ActiveState") != "active":
        raise MaintenanceError("Vela 尚未运行，请先启动面板。")
    command(SYSTEMCTL, "kill", "--kill-who=main", "--signal=USR1", SERVICE)
    print("已请求重启 Xray，可在服务日志中查看结果。")


def show_upgrade_help(_version):
    print("请从 Vela 的发布通道取得升级包，并按该版本公布的 SHA-256 校验。")
    print("升级包会保存旧程序和数据库。升级失败时会尝试自动恢复旧版。")


def service_action(action):
    def run(_version):
        command(SYSTEMCTL, action, SERVICE)
        show_status()
    return run


MENU = (
    ("查看当前设置", show_settings),
    ("查看运行状态", lambda _version: show_status()),
    ("启动 Vela 面板", service_action("start")),
    ("停止 Vela 面板", service_action("stop")),
    ("重启 Vela 面板", service_action("restart")),
    ("重启 Xray", restart_xray),
    ("查看最近服务日志", show_logs),
    ("开启面板开机启动", service_action("enable")),
    ("关闭面板开机启动", service_action("disable")),
    ("查看升级和回滚说明", show_upgrade_help),
)


def run_menu():
    if platform.system() != "Linux" or os.geteuid() != 0:
        raise MaintenanceError("请在 Linux VPS 的 root 终端打开 Vela 维护菜单。")
    if not sys.stdin.isatty():
        raise MaintenanceError("请在交互式终端打开 Vela 维护菜单。")
    while True:
        print("\nVela 维护菜单")
        for number, (label, _) in enumerate(MENU, 1):
            print(f"  {number}. {label}")
        print("  0. 退出")
        requested = input("请输入序号：").strip()
        if requested == "0":
            return
        if requested not in {str(choice) for choice in range(1, len(MENU) + 1)}:
            print("请输入菜单中显示的序号。")
            continue
        try:
            MENU[int(requested) - 1][1](verify_service())
        except MaintenanceError as error:
            print(str(error), file=sys.stderr)
        except (OSError, subprocess.SubprocessError):
            print("操作未完成，请核对 Vela 的系统服务。", file=sys.stderr)


if __name__ == "__main__":
    try:
        run_menu()
    except MaintenanceError as error:
        sys.exit(str(error))
    except (EOFError, KeyboardInterrupt):
        print("\n已退出 Vela 维护菜单。")
