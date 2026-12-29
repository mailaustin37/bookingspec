# BookingSpec

A booking page promises appointments from 13:00 to 18:00. Your test expects twenty 15-minute starts and gets twenty. But the first four are missing and the last four are outside opening hours.

BookingSpec checks **which appointments** a scheduler returned. It compares timestamps against a local schedule, then reports missing, unexpected and duplicate starts.

## Check a list of dates

**[Paste dates in your browser](https://mailaustin37.github.io/bookingspec/#paste-dates)** to check a daily or weekly schedule. No installation or JSON needed. Set the expected range, time and time zone independently of the results. Paste one start per line and choose **Check schedule**. Your list stays in the browser.

You can opt into [a short usage pilot](playground/README.md#optional-paste-dates-counters) on the hosted playground. Sharing is off by default. The counter receives only the names of actions you take.

Try **Load example**, then **Check schedule**. Tuesday 5 January is missing. Choose **Edit dates** and add `2027-01-05` on its own line. All seven dates now match. Change that entry to `2027-01-05 09:15` and check again. The count still matches, but Tuesday’s 09:00 run is missing and 09:15 is unexpected.

A date alone checks day coverage because BookingSpec assumes the scheduled time. Include actual times to catch early or late runs. [Supported formats and time zones](playground/README.md#paste-scheduled-dates) · [More complex schedules](#test-your-own-schedule)

## Replay four scheduling bugs

Try the [BookingSpec playground](https://mailaustin37.github.io/bookingspec/) without installing Python. The checker runs in your browser. You can download any case or replace the recorded starts with your own test data.

- **[Agenda jobs](https://mailaustin37.github.io/bookingspec/#agenda)**. A report is due at 02:30 in Tokyo. At 03:30 a second job emails it. Switch the server from **New York** to **UTC** and watch Sunday’s gap go from zero to 60 minutes. [Why did two Tokyo jobs get the same start time?](articles/agenda-server-timezone.md)
- **[node-cron schedules](https://mailaustin37.github.io/bookingspec/#node-cron)**. A report still runs on Monday at 09:00 after you save it. What happened to Tuesday? Compare **Reloaded** with **Author’s fix** to see all six missing runs return. [How a daily cron job became a Monday job](articles/node-cron-roundtrip.md)
- **[APScheduler reminders](https://mailaustin37.github.io/bookingspec/#apscheduler)**. Choose **Add 24 hours**. All three reminders appear, but Sunday’s is an hour late. Switch to **Proposed fix** and compare the same starts in UTC. [Why did APScheduler skip Sunday’s 03:45 run?](articles/apscheduler-chatham.md)
- **[Cal.diy slots](https://mailaustin37.github.io/bookingspec/#cal-diy)**. Select 18:45, then switch from **Original** to **Proposed fix**. Four appointments move inside working hours and the count stays the same. [20 slots expected, 20 returned. Four were wrong.](articles/cal-diy-appointments.md)

## Compare two revisions in GitHub Actions

The [Action development preview](action/README.md) compares the starts returned by two revisions against one schedule. It distinguishes a new problem from one that was already there, even when the number of appointments stays the same.

In the [Cal.diy example](examples/cal-diy/README.md), the change fixes eight schedules and introduces no new errors. Three schedules still differ from their expected starts. [View the workflow runs](https://github.com/mailaustin37/bookingspec/actions/workflows/cal-diy-preview.yml).

The [APScheduler example](examples/apscheduler/README.md) checks daily jobs on the Chatham Islands. When the clock jumped to 03:45, the earlier revision skipped every start from 03:45 to 03:59. The correction restores all 30 missing starts across the 2026 and 2027 clock changes. [View the workflow runs](https://github.com/mailaustin37/bookingspec/actions/workflows/apscheduler-preview.yml).

You can also compare two recordings from the same revision. In the [node-cron investigation](articles/node-cron-roundtrip.md), both branches lost the same runs after reloading. Comparing the original schedule with its saved copy exposed the regression. I ran the Action’s comparison step locally for this example.

Start with advisory mode. Your adapter supplies the schedule plan and both sets of actual starts. The Action writes the comparison to the job summary.

## Try it locally

Use Python 3.9 or later. To try the [development preview](https://github.com/mailaustin37/bookingspec/releases/tag/v0.1.0.dev1), run these commands in an active virtual environment.

```sh
python -m pip install https://github.com/mailaustin37/bookingspec/releases/download/v0.1.0.dev1/bookingspec-0.1.0.dev1-py3-none-any.whl
bookingspec demo
```

If you already have the source, run the demo from the project directory without installation.

```sh
python3 -m bookingspec demo
```

To install in a virtual environment on macOS or Linux, run the following commands in this directory.

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install .
bookingspec demo
```

The demo shows two intentional discrepancies and one passing control. There are no service calls or credentials. Time zones come from Python's [zoneinfo](https://docs.python.org/3/library/zoneinfo.html) using system rules when available. Windows installations include tzdata. If your system lacks zone files, install with `python -m pip install '.[tzdata]'`.

## Catch the missing Monday

A weekly London meeting starts at 09:00 on 23 March 2026. The next meeting is also at 09:00 local, but the UK has changed its clocks. A cutoff of 08:00 UTC on 30 March includes that second meeting. The saved result has only the first one.

```sh
bookingspec example london > case.json
bookingspec check case.json
```

The check returns 1 and reports the missing start in London time and UTC. Inspect the reference times, then run the passing control.

```sh
bookingspec expected case.json
bookingspec example london-control | bookingspec check - --json
```

To try this on your own scheduler, keep the intended schedule fixed and replace `observed` with the actual starts it returns. A developer testing a JavaScript service can pipe its JSON output into `bookingspec check -`. The source distribution includes a runnable Node.js adapter in `examples/rrule`.

## Find dates worth testing

A server in California can change its clocks while the person offering appointments in Lagos stays at UTC+1. Ask for both zones when choosing dates.

```sh
bookingspec dates 2026 Africa/Lagos America/Los_Angeles
```

The result includes 8 March and 1 November plus the same weekday a week before and after each transition. Run your scheduler separately under each server setting. The dates command selects inputs. It does not change the server clock or execute your scheduler. It detects net changes in the UTC offset between the ends of adjacent local days.

## Test your own schedule

Here is a complete input for a clinic with a half-hour break. The observed availability accidentally includes the break.

```json
{
  "kind": "availability",
  "zone": "Africa/Lagos",
  "date": "2026-07-06",
  "opens": "09:00",
  "closes": "10:30",
  "slot_minutes": 30,
  "busy": [["2026-07-06T09:30:00+01:00", "2026-07-06T10:00:00+01:00"]],
  "observed": ["2026-07-06T09:00:00+01:00", "2026-07-06T09:30:00+01:00", "2026-07-06T10:00:00+01:00"]
}
```

The report identifies 09:30 local as unexpected. The 09:00 appointment can end exactly when the break starts. The 10:00 appointment can begin exactly when it ends.

In a Python test, use the same object and assertions against the returned report.

```python
import json
from pathlib import Path
from bookingspec import check

case = json.loads(Path("case.json").read_text(encoding="utf-8"))
report = check(case)
assert report.ok, report.as_dict()
```

The assertion deliberately fails on the London example. Use `expected_starts(case)` for the reference UTC list, or `probe_dates(year, *zones)` for the clock-change test dates. Invalid input raises `InvalidCase`.

## Input and output

| Field | Meaning |
| --- | --- |
| `kind` | Either `availability` or `recurrence`. |
| `zone` | An IANA name, for example `Europe/London`. |
| `observed` | Array of actual starts with an explicit offset or Z. Required for check. Omit it for expected. |
| Availability | `date` as YYYY-MM-DD, `opens` and `closes` as HH:MM, and `slot_minutes` as a positive integer up to 1,440. |
| Optional availability settings | `step_minutes` defaults to the appointment duration. `busy` is an array of start and end pairs with explicit offsets. |
| Recurrence | `start` as a local YYYY-MM-DDTHH:MM with optional seconds, `frequency` as daily or weekly, and `until` as an inclusive instant with an explicit offset. Optional `interval` is an integer from 1 to 366, default 1. |

An observed timestamp such as `2026-03-30T08:00:00.25Z` can include up to six fractional digits. Order does not matter. Timestamps that represent the same instant compare equal even with different offsets. Each missing or unexpected time is reported once, with surplus copies reported separately as duplicates. The JSON report uses UTC. The terminal view shows up to eight entries per category. Use `--json` for the complete list.

| Exit code for check | Meaning |
| --- | --- |
| 0 | All starts match. |
| 1 | The recorded output differs from the declared schedule. |
| 2 | Invalid input, unavailable zone or unsupported case. |

Use one object per file, up to 2 MiB and 10,000 observed or expected starts. Unknown fields are rejected. Run `bookingspec example --help` for every saved example.

## What the checker assumes

- Availability covers one resource on a single local day. Durations and steps use elapsed minutes. The grid begins at opening, and only complete appointments fit. Busy intervals exclude their end.
- Recurrence preserves a local clock time on successive days or weeks. An occurrence exactly at the cutoff counts. This follows the inclusive boundary in [RFC 5545 section 3.3.10](https://datatracker.ietf.org/doc/html/rfc5545#section-3.3.10). The checker does not parse arbitrary iCalendar rules or implement exceptions, monthly patterns or all-day events.
- Ambiguous or nonexistent local endpoints and recurrence starts require review. Inside an availability window, a repeated hour can contain two distinct instants. Pin the same time-zone data in CI if exact reproducibility matters.
- The comparison tests the input contract. If your service applies buffers, capacity, travel or notice policies, account for them before comparing. A discrepancy alone cannot establish a production booking incident.

## Where the recordings came from

The examples contain synthetic times. The London pair uses locally recorded FullCalendar 7.2.0 rule and feed results. Toronto comes from a direct rrule 2.8.1 expansion, documented in [rrule #596](https://github.com/jkbrzt/rrule/issues/596#issuecomment-7910996125). The New York example uses Cal.diy at ae027bb. The two Lagos examples use the proposed revision 657853e with the process in Los Angeles, as described in [Cal.diy #30398](https://github.com/calcom/cal.diy/pull/30398#pullrequestreview-6439399479). The free-busy example is an invented passing control.

Run the Python tests with `python3 -m unittest discover -v`. If you try BookingSpec, [share a test case](https://github.com/mailaustin37/bookingspec/issues/new) with one invented schedule, the starts your system returned and whether the result changed a test. Keep names, appointment details, private URLs and credentials out of examples.

## License

MIT. See LICENSE.
