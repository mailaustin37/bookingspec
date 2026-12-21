import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path


class CommandTest(unittest.TestCase):
    def run_cli(self, *args, data="", status=0, tz="UTC"):
        p = subprocess.run(
            [sys.executable, "-B", "-m", "bookingspec", *args],
            input=data,
            text=True,
            capture_output=True,
            env={**os.environ, "TZ": tz},
            timeout=20,
        )
        self.assertEqual(p.returncode, status, p.stderr)
        return p

    def test_example_to_check(self):
        payload = self.run_cli("example", "london").stdout
        r = self.run_cli("check", "-", "--json", data=payload, status=1)
        self.assertFalse(r.stderr)
        self.assertEqual(json.loads(r.stdout)["missing"], ["2026-03-30T08:00:00Z"])
        self.assertIn("09:00:00+01:00", self.run_cli("check", "-", data=payload, status=1).stdout)

    def test_expected_without_observed(self):
        case = json.loads(self.run_cli("example", "new-york").stdout)
        del case["observed"]
        raw = json.dumps(case)
        utc = self.run_cli("expected", "-", data=raw).stdout
        another = self.run_cli("expected", "-", data=raw, tz="America/Los_Angeles").stdout
        self.assertEqual(utc, another)
        case["observed"] = json.loads(utc)
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "example file.json"
            path.write_text(json.dumps(case), encoding="utf-8")
            result = self.run_cli("check", str(path), "--json")
            self.assertTrue(json.loads(result.stdout)["ok"])

    def test_demo(self):
        output = self.run_cli("demo").stdout
        self.assertIn("MISMATCH", output)
        self.assertIn("PASS", output)

    def test_control_dates(self):
        d = json.loads(self.run_cli("dates", "2026", "Europe/London").stdout)
        self.assertEqual(len(d), 6)
        self.assertIn("2026-03-29", d)
        self.assertIn("2026-10-25", d)

    def test_bad_files_and_malformed_json(self):
        for payload in ["", "null", "{", "[]", '{"kind":1,"kind":2}', "x" * 2097153]:
            r = self.run_cli("check", "-", "--json", data=payload, status=2)
            self.assertFalse(r.stdout)
            self.assertIn("error", json.loads(r.stderr))
        with tempfile.TemporaryDirectory() as folder:
            self.run_cli("check", str(Path(folder) / "no-file.json"), status=2)

    def test_sample_path_cannot_escape(self):
        self.run_cli("example", "../anything", status=2)
