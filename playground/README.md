# BookingSpec playground

[Open the playground](https://mailaustin37.github.io/bookingspec/) to compare local schedules with recorded output. Choose [APScheduler reminders](https://mailaustin37.github.io/bookingspec/#apscheduler) or [Cal.diy slots](https://mailaustin37.github.io/bookingspec/#cal-diy).

For [the Chatham Islands investigation](../articles/apscheduler-chatham.md), select a time from 03:45 to 03:59. **PR #1147** misses Sunday. **Add 24 hours** puts it back an hour late. **Proposed fix** restores the requested local time. The UTC view changes both dates and times. Reset restores the selected example.

## Compare the Cal.diy runs

Select the last red slot at 18:45. Switch from **Original** to **Proposed fix**. The same time is now outside both lists. Toggle UTC to inspect the instant, or select a different Sunday to check the same working hours either side of the clock change.

**Try your own JSON** starts from the selected case. To reproduce the article's false pass, reset the example, open the editor and change only the declared hours to 14:00 and 19:00. This makes the comparison agree by changing the requirement. To check a real implementation, keep the requirement fixed and supply the starts from a synthetic run of that implementation.

The timeline covers the twelve recorded New York cases. The editor accepts BookingSpec availability and recurrence inputs and shows a text comparison, including up to 200 distinct instants. The totals cover the entire input. Downloading a case saves the input JSON for reuse with the CLI. Use invented data. The page runs the checks in a local browser worker and has no analytics, remote scripts or upload service.

## Rebuild

Use Node.js 24 and Python 3.9 or later on macOS or Linux. From this directory run the following commands.

```sh
npm ci --ignore-scripts
npm test
npm start
```

The build downloads SHA-256 pinned copies of the [BookingSpec development wheel](https://github.com/mailaustin37/bookingspec/releases/tag/v0.1.0.dev1) and tzdata 2026.6 on the first run. Rebuilds use the local cache. The tests compare the Pyodide results with the native CLI, then check controls, duplicate offsets, recurrences and invalid input. Open [the local preview](http://127.0.0.1:8774/) after starting the server. Use `python3 serve.py --port 0 --open` if that port is occupied.

## What the examples represent

The APScheduler recordings in [chatham.json](inputs/chatham.json) come from the [replay attached to the PR review](https://github.com/agronholm/apscheduler/pull/1147#pullrequestreview-6451692694). The replay saved all 15 valid minutes for each of two runs, on commit 27529dd and with the candidate patch applied locally. The 24-hour example is an experiment derived from Saturday’s result. It is never attributed to APScheduler. The engine checks every case against the same local rule for the chosen time.

The Cal.diy input file holds synthetic observations from the [original Cal.diy code](https://github.com/calcom/cal.diy/blob/ae027bb70e694e2d2c44569f398d6cbcee0389b1/packages/features/schedules/lib/date-ranges.ts#L64-L74) and [the PR revision](https://github.com/arinpr/cal.diy/blob/657853e5de2d3ad7309b7aa09cfe8baa3c0d593f/packages/features/schedules/lib/date-ranges.ts#L68-L73). Each run called the working-hours and slot functions with a UTC process, the host and invitee in New York, 15-minute intervals and durations, no busy periods, and a fixed January 2026 clock. The local scheduling window started at noon or 13:00 and ended at 18:00 on 1, 8 or 15 March 2026.

The build checks the 13:00 baseline for 8 March against the published example. Changing revisions selects recorded data. BookingSpec then recalculates the expected starts and differences in the browser. The page makes no requests to a live booking service.

## Distribution

GitHub Actions tests the package and the playground before publishing the contents of `playground/dist` to GitHub Pages. The site includes [licences and source links](https://mailaustin37.github.io/bookingspec/licenses/) for the bundled components.
