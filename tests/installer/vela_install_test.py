import hashlib
import importlib.util
import io
import json
import os
import socket
import subprocess
import sys
import tempfile
import unittest
import urllib.error
import zipfile
from contextlib import nullcontext
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

module = Path(__file__).resolve().parents[2] / "scripts" / "vela-install.py"
spec = importlib.util.spec_from_file_location("vela_install", module)
install = importlib.util.module_from_spec(spec)
spec.loader.exec_module(install)
maintenance_spec = importlib.util.spec_from_file_location("vela_maintain", module.with_name("vela-maintain.py"))
maintain = importlib.util.module_from_spec(maintenance_spec)
maintenance_spec.loader.exec_module(maintain)
run_command = install.command


class CloudflareFixture:
    zone = {"name": "example.test", "id": "a" * 32, "account": {"id": "b" * 32}}
    tunnel_id = "12345678-9012-3456-7890-123456789012"

    def __init__(self):
        self.calls = []
        self.records = []
        self.deny_config = False

    def dns(self, zone, host):
        return self.records

    def request(self, method, path, body=None):
        self.calls.append((method, path, body))
        if method == "GET" and path.endswith("/token"):
            return "synthetic_tunnel_token"
        if method == "GET":
            return []
        if method == "POST" and path.endswith("/cfd_tunnel"):
            return {"id": self.tunnel_id}
        if method == "POST" and path.endswith("/dns_records"):
            self.records = [body]
        if self.deny_config and method == "PUT":
            raise install.SetupError("synthetic API failure")
        return {}


class InstallerTests(unittest.TestCase):
    def test_public_ip_proxy_uses_public_short_lived_https_without_cloudflare(self):
        address = install.checked_public_ip(" 8.8.4.4 ")
        self.assertEqual(address, "8.8.4.4")
        ipv6 = install.checked_public_ip("2606:4700:4700::1111")
        self.assertEqual(ipv6, "[2606:4700:4700::1111]")
        for value in ("127.0.0.1", "192.168.1.2", "203.0.113.8", "224.0.0.1", "2001:db8::1", "a.example.com"):
            with self.assertRaises(install.SetupError):
                install.checked_public_ip(value)
        site = install.caddy_config(address, "http://127.0.0.1:2053", public_ip=True).decode()
        self.assertIn("profile shortlived", site)
        self.assertIn("issuer acme", site)
        self.assertIn("127.0.0.1:8053", site)
        self.assertNotIn("shortlived", install.caddy_config("node.example.test", "http://127.0.0.1:2053").decode())
        args = SimpleNamespace(access="ip-proxy", vela_binary=None, path="/")
        with patch.object(install, "Cloudflare") as cloudflare, \
                patch.object(install, "wait_for_local_panel", return_value="http://127.0.0.1:2053"), \
                patch.object(install, "install_caddy", return_value="https://8.8.4.4") as caddy, \
                patch.object(install, "wait_for_public_panel", return_value=True), \
                patch.object(install, "set_telegram_menu") as telegram:
            self.assertEqual(install.connect(args, address), 0)
            cloudflare.assert_not_called()
            caddy.assert_called_once_with(address, "http://127.0.0.1:2053", public_ip=True)
            telegram.assert_called_once_with("https://8.8.4.4/")

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        root = Path(self.tmp.name)
        self.unit = root / "tunnel.service"
        self.state = root / "state"
        self.state.mkdir(mode=0o700)
        self.enterContext(patch.object(install, "STATE", self.state))
        self.enterContext(patch.object(install, "UNIT", self.unit))
        self.systemctl = self.enterContext(patch.object(install, "command"))

    def test_configures_one_hostname_and_reuses_it(self):
        cf = CloudflareFixture()
        host = "vela.example.test"
        origin = "http://127.0.0.1:2053"
        self.assertEqual(install.provision(cf, host, origin, cf.zone), "https://" + host)
        self.assertEqual(install.provision(cf, host, origin, cf.zone), "https://" + host)
        self.assertEqual(len([call for call in cf.calls if call[0] == "POST"]), 2)
        self.assertEqual(cf.records[0]["name"], host)
        self.assertTrue(cf.records[0]["proxied"])
        self.assertTrue(self.unit.is_file())
        self.assertNotIn("synthetic_tunnel_token", self.unit.read_text())
        self.assertEqual((self.state / "tunnel-token").stat().st_mode & 0o777, 0o600)

    def test_conflicting_dns_stays_unchanged(self):
        cf = CloudflareFixture()
        cf.records = [{"type": "A", "content": "192.0.2.15"}]
        with self.assertRaises(install.SetupError):
            install.provision(cf, "vela.example.test", "http://127.0.0.1:2053", cf.zone)
        self.assertEqual(cf.calls, [])
        self.systemctl.assert_not_called()

    def test_cleanup_only_the_registered_tunnel_and_record(self):
        class CleanupFixture(CloudflareFixture):
            def zone(self, _hostname):
                return CloudflareFixture.zone

            def request(self, method, path, data=None):
                self.calls.append((method, path, data))
                if method == "GET" and path.endswith("/configurations"):
                    return {"config": {"ingress": self.rules}}
                if method == "GET":
                    return {"id": self.tunnel_id, "name": tunnel_name, "status": self.status}
                return {}

        host = "vela.example.test"
        origin = "http://127.0.0.1:2053"
        tunnel_name = "vela-" + hashlib.sha256(host.encode()).hexdigest()[:16]
        cf = CleanupFixture()
        cf.status = "healthy"
        account, zone_id = CloudflareFixture.zone["account"]["id"], CloudflareFixture.zone["id"]
        (self.state / "setup.json").write_text(json.dumps({
            "hostname": host, "origin": origin, "account": account, "zone": zone_id, "tunnel": cf.tunnel_id,
        }))
        self.unit.write_bytes(install.unit_contents())
        cf.records = [{
            "id": "c" * 32, "name": host, "type": "CNAME",
            "content": cf.tunnel_id + ".cfargotunnel.com", "proxied": True,
        }]
        cf.rules = [
            {"hostname": host, "service": origin},
            {"service": "http_status:404"},
        ]
        self.enterContext(patch.object(install, "read_hidden", return_value="fixture_cloudflare_token"))
        self.enterContext(patch.object(install, "Cloudflare", return_value=cf))

        with patch("builtins.input", return_value="another.example.test"):
            self.assertEqual(install.clean_test_tunnel(), 0)
        self.systemctl.assert_not_called()
        self.assertEqual([path for method, path, _ in cf.calls if method == "DELETE"], [])

        cf.rules.insert(1, {"hostname": "another.example.test", "service": origin})
        with self.assertRaisesRegex(install.SetupError, "已有其他"):
            install.clean_test_tunnel()
        self.systemctl.assert_not_called()
        self.assertEqual([path for method, path, _ in cf.calls if method == "DELETE"], [])
        cf.rules.pop(1)

        with patch("builtins.input", return_value=host), patch.object(install.time, "sleep"):
            with self.assertRaisesRegex(install.SetupError, "仍显示连接"):
                install.clean_test_tunnel()
        self.assertEqual([path for method, path, _ in cf.calls if method == "DELETE"], [])
        self.systemctl.reset_mock()
        cf.status = "down"
        with patch("builtins.input", return_value=host):
            self.assertEqual(install.clean_test_tunnel(), 0)
        self.systemctl.assert_called_once_with(install.SYSTEMCTL, "disable", "--now", "vela-tunnel.service")
        self.assertEqual([path for method, path, _ in cf.calls if method == "DELETE"], [
            f"/zones/{zone_id}/dns_records/" + "c" * 32,
            f"/accounts/{account}/cfd_tunnel/{cf.tunnel_id}",
        ])

    def test_partial_run_does_not_duplicate_tunnel(self):
        cf = CloudflareFixture()
        cf.deny_config = True
        with self.assertRaises(install.SetupError):
            install.provision(cf, "vela.example.test", "http://127.0.0.1:2053", cf.zone)
        self.assertEqual(json.loads((self.state / "setup.json").read_bytes())["tunnel"], cf.tunnel_id)
        self.assertEqual(cf.records, [])
        self.systemctl.assert_not_called()
        cf.deny_config = False
        install.provision(cf, "vela.example.test", "http://127.0.0.1:2053", cf.zone)
        self.assertEqual(len([call for call in cf.calls if call[0] == "POST" and call[1].endswith("cfd_tunnel")]), 1)

    def test_full_tunnel_flow_verifies_https_before_setting_the_telegram_menu(self):
        hostname = "vela.example.test"
        origin = "http://127.0.0.1:2053"
        cf = CloudflareFixture()
        zone = cf.zone
        cf.zone = lambda _hostname: zone
        options = SimpleNamespace(access="tunnel", vela_binary=Path("fixture"), port=2053, path="/panel/")
        url = "https://" + hostname + options.path
        self.enterContext(patch.object(install, "read_hidden", return_value="fixture_cloudflare_token"))
        self.enterContext(patch.object(install, "Cloudflare", return_value=cf))
        self.enterContext(patch.object(install, "install_binary"))
        self.enterContext(patch.object(install, "wait_for_local_panel", return_value=origin))
        self.enterContext(patch.object(install, "current_bot_token", return_value="fixture_bot_token"))
        boot = self.enterContext(patch.object(install, "verify_boot_bbr"))
        wait = self.enterContext(patch.object(install, "wait_for_public_panel", side_effect=[False, True]))
        telegram = self.enterContext(patch.object(install, "telegram_request"))
        panel = self.enterContext(patch.object(install, "fresh_panel"))
        with patch.object(install.sys, "stdout", new_callable=io.StringIO), \
                patch.object(install.sys, "stderr", new_callable=io.StringIO):
            self.assertEqual(install.connect(options, hostname), 2)
            telegram.assert_not_called()
            self.assertEqual(install.connect(options, hostname), 0)
        self.assertEqual(wait.call_args.args, (url,))
        telegram.assert_called_once_with("fixture_bot_token", "setChatMenuButton", {
            "menu_button": {"type": "web_app", "text": "Vela", "web_app": {"url": url}},
        })
        self.assertEqual(panel.call_count, 2)
        self.assertEqual(boot.call_count, 2)
        self.assertEqual(len([call for call in cf.calls if call[0] == "POST"]), 2)

    def test_tunnel_preflight_checks_conflicts_before_installing_the_panel(self):
        cf = CloudflareFixture()
        zone = cf.zone
        cf.zone = lambda _hostname: zone
        cf.records = [{"type": "A", "content": "192.0.2.15"}]
        options = SimpleNamespace(access="tunnel", vela_binary=Path("fixture"), port=2053, path="/")
        with patch.object(install, "read_hidden", return_value="fixture_cloudflare_token"), \
                patch.object(install, "Cloudflare", return_value=cf), \
                patch.object(install, "fresh_panel") as panel:
            with self.assertRaisesRegex(install.SetupError, "已有 DNS 记录"):
                install.connect(options, "vela.example.test")
        panel.assert_not_called()
        self.assertEqual(cf.calls, [])

    def test_tunnel_https_recovers_from_local_dns_failure(self):
        url = "https://vela.example.test/"
        failure = urllib.error.URLError(socket.gaierror(socket.EAI_NONAME, "mock lookup failure"))
        dns = {"Status": 0, "Answer": [{"type": 1, "data": "127.0.0.1"}, {"type": 1, "data": "1.1.1.2"}]}
        self.systemctl.side_effect = [json.dumps(dns), "<title>Vela</title>\n200"]
        with patch.object(install, "http_body", side_effect=failure):
            install.verify_public_panel(url, tunnel=True)
        self.assertIn("cloudflare-dns.com:443:1.1.1.1", self.systemctl.call_args_list[0].args)
        self.assertIn("vela.example.test:443:1.1.1.2", self.systemctl.call_args.args)
        self.assertIn(url, self.systemctl.call_args.args)
        self.assertNotIn("-k", self.systemctl.call_args.args)

    def test_tunnel_does_not_hide_http_or_certificate_failures(self):
        url = "https://vela.example.test/"
        for failure in (urllib.error.HTTPError(url, 403, "fixture", {}, None), urllib.error.URLError("TLS failure")):
            with patch.object(install, "http_body", side_effect=failure), self.assertRaises(install.SetupError):
                install.verify_public_panel(url, tunnel=True)
        self.systemctl.assert_not_called()

    def test_resume_uses_saved_tunnel_and_only_sets_menu_after_https(self):
        marker = self.state.parent / "installed.json"
        marker.write_text(json.dumps({"access": "tunnel", "port": 2053, "path": "/example/"}))
        origin, hostname = "http://127.0.0.1:2053", "vela.example.test"
        (self.state / "setup.json").write_text(json.dumps({
            "tunnel": CloudflareFixture.tunnel_id, "origin": origin, "hostname": hostname,
        }))
        self.enterContext(patch.object(install, "PANEL_CONFIG", self.state.parent))
        self.enterContext(patch.object(install, "vela_base", return_value=origin))
        self.enterContext(patch.object(install, "current_bot_token", return_value="fixture"))
        verify = self.enterContext(patch.object(install, "verify_public_panel", side_effect=[install.SetupError("fixture DNS failure"), None]))
        request = self.enterContext(patch.object(install, "telegram_request"))
        with self.assertRaisesRegex(install.SetupError, "fixture DNS failure"):
            install.finish_tunnel()
        request.assert_not_called()
        self.assertEqual(install.finish_tunnel(), 0)
        url = f"https://{hostname}/example/"
        verify.assert_called_with(url, tunnel=True)
        request.assert_called_once_with("fixture", "setChatMenuButton", {
            "menu_button": {"type": "web_app", "text": "Vela", "web_app": {"url": url}},
        })

    def test_bbr_boot_verification_requires_enabled_and_saved(self):
        for persisted in (True, False):
            self.systemctl.return_value = json.dumps({"status": {
                "enabled": True, "persisted": persisted, "available": True,
            }})
            with patch.object(install.sys, "stdout", new_callable=io.StringIO) as stdout, \
                    patch.object(install.sys, "stderr", new_callable=io.StringIO) as stderr:
                install.verify_boot_bbr()
                self.assertEqual("重启后保留" in stdout.getvalue(), persisted)
                self.assertEqual("未能确认" in stderr.getvalue(), not persisted)
        self.assertEqual(self.systemctl.call_args.args[:4], ("/usr/sbin/runuser", "-u", "vela", "--"))

    def test_xray_from_install_package_is_verified_and_used_without_network(self):
        package = self.state / "Xray-linux-64.zip"
        fixtures = {name: f"fixture {name}".encode() for name in ("xray", "geoip.dat", "geosite.dat")}
        with zipfile.ZipFile(package, "w") as archive:
            for name, content in fixtures.items():
                archive.writestr(name, content)
        checksum = hashlib.sha256(package.read_bytes()).hexdigest()
        with patch.object(install, "__file__", str(self.state / "vela-install.py")), \
                patch.dict(install.XRAY_ASSETS, {"x86_64": (package.name, checksum)}), \
                patch.object(install, "fetch_asset") as download:
            self.assertEqual(install.prepare_xray("x86_64"), fixtures)
            package.write_bytes(b"incorrect checksum")
            with self.assertRaisesRegex(install.SetupError, "Xray 校验失败"):
                install.prepare_xray("x86_64")
            download.assert_not_called()

    def test_failed_system_command_reports_step_without_printing_details(self):
        args = [install.SYSTEMCTL, "enable", "fixture-private-argument"]
        problem = subprocess.CalledProcessError(1, args, stderr="fixture-private-stderr")
        with patch.object(install.subprocess, "run", side_effect=problem):
            with self.assertRaisesRegex(install.SetupError, r"systemctl enable.*退出码 1") as failure:
                run_command(*args)
        self.assertNotIn("fixture-private", str(failure.exception))

    def test_fresh_install_rolls_back_a_failed_panel_start(self):
        root = self.state.parent
        panel = root / "panel"
        config = root / "config"
        data = root / "data"
        units = root / "units"
        units.mkdir()
        unrelated_unit = units / "other.service"
        unrelated_unit.write_text("fixture")
        binary = root / "fixture-binary"
        binary.write_bytes(b"fake candidate")
        options = SimpleNamespace(
            vela_binary=binary, vela_sha256=hashlib.sha256(binary.read_bytes()).hexdigest(),
            port=2053, path="/", access="tunnel",
        )
        def mock_command(*args, **kwargs):
            if args[:2] == (install.SYSTEMCTL, "show"):
                return "not-found"
            if args[:2] == ("/usr/bin/timedatectl", "show"):
                return {"Timezone": "Etc/UTC", "CanNTP": "yes", "NTP": "no"}[args[3]]
            if args[0] == "/usr/sbin/runuser":
                self.assertEqual(panel.stat().st_mode & 0o777, 0o755)
                self.assertEqual((panel / "x-ui").stat().st_mode & 0o777, 0o755)
                self.assertEqual(config.stat().st_mode & 0o777, 0o700)
                self.assertEqual((config / "panel.env").stat().st_mode & 0o777, 0o600)
                self.assertEqual(data.stat().st_mode & 0o777, 0o700)
                self.assertEqual(kwargs.get("cwd"), data)
            return ""

        self.systemctl.side_effect = mock_command

        def fake_fetch(_url, destination, _digest):
            with zipfile.ZipFile(destination, "w") as archive:
                for name in ("xray", "geoip.dat", "geosite.dat"):
                    archive.writestr(name, "fake runtime file")

        for name, value in {"PANEL_DIR": panel, "PANEL_CONFIG": config, "PANEL_DATA": data,
                            "MAINTENANCE_COMMAND": root / "vela",
                            "UNIT_DIR": units, "fetch_asset": fake_fetch}.items():
            self.enterContext(patch.object(install, name, value))
        real_tempdir = tempfile.TemporaryDirectory
        self.enterContext(patch.object(install.tempfile, "TemporaryDirectory",
            side_effect=lambda **kwargs: real_tempdir(dir=root)))
        self.enterContext(patch.object(install, "read_bot_settings", return_value=("fixture", "12345")))
        self.enterContext(patch.object(install.pwd, "getpwnam",
            side_effect=[KeyError(), SimpleNamespace(pw_uid=31337)]))
        self.enterContext(patch.object(install.grp, "getgrnam", return_value=SimpleNamespace(gr_gid=31337)))
        self.enterContext(patch.object(install.os, "chown"))
        self.enterContext(patch.object(install, "wait_for_local_panel",
            side_effect=install.SetupError("synthetic startup failure")))
        self.enterContext(patch.object(install.platform, "machine", return_value="x86_64"))
        real_is_file = Path.is_file
        self.enterContext(patch.object(Path, "is_file", autospec=True,
            side_effect=lambda path: str(path) in ("/usr/bin/journalctl", "/usr/bin/timedatectl") or real_is_file(path)))

        original_mask = os.umask(0o077)
        try:
            with self.assertRaisesRegex(install.SetupError, "synthetic startup failure"):
                install.fresh_panel(options)
        finally:
            os.umask(original_mask)
        self.assertFalse(panel.exists())
        self.assertFalse(config.exists())
        self.assertFalse(data.exists())
        self.assertEqual(list(units.iterdir()), [unrelated_unit])
        self.systemctl.assert_any_call(install.SYSTEMCTL, "disable", "--now", "x-ui.service",
                                       "vela-bbr.socket", "vela-ssh-notices.socket", "vela-system-clock.socket")
        for action, value in (("set-timezone", "Asia/Shanghai"), ("set-ntp", "true"),
                              ("set-ntp", "false"), ("set-timezone", "Etc/UTC")):
            self.systemctl.assert_any_call("/usr/bin/timedatectl", action, value)
        self.systemctl.assert_any_call("/usr/sbin/userdel", "vela")

    def test_only_accepts_a_dns_hostname(self):
        self.assertEqual(install.checked_hostname("  Vela.Example.Test  "), "vela.example.test")
        for bad in ["127.0.0.1", "https://vela.example.test", "vela.example.test:443", "vela.example.test/foo"]:
            with self.assertRaises(install.SetupError):
                install.checked_hostname(bad)

    def test_help_and_argument_errors_are_chinese_in_default_terminal(self):
        env = {**os.environ, "LC_ALL": "C"}
        help_result = subprocess.run([sys.executable, str(module), "--help"],
                                     capture_output=True, text=True, env=env, check=True)
        self.assertIn("用法：", help_result.stdout)
        self.assertIn("安装选项", help_result.stdout)
        self.assertNotIn("usage:", help_result.stdout)
        invalid = subprocess.run([sys.executable, str(module), "--access", "synthetic-invalid-value"],
                                 capture_output=True, text=True, env=env, check=False)
        self.assertEqual(invalid.returncode, 2)
        self.assertIn("安装参数有误", invalid.stderr)
        self.assertNotIn("synthetic-invalid-value", invalid.stderr)
        self.assertNotIn("invalid choice", invalid.stderr)

    def test_interactive_menu_selects_either_access_mode(self):
        self.enterContext(patch.object(install.os, "geteuid", return_value=0))
        self.enterContext(patch.object(install.platform, "system", return_value="Linux"))
        self.enterContext(patch.object(install.sys.stdin, "isatty", return_value=True))
        self.enterContext(patch.object(install, "INSTALL_RUNTIME", self.state))
        self.enterContext(patch.object(install, "secure_dir"))
        connect = self.enterContext(patch.object(install, "connect", return_value=0))
        for selection, mode, preparation in [
            (["9", ""], "tunnel", "编辑该区域 DNS"),
            (["2"], "reverse-proxy", "本机可对公网提供 HTTP 和 HTTPS"),
        ]:
            with self.subTest(mode=mode), patch("builtins.input", side_effect=selection) as prompt, \
                    patch.object(install.sys, "stdout", new_callable=io.StringIO) as stdout:
                self.assertEqual(install.setup(["--hostname", "vela.example.test"]), 0)
                self.assertEqual(prompt.call_count, len(selection))
                self.assertEqual(connect.call_args.args[0].access, mode)
                self.assertEqual(connect.call_args.args[1], "vela.example.test")
                self.assertIn("选择 Telegram 小程序的接入方式", stdout.getvalue())
                self.assertIn(preparation, stdout.getvalue())
        with patch("builtins.input") as prompt, patch.object(install.sys, "stdout", new_callable=io.StringIO):
            self.assertEqual(install.setup(["--access", "tunnel", "--hostname", "vela.example.test"]), 0)
            prompt.assert_not_called()

    def test_launcher_reports_missing_files_in_chinese(self):
        launcher = module.with_name("vela-install-launcher.sh")
        result = subprocess.run(["bash", str(launcher)], capture_output=True, text=True, check=False)
        self.assertEqual(result.returncode, 1)
        self.assertIn("Vela 安装包不完整", result.stderr)

    def test_token_input_aborts_instead_of_echoing(self):
        import warnings

        with patch.object(install.getpass, "getpass", side_effect=lambda _prompt: warnings.warn(
                "test warning", install.getpass.GetPassWarning)):
            with self.assertRaisesRegex(install.SetupError, "无法隐藏令牌输入"):
                install.read_hidden("合成输入提示：")

    def test_maintenance_menu_preserves_existing_unrelated_file(self):
        with patch.object(install, "PANEL_DIR", self.state):
            menu = self.state / "vela"
            install.install_maintenance_menu(b"fixture")
            install.install_maintenance_menu(b"fixture")
            with self.assertRaisesRegex(install.SetupError, "路径已被其他文件占用"):
                install.install_maintenance_menu(b"other")
            self.assertEqual(menu.read_bytes(), b"fixture")
            self.assertEqual(menu.stat().st_mode & 0o777, 0o755)

    def test_chinese_maintenance_menu_dispatches_only_vela_unit_actions(self):
        self.enterContext(patch.object(maintain.platform, "system", return_value="Linux"))
        self.enterContext(patch.object(maintain.os, "geteuid", return_value=0))
        self.enterContext(patch.object(maintain.sys.stdin, "isatty", return_value=True))
        self.enterContext(patch.object(maintain, "verify_service", return_value="dev+vela-test"))
        properties = {"ActiveState": "active", "UnitFileState": "enabled"}
        self.enterContext(patch.object(maintain, "service_property", side_effect=properties.__getitem__))
        action = self.enterContext(patch.object(maintain, "command"))
        with patch("builtins.input", side_effect=["28", "2", "6", "8", "0"]), \
                patch.object(maintain.sys, "stdout", new_callable=io.StringIO) as stdout:
            maintain.run_menu()
        self.assertIn("查看当前设置", stdout.getvalue())
        self.assertIn("请输入菜单中显示的序号", stdout.getvalue())
        self.assertIn("运行状态：正在运行", stdout.getvalue())
        self.assertIn("开机启动：已开启", stdout.getvalue())
        self.assertEqual([call.args for call in action.call_args_list], [
            (maintain.SYSTEMCTL, "kill", "--kill-who=main", "--signal=USR1", maintain.SERVICE),
            (maintain.SYSTEMCTL, "enable", maintain.SERVICE),
        ])

    def test_service_verification_refuses_upstream_binary(self):
        self.enterContext(patch.object(maintain.Path, "lstat", return_value=SimpleNamespace(st_uid=0, st_mode=0o755)))
        self.enterContext(patch.object(maintain.Path, "is_symlink", return_value=False))
        self.enterContext(patch.object(maintain.Path, "is_file", return_value=True))
        self.enterContext(patch.object(maintain.Path, "is_dir", return_value=True))
        self.enterContext(patch.object(maintain, "service_property", return_value=f"{{ path={maintain.PROGRAM} ; }}"))
        action = self.enterContext(patch.object(maintain, "command", return_value="3.4.0"))
        with self.assertRaisesRegex(maintain.MaintenanceError, "未识别为 Vela"):
            maintain.verify_service()
        action.assert_called_once_with(str(maintain.PROGRAM), "-v")

    def test_short_maintenance_command_refuses_unrelated_file(self):
        shortcut = self.state / "bin-vela"
        with patch.object(install, "MAINTENANCE_COMMAND", shortcut), patch.object(install, "PANEL_DIR", self.state):
            self.assertTrue(install.install_maintenance_command())
            self.assertEqual(shortcut.readlink(), self.state / "vela")
            self.assertFalse(install.install_maintenance_command())
            shortcut.unlink()
            shortcut.write_text("合成已有程序", encoding="utf-8")
            with self.assertRaisesRegex(install.SetupError, "已有其他程序使用 vela 命令"):
                install.install_maintenance_command()
            self.assertEqual(shortcut.read_text(encoding="utf-8"), "合成已有程序")

    def test_upgrade_executes_only_the_verified_copy(self):
        payload = b"#!/usr/bin/env bash\nexit 0\n__VELA_GZIP_PAYLOAD__\nfixture"
        package = self.state / "fixture release.sh"
        package.write_bytes(payload)
        expected = hashlib.sha256(payload).hexdigest()
        execute = self.enterContext(patch.object(maintain.subprocess, "run"))
        execute.side_effect = lambda args, **_opts: self.assertEqual(Path(args[1]).read_bytes(), payload)
        tempfile_factory = tempfile.TemporaryDirectory
        self.enterContext(patch.object(maintain.tempfile, "TemporaryDirectory",
            side_effect=lambda **opts: tempfile_factory(prefix=opts["prefix"], dir=self.state)))
        with patch.object(maintain.sys, "stdout", new_callable=io.StringIO):
            with patch("builtins.input", side_effect=[str(package), "0" * 64]):
                with self.assertRaisesRegex(maintain.MaintenanceError, "校验失败"):
                    maintain.upgrade("dev+vela-test")
            execute.assert_not_called()
            with patch("builtins.input", side_effect=[str(package), expected, "升级"]):
                maintain.upgrade("dev+vela-test")
        self.assertEqual(execute.call_args.args[0][0], maintain.BASH)
        staged = Path(execute.call_args.args[0][1])
        self.assertNotEqual(staged, package)
        self.assertFalse(staged.exists())

    def test_failed_rollback_restores_current_database_and_program(self):
        app = self.state / "program"
        database = self.state / "database"
        app.mkdir()
        database.mkdir()
        program = app / "x-ui"
        program.write_bytes(b"current program")
        (database / "x-ui.db").write_bytes(b"current database fixture")
        (database / "x-ui.db-wal").write_bytes(b"current log fixture")
        old = app / "vela-backup-app.old"
        old.mkdir()
        (old / "x-ui").write_bytes(b"old program")
        (old / "x-ui.db").write_bytes(b"old database fixture")
        self.enterContext(patch.object(maintain, "PROGRAM", program))
        self.enterContext(patch.object(maintain, "change_lock", side_effect=nullcontext))
        self.enterContext(patch.object(maintain, "select_backup", return_value=old))
        self.enterContext(patch.object(maintain, "panel_pid", return_value="1234"))
        self.enterContext(patch.object(maintain, "active_database", return_value=database))
        self.enterContext(patch.object(maintain, "listeners", return_value={"127.0.0.1:2053"}))
        self.enterContext(patch.object(maintain.os, "chown"))
        system = self.enterContext(patch.object(maintain, "command"))
        start = self.enterContext(patch.object(maintain, "start_verified"))

        def start_check(_expected):
            if start.call_count == 1:
                self.assertEqual(program.read_bytes(), b"old program")
                self.assertFalse((database / "x-ui.db-wal").exists())
                raise maintain.MaintenanceError("合成启动失败")
            self.assertEqual(program.read_bytes(), b"current program")

        start.side_effect = start_check
        with patch("builtins.input", return_value="回滚"), patch.object(maintain.sys, "stdout", new_callable=io.StringIO):
            with self.assertRaisesRegex(maintain.MaintenanceError, "回滚前的 Vela 已恢复运行"):
                maintain.rollback("dev+vela-test")
        self.assertEqual(start.call_count, 2)
        self.assertEqual(system.call_count, 2)
        self.assertEqual((database / "x-ui.db").read_bytes(), b"current database fixture")
        self.assertEqual((database / "x-ui.db-wal").read_bytes(), b"current log fixture")

    def test_uninstall_archives_service_and_preserves_data(self):
        app = self.state / "app"
        app.mkdir()
        program = app / "x-ui"
        program.write_bytes(b"fixture program")
        unit = self.state / "x-ui.service"
        unit.write_bytes(b"fixture systemd config")
        data = self.state / "x-ui.db"
        data.write_bytes(b"fixture database")
        self.enterContext(patch.object(maintain, "UNIT_FILE", unit))
        self.enterContext(patch.object(maintain, "PROGRAM", program))
        self.enterContext(patch.object(maintain, "change_lock", side_effect=nullcontext))
        self.enterContext(patch.object(maintain, "root_owned_file", side_effect=lambda path: path == unit))
        values = {"FragmentPath": str(unit), "UnitFileState": "enabled", "ActiveState": "active"}
        self.enterContext(patch.object(maintain, "service_property", side_effect=lambda name, _unit=None: values[name]))
        self.enterContext(patch.object(maintain.os, "chown"))
        system = self.enterContext(patch.object(maintain, "command"))
        system.side_effect = [None, subprocess.CalledProcessError(1, "合成重载失败"), None, None, None]
        with patch("builtins.input", return_value="卸载"), patch.object(maintain.sys, "stdout", new_callable=io.StringIO):
            with self.assertRaisesRegex(maintain.MaintenanceError, "恢复到卸载前的状态"):
                maintain.uninstall("dev+vela-test")
            self.assertEqual(unit.read_bytes(), b"fixture systemd config")
            self.assertEqual(program.read_bytes(), b"fixture program")
            self.assertEqual(system.call_args_list[-2].args, (maintain.SYSTEMCTL, "enable", "x-ui.service"))
            self.assertEqual(system.call_args_list[-1].args, (maintain.SYSTEMCTL, "start", "x-ui.service"))
            system.reset_mock(side_effect=True)
            maintain.uninstall("dev+vela-test")
        self.assertFalse(unit.exists())
        self.assertFalse(program.exists())
        self.assertEqual(data.read_bytes(), b"fixture database")
        backups = list(app.glob("vela-uninstall.*"))
        self.assertEqual(len(backups), 2)
        for backup in backups:
            self.assertEqual((backup / "x-ui.service").read_bytes(), b"fixture systemd config")
            self.assertEqual((backup / "x-ui").read_bytes(), b"fixture program")
        self.assertEqual([call.args for call in system.call_args_list], [
            (maintain.SYSTEMCTL, "disable", "--now", "x-ui.service"),
            (maintain.SYSTEMCTL, "daemon-reload"),
        ])


if __name__ == "__main__":
    unittest.main()
