# Compare appointment starts in GitHub Actions

A change can restore four missing appointments and remove four late ones while the total stays at 20. BookingSpec checks each revision against the same local schedule, then reports which errors appeared, cleared or remained.

This is a development preview. Try [APScheduler](../examples/apscheduler/README.md) for daily jobs in Python or [Cal.diy](../examples/cal-diy/README.md) for appointment availability in TypeScript. The [Python library](../README.md) and the Action have separate release tags.

## Add a comparison

Use a Linux runner with Bash, Python 3.12 and IANA time zone data. The Action includes the checker. Node.js is only needed for the Cal.diy example. In your job, generate the following files first and then add this step.

```yaml
- name: Compare appointment starts
  uses: mailaustin37/bookingspec@action-v0.1.0-dev.2
  id: booking
  with:
    plan: results/plan.json
    base: results/base.json
    head: results/head.json
    mode: advisory
```

Paths are relative to the caller's workspace. For a locked dependency, replace the preview tag with its full commit SHA. The Action reads JSON and never checks out or executes your scheduler. Your test harness must run both revisions with the same schedule, clock, provider time zone and process time zone. Use invented inputs and keep private calendar data out of jobs and logs.

## Prepare the inputs

Write the plan once. Give every case a unique ID using letters, digits, dots, hyphens or underscores. The process is the server time zone. The provider's zone and local schedule belong under `schedule`. Both [availability and recurrence rules](../README.md#input-and-output) are supported. Omit `observed` from the plan.

```json
{
  "new-york-sunday": {
    "process": "Europe/London",
    "schedule": {
      "kind": "availability", "zone": "America/New_York",
      "date": "2027-03-28", "opens": "13:00", "closes": "13:30", "slot_minutes": 15
    }
  }
}
```

For each revision, save a JSON object with these fields.

| Field | Value |
| --- | --- |
| `side` | `base` for the earlier revision or `head` for the proposed revision |
| `revision` | The revision's lowercase hexadecimal commit ID, 7 to 64 characters |
| `plan_sha256` | SHA-256 hex digest of the exact plan file bytes, including whitespace |
| `observations` | Each plan ID mapped to an array of returned ISO timestamps with explicit offsets or Z |

The following small fixture creates both files from the plan above. Run it from the workspace root with the plan saved as `results/plan.json`. The two revisions are illustrative. Use the actual commit IDs and the unfiltered output of your scheduler for a real comparison.

```python
import hashlib
import json
from pathlib import Path

folder = Path("results")
digest = hashlib.sha256((folder / "plan.json").read_bytes()).hexdigest()
for side, revision, starts in [
    ("base", "1111111", ["2027-03-28T17:15:00Z", "2027-03-28T17:30:00Z"]),
    ("head", "2222222", ["2027-03-28T17:00:00Z", "2027-03-28T17:15:00Z"]),
]:
    capture = dict(side=side, revision=revision, plan_sha256=digest,
                   observations={"new-york-sunday": starts})
    (folder / f"{side}.json").write_text(json.dumps(capture), encoding="utf-8")
```

Both lists have two starts. The earlier version misses 13:00 in New York and offers 13:30 when the window has closed. The second version fixes both errors.

Keep duplicates. An empty array means the scheduler returned no starts. A missing case, duplicated key, invalid timestamp, wrong side or mismatched plan stops the check, even in advisory mode. Each input is limited to 8,000,000 bytes and a plan to 500 cases. The plan digest checks consistency. It cannot verify that the adapter ran the declared code.

## Choose a policy

| Mode | When valid data fails the step |
| --- | --- |
| `advisory` (default) | Never. Read the remaining errors in the summary. |
| `regressions` | Any new missing, unexpected or duplicate start, including one on a schedule that already failed. |
| `strict` | Any discrepancy on the proposed revision. |

Each discrepancy is matched by type, UTC instant and number of copies. The summary shows up to 25 rows in each section with times in the provider's zone. The JSON report retains all discrepancies.

Later steps can read `steps.booking.outputs.verdict` (`clean`, `attention`, `fail` or `invalid`). The counts are `pairs`, `clean`, `fixed`, `improved`, `unchanged`, `regressed` and `remaining`. The `report` output points to the complete JSON file on that runner for the rest of the job. Invalid comparisons do not generate a report. The Action does not post PR comments or upload the report.

Use a reviewed plan and isolate any untrusted code that produces observations. The comparison needs no secrets or write permissions. If a schedule changes intentionally, review the expected hours before comparing revisions.
