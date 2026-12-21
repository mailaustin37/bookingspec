# Run a scheduler and check its output

This example runs the JavaScript rrule library locally and sends its actual return values to BookingSpec. No server, API key or calendar account is involved. The library is pinned to the version used for [issue #596](https://github.com/jkbrzt/rrule/issues/596#issuecomment-7910996125).

Use a current Node.js release with npm and an installed copy of BookingSpec. From this directory, install the locked dependencies, then run the earlier cutoff.

```sh
npm ci --ignore-scripts --no-audit --no-fund
TZ=UTC node capture.cjs early | bookingspec check -
```

There is one meeting and the check passes. Now move the cutoff forward one second.

```sh
TZ=UTC node capture.cjs exact | bookingspec check -
```

The second command should exit 1 with rrule 2.8.1. It misses 09:00 in London on 30 March 2026, which is 08:00 UTC. The process runs in UTC so the library's date representation is unambiguous in this example.

For an integration of your own, keep the intended local time and cutoff as inputs. Get the observed starts directly from your scheduler. Building the observed list with BookingSpec would remove the independent check. Use offsets or UTC timestamps, and keep private booking details out of the file.
