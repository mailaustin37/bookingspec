# BookingSpec playground

[Open the playground](https://mailaustin37.github.io/bookingspec/) to replay the recorded schedules from [20 slots expected, 20 returned. Four were wrong.](../articles/cal-diy-appointments.md)

## Compare the two runs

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

The input file holds synthetic observations from the [original Cal.diy code](https://github.com/calcom/cal.diy/blob/ae027bb70e694e2d2c44569f398d6cbcee0389b1/packages/features/schedules/lib/date-ranges.ts#L64-L74) and [the PR revision](https://github.com/arinpr/cal.diy/blob/657853e5de2d3ad7309b7aa09cfe8baa3c0d593f/packages/features/schedules/lib/date-ranges.ts#L68-L73). Each run called the working-hours and slot functions with a UTC process, the host and invitee in New York, 15-minute intervals and durations, no busy periods, and a fixed January 2026 clock. The local scheduling window started at noon or 13:00 and ended at 18:00 on 1, 8 or 15 March 2026.

The build checks the 13:00 baseline for 8 March against the published example. Changing revisions selects recorded data. BookingSpec then recalculates the expected starts and differences in the browser. The page makes no requests to a live booking service.

## Distribution

GitHub Actions tests the package and the playground before publishing the contents of `playground/dist` to GitHub Pages. The site includes [licences and source links](https://mailaustin37.github.io/bookingspec/licenses/) for the bundled components.
