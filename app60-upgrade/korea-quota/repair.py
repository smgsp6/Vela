"""Enable VPS quota management on the stock App 59/60 Korea private gateway."""

import fcntl
import hashlib
import http.client
import ipaddress
import json
import os
import re
import signal
import ssl
import stat
import subprocess
import sys
import tempfile
import time
from pathlib import Path

PROGRAM = Path("/usr/local/lib/vela-kr")
CONFIG = Path("/etc/vela-kr")
PANEL = "vela-kr.service"
GATEWAY = "vela-kr-api.service"
UNIT_ROOT = Path("/etc/systemd/system")
ENDPOINT = "/vela-kr/panel/api/server/velaNetworkQuota"
SUPPORTED = {"dev+velapp59", "dev+velapp60"}
SETTINGS = {"webCertFile": f"/run/credentials/{PANEL}/backend.crt",
            "webKeyFile": f"/run/credentials/{PANEL}/backend.key"}


def run(*args, env=None):
    result = subprocess.run(args, text=True, capture_output=True, env=env, timeout=35)
    if result.returncode != 0:
        raise ValueError(f"{Path(args[0]).name} 核对或操作失败。")
    return result.stdout.strip()


def replace(path, content, mode=0o644):
    fd, name = tempfile.mkstemp(prefix=".vela-quota-", dir=path.parent)
    target = Path(name)
    try:
        with os.fdopen(fd, "wb") as stream:
            stream.write(content)
            os.fchmod(stream.fileno(), mode)
            stream.flush()
            os.fsync(stream.fileno())
        target.replace(path)
    finally:
        target.unlink(missing_ok=True)


def check_path(path, expected_type, forbidden):
    info = path.lstat()
    if not expected_type(info.st_mode) or info.st_uid != 0 or info.st_mode & forbidden:
        raise ValueError("原安装路径的文件类型、归属或权限不符。")


def patch_caddy(original):
    site = re.findall(r"(?m)^https://([0-9.]+):(\d+) \{$", original)
    backend = list(re.finditer(r"(?m)^    reverse_proxy (https://)?127\.0\.0\.1:(\d+) \{$", original))
    if len(site) != 1 or len(backend) != 1 or len(re.findall(r"(?m)^https?://", original)) != 1:
        raise ValueError("网关布局与旧版韩国安装不符。")
    host, port = site[0]
    if not ipaddress.IPv4Address(host).is_private or f"    bind {host}\n" not in original:
        raise ValueError("网关未绑定到韩国私网地址。")
    peers = []
    updated = original
    for name, method in (("read", "GET"), ("write", "POST")):
        rule = re.search(
            rf'(?m)^    @{name} \{{\n        remote_ip ([0-9.]+)\n        method {method}\n'
            rf'        header Authorization "Bearer \*"\n'
            rf'        path_regexp node_{name} \^/vela-kr/panel/api/\(([^\n]+)\)\$\n    \}}$',
            original,
        )
        if rule is None or not ipaddress.IPv4Address(rule[1]).is_private:
            raise ValueError("网关白名单或鉴权与旧版韩国安装不符。")
        peers.append(rule[1])
        current = rule[2]
        if not re.search(r"(?:^|[|(])(?:server/)?velaNetworkQuota(?:[|)]|$)", current):
            old_line = f"path_regexp node_{name} ^/vela-kr/panel/api/({current})$"
            new_line = f"path_regexp node_{name} ^/vela-kr/panel/api/({current}|server/velaNetworkQuota)$"
            updated = updated.replace(old_line, new_line, 1)
    if peers[0] != peers[1] or peers[0] == host:
        raise ValueError("网关的读写来源检查失败。")
    branch = backend[0]
    port_number = int(branch[2])
    trusted = """        transport http {
            tls_trust_pool file {$CREDENTIALS_DIRECTORY}/backend.crt
        }"""
    if branch[1]:
        if not original[branch.end():].startswith("\n" + trusted + "\n"):
            raise ValueError("后端 HTTPS 信任配置与原安装不符。")
    else:
        secured = f"""    reverse_proxy https://127.0.0.1:{port_number} {{
{trusted}"""
        updated = updated.replace(branch[0], secured, 1)
    return updated, host, int(port), port_number, bool(branch[1])


def node_db(operation, payload):
    program = '''
import json, sqlite3, sys
operation, payload = json.load(sys.stdin)
mode = 'rw' if operation == 'update' else 'ro'
with sqlite3.connect('file:/var/lib/vela-kr/x-ui.db?mode=' + mode, uri=True, timeout=10) as db:
    if operation == 'settings':
        keys = 'webListen', 'webPort', 'webBasePath', 'webCertFile', 'webKeyFile'
        print(json.dumps(dict(db.execute('SELECT key,value FROM settings WHERE key IN (?,?,?,?,?)', keys))))
    elif operation == 'token':
        print(json.dumps(db.execute('SELECT scope FROM api_tokens WHERE token=? AND enabled=1', (payload,)).fetchall()))
    else:
        for key, value in payload.items():
            if value is None:
                db.execute('DELETE FROM settings WHERE key=?', (key,))
            elif not db.execute('UPDATE settings SET value=? WHERE key=?', (value, key)).rowcount:
                db.execute('INSERT INTO settings (key,value) VALUES (?,?)', (key, value))
'''
    result = subprocess.run(("runuser", "-u", "vela-kr", "--", "/usr/bin/python3", "-I", "-c", program),
                            text=True, capture_output=True, input=json.dumps([operation, payload]), timeout=20)
    if result.returncode != 0:
        raise ValueError("韩国节点数据库核对或更新失败。")
    return json.loads(result.stdout) if result.stdout else None


def call(host, port, cert, path, token=None, *, method="GET", body=None):
    context = ssl.create_default_context(cafile=str(cert))
    client = http.client.HTTPSConnection(host, port, context=context, timeout=2)
    try:
        headers = {"Authorization": "Bearer " + token} if token else {}
        if body is not None:
            headers["Content-Type"] = "application/json"
        client.request(method, path, body=body, headers=headers)
        response = client.getresponse()
        return response.status, response.read(1024 * 1024)
    finally:
        client.close()


def verify(host, gateway_port, backend_port, token):
    certificate = CONFIG / "backend.crt"
    for _ in range(18):
        try:
            code, body = call("127.0.0.1", backend_port, certificate, ENDPOINT, token)
            if code == 200 and json.loads(body).get("success") is True:
                status, payload = call("127.0.0.1", backend_port, certificate,
                                       "/vela-kr/panel/api/server/status", token)
                if (status == 200 and json.loads(payload).get("obj", {}).get("xray", {}).get("state") == "running"
                        and call(host, gateway_port, CONFIG / "node.crt", ENDPOINT)[0] == 404
                        and call("127.0.0.1", backend_port, certificate, ENDPOINT, token, method="POST",
                                 body=b'{"action":"verify-only"}')[0] == 400):
                    return
        except (OSError, http.client.HTTPException, ValueError):
            pass
        time.sleep(0.5)
    raise ValueError("节点或网关启动核对未通过，或者现有令牌未获节点管理权限。")


def repair():
    config_path = PROGRAM / "Caddyfile"
    for path in (CONFIG, PROGRAM):
        check_path(path, stat.S_ISDIR, 0o022)
    for path in (config_path, PROGRAM / "x-ui", PROGRAM / "caddy", CONFIG / "node.crt", CONFIG / "node.key"):
        check_path(path, stat.S_ISREG, 0o022)
    if run("systemctl", "show", "-p", "User", "--value", PANEL) != "vela-kr":
        raise ValueError("此脚本适用于原版 vela-kr 韩国私网节点。")
    if run(PROGRAM / "x-ui", "-v") not in SUPPORTED:
        raise ValueError("此脚本支持 App 59 和 App 60 韩国私网节点。")
    run("systemctl", "is-active", "--quiet", PANEL, GATEWAY)
    original = config_path.read_bytes()
    prior = node_db("settings", None)
    token_file = CONFIG / "node-token"
    check_path(token_file, stat.S_ISREG, 0o077)
    token = token_file.read_text().strip()
    if not re.fullmatch(r"[A-Za-z0-9_-]{32,128}", token):
        raise ValueError("找不到原安装保存的节点令牌。")
    if node_db("token", hashlib.sha256(token.encode()).hexdigest()) != [["node-admin"]]:
        raise ValueError("现有令牌没有节点管理权限，保留当前安装。")
    if prior.get("webListen") != "127.0.0.1" or prior.get("webBasePath") != "/vela-kr/":
        raise ValueError("节点后端监听设置与预期不符。")
    already_tls = all(prior.get(key) == value for key, value in SETTINGS.items())
    candidate, host, gateway_port, backend_port, upstream_tls = patch_caddy(original.decode())
    if int(prior.get("webPort", 0)) != backend_port:
        raise ValueError("网关与节点后端端口不匹配。")
    if upstream_tls != already_tls or (not already_tls and any(prior.get(key) for key in SETTINGS)):
        raise ValueError("节点和网关的后端 TLS 设置不一致，已保留现有配置。")
    if already_tls and candidate.encode() == original:
        verify(host, gateway_port, backend_port, token)
        print("节点 HTTPS 和总流量规则已配置，本机检查通过。")
        return

    cert, key = CONFIG / "backend.crt", CONFIG / "backend.key"
    if already_tls:
        check_path(cert, stat.S_ISREG, 0o022)
    overrides = {
        UNIT_ROOT / f"{unit}.d/70-vela-loopback-tls.conf":
            ("[Service]\nLoadCredential=backend.crt:/etc/vela-kr/backend.crt\n"
             + ("LoadCredential=backend.key:/etc/vela-kr/backend.key\n" if unit == PANEL else ""))
        for unit in (PANEL, GATEWAY)
    }
    if not already_tls:
        for path in (cert, key, *overrides):
            if os.path.lexists(path) or path.parent.is_symlink():
                raise ValueError("检测到已有证书或服务覆盖文件，保留原文件。")
    backup = Path(tempfile.mkdtemp(prefix="quota-tls-backup-", dir=CONFIG))
    (backup / "Caddyfile").write_bytes(original)
    prior_tls = {key: prior.get(key) for key in SETTINGS}
    (backup / "settings.json").write_text(json.dumps(prior_tls))
    touched = False
    generated = []
    written_overrides = []
    services = (GATEWAY,) if already_tls else (GATEWAY, PANEL)
    try:
        with tempfile.TemporaryDirectory(prefix="quota-tls-check-", dir=CONFIG) as scratch:
            staging = Path(scratch)
            for name in ("node.crt", "node.key"):
                (staging / name).symlink_to(CONFIG / name)
            if already_tls:
                (staging / cert.name).symlink_to(cert)
            else:
                run("openssl", "req", "-x509", "-newkey", "ec", "-pkeyopt", "ec_paramgen_curve:prime256v1",
                    "-nodes", "-days", "365", "-subj", "/CN=Vela-Korea-Loopback", "-addext",
                    "subjectAltName=IP:127.0.0.1", "-out", staging / cert.name, "-keyout", staging / key.name)
            caddyfile = staging / "Caddyfile"
            caddyfile.write_text(candidate)
            run(PROGRAM / "caddy", "validate", "--config", caddyfile, "--adapter", "caddyfile",
                env={**os.environ, "CREDENTIALS_DIRECTORY": scratch})
            if not already_tls:
                for path in (cert, key):
                    generated.append(path)
                    replace(path, (staging / path.name).read_bytes(), 0o600)
        touched = True
        run("systemctl", "stop", *services)
        if not already_tls:
            node_db("update", SETTINGS)
            for path, content in overrides.items():
                path.parent.mkdir(mode=0o755, exist_ok=True)
                written_overrides.append(path)
                replace(path, content.encode())
            run("systemctl", "daemon-reload")
        replace(config_path, candidate.encode(), stat.S_IMODE(config_path.stat().st_mode))
        run("systemctl", "start", *reversed(services))
        verify(host, gateway_port, backend_port, token)
    except BaseException:
        try:
            if touched:
                run("systemctl", "stop", *services)
                replace(config_path, original, stat.S_IMODE(config_path.stat().st_mode))
                if not already_tls:
                    node_db("update", prior_tls)
                    for path in written_overrides:
                        path.unlink(missing_ok=True)
                    run("systemctl", "daemon-reload")
                run("systemctl", "start", *reversed(services))
                run("systemctl", "is-active", "--quiet", PANEL, GATEWAY)
                print("原服务已恢复。", file=sys.stderr)
            for path in generated:
                path.unlink(missing_ok=True)
        except Exception:
            raise ValueError("自动恢复未通过检查，请保留备份。") from None
        finally:
            print(f"修补停止。原配置备份在 {backup}。", file=sys.stderr)
        raise
    print(f"韩国总流量接口已启用。原配置备份在 {backup}。")


if __name__ == "__main__":
    os.umask(0o077)
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(143))
    if os.geteuid() or Path("/proc/1/comm").read_text().strip() != "systemd":
        sys.exit("请在韩国节点的 root SSH 终端运行。")
    try:
        with os.fdopen(os.open("/run/lock/vela-kr.lock", os.O_CREAT | os.O_WRONLY | os.O_NOFOLLOW, 0o600), "w") as lock, \
                os.fdopen(os.open("/run/lock/vela-app-upgrade.lock", os.O_CREAT | os.O_WRONLY | os.O_NOFOLLOW, 0o600), "w") as upgrade:
            for held in (lock, upgrade):
                if not stat.S_ISREG(os.fstat(held.fileno()).st_mode):
                    raise ValueError("Vela 锁文件类型不符，已停止。")
                try:
                    fcntl.flock(held, fcntl.LOCK_EX | fcntl.LOCK_NB)
                except BlockingIOError:
                    raise ValueError("正在执行其他 Vela 安装或维护操作，请等它结束。") from None
            repair()
    except (OSError, ValueError, subprocess.TimeoutExpired) as error:
        sys.exit(str(error))
