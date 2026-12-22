# Why did APScheduler skip Sunday’s 03:45 run?

By Augustine Nwabuwe

I asked APScheduler for the next three runs of a daily 03:45 reminder in the Chatham Islands. I got Saturday, Monday and Tuesday.

Sunday was the day the clocks went forward. They landed on 03:45 exactly.

I was using [BookingSpec](https://github.com/mailaustin37/bookingspec) to check a fix that feiiiiii5 proposed in [APScheduler PR #1147](https://github.com/agronholm/apscheduler/pull/1147). One of the tests covers Lord Howe Island, where the clock jumps from 01:59:59 to 02:30:00. Jobs scheduled for the second half of that hour should still run.

What happens if the clock skips the end of one hour and the beginning of the next?

## The first second after the jump

On Sunday 27 September 2026, [clocks in the Chatham Islands](https://www.timeanddate.com/time/change/new-zealand/chatham-islands?year=2026) went straight from 02:44:59 to 03:45:00. That made 03:44 and 03:45 an interesting pair of reminders. The first had no matching time on Sunday. The second was due the instant the clock changed.

I tested each time separately with APScheduler’s `CronTrigger`, starting on Saturday 26 September. The table shows Sunday’s results on [commit 27529dd](https://github.com/agronholm/apscheduler/commit/27529ddf4190a34ae63294b3c5d97552d61e6f92) and with my proposed change. I used invented schedules. No reminders were sent.

| Daily reminder | Sunday clock | PR #1147 | With local change |
| --- | --- | --- | --- |
| 03:00 | No such time | Skipped | Skipped |
| 03:44 | No such time | Skipped | Skipped |
| 03:45 | First valid minute | Skipped | 03:45 |
| 03:59 | Valid | Skipped | 03:59 |
| 04:00 | Valid | 04:00 | 04:00 |

## Why a 03:45 job depends on 03:00

If I’d tested only 03:00 and 04:00, both checks would have passed. So why was the trigger even looking at 03:00 when I’d asked for 03:45?

When the trigger selects the hour, it resets the minutes and seconds to zero. On Sunday that gives it a time that doesn’t exist. The [helper in the PR](https://github.com/agronholm/apscheduler/blob/27529ddf4190a34ae63294b3c5d97552d61e6f92/src/apscheduler/triggers/cron/__init__.py#L228-L250) converts it to a timestamp and back. The result is 04:00. The next chance to match the requested hour is now Monday.

My proposed change uses the two UTC offsets, +12:45 and +13:45, to find the jump. Subtract each offset from 03:00 and you get a window from 13:15 to 14:15 UTC on Saturday. A binary search inside that window finds the exact second the offset changes. That’s 14:00 UTC, or 03:45 on Sunday in Chatham. The trigger can now stop there or carry on to 03:59.

## What BookingSpec caught

I gave BookingSpec the local rule and the times APScheduler returned from Saturday to Monday. It worked out which starts to expect and flagged Sunday at 03:45 as missing. A separate check flagged 03:59. Did any of the minutes in between work?

I tested every minute from 03:00 to 03:59. BookingSpec [rejects nonexistent local times](https://github.com/mailaustin37/bookingspec/blob/966769a73cfe15e21366b828c9d5685c0c4e45ff/bookingspec/core.py#L103-L119), so I checked all 60 daily schedules independently by stepping through each minute in UTC and converting it to Chatham time.

BookingSpec checked the 15 daily schedules with a valid start on all three days, 03:45 to 03:59. **All 15 missed Sunday.** With the change, all 15 matched. The UTC check agreed on all 60.

The PR passed all 204 existing trigger and marshalling tests. I added tests for 03:45 and 03:59. Both failed. With the proposed change, all 206 passed. I attached the [reproducer and patches](https://github.com/user-attachments/files/36687136/apscheduler-chatham.zip) to [my review](https://github.com/agronholm/apscheduler/pull/1147#pullrequestreview-6451692694). I didn’t test APScheduler 3.x.

## Try it with one missing reminder

[Try the APScheduler example](https://mailaustin37.github.io/bookingspec/#apscheduler). Start with **PR #1147** at 03:45, then select **Add 24 hours** and **Proposed fix**. Switch to UTC to see why Sunday’s reminder falls on Saturday in UTC. Try 03:59 as well. The 24-hour option is a deliberate experiment. The other two options replay actual trigger output.

To do the exercise by hand, select **Reset**, choose **Try your own JSON**, replace the example with this recorded result and select **Check schedule**.

```json
{
  "kind": "recurrence",
  "zone": "Pacific/Chatham",
  "start": "2026-09-26T03:45",
  "frequency": "daily",
  "until": "2026-09-28T04:00:00+13:45",
  "observed": [
    "2026-09-25T15:00:00+00:00",
    "2026-09-27T14:00:00+00:00"
  ]
}
```

One start is missing. Try adding 24 hours to Saturday’s run. Choose **Edit JSON** and insert `"2026-09-26T15:00:00+00:00",` between the two entries in `observed`. Check again.

BookingSpec now says **Count matches** and **Times differ**. Sunday’s 03:45 reminder is still missing. The one you added would go out at 04:45, an hour late.

Change just that middle entry from `15:00` to `14:00` UTC and run the check again. All three match. Saturday’s and Sunday’s reminders are 23 hours apart.

What does your scheduler do at 03:44 and 03:45? [Share the times it returned](https://github.com/mailaustin37/bookingspec/issues/new) for this example.
