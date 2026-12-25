"""Recreate the Chatham review with the same requests for both APScheduler snapshots."""
import argparse
import hashlib
import json
import os
import re
import subprocess
import sys
import tarfile
from datetime import UTC, datetime, timedelta
from pathlib import Path, PurePosixPath
from tempfile import TemporaryDirectory
from urllib.request import urlopen
from zoneinfo import ZoneInfo

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))
from bookingspec import probe_dates

ZONE = ZoneInfo("Pacific/Chatham")


def write(path, data):
    path.write_text(json.dumps(data, indent=2, sort_keys=True) + "\n", encoding="utf-8")


def unpack(source, cache, target):
    revision = source["revision"]
    if not re.fullmatch("[0-9a-f]{40}", revision):
        raise ValueError("A full revision is required")
    archive = cache / (revision + ".tar.gz")
    if archive.exists():
        data = archive.read_bytes()
    else:
        with urlopen("https://codeload.github.com/agronholm/apscheduler/tar.gz/" + revision,
                     timeout=40) as response:
            data = response.read(10_000_001)
    if len(data) > 10_000_000 or hashlib.sha256(data).hexdigest() != source["sha256"]:
        raise ValueError("APScheduler archive differs from the pinned source")
    if not archive.exists():
        archive.write_bytes(data)
    prefix = PurePosixPath("apscheduler-" + revision, "src")
    with tarfile.open(archive, "r:gz") as files:
        for entry in files:
            path = PurePosixPath(entry.name)
            if not (entry.isfile() and path.is_relative_to(prefix / "apscheduler")
                    and path.suffix == ".py" and ".." not in path.parts):
                continue
            dest = target / path.relative_to(prefix)
            dest.parent.mkdir(parents=True, exist_ok=True)
            dest.write_bytes(files.extractfile(entry).read())


def real_minutes(first, stop):
    # Walking forward in UTC avoids constructing a wall time inside a clock gap.
    reference = {m: [] for m in range(60)}
    now = first.astimezone(UTC)
    while now < stop.astimezone(UTC):
        local = now.astimezone(ZONE)
        if local.hour == 3:
            reference[local.minute].append(now.isoformat())
        now += timedelta(minutes=1)
    return reference


def plan_windows():
    plan, requests, reference = {}, {}, {}
    for year in (2026, 2027):
        dates = [d for d in probe_dates(year, ZONE.key) if d >= f"{year}-09-01"]
        if len(dates) != 3:
            raise ValueError("Check the Chatham transition dates")
        for day in dates:
            first = datetime.fromisoformat(day).replace(tzinfo=ZONE) - timedelta(days=1)
            stop = first + timedelta(days=3)
            real = real_minutes(first, stop)
            # Replay the full hour on the transition weekend. On ordinary weekends
            # keep just the same 15 valid minutes as controls.
            for minute in range(0 if day == dates[1] else 45, 60):
                key = f"Chatham-{day}-03{minute:02d}"
                requests[key] = {"day": day, "minute": minute}
                reference[key] = real[minute]
                if len(real[minute]) != 3:
                    if len(real[minute]) != 2 or day != dates[1] or minute >= 45:
                        raise ValueError("Unexpected clock gap")
                    continue
                plan[key] = {"process": "UTC", "schedule": {
                    "kind": "recurrence", "zone": ZONE.key, "frequency": "daily",
                    "start": f"{first.date()}T03:{minute:02d}",
                    "until": (stop - timedelta(seconds=1)).isoformat(),
                }}
    return plan, requests, reference


def capture(output, cache, revisions):
    output.mkdir(parents=True, exist_ok=True)
    cache.mkdir(parents=True, exist_ok=True)
    plan, requests, reference = plan_windows()
    write(output / "plan.json", plan)
    fingerprint = hashlib.sha256((output / "plan.json").read_bytes()).hexdigest()
    write(output / "reference.json", reference)
    for side in ("base", "head"):
        source = revisions[side]
        with TemporaryDirectory() as temp:
            root = Path(temp).resolve()
            unpack(source, cache, root)
            run = subprocess.run(
                [sys.executable, "-I", "-B", str(HERE / "collect.py"), str(root)],
                cwd=root, input=json.dumps(requests), text=True, timeout=45,
                env={"TZ": "UTC", "PYTHONTZPATH": ""}, stdout=subprocess.PIPE, check=True,
            )
        observed = json.loads(run.stdout)
        if observed.keys() != requests.keys():
            raise ValueError("Missing or unexpected observations")
        gaps = {key: times for key, times in observed.items() if key not in plan}
        write(output / (side + "-gaps.json"), gaps)
        write(output / (side + ".json"), {
            "side": side, "revision": source["revision"], "plan_sha256": fingerprint,
            "observations": {key: observed[key] for key in plan},
        })
        print(f"{side} {source['revision'][:7]} | {len(plan)} Action cases | "
              f"{len(gaps)} UTC-only gap checks")


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("output", type=Path)
    parser.add_argument("--cache", type=Path, default=HERE / ".cache")
    args = parser.parse_args()
    if os.environ.get("TZ") != "UTC" or os.environ.get("PYTHONTZPATH") != "":
        raise SystemExit("Set TZ=UTC and PYTHONTZPATH='' to use the pinned timezone data")
    capture(args.output, args.cache, json.loads((HERE / "revisions.json").read_text()))
