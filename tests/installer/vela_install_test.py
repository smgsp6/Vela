import hashlib
import importlib.util
import json
import tempfile
import unittest
import zipfile
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import patch

module = Path(__file__).resolve().parents[2] / "scripts" / "vela-install.py"
spec = importlib.util.spec_from_file_location("vela_install", module)
install = importlib.util.module_from_spec(spec)
spec.loader.exec_module(install)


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
        self.systemctl.return_value = "not-found"

        def fake_fetch(_url, destination, _digest):
            with zipfile.ZipFile(destination, "w") as archive:
                for name in ("xray", "geoip.dat", "geosite.dat"):
                    archive.writestr(name, "fake runtime file")

        for name, value in {"PANEL_DIR": panel, "PANEL_CONFIG": config, "PANEL_DATA": data,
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

        with self.assertRaisesRegex(install.SetupError, "synthetic startup failure"):
            install.fresh_panel(options)
        self.assertFalse(panel.exists())
        self.assertFalse(config.exists())
        self.assertFalse(data.exists())
        self.assertEqual(list(units.iterdir()), [unrelated_unit])
        self.systemctl.assert_any_call(install.SYSTEMCTL, "disable", "--now", "x-ui.service", "vela-bbr.socket")
        self.systemctl.assert_any_call("/usr/sbin/userdel", "vela")

    def test_only_accepts_a_dns_hostname(self):
        self.assertEqual(install.checked_hostname("  Vela.Example.Test  "), "vela.example.test")
        for bad in ["127.0.0.1", "https://vela.example.test", "vela.example.test:443", "vela.example.test/foo"]:
            with self.assertRaises(install.SetupError):
                install.checked_hostname(bad)


if __name__ == "__main__":
    unittest.main()
