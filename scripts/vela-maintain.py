#!/usr/bin/env python3
"""Vela 的本机维护菜单。"""

import json
import fcntl
import hashlib
import os
import platform
import re
import shutil
import stat
import subprocess
import sys
import tempfile
import time
from contextlib import contextmanager
from pathlib import Path


SYSTEMCTL = "/usr/bin/systemctl"
JOURNALCTL = "/usr/bin/journalctl"
SS = "/usr/bin/ss"
SERVICE = "x-ui.service"
BASH = "/usr/bin/bash"
PROGRAM = Path("/usr/local/x-ui/x-ui")
INSTALL_RECORD = Path("/etc/vela-install/installed.json")
UNIT_FILE = Path("/etc/systemd/system/x-ui.service")
UPGRADE_LOCK = Path("/run/lock/vela-app-upgrade.lock")
DB_FILES = ("x-ui.db", "x-ui.db-wal", "x-ui.db-shm", "x-ui.db-journal")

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


def service_property(name, unit=SERVICE):
    return command(SYSTEMCTL, "show", f"--property={name}", "--value", unit)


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


def upgrade(_version):
    print("请从 Vela 的发布通道取得升级包，并按该版本公布的 SHA-256 校验。")
    raw_path = input("本机升级脚本路径，留空返回：").strip()
    if not raw_path:
        return
    expected = input("发布通道公布的 SHA-256：").strip().lower()
    if not re.fullmatch(r"[0-9a-f]{64}", expected):
        raise MaintenanceError("请输入完整的 SHA-256 校验值。")
    source = Path(raw_path).expanduser()
    with tempfile.TemporaryDirectory(dir="/var/tmp", prefix="vela-upgrade-menu-") as folder:
        package = Path(folder) / "vela-app-upgrade-linux-amd64.sh"
        limit = 150 * 1024**2
        handle = os.open(source, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
        with os.fdopen(handle, "rb") as stream, package.open("wb") as staged:
            info = os.fstat(stream.fileno())
            if not stat.S_ISREG(info.st_mode) or info.st_size > limit:
                raise MaintenanceError("升级脚本文件类型或大小不符合预期。")
            remaining = limit
            while remaining and (block := stream.read(min(65536, remaining))):
                staged.write(block)
                remaining -= len(block)
            if stream.read(1):
                raise MaintenanceError("升级脚本体积超过预期。")
        package.chmod(0o600)
        with package.open("rb") as stream:
            if hashlib.file_digest(stream, "sha256").hexdigest() != expected:
                raise MaintenanceError("升级脚本校验失败，已取消升级。")
            stream.seek(0)
            if not stream.readline().startswith(b"#!/usr/bin/env bash") or b"\n__VELA_GZIP_PAYLOAD__\n" not in stream.read(65536):
                raise MaintenanceError("未识别为 Vela 的升级包。")
        print("升级会短暂停止服务并备份旧程序和数据库。")
        if input("输入「升级」确认：").strip() != "升级":
            print("已取消升级。")
            return
        subprocess.run([BASH, str(package)], check=True, stdin=subprocess.DEVNULL)


@contextmanager
def change_lock():
    handle = os.open(UPGRADE_LOCK, os.O_CREAT | os.O_RDWR | os.O_NOFOLLOW, 0o600)
    try:
        info = os.fstat(handle)
        if not stat.S_ISREG(info.st_mode) or info.st_uid != 0 or info.st_mode & 0o022:
            raise MaintenanceError("升级锁的权限无法确认。")
        try:
            fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise MaintenanceError("Vela 正在升级或恢复，请稍后重试。") from None
        yield
    finally:
        os.close(handle)


def panel_pid():
    pid = service_property("MainPID")
    if not re.fullmatch(r"[1-9][0-9]*", pid) or os.readlink(f"/proc/{pid}/exe") != str(PROGRAM):
        raise MaintenanceError("无法识别正在运行的 Vela 进程。")
    return pid


def listeners(pid):
    opened = set()
    for line in command(SS, "-H", "-ltnp").splitlines():
        fields = line.split()
        if len(fields) >= 5 and re.search(rf"pid={pid}(?:,|\))", line):
            opened.add(fields[3])
    return opened


def active_database(pid):
    # Inspect only the database location and type, never credentials.
    folder = Path("/etc/x-ui")
    driver = b"sqlite"
    for item in Path(f"/proc/{pid}/environ").read_bytes().split(b"\0"):
        if item.startswith(b"XUI_DB_FOLDER=") and item[len(b"XUI_DB_FOLDER="):]:
            folder = Path(os.fsdecode(item[len(b"XUI_DB_FOLDER="):]))
        elif item.startswith(b"XUI_DB_TYPE="):
            driver = item[len(b"XUI_DB_TYPE="):].strip().lower() or b"sqlite"
    if driver != b"sqlite" or not folder.is_absolute() or folder.resolve() != folder:
        raise MaintenanceError("此回滚入口只支持路径可确认的本机 SQLite 数据库。")
    return folder


def verify_files(folder, files, required):
    for name in files:
        path = folder / name
        if path.is_symlink() or (path.exists() and not path.is_file()):
            raise MaintenanceError("发现无法安全处理的备份或数据库文件。")
        if name in required and not path.is_file():
            raise MaintenanceError("备份或当前数据库文件不完整。")


def copy_owned(source, target):
    account = source.stat()
    shutil.copy2(source, target)
    os.chown(target, account.st_uid, account.st_gid)


def atomic_restore(source, destination):
    with tempfile.NamedTemporaryFile(dir=destination.parent, prefix=".vela-restore-", delete=False) as stream:
        staged = Path(stream.name)
    try:
        copy_owned(source, staged)
        with staged.open("rb") as stream:
            os.fsync(stream.fileno())
        os.replace(staged, destination)
    finally:
        staged.unlink(missing_ok=True)


def snapshot_current(database):
    verify_files(database, DB_FILES, ("x-ui.db",))
    staging = Path(tempfile.mkdtemp(prefix=".vela-snapshot-", dir=PROGRAM.parent))
    backup = PROGRAM.parent / ("vela-backup-app." + staging.name.removeprefix(".vela-snapshot-"))
    try:
        copy_owned(PROGRAM, staging / "x-ui")
        for name in DB_FILES:
            source = database / name
            if source.is_file():
                copy_owned(source, staging / name)
        staging.rename(backup)
        return backup
    finally:
        if staging.is_dir():
            shutil.rmtree(staging)


def restore_snapshot(backup, database):
    verify_files(backup, ("x-ui", *DB_FILES), ("x-ui", "x-ui.db"))
    verify_files(database, DB_FILES, ())
    for name in DB_FILES:
        source = backup / name
        if source.is_file():
            atomic_restore(source, database / name)
        else:
            (database / name).unlink(missing_ok=True)
    atomic_restore(backup / "x-ui", PROGRAM)


def start_verified(expected):
    command(SYSTEMCTL, "start", SERVICE)
    previous_pid = ""
    for _ in range(30):
        try:
            pid = panel_pid()
            if expected <= listeners(pid):
                if pid == previous_pid:
                    return
                previous_pid = pid
            else:
                previous_pid = ""
        except (OSError, MaintenanceError):
            previous_pid = ""
        time.sleep(1)
    raise MaintenanceError("Vela 未在原有监听地址稳定启动。")


def select_backup():
    candidates = []
    for path in PROGRAM.parent.glob("vela-backup-app.*"):
        if path.is_symlink() or not path.is_dir() or not re.fullmatch(r"vela-backup-app\.[a-zA-Z0-9_]+", path.name):
            continue
        info = path.stat()
        if info.st_uid == 0 and not info.st_mode & 0o077:
            candidates.append((info.st_mtime, path))
    selected = sorted(candidates, reverse=True)[:10]
    if not selected:
        raise MaintenanceError("未找到可用于回滚的 Vela 升级备份。")
    for index, (modified, path) in enumerate(selected, 1):
        print(f"  {index}. {time.strftime('%Y-%m-%d %H:%M', time.localtime(modified))}  {path.name}")
    answer = input("选择备份序号，留空返回：").strip()
    if not answer:
        return None
    for index, (_, path) in enumerate(selected, 1):
        if answer == str(index):
            verify_files(path, ("x-ui", *DB_FILES), ("x-ui", "x-ui.db"))
            program = path / "x-ui"
            info = program.stat()
            if info.st_uid != 0 or info.st_mode & 0o022 or not os.access(program, os.X_OK):
                raise MaintenanceError("备份程序的归属或权限无法确认。")
            if not re.fullmatch(r"dev\+vela[a-zA-Z0-9.-]+", command(str(program), "-v")):
                raise MaintenanceError("备份程序未识别为 Vela。")
            return path
    raise MaintenanceError("请输入列表中的备份序号。")


def rollback(_version):
    with change_lock():
        backup = select_backup()
        if backup is None:
            return
        pid = panel_pid()
        database = active_database(pid)
        expected = listeners(pid)
        if not expected:
            raise MaintenanceError("未找到可用于核对启动状态的 Vela 监听地址。")
        print("回滚会恢复所选备份的程序和数据库。之后新增的数据不会出现在回滚后的数据库中。")
        if input("输入「回滚」确认：").strip() != "回滚":
            print("已取消回滚。")
            return
        current = None
        try:
            command(SYSTEMCTL, "stop", SERVICE)
            current = snapshot_current(database)
            restore_snapshot(backup, database)
            start_verified(expected)
        except (Exception, KeyboardInterrupt):
            try:
                if current is not None:
                    command(SYSTEMCTL, "stop", SERVICE)
                    restore_snapshot(current, database)
                start_verified(expected)
            except (Exception, KeyboardInterrupt):
                location = f"当前版本备份位于 {current}。" if current else "原程序和数据库未被替换。"
                raise MaintenanceError("回滚失败，且未能恢复运行。" + location) from None
            raise MaintenanceError("回滚失败，回滚前的 Vela 已恢复运行。") from None
        print(f"回滚完成。回滚前的程序和数据库备份位于 {current}。")


def uninstall(_version):
    with change_lock():
        if service_property("FragmentPath") != str(UNIT_FILE):
            raise MaintenanceError("无法确认 Vela 服务文件的来源，已取消卸载。")
        if not root_owned_file(UNIT_FILE):
            raise MaintenanceError("无法确认 Vela 服务文件的归属，已取消卸载。")
        print("将停用并移除 Vela 面板服务。数据库、证书和接入配置会保留。")
        if input("输入「卸载」确认：").strip() != "卸载":
            print("已取消卸载。")
            return
        units = local_vela_units()
        states = {unit: (service_property("UnitFileState", unit), service_property("ActiveState", unit)) for unit in units}
        backup = Path(tempfile.mkdtemp(prefix="vela-uninstall.", dir=PROGRAM.parent))
        copy_owned(UNIT_FILE, backup / SERVICE)
        copy_owned(PROGRAM, backup / "x-ui")
        try:
            command(SYSTEMCTL, "disable", "--now", *units)
            UNIT_FILE.unlink()
            PROGRAM.unlink()
            command(SYSTEMCTL, "daemon-reload")
        except (Exception, KeyboardInterrupt):
            try:
                if not UNIT_FILE.exists():
                    atomic_restore(backup / SERVICE, UNIT_FILE)
                if not PROGRAM.exists():
                    atomic_restore(backup / "x-ui", PROGRAM)
                command(SYSTEMCTL, "daemon-reload")
                for unit, (enabled, active) in states.items():
                    if enabled == "enabled":
                        command(SYSTEMCTL, "enable", unit)
                    elif enabled == "enabled-runtime":
                        command(SYSTEMCTL, "enable", "--runtime", unit)
                    if active == "active":
                        command(SYSTEMCTL, "start", unit)
            except (Exception, KeyboardInterrupt):
                raise MaintenanceError(f"卸载未完成。原服务和程序备份位于 {backup}。") from None
            raise MaintenanceError("卸载未完成，Vela 已恢复到卸载前的状态。") from None
        print(f"Vela 面板服务已卸载。原程序和服务文件备份位于 {backup}。")


def local_vela_units():
    units = [SERVICE]
    if INSTALL_RECORD.is_symlink() or not INSTALL_RECORD.is_file():
        return units
    for name in ("vela-bbr.socket", "vela-tunnel.service", "vela-caddy.service"):
        path = UNIT_FILE.with_name(name)
        if root_owned_file(path) and service_property("FragmentPath", name) == str(path):
            units.append(name)
    return units


def root_owned_file(path):
    try:
        info = path.lstat()
    except FileNotFoundError:
        return False
    return stat.S_ISREG(info.st_mode) and info.st_uid == 0 and not info.st_mode & 0o022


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
    ("升级 Vela", upgrade),
    ("从备份回滚 Vela", rollback),
    ("卸载 Vela 服务", uninstall),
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
