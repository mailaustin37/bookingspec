"""Run one pinned CronTrigger in its own Python process. No jobs are started."""
import json
import sys
from datetime import UTC, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo


def collect(root, requests):
    sys.path.insert(0, str(root))
    from apscheduler.triggers import cron

    if Path(cron.__file__).resolve() != root / "apscheduler/triggers/cron/__init__.py":
        raise RuntimeError("Unexpected APScheduler import")
    results = {}
    zone = ZoneInfo("Pacific/Chatham")
    for key, window in requests.items():
        first = datetime.fromisoformat(window["day"]).replace(tzinfo=zone) - timedelta(days=1)
        stop = (first + timedelta(days=3)).astimezone(UTC)
        trigger = cron.CronTrigger(hour=3, minute=window["minute"], timezone=zone, start_time=first)
        times = []
        for _ in range(8):
            candidate = trigger.next()
            if candidate is None:
                break
            if candidate.utcoffset() is None:
                raise ValueError("Expected an instant with a UTC offset")
            instant = candidate.astimezone(UTC)
            if instant >= stop:
                break
            # Keep duplicates. A repeated start can hide a missing one.
            times.append(instant.isoformat())
        else:
            raise RuntimeError("Too many daily starts in a three-day window")
        results[key] = times
    return results


if __name__ == "__main__":
    json.dump(collect(Path(sys.argv[1]).resolve(), json.load(sys.stdin)), sys.stdout)
