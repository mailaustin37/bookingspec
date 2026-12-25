# Comparing two Cal.diy revisions

The [example workflow](../../.github/workflows/cal-diy-preview.yml) uses the [BookingSpec Action](../../action/README.md) with synthetic schedules from the investigation of [Cal.diy PR #30398](https://github.com/calcom/cal.diy/pull/30398). It exercises date ranges and slots in isolation. No live calendar, database or booking account is used.

[View GitHub Actions runs](https://github.com/mailaustin37/bookingspec/actions/workflows/cal-diy-preview.yml). To run it in your own fork, enable Actions, select **BookingSpec Cal.diy comparison** and use **Run workflow** with `advisory`. The manual workflow compares the same two revisions each time.

## What to look for

| Provider | Server | Sunday | Expected starts | Before | After |
| --- | --- | --- | ---: | ---: | ---: |
| New York | UTC | 14 March 2027 | 20 | 20 | 20 |
| New York | London | 28 March 2027 | 20 | 0 | 0 |
| Lagos | Los Angeles | 14 March 2027 | 32 | 28 | 24 |

On 14 March in New York, the proposed change restores 13:00 through 13:45 and removes 18:00 through 18:45. On 28 March, the London process still skips the [whole New York afternoon](https://github.com/calcom/cal.diy/pull/30398#pullrequestreview-6502814437). In Lagos, removing four late starts improves the result despite the lower count. Eight early starts are still missing.

Across 54 schedule pairs the expected totals are 43 correct on both revisions, eight fixed, two improved, one unchanged failure and zero new errors. Advisory and regressions modes should complete with `attention`. Strict mode is expected to fail. The workflow's final verification step checks the known results for these pinned sources. That additional assertion belongs to the example alone.

## Reproduce locally

Use Git, curl, Node.js 24 with npm and Python 3.12 in a virtual environment. Run from the repository root. The first run needs access to the public dependencies and source snapshots.

```sh
export PYTHONTZPATH="" TZ=UTC
python3 -m pip install --only-binary=:all: --require-hashes -r examples/cal-diy/requirements.txt
(cd examples/cal-diy && npm ci --ignore-scripts --no-audit --no-fund)
python3 -I examples/cal-diy/sources.py
python3 -I examples/cal-diy/capture.py examples/cal-diy/results
python3 -I action/compare.py --plan examples/cal-diy/results/plan.json --base examples/cal-diy/results/base.json --head examples/cal-diy/results/head.json --mode advisory --report-dir examples/cal-diy/results
```

The script writes the plan, observations, summary and full report to `examples/cal-diy/results/`.

## How it works

[Source preparation](sources.py) checks six files per revision against [pinned Git blob IDs](sources.json). It uses Cal.diy's Day.js patch inside the example's local dependency directory. The two revisions are [56da01b4](https://github.com/calcom/cal.diy/tree/56da01b4b1664894b784aca636eccab0c56cc141) and [657853e5](https://github.com/arinpr/cal.diy/tree/657853e5de2d3ad7309b7aa09cfe8baa3c0d593f).

[The plan generator](capture.py) chooses nine dates around the 2027 clock changes, covering both provider schedules in three process zones. [The adapter](collect.mjs) runs each revision in a fresh Node process per server zone. It uses the same January clock, Sunday hours and 15-minute appointments on both sides. It disables telemetry and records only the returned starts.

The schedules have one interval, no travel, no busy periods and no overrides. They demonstrate specific differences in these functions. They cannot establish how often a real booking service encounters them.
