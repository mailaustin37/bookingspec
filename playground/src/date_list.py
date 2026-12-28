"""Turn the playground's date list into a normal BookingSpec recurrence."""

import re
from datetime import date, datetime, time, timedelta

from bookingspec.core import (
    CLOCK, DAY, INSTANT, LIMIT, _instant, _iso, _parse, _resolve, _zone,
)


def _observation(value, clock, zone):
    # Never let the device's date format or time zone decide the result.
    if re.fullmatch(DAY, value):
        return _resolve(datetime.combine(date.fromisoformat(value), clock), zone), True
    value = value.replace(" ", "T", 1)
    if re.fullmatch(INSTANT, value):
        return _instant(value, "timestamp"), False
    if not re.fullmatch(DAY + "T" + CLOCK + r"(?::[0-9]{2}(?:\.[0-9]{1,6})?)?", value):
        raise ValueError("Use YYYY-MM-DD, optionally followed by a time such as 09:00.")
    return _resolve(datetime.fromisoformat(value), zone), False


def date_list(fields):
    first = _parse(fields["first"], "first date", DAY, date.fromisoformat)
    last = _parse(fields["last"], "last date", DAY, date.fromisoformat)
    if last < first:
        raise ValueError("The last date must be on or after the first date.")
    clock = _parse(fields["clock"], "run time", CLOCK, time.fromisoformat)
    try:
        zone = _zone(fields["zone"].strip())
    except ValueError as exc:
        raise ValueError("Choose a time zone such as UTC or Europe/London.") from exc
    frequency = fields["frequency"]
    # Anchor the inclusive cutoff at the final scheduled start. A weekly
    # check may end on a day when that wall time does not even exist.
    if frequency == "weekly":
        last -= timedelta(days=(last - first).days % 7)
    until = _resolve(datetime.combine(last, clock), zone)
    observed = []
    assumed = 0
    for number, line in enumerate(fields["dates"].splitlines(), 1):
        value = line.strip()
        if not value:
            continue
        if len(observed) >= LIMIT:
            raise ValueError(f"Use at most {LIMIT:,} starts.")
        try:
            instant, date_only = _observation(value, clock, zone)
        except (ValueError, OverflowError) as exc:
            reason = str(exc)
            if "ambiguous" in reason or "nonexistent" in reason:
                reason = reason.split(". Specify")[0] + ". Use a timestamp with an explicit offset."
            elif not reason.startswith("Use "):
                reason = "Check the calendar date, time and UTC offset."
            raise ValueError(f"Line {number}. {reason}") from exc
        observed.append(_iso(instant))
        assumed += date_only
    if not observed:
        raise ValueError("Paste at least one date or load the example.")
    return {
        "kind": "recurrence",
        "zone": zone.key,
        "frequency": frequency,
        "start": datetime.combine(first, clock).isoformat(),
        "until": _iso(until),
        "observed": observed,
    }, assumed
