import hashlib
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / "action/compare.py"
FIRST = "2027-03-28T17:00:00Z"
NEXT = "2027-03-28T17:15:00Z"
LATE = "2027-03-28T17:30:00Z"


class ActionTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory(prefix="example with spaces ")
        self.addCleanup(tmp.cleanup)
        self.path = Path(tmp.name)
        rule = dict(kind="availability", zone="America/New_York", date="2027-03-28",
                    opens="13:00", closes="13:30", slot_minutes=15)
        self.plan = {"day": dict(process="Europe/London", schedule=rule)}

    def call(self, before, after, *, mode="advisory", expect=0, change=None):
        root = self.path
        raw = json.dumps(self.plan)
        (root / "plan").write_text(raw)
        for side, obs in (("base", before), ("head", after)):
            data = dict(plan_sha256=hashlib.sha256(raw.encode()).hexdigest(),
                        revision="1"*40 if side == "base" else "2"*40, side=side,
                        observations={"day": obs})
            if change and side == "head":
                change(data)
            (root / side).write_text(json.dumps(data))
        summary, outputs = root / "step summary", root / "outputs"
        command = [sys.executable, "-I", str(SCRIPT), "--mode", mode, "--plan", "plan",
                   "--base", "base", "--head", "head", "--report-dir", "reports"]
        run = subprocess.run(command, cwd=root, text=True, capture_output=True,
                             env={**os.environ, "GITHUB_STEP_SUMMARY": str(summary),
                                  "GITHUB_OUTPUT": str(outputs)})
        self.assertEqual(run.returncode, expect, run.stderr)
        self.assertFalse(run.stderr)
        self.assertEqual(run.stdout.strip(), summary.read_text(encoding="utf-8").strip())
        values = dict(line.split("=", 1) for line in outputs.read_text(encoding="utf-8").splitlines())
        if expect == 2:
            self.assertEqual(values, {"verdict": "invalid"})
            self.assertFalse((root / "reports/report.json").exists())
            self.assertNotIn("sensitive-text", run.stdout)
            return
        r = json.loads(Path(values["report"]).read_text(encoding="utf-8"))
        self.assertEqual(values["verdict"], r["verdict"])
        self.assertEqual(int(values["remaining"]), r["remaining"])
        self.assertEqual(int(values["pairs"]), 1)
        self.assertEqual(sum(r["counts"].values()), 1)
        self.assertEqual(r["verdict"] == "fail", bool(expect))
        return r["schedules"][0]

    def test_equivalent_offset_and_order_do_not_fail(self):
        row = self.call([FIRST, NEXT], [NEXT, "2027-03-28T13:00:00-04:00"], mode="strict")
        self.assertEqual(row["status"], "clean")

    def test_same_count_wrong_slot_is_a_regression(self):
        row = self.call([FIRST, NEXT], [NEXT, LATE], mode="regressions", expect=1)
        self.assertEqual(row["status"], "regressed")
        self.assertEqual([x["utc"] for x in row["introduced"]], [FIRST, LATE])

    def test_existing_error_changes_position(self):
        row = self.call([NEXT], [FIRST], mode="regressions", expect=1)
        self.assertEqual(row["resolved"][0]["utc"], FIRST)
        self.assertEqual(row["introduced"][0]["utc"], NEXT)

    def test_duplicate_count_is_preserved(self):
        row = self.call([FIRST, NEXT, NEXT], [FIRST, NEXT, NEXT, NEXT, NEXT], mode="regressions", expect=1)
        self.assertEqual(row["introduced"], [dict(kind="duplicates", utc=NEXT, count=2)])

    def test_no_starts_is_valid_evidence(self):
        row = self.call([], [], mode="regressions")
        self.assertEqual((row["status"], len(row["outstanding"])), ("unchanged", 2))

    def test_strict_blocks_old_problem(self):
        self.assertEqual(self.call([], [], mode="strict", expect=1)["status"], "unchanged")

    def test_advisory_shows_new_failure(self):
        self.assertEqual(self.call([FIRST, NEXT], [])["status"], "regressed")

    def test_partial_fix(self):
        self.assertEqual(self.call([], [NEXT], mode="regressions")["status"], "improved")

    def test_fix_with_same_count(self):
        self.assertEqual(self.call([NEXT, LATE], [FIRST, NEXT], mode="strict")["status"], "fixed")

    def test_different_schedule_fingerprint(self):
        self.call([], [], change=lambda obj: obj.update(plan_sha256="0"*64), expect=2)

    def test_dropped_schedule(self):
        self.call([], [], change=lambda obj: obj.update(observations={}), expect=2)

    def test_additional_schedule(self):
        self.call([], [], change=lambda obj: obj["observations"].update(other=[]), expect=2)

    def test_reversed_sides(self):
        self.call([], [], change=lambda obj: obj.update(side="base"), expect=2)

    def test_no_trusted_precomputed_status(self):
        self.call([], [], change=lambda obj: obj.update(ok=True), expect=2)

    def test_invalid_timestamp_stays_private(self):
        self.call([], ["sensitive-text"], expect=2)

    def test_wrong_policy(self):
        self.call([], [], mode="typo", expect=2)

    def test_absent_zone(self):
        self.plan["day"]["process"] = "Invalid/Region"
        self.call([], [], expect=2)

    def test_empty_plan(self):
        self.plan = {}
        self.call([], [], expect=2)

    def test_duplicate_keys(self):
        sys.path.insert(0, str(ROOT))
        try:
            from action.compare import read
            target = self.path / "duplicates"
            target.write_text('{"case":1,"case":2}')
            with self.assertRaises(ValueError):
                read(target)
        finally:
            sys.path.pop(0)

    def test_different_project_weekly_recurrence(self):
        self.plan["day"]["schedule"] = dict(kind="recurrence", zone="Europe/London",
            start="2027-03-21T09:00", frequency="weekly", until="2027-03-28T08:00:00Z")
        old = ["2027-03-21T09:00:00Z"]
        row = self.call(old, old + ["2027-03-28T08:00:00Z"], mode="strict")
        self.assertEqual(row["status"], "fixed")


if __name__ == "__main__":
    unittest.main()
