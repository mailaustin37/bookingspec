"""Command line for local files and standard input."""

import argparse
import json
import sys
from datetime import datetime
from importlib.metadata import PackageNotFoundError, version
from importlib.resources import files
from zoneinfo import ZoneInfo

from .core import InvalidCase, check, expected_starts, probe_dates

SAMPLES = files("bookingspec").joinpath("samples")
MAX_BYTES = 2 * 1024 * 1024
try:
    VERSION = version("bookingspec")
except PackageNotFoundError:
    VERSION = "source checkout"


def _unique(pairs):
    obj = {}
    for k, v in pairs:
        if k in obj:
            raise InvalidCase(f"Duplicate field {k!r}.")
        obj[k] = v
    return obj


def _load(path):
    if path == "-":
        raw = sys.stdin.buffer.read(MAX_BYTES + 1)
    else:
        with open(path, "rb") as stream:
            raw = stream.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise InvalidCase("Input exceeds 2 MiB.")
    return json.loads(raw.decode("utf-8"), object_pairs_hook=_unique)


def _human(result):
    outcome = "PASS" if result.ok else "MISMATCH"
    print(
        f"{outcome}  {result.zone}  |  expected {result.expected_count}  |  observed {result.observed_count}"
    )
    zone = ZoneInfo(result.zone)
    for key in ("missing", "unexpected", "duplicates"):
        values = getattr(result, key)
        for value in values[:8]:
            local = datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(zone)
            print(f"  {key:<11} {local.isoformat()}  ({value})")
        if len(values) > 8:
            print(f"  {len(values) - 8} more {key} entries. Use --json to show all.")


def main(argv=None):
    parser = argparse.ArgumentParser(
        prog="bookingspec",
        description="Test the appointment times a scheduler returns.",
    )
    parser.add_argument("--version", action="version", version="%(prog)s " + VERSION)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("demo", help="Show known discrepancies from bundled schedules.")
    samples = commands.add_parser("example", help="Print one editable JSON case.")
    samples.add_argument(
        "name",
        choices=sorted(p.name[:-5] for p in SAMPLES.iterdir() if p.name.endswith(".json")),
    )
    dates = commands.add_parser("dates", help="Find clock changes and neighbouring control dates.")
    dates.add_argument("year", type=int)
    dates.add_argument("zones", nargs="+", metavar="ZONE")
    for name, description in [
        ("check", "Compare observed timestamps with the schedule."),
        ("expected", "Print the expected UTC timestamps as JSON."),
    ]:
        sub = commands.add_parser(name, help=description)
        sub.add_argument("file", help="JSON case file or - for standard input.")
        if name == "check":
            sub.add_argument("--json", action="store_true", help="Print a machine-readable report.")
    args = parser.parse_args(argv)
    try:
        if args.command == "dates":
            print(json.dumps(probe_dates(args.year, *args.zones), indent=2))
        elif args.command == "example":
            print(SAMPLES.joinpath(args.name + ".json").read_text(encoding="utf-8").strip())
        elif args.command == "demo":
            for case in ("london", "new-york", "london-control"):
                result = check(
                    json.loads(SAMPLES.joinpath(case + ".json").read_text(encoding="utf-8"))
                )
                print(f"{case}  {result.kind}")
                _human(result)
            print("Demo complete. Run bookingspec check for a test exit status.")
        else:
            case = _load(args.file)
            if args.command == "expected":
                print(json.dumps(expected_starts(case), indent=2))
            else:
                result = check(case)
                if args.json:
                    print(json.dumps(result.as_dict(), indent=2))
                else:
                    _human(result)
                return 0 if result.ok else 1
    except (ValueError, OSError, RecursionError) as exc:
        if getattr(args, "json", False):
            print(json.dumps({"error": str(exc)}), file=sys.stderr)
        else:
            print(f"Invalid input. {exc}", file=sys.stderr)
        return 2
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
