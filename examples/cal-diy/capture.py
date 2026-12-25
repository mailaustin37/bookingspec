"""Build a test plan first, then collect two fresh sets of synthetic observations."""
import hashlib
import json
import os
import subprocess
import sys
from datetime import date, datetime, time, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parents[1]))
from bookingspec import probe_dates

SERVERS = ("UTC", "America/Los_Angeles", "Europe/London")
HOURS = {"America/New_York": ("13:00", "18:00"), "Africa/Lagos": ("09:00", "17:00")}


def write(path, data):
    path.write_text(json.dumps(data, indent=2, sort_keys=True) + "\n", encoding="utf-8")


def generate(output):
    dates = probe_dates(2027, *SERVERS, *HOURS)
    if len(dates) != 9 or "2027-03-28" not in dates:
        raise RuntimeError("Unexpected transition calendar, inspect the timezone data")
    plans, batches = {}, {}
    for server in SERVERS:
        batch = []
        for zone, (opens, closes) in HOURS.items():
            for day in dates:
                key = f"{server.rsplit('/',1)[-1]}-{zone.rsplit('/',1)[-1]}-{day}"
                case = dict(kind="availability", zone=zone, date=day, opens=opens,
                            closes=closes, slot_minutes=15)
                plans[key] = dict(process=server, schedule=case)
                # A local day can be shorter or longer than 24 hours.
                start = datetime.combine(date.fromisoformat(day), time(), ZoneInfo(zone))
                end = start + timedelta(days=1)
                bounds = {"from": start.astimezone(timezone.utc).isoformat(),
                          "to": end.astimezone(timezone.utc).isoformat()}
                batch.append(dict(id=key, **case, **bounds))
        batches[server] = batch
    output.mkdir(parents=True, exist_ok=True)
    plan_path = output / "plan.json"
    write(plan_path, plans)
    fingerprint = hashlib.sha256(plan_path.read_bytes()).hexdigest()
    pins = json.loads((HERE / "sources.json").read_text())
    captures = {}
    for side in ("base", "head"):
        observations = {}
        for server, batch in batches.items():
            proc = subprocess.run(["node", "collect.mjs", side], cwd=HERE, input=json.dumps(batch),
                                  env={**os.environ, "TZ": server}, stdout=subprocess.PIPE,
                                  text=True, check=True, timeout=45)
            data = json.loads(proc.stdout)
            if set(data) != {row["id"] for row in batch}:
                raise ValueError("Missing or unexpected observation")
            observations.update(data)
        captures[side] = dict(plan_sha256=fingerprint, revision=pins[side]["commit"],
                              side=side, observations=observations)
    for side, payload in captures.items():
        write(output / (side + ".json"), payload)
    print(f"Collected {len(plans)} schedule pairs across {len(dates)} dates in {len(SERVERS)} process zones.")


if __name__ == "__main__":
    generate(Path(sys.argv[1]))
