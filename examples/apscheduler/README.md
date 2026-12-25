# Would the test catch the missing Sunday?

In [APScheduler PR #1147](https://github.com/agronholm/apscheduler/pull/1147#pullrequestreview-6451692694), a daily job at 03:45 on the Chatham Islands fired on Saturday and Monday. It skipped Sunday 27 September 2026, even though 03:45 was the first time the clock showed after 02:44:59.

This example runs APScheduler's actual CronTrigger from the [reviewed revision](https://github.com/agronholm/apscheduler/commit/27529ddf4190a34ae63294b3c5d97552d61e6f92) and the [author's correction](https://github.com/agronholm/apscheduler/commit/a4ee061497a63dc22a741b7c6014224cd96096ec). The comparison calls the BookingSpec Action in this repository. It uses synthetic schedules and never starts a scheduler service.

## Run it on GitHub

In Actions, select **BookingSpec APScheduler comparison**, then **Run workflow**. Select a mode and open the job summary after the run. The workflow runs only on manual request. It does not monitor upstream pull requests.

| Local 03:45 on Pacific/Chatham | Reviewed code | Corrected code |
| --- | --- | --- |
| Saturday 26 September 2026 | Present | Present |
| Sunday 27 September 2026 | Missing | Present |
| Monday 28 September 2026 | Present | Present |

The comparison's Date column gives the start of each three-day window. The final verification step lists the local Sundays on which starts were restored. The full JSON is available to later steps on the same runner through the Action's report output.

## What the checks cover

BookingSpec finds the September clock change in 2026 and 2027 and selects the preceding and following weekends as controls. Each daily rule covers Saturday to Monday. Each revision runs in a fresh Python process against the same plan. The runner uses UTC, and the trigger uses Pacific/Chatham.

* Compare each valid minute from 03:45 to 03:59. Across six weekends that gives 90 schedules. The reviewed code missed 15 Sunday starts per year. All 30 should return and the other 60 schedules should be correct in both revisions.
* Walk real UTC minutes independently and convert them to the local clock. On the two transition Sundays, 03:00 to 03:44 never occurred. The example checks the 90 corresponding schedules separately. A Saturday and a Monday are correct for each. Passing those rules to a checker that requires one unambiguous time per day would be misleading.
* Match the exact missing UTC instant for every restored start. For example, 03:45 on Sunday 27 September 2026 corresponds to 14:00 UTC on Saturday 26 September.

The Action's advisory mode reports differences, regressions mode blocks newly introduced errors and strict mode blocks all remaining errors. This pinned example also checks for the known historical outcome after a successful Action step. That extra check can fail even in advisory mode if the example changes.

## Run locally

From the repository root on a Unix-like system with Python 3.12, create a disposable virtual environment. The first run needs internet access for the locked wheels and source archives.

```sh
python3.12 -m venv .venv
. .venv/bin/activate
export TZ=UTC PYTHONTZPATH=""
demo=examples/apscheduler
out="$demo/results"
python3 -m pip install --only-binary=:all: --require-hashes -r "$demo/requirements.txt"
python3 -I "$demo/capture.py" "$out"
python3 -I action/compare.py --plan "$out/plan.json" --base "$out/base.json" \
  --head "$out/head.json" --mode strict --report-dir "$out"
python3 -I "$demo/verify.py" "$out" "$out/report.json"
```

The source archives are pinned in [revisions.json](revisions.json) and checked before loading any APScheduler code. Keep the revisions trusted and reviewed. The separate processes isolate imports only. They do not sandbox untrusted code.

To adapt this for a project, keep the shared plan and replace the example collector with the application's own scheduling call. Choose rules that match its promises to users. Replace the historical assertions with expectations for those rules. Keep the Action's comparison step unchanged.
