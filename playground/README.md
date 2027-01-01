# BookingSpec playground

[Open the playground](https://mailaustin37.github.io/bookingspec/) to compare local schedules with recorded output. Choose [Agenda jobs](https://mailaustin37.github.io/bookingspec/#agenda), [node-cron schedules](https://mailaustin37.github.io/bookingspec/#node-cron), [APScheduler reminders](https://mailaustin37.github.io/bookingspec/#apscheduler) or [Cal.diy slots](https://mailaustin37.github.io/bookingspec/#cal-diy).

## Change the server’s time zone for a Tokyo job

[Why did two Tokyo jobs get the same start time?](../articles/agenda-server-timezone.md) follows a report and an email due an hour apart. Start on **14 Mar 2027** with the **New York** server. Under **Show in**, switch from **Tokyo** to **UTC**. The times change but the gap stays at zero. Switch back to **Tokyo**, then choose **UTC** under **Run on**. The hour returns. Try **28 Mar 2027** with **London** and choose any minute of the report’s hour. The email is always due an hour later.

**Download report case** saves the selected report’s three starts. To compare two servers in the JSON editor, leave the schedule and dates alone. Replace only the timestamps in `observed`.

## Save and reload a node-cron schedule

[How a daily cron job became a Monday job](../articles/node-cron-roundtrip.md) starts with a 09:00 report. Compare **As entered**, **Reloaded** and **Author’s fix**. The week stays fixed at 4 to 10 January 2027 in UTC. Change **Expected** to **Mondays only** to see how the original lost runs can escape a test. With that expectation, try the second expression. One run is expected and one comes back, but the dates disagree. Reset restores the first daily case.

## Paste scheduled dates

Choose [**Paste dates**](https://mailaustin37.github.io/bookingspec/#paste-dates) from any example. Set the first and last dates, repeat rule, time and time zone. The date range includes both ends. Weekly checks use the weekday of the first date. This is a separate check from the recordings.

Try **Load example** and **Check schedule**. Tuesday 5 January 2027 is missing. Choose **Edit dates**, add `2027-01-05` on a new line and check again. Order does not matter. BookingSpec counts duplicates and reports dates outside the range as unexpected.

Paste one start per line using invented dates. A date such as `2027-01-04` uses the scheduled time, so it only checks day coverage. To check punctuality, include the time, for example `2027-01-04 09:15`. Local times use the selected zone. For an exact instant, use `2027-01-04T09:00:00Z` or `2027-01-04T10:00+01:00`. For clock changes, use explicit offsets on observations and an unambiguous expected rule.

Use **Download case** to save the converted recurrence for the CLI. For several appointments on the same day, an empty result set or a more complex schedule, use **Try your own JSON**.

## Compare APScheduler reminders

For [the Chatham Islands investigation](../articles/apscheduler-chatham.md), select a time from 03:45 to 03:59. **PR #1147** misses Sunday. **Add 24 hours** puts it back an hour late. **Proposed fix** restores the requested local time. The UTC view changes both dates and times. Reset restores the selected example.

## Compare the Cal.diy runs

Select the last red slot at 18:45. Switch from **Original** to **Proposed fix**. The same time is now outside both lists. Toggle UTC to inspect the instant, or select a different Sunday to check the same working hours either side of the clock change.

**Try your own JSON** starts from the selected case. To reproduce the article's false pass, reset the example, open the editor and change only the declared hours to 14:00 and 19:00. This makes the comparison agree by changing the requirement. To check a real implementation, keep the requirement fixed and supply the starts from a synthetic run of that implementation.

The timeline covers the twelve recorded New York cases. The editor accepts BookingSpec availability and recurrence inputs and shows a text comparison, including up to 200 distinct instants. The totals cover the entire input. Downloading a case saves the input JSON for reuse with the CLI. Use invented data. All checks run in a local browser worker.

## Optional Paste dates counters

The hosted playground runs a 30-day pilot from 28 December 2026 at 21:50 UTC until 27 January 2027 at 21:50 UTC. Sharing starts off on every page load. Untick the box to stop. All checks and downloads work without it.

When enabled, the page sends a fixed event name to a Cloudflare Worker for each stage reached, at most once per page load. The stages are having the form open, checking the supplied example (including edits), checking another list and requesting a download after a date check. An invalid list does not count as a completed check.

The counter keeps aggregate totals by UTC day for up to 30 days. It does not collect schedule contents, results, cookies or visitor IDs. [Cloudflare](https://www.cloudflare.com/privacypolicy/) processes network information such as IP addresses. Turning sharing off cannot remove prior increments from an aggregate. These counts measure activity on consenting page loads. They cannot tell us how many people used the tool or whether they adopted it.

## Rebuild

Use Node.js 24 and Python 3.9 or later on macOS or Linux. The Agenda browser test uses Playwright with an installed copy of Google Chrome. From this directory run the following commands.

```sh
npm ci --ignore-scripts
npm test
npm start
```

The build downloads SHA-256 pinned copies of the [BookingSpec development wheel](https://github.com/mailaustin37/bookingspec/releases/tag/v0.1.0.dev1) and tzdata 2026.6 on the first run. Rebuilds use the local cache. The tests compare the Pyodide results with the native CLI, then check controls, duplicate offsets, recurrences and invalid input. Open [the local preview](http://127.0.0.1:8774/) after starting the server. Use `python3 serve.py --port 0 --open` if that port is occupied.

## What the examples represent

The [Agenda recordings](inputs/agenda.json) come from [c8b8168](https://github.com/agenda/agenda/blob/c8b8168db8dff821dba7cf651908cae706527d87/packages/agenda/src/utils/nextRunAt.ts#L146-L175). Each test froze the clock at 00:15 in Tokyo and asked for one next run on that date. We ran the same checks in four processes set to UTC, Asia/Tokyo, America/New_York and Europe/London. The three identical sets of results for each weekend share one entry called `reference`. The other entry is named for the server that changed clocks. The browser checks the report and email separately and measures the gap between their returned starts. The [original PR review](https://github.com/agenda/agenda/pull/1848#issuecomment-8179370385) includes the focused regression tests.

The [node-cron recordings](inputs/node-cron.json) use the npm package called cron. For each expression, the first two lists come from [484cd86](https://github.com/kelektiv/node-cron/commit/484cd86619aafed58a0d44297710e274a75d1ce1) before and after converting CronTime to a string and parsing it again in UTC. The third comes from the same save and reload on [the author’s change](https://github.com/kelektiv/node-cron/commit/02db5dcd953762bac50b030c52cd0a3e02619706). Each capture asked for successive starts from 08:55 UTC on 4 January until 23:59 UTC on 10 January. The browser recalculates the differences with BookingSpec. It does not run cron or send reports.

The APScheduler recordings in [chatham.json](inputs/chatham.json) come from the [replay attached to the PR review](https://github.com/agronholm/apscheduler/pull/1147#pullrequestreview-6451692694). The replay saved all 15 valid minutes for each of two runs, on commit 27529dd and with the candidate patch applied locally. The 24-hour example is an experiment derived from Saturday’s result. It is never attributed to APScheduler. The engine checks every case against the same local rule for the chosen time.

The Cal.diy input file holds synthetic observations from the [original Cal.diy code](https://github.com/calcom/cal.diy/blob/ae027bb70e694e2d2c44569f398d6cbcee0389b1/packages/features/schedules/lib/date-ranges.ts#L64-L74) and [the PR revision](https://github.com/arinpr/cal.diy/blob/657853e5de2d3ad7309b7aa09cfe8baa3c0d593f/packages/features/schedules/lib/date-ranges.ts#L68-L73). Each run called the working-hours and slot functions with a UTC process, the host and invitee in New York, 15-minute intervals and durations, no busy periods, and a fixed January 2026 clock. The local scheduling window started at noon or 13:00 and ended at 18:00 on 1, 8 or 15 March 2026.

The build checks the 13:00 baseline for 8 March against the published example. Changing revisions selects recorded data. BookingSpec then recalculates the expected starts and differences in the browser. The page makes no requests to a live booking service.

## Distribution

GitHub Actions tests the package and the playground before publishing the contents of `playground/dist` to GitHub Pages. The site includes [licences and source links](https://mailaustin37.github.io/bookingspec/licenses/) for the bundled components.
