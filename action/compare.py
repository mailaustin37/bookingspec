"""Compare two captures against one plan. No scheduler code is executed by this step."""
import argparse
import hashlib
import json
import os
import re
import sys
from collections import Counter
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from bookingspec import check

MODES = ("advisory", "regressions", "strict")
KINDS = ("missing", "unexpected", "duplicates")
LABELS = {
    "clean": "Correct in both",
    "fixed": "Fixed",
    "improved": "Improved, still wrong",
    "unchanged": "Same errors remain",
    "regressed": "New errors",
}


def unique(pairs):
    obj = {}
    for key, value in pairs:
        if key in obj:
            raise ValueError("Duplicate JSON key")
        obj[key] = value
    return obj


def read(path):
    if not path.is_file() or path.stat().st_size > 8_000_000:
        raise ValueError("Expected a small JSON file")
    raw = path.read_bytes()
    parsed = json.loads(raw.decode("utf-8"), object_pairs_hook=unique)
    if not isinstance(parsed, dict) or not parsed:
        raise ValueError("Expected a nonempty object")
    return parsed, hashlib.sha256(raw).hexdigest()


def zone(name):
    if not isinstance(name, str) or not re.fullmatch(r"[a-zA-Z0-9._+/-]{1,80}", name):
        raise ValueError("Invalid zone")
    ZoneInfo(name)


def capture(path, side, fingerprint, plan):
    data, _ = read(path)
    if set(data) != {"plan_sha256", "revision", "side", "observations"}:
        raise ValueError("Unexpected capture schema")
    if data["side"] != side or data["plan_sha256"] != fingerprint:
        raise ValueError("Wrong comparison side or plan")
    if not re.fullmatch("[a-f0-9]{7,64}", data["revision"]):
        raise ValueError("Invalid revision")
    obs = data["observations"]
    if not isinstance(obs, dict) or obs.keys() != plan.keys():
        raise ValueError("Incomplete capture")
    return data


def differences(report):
    return Counter((kind, stamp) for kind in KINDS for stamp in getattr(report, kind))


def entries(delta):
    return [dict(kind=key[0], utc=key[1], count=count)
            for key, count in sorted(delta.items(), key=lambda p: (p[0][1], p[0][0]))]


def compare(plan_path, base_path, head_path, mode):
    if mode not in MODES:
        raise ValueError("Invalid policy")
    plan, fingerprint = read(plan_path)
    if len(plan) > 500:
        raise ValueError("At most 500 schedules per job")
    base = capture(base_path, "base", fingerprint, plan)
    head = capture(head_path, "head", fingerprint, plan)
    rows = []
    totals = dict.fromkeys(LABELS, 0)
    for key, spec in sorted(plan.items()):
        if not re.fullmatch("[a-zA-Z0-9_.-]{1,120}", key) or set(spec) != {"process", "schedule"}:
            raise ValueError("Invalid plan row")
        rule = spec["schedule"]
        if not isinstance(rule, dict) or "observed" in rule:
            raise ValueError("Keep observations outside the plan")
        zone(rule["zone"])
        zone(spec["process"])
        reports = [check(dict(rule, observed=source["observations"][key])) for source in (base, head)]
        before, after = map(differences, reports)
        added, removed = after - before, before - after
        if added:
            status = "regressed"
        elif after:
            status = "improved" if removed else "unchanged"
        else:
            status = "fixed" if before else "clean"
        totals[status] += 1
        rows.append(dict(id=key, date=rule.get("date", rule.get("start", "")[:10]),
                         provider=rule["zone"], process=spec["process"], status=status,
                         expected=reports[0].expected_count, base=reports[0].observed_count,
                         head=reports[1].observed_count, introduced=entries(added),
                         resolved=entries(removed), outstanding=entries(after)))
    remaining = len(rows) - totals["clean"] - totals["fixed"]
    block = (mode == "regressions" and totals["regressed"] > 0) or (mode == "strict" and remaining > 0)
    verdict = "fail" if block else ("attention" if remaining else "clean")
    return dict(base=base["revision"], head=head["revision"], plan_sha256=fingerprint, mode=mode,
                verdict=verdict, pairs=len(rows), remaining=remaining, counts=totals, schedules=rows)


def local(detail, provider):
    dt = datetime.fromisoformat(detail["utc"].replace("Z", "+00:00")).astimezone(ZoneInfo(provider))
    return f"{detail['kind']} {dt:%H:%M %z}"


def markdown(data):
    counts = data["counts"]
    messages = {"clean": "All proposed schedules match",
                "attention": "Review remaining differences",
                "fail": "Comparison failed the selected policy"}
    title = messages[data["verdict"]]
    lines = [f"## BookingSpec | {title}", "",
             f"Comparing `{data['base'][:8]}` with `{data['head'][:8]}` under `{data['mode']}` mode.",
             "", f"**{data['pairs']} schedules** · {counts['fixed']} fixed · "
             f"{counts['regressed']} with new errors · {data['remaining']} still incorrect", "",
             "| Outcome | Schedules |", "| --- | ---: |"]
    lines.extend(f"| {label} | {counts[key]} |" for key, label in LABELS.items())
    for heading, statuses in [("Still incorrect", ["regressed", "unchanged", "improved"]),
                              ("Fixed by the change", ["fixed"])]:
        subset = [row for status in statuses for row in data["schedules"] if row["status"] == status]
        if not subset:
            continue
        lines.extend(["", f"### {heading}", "", "Times use the provider's local clock and UTC offset.", "",
                      "| Date | Provider | Process | Outcome | Starts (expected / before / after) | Errors (before / after) | First difference |",
                      "| --- | --- | --- | --- | ---: | ---: | --- |"])
        for row in subset[:25]:
            issue = (row["introduced"] or row["outstanding"] or row["resolved"])[0]
            prefix = {"fixed": "resolved ", "regressed": "new "}.get(row["status"], "")
            now = sum(d["count"] for d in row["outstanding"])
            original = now - sum(d["count"] for d in row["introduced"]) + sum(d["count"] for d in row["resolved"])
            lines.append(f"| {row['date']} | {row['provider']} | {row['process']} | "
                         f"{LABELS[row['status']]} | {row['expected']} / {row['base']} / "
                         f"{row['head']} | {original} / {now} | {prefix}{local(issue, row['provider'])} |")
        if len(subset) > 25:
            lines.extend(["", f"Showing 25 of {len(subset)} rows. The JSON report contains the full list."])
    lines.extend(["", "A missing, unexpected or duplicate start counts as new if that error was absent "
                  "on the base revision, even when the total stays the same.", ""])
    return "\n".join(lines)


def emit(summary, values):
    print(summary, end="")
    for var, value in [("GITHUB_STEP_SUMMARY", summary),
                       ("GITHUB_OUTPUT", "".join(f"{k}={v}\n" for k, v in values.items()))]:
        if os.getenv(var):
            with open(os.environ[var], "a", encoding="utf-8") as f:
                f.write(value)


def main():
    parser = argparse.ArgumentParser()
    for field in ("plan", "base", "head", "report_dir"):
        parser.add_argument("--" + field.replace("_", "-"), type=Path, required=True)
    parser.add_argument("--mode", default="advisory")
    args = parser.parse_args()
    try:
        data = compare(args.plan, args.base, args.head, args.mode)
        message = markdown(data)
        args.report_dir.mkdir(exist_ok=True, parents=True)
        report = args.report_dir / "report.json"
        report.write_text(json.dumps(data, indent=2) + "\n", encoding="utf-8")
        (args.report_dir / "summary.md").write_text(message, encoding="utf-8")
    except (OSError, LookupError, TypeError, ValueError, OverflowError, RecursionError,
            AttributeError, ZoneInfoNotFoundError):
        emit("## BookingSpec | Incomplete comparison\n\nCheck the plan, matching revision files, "
             "schedule IDs, timestamps, timezone data and output directory. No verdict was calculated.\n",
             {"verdict": "invalid"})
        return 2
    emit(message, {"verdict": data["verdict"], "pairs": data["pairs"], **data["counts"],
                   "remaining": data["remaining"], "report": report.resolve()})
    return 1 if data["verdict"] == "fail" else 0


if __name__ == "__main__":
    sys.exit(main())
