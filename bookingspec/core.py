"""Work in local dates for recurrence, elapsed minutes for appointment slots."""

import re
from collections import Counter
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone
from functools import wraps
from typing import Any
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

UTC = timezone.utc
LIMIT = 10000
DAY = r"[0-9]{4}-[0-9]{2}-[0-9]{2}"
CLOCK = r"[0-9]{2}:[0-9]{2}"
LOCAL = DAY + "T" + CLOCK + r"(?::[0-9]{2})?"
INSTANT = (
    DAY + "T" + CLOCK + r"(?::[0-9]{2}(?:\.[0-9]{1,6})?)?(?:Z|[+-](?:[01][0-9]|2[0-3]):[0-5][0-9])"
)


class InvalidCase(ValueError):
    """A schedule or observation cannot be interpreted unambiguously."""


@dataclass(frozen=True)
class Report:
    """Each discrepancy is a UTC instant. Duplicates list only the surplus copies."""

    zone: str
    kind: str
    expected_count: int
    observed_count: int
    missing: tuple[str, ...]
    unexpected: tuple[str, ...]
    duplicates: tuple[str, ...]

    @property
    def ok(self) -> bool:
        return not (self.missing or self.unexpected or self.duplicates)

    def as_dict(self) -> dict:
        return {
            "ok": self.ok,
            "kind": self.kind,
            "zone": self.zone,
            "expected_count": self.expected_count,
            "observed_count": self.observed_count,
            "missing": list(self.missing),
            "unexpected": list(self.unexpected),
            "duplicates": list(self.duplicates),
        }


def _fields(obj, required, optional=()):
    if not isinstance(obj, Mapping) or not all(isinstance(k, str) for k in obj):
        raise InvalidCase("Expected a JSON object with string keys.")
    missing = set(required) - set(obj)
    if missing:
        raise InvalidCase("Missing required fields (" + ", ".join(sorted(missing)) + ").")
    extra = set(obj) - set(required) - set(optional)
    if extra:
        raise InvalidCase("Unrecognised fields (" + ", ".join(sorted(extra)) + ").")


def _integer(value, name, limit):
    if type(value) is not int or not 1 <= value <= limit:
        raise InvalidCase(f"{name} must be an integer from 1 to {limit}.")
    return value


def _parse(value, field, pattern, converter):
    if isinstance(value, str) and re.fullmatch(pattern, value):
        try:
            return converter(value)
        except ValueError:
            pass
    raise InvalidCase(f"Invalid {field}. Check the date, time and required offset.")


def _instant(value, field):
    def parse_offset(s):
        # Python 3.9 and 3.10 accept only three or six fractional digits.
        if "." in s:
            s = re.sub(r"\.[0-9]+", lambda m: m[0].ljust(7, "0"), s)
        return datetime.fromisoformat(s.replace("Z", "+00:00"))

    return _parse(value, field, INSTANT, parse_offset).astimezone(UTC)


def _iso(t):
    return t.astimezone(UTC).isoformat().replace("+00:00", "Z")


def _zone(name):
    if not isinstance(name, str) or not re.fullmatch(r"[A-Za-z0-9_.+/-]+", name):
        raise InvalidCase("Use an IANA zone name such as Europe/London.")
    try:
        return ZoneInfo(name)
    except (ZoneInfoNotFoundError, ValueError, OSError) as error:
        raise InvalidCase(
            f"Unknown or unavailable zone {name!r}. Check the name or install tzdata."
        ) from error


def _resolve(wall, zone):
    # A gap has no round-trip instant. A repeated time has two distinct ones.
    choices = set()
    for fold in (0, 1):
        instant = wall.replace(tzinfo=zone, fold=fold).astimezone(UTC)
        if instant.astimezone(zone).replace(tzinfo=None) == wall:
            choices.add(instant)
    if len(choices) != 1:
        reason = "ambiguous" if choices else "nonexistent"
        raise InvalidCase(
            f"{wall.isoformat()} is {reason} in {zone.key}. Specify an unambiguous schedule."
        )
    return choices.pop()


def _availability(case, zone):
    _fields(
        case,
        ("kind", "zone", "date", "opens", "closes", "slot_minutes"),
        ("step_minutes", "busy", "observed"),
    )
    d = _parse(case["date"], "date", DAY, date.fromisoformat)
    opening, closing = [_parse(case[k], k, CLOCK, time.fromisoformat) for k in ("opens", "closes")]
    if closing <= opening:
        raise InvalidCase("closes must be later than opens on the same local day.")
    start, stop = [_resolve(datetime.combine(d, t), zone) for t in (opening, closing)]
    length = timedelta(minutes=_integer(case["slot_minutes"], "slot_minutes", 1440))
    step = timedelta(
        minutes=_integer(case.get("step_minutes", case["slot_minutes"]), "step_minutes", 1440)
    )
    busy = case.get("busy", [])
    if not isinstance(busy, list) or len(busy) > LIMIT:
        raise InvalidCase(f"busy must be an array with at most {LIMIT} intervals.")
    blocks = []
    for i, pair in enumerate(busy):
        if not isinstance(pair, list) or len(pair) != 2:
            raise InvalidCase(f"busy[{i}] must contain a start and an end.")
        a, b = (_instant(x, f"busy[{i}][{j}]") for j, x in enumerate(pair))
        if b <= a:
            raise InvalidCase(f"busy[{i}] must end after it starts.")
        blocks.append((a, b))
    blocks.sort()
    # Advance past finished blocks. Ends are exclusive, so adjacent slots are valid.
    i = 0
    while stop - start >= length:
        while i < len(blocks) and blocks[i][1] <= start:
            i += 1
        if i == len(blocks) or blocks[i][0] >= start + length:
            yield start
        start += step


def _recurrence(case, zone):
    _fields(case, ("kind", "zone", "start", "frequency", "until"), ("interval", "observed"))
    wall = _parse(case["start"], "start", LOCAL, datetime.fromisoformat)
    until = _instant(case["until"], "until")
    freq = case["frequency"]
    if freq not in ("daily", "weekly"):
        raise InvalidCase("frequency must be daily or weekly.")
    days = _integer(case.get("interval", 1), "interval", 366) * (7 if freq == "weekly" else 1)
    last_day = until.astimezone(zone).date()
    count = 0
    while wall.date() <= last_day:
        instant = _resolve(wall, zone)
        if instant > until:
            break
        count += 1
        if count > LIMIT:
            raise InvalidCase(f"More than {LIMIT} starts. Shorten the series.")
        yield instant
        if (last_day - wall.date()).days < days:
            break
        wall += timedelta(days=days)


def _expected(case):
    if not isinstance(case, Mapping):
        raise InvalidCase("Expected one schedule object.")
    zone = _zone(case.get("zone"))
    if case.get("kind") == "availability":
        return list(_availability(case, zone))
    if case.get("kind") == "recurrence":
        return list(_recurrence(case, zone))
    raise InvalidCase("kind must be availability or recurrence.")


def _valid_range(fn):
    @wraps(fn)
    def checked(*args, **kwargs):
        try:
            return fn(*args, **kwargs)
        except OverflowError as error:
            raise InvalidCase("Date falls outside the supported range.") from error

    return checked


@_valid_range
def expected_starts(case: Mapping[str, Any]) -> list:
    """Return the UTC schedule independently of any observed values."""
    return [_iso(t) for t in _expected(case)]


@_valid_range
def check(case: Mapping[str, Any]) -> Report:
    """Check observed timestamps as a multiset of instants. Input order is irrelevant."""
    expected = set(_expected(case))
    observed = case.get("observed")
    if not isinstance(observed, list) or len(observed) > LIMIT:
        raise InvalidCase(f"observed must be an array of at most {LIMIT} timestamps.")
    seen = Counter(_instant(value, f"observed[{i}]") for i, value in enumerate(observed))
    actual = set(seen)
    return Report(
        zone=case["zone"],
        kind=case["kind"],
        expected_count=len(expected),
        observed_count=len(observed),
        missing=tuple(map(_iso, sorted(expected - actual))),
        unexpected=tuple(map(_iso, sorted(actual - expected))),
        duplicates=tuple(_iso(t) for t in sorted(seen) for _ in range(seen[t] - 1)),
    )


def probe_dates(year: int, *zones: str) -> list:
    """Find local offset-change dates and the same weekday one week either side.

    Compare the final seconds of adjacent local dates. Include control dates
    across year boundaries. Supply host and server zones separately.
    """
    if type(year) is not int or not 2 <= year <= 9998:
        raise InvalidCase("year must be between 2 and 9998.")
    if not 1 <= len(zones) <= 32:
        raise InvalidCase("Provide between one and 32 time zones.")
    days = set()
    for name in zones:
        zone = _zone(name)
        day = date(year, 1, 1)

        def offset(d, zone=zone):
            return datetime.combine(d, time(23, 59, 59), tzinfo=zone).replace(fold=1).utcoffset()

        previous = offset(day - timedelta(days=1))
        while day.year == year:
            current = offset(day)
            if current != previous:
                days.update(day + timedelta(days=delta) for delta in (-7, 0, 7))
            previous = current
            day += timedelta(days=1)
    return [d.isoformat() for d in sorted(days)]
