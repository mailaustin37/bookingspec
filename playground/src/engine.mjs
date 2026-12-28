// The browser and CLI import the same released BookingSpec package.
export function connect(py, archive) {
  py.unpackArchive(archive, "zip", { extractDir: "/work" });
  py.runPython(`
import sys, zoneinfo, json
from datetime import datetime
from collections import Counter
sys.path.insert(0, "/work")
zoneinfo.reset_tzpath(("/work/zones",))
from bookingspec import check, expected_starts
from bookingspec.__main__ import _unique, MAX_BYTES
from bookingspec.core import _instant, _iso
from date_list import date_list

def compare(raw, dates):
    try:
        if len(raw.encode("utf-8")) > MAX_BYTES:
            raise ValueError("Input exceeds 2 MiB.")
        case = json.loads(raw, object_pairs_hook=_unique)
        extra = {}
        if dates:
            case, assumed = date_list(case)
            extra = dict(converted=case, assumed=assumed)
        result = check(case)
        planned = expected_starts(case)
        actual = Counter(_iso(_instant(s,"observed")) for s in case["observed"])
        tz = zoneinfo.ZoneInfo(case["zone"])
        def clock(s):
            return datetime.fromisoformat(s.replace('Z','+00:00')).astimezone(tz).isoformat()
        instants = sorted(set(planned) | set(actual), key=lambda s: _instant(s, "start"))
        planned_set = set(planned)
        rows = [[s,clock(s),s in planned_set,actual[s]] for s in instants]
        return json.dumps(dict(report=result.as_dict(),rows=rows, **extra))
    except json.JSONDecodeError as exc:
        return json.dumps(dict(error=f"Line {exc.lineno}, column {exc.colno}. {exc.msg}"))
    except (ValueError, TypeError, RecursionError, OverflowError) as exc:
        return json.dumps(dict(error=str(exc)[:240]))
`);
  const compare = py.globals.get("compare");
  return (raw, dates = false) => JSON.parse(compare(raw, dates));
}
