# 20 slots expected, 20 returned. Four were wrong.

By Augustine Nwabuwe

I moved opening time from noon to 13:00. Closing stayed at 18:00. A slot appeared at 18:45.

I was testing Cal.diy’s scheduling code for Sunday 8 March 2026, the day [New York moved its clocks forward](https://www.timeanddate.com/time/change/usa/new-york?year=2026). A test that counted slots would have passed. Five hours at four appointments an hour gave me exactly 20.

In [Cal.diy issue #30021](https://github.com/calcom/cal.diy/issues/30021), shafi-VM had already reported the one-hour shift. I wanted to see which appointment times the proposed fix would change.

## What disappeared when I opened an hour later?

I ran the working-hours and slot functions locally with the process set to UTC. The calendar was empty, with back-to-back 15-minute slots. The table shows New York time.

| Working hours | First start | Last start | Slots |
| --- | ---: | ---: | ---: |
| 12:00 to 18:00 | 12:00 | 17:45 | 24 |
| 13:00 to 18:00 | 14:00 | 18:45 | 20 |

I expected to lose the four starts from 12:00 through 12:45. I lost the whole of the 13:00 hour too. Then four new starts appeared at or after closing time. Losing eight and gaining four took the count from 24 to 20, exactly what a test would expect.

I repeated the 13:00 test on the Sundays either side, 1 and 15 March. Both returned 13:00 to 17:45. What was so special about 13:00 on 8 March?

## How 13:00 became 01:00

The [original calculation](https://github.com/calcom/cal.diy/blob/ae027bb70e694e2d2c44569f398d6cbcee0389b1/packages/features/schedules/lib/date-ranges.ts#L64-L74) started at midnight and added the hours and minutes specified by the host. To adjust for a clock change, it formatted the start time and read it back to check the UTC offset. The format used `hh`, the [12-hour clock in Day.js](https://day.js.org/docs/en/display/format), without AM or PM.

I logged the two lookups. The process read noon as 12:00 UTC and one in the afternoon as 01:00 UTC. New York had switched offsets at 07:00 UTC that morning. The noon lookup found the new offset of UTC−4. The 13:00 lookup found the old one, UTC−5.

For the 13:00 opening, the code kept 18:00 UTC instead of adjusting it to 17:00 UTC. In New York that meant 14:00. The closing time shifted by the same hour, so the window still lasted five hours.

## What BookingSpec caught

I packaged the scheduling checker from [my review](https://github.com/calcom/cal.diy/pull/30398#pullrequestreview-6439399479) as [BookingSpec](https://github.com/mailaustin37/bookingspec). It builds the expected list from the hours the host chose, then compares it with the starts the scheduler returned.

For the 13:00 opening, 16 starts matched. Here’s where the lists differed.

| Missing from the result | Offered outside working hours |
| --- | --- |
| 13:00, 13:15, 13:30, 13:45 | 18:00, 18:15, 18:30, 18:45 |

The 18:00 entry is easy to overlook. That’s when the 17:45 appointment should finish.

In [PR #30398](https://github.com/calcom/cal.diy/pull/30398), arinpr proposed [building each boundary directly](https://github.com/arinpr/cal.diy/blob/657853e5de2d3ad7309b7aa09cfe8baa3c0d593f/packages/features/schedules/lib/date-ranges.ts#L68-L73) from the local date, clock time and host’s time zone. I ran the check again on that revision. All 20 starts matched, from 13:00 to 17:45. Moving the opening time forward removed just the four noon slots. I used synthetic schedules throughout and made no live bookings.

## Try it with the recorded result

[Open the BookingSpec playground](https://mailaustin37.github.io/bookingspec/) and select the 18:45 slot on 8 March. Switch from **Original** to **Proposed fix**. What happened to 18:45? The count stays at 20, but the four starts at or after closing disappear and the missing 13:00 hour returns.

To repeat the check from the command line, [install the development preview](https://github.com/mailaustin37/bookingspec/tree/v0.1.0.dev1#try-it-locally) and run these commands in a new directory.

```sh
bookingspec example new-york > new-york.json
bookingspec check new-york.json
```

The first command saves the [recorded example](https://github.com/mailaustin37/bookingspec/blob/v0.1.0.dev1/bookingspec/samples/new-york.json). The second prints the differences in New York time and UTC and exits with status 1. You can replay this result without running Cal.diy.

Now try making the test pass without moving a single appointment. In a copy of the file, change `opens` to `14:00` and `closes` to `19:00`. Leave `observed` alone and check the copy. It passes.

That’s the trap I’d watch for in a test suite. If I take my expected hours from the window the scheduler has already calculated, I can end up checking the scheduler against its own mistake.

There’s a useful test here even without BookingSpec. On an empty calendar with the same closing time and the same 15-minute grid, move opening one hour later. **Which new slots appeared?** The answer should be none.

If you try this on your own scheduler, [share a small example](https://github.com/mailaustin37/bookingspec/issues/new) with invented hours and the starts you got back. Would your existing tests have caught the difference?
