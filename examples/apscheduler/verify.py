"""Self-test this historical example, including starts outside the recurrence contract."""
import argparse
import json
import os
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo

ZONE = ZoneInfo("Pacific/Chatham")
SUNDAYS = ("2026-09-27", "2027-09-26")


def read(path):
    return json.loads(path.read_text(encoding="utf-8"))


def require(condition, message):
    if not condition:
        raise ValueError(message)


def verify(folder, report):
    reference = read(folder / "reference.json")
    plan = read(folder / "plan.json")
    data = read(report)
    rows = {row["id"]: row for row in data["schedules"]}
    expected = {"clean": 60, "fixed": 30, "improved": 0, "unchanged": 0, "regressed": 0}
    require(data["counts"] == expected and data["verdict"] == "clean"
            and data["pairs"] == 90 and data["remaining"] == 0, "Unexpected Action result")
    require(len(reference) == 180 and len(plan) == 90 and plan.keys() == rows.keys(),
            "Expected 90 complete recurrences and 90 gap checks")
    observed = {}
    for side in ("base", "head"):
        capture = read(folder / (side + ".json"))
        require(capture["revision"] == data[side], "Incorrect revision in report")
        observed[side] = capture["observations"]
        gaps = read(folder / (side + "-gaps.json"))
        require(gaps.keys() == reference.keys() - plan.keys(), "Incomplete gap checks")
        for key, times in gaps.items():
            require(times == reference[key] and len(times) == 2, f"Gap changed for {side} {key}")

    for key, row in rows.items():
        real = reference[key]
        actual = observed["head"][key]
        earlier = observed["base"][key]
        require(len(real) == 3 and actual == real, f"Proposed instants differ for {key}")
        require(row["expected"] == 3 and row["head"] == 3 and row["base"] == len(earlier),
                f"Wrong counts for {key}")
        require(not row["outstanding"] and not row["introduced"], f"Unexpected error for {key}")
        if any(day in key for day in SUNDAYS):
            missed = datetime.fromisoformat(real[1])
            local = missed.astimezone(ZONE)
            require(local.strftime("Chatham-%Y-%m-%d-%H%M") == key, f"Wrong local date for {key}")
            require(earlier == [real[0], real[2]] and row["status"] == "fixed",
                    f"Expected exactly the Sunday occurrence to be restored for {key}")
            require(row["resolved"] == [{"kind": "missing", "utc": missed.strftime("%Y-%m-%dT%H:%M:%SZ"),
                                         "count": 1}], f"Incorrect missing instant for {key}")
        else:
            require(earlier == real and row["status"] == "clean", f"Control changed for {key}")
    for day in SUNDAYS:
        require(all(f"Chatham-{day}-03{minute:02d}" in reference for minute in range(60)),
                f"Missing a minute for {day}")
    summary = """### APScheduler | Which Sunday starts came back?

The Date column in the comparison marks the Saturday when each three-day window starts.
These are the local dates of the restored appointments in Pacific/Chatham.

| Local Sunday | Starts restored | Schedules fixed |
| --- | --- | ---: |
| 27 September 2026 | 03:45 to 03:59 | 15 |
| 26 September 2027 | 03:45 to 03:59 | 15 |

All 60 neighbouring-week schedules stayed correct. A separate walk through real UTC minutes
confirmed that 03:00 to 03:44 never occurred on either Sunday. Both revisions correctly
skipped those times. These 90 gap checks are outside the Action totals.
"""
    print(summary)
    if os.getenv("GITHUB_STEP_SUMMARY"):
        with open(os.environ["GITHUB_STEP_SUMMARY"], "a", encoding="utf-8") as out:
            out.write(summary)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("folder", type=Path)
    parser.add_argument("report", type=Path)
    args = parser.parse_args()
    verify(args.folder, args.report)
