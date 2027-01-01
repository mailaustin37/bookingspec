# Why did two Tokyo jobs get the same start time?

By Augustine Nwabuwe

Suppose one job prepares a report at 02:30 every morning in Tokyo. A second job emails it at 03:30. How long does the first job have to finish?

I tried this on a proposed change to [Agenda](https://github.com/agenda/agenda), a Node.js job scheduler. For Sunday 14 March 2027, it returned **03:30 for both jobs**. I changed the server’s time zone from New York to UTC and got my hour back.

What puzzled me was the date. At 02:30 on Sunday in Tokyo, it was still 12:30 on Saturday in New York. The clocks there wouldn’t change until Sunday morning.

[Replay the two Tokyo jobs](https://mailaustin37.github.io/bookingspec/#agenda). Choose **UTC** under **Show in**. Both jobs move to Saturday evening, still zero minutes apart. Switch back to **Tokyo**, then choose **UTC** under **Run on**. The report now has an hour to finish.

## Whose clock skipped an hour?

[Blaxk-C137’s pull request](https://github.com/agenda/agenda/pull/1848) tackles a specific problem. When a job says “2:30am” and specifies Tokyo, Agenda should interpret that time in Tokyo, wherever the server runs. The [existing test](https://github.com/agenda/agenda/blob/c8b8168db8dff821dba7cf651908cae706527d87/packages/agenda/test/nextRunAt.test.ts#L130-L141) asks what should happen when a New York job requests a time that disappears as the clocks go forward.

What if the server skips an hour that exists in the job’s time zone?

I froze the clock at 00:15 in Tokyo on each date and asked Agenda for the next run. I repeated the check with the server set to UTC and to New York. All times in the table are Tokyo times.

| Tokyo date | Requested | UTC server | New York server |
| --- | ---: | ---: | ---: |
| Saturday 13 March | 02:30 | 02:30 | 02:30 |
| Sunday 14 March | 02:30 | 02:30 | **03:30** |
| Sunday 14 March | 03:30 | 03:30 | 03:30 |
| Monday 15 March | 02:30 | 02:30 | 02:30 |

## Where 02:30 became 03:30

At 00:15 on Sunday in Tokyo, the New York server’s clock read 10:15 on Saturday. The [code I tested](https://github.com/agenda/agenda/blob/c8b8168db8dff821dba7cf651908cae706527d87/packages/agenda/src/utils/nextRunAt.ts#L146-L175) needed to give the parser Tokyo’s idea of “today”. It copied Tokyo’s date and time into a JavaScript `Date` on the server. That gave the parser Sunday at 00:15 **in New York**.

The parser then tried to set the time to 02:30 on a date when [New York’s clocks jump from 01:59:59 to 03:00](https://www.timeanddate.com/time/change/usa/new-york?year=2027). JavaScript’s [setHours](https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/Date/setHours) moved the requested time forward an hour. The parser handed 03:30 to Luxon, which applied Tokyo’s time zone to the wrong hour.

For a plain time like “2:30am”, I’d keep the hour and minute as numbers until I could combine them with the date in Tokyo. As soon as the parser returns 03:30, how can the next step tell which of my two jobs I asked for?

## What BookingSpec caught

I recorded the times Agenda returned in separate Node.js processes. Then I ran the [BookingSpec GitHub Action’s comparison step](https://github.com/mailaustin37/bookingspec/blob/b8b029bd25ca624d8a30fcedaf5ca8df4f7ffd3c/action.yml) locally. I used the same Agenda revision, `c8b8168`, on both sides. Only the server’s time zone changed.

I told BookingSpec to expect a run every day at 02:30 in Tokyo. It worked out which starts were due and checked both recordings against that list.

Both recordings contained three starts. The UTC result matched exactly. On the New York host, BookingSpec marked Sunday’s 02:30 as missing and 03:30 as unexpected. Those two findings describe one late start.

I compared five three-day windows against UTC on each of three hosts. All 15 comparisons had the right counts. Four had a late start. New York and London each shifted one start in 2026 and one in 2027. When [London changed clocks on 28 March 2027](https://www.timeanddate.com/time/change/uk/london?year=2027), Tokyo’s 01:30 job moved to 02:30. The Tokyo host matched throughout.

I attached the [tests and reproduction instructions](https://github.com/user-attachments/files/36958299/agenda-1848-tokyo.zip) to [my review](https://github.com/agenda/agenda/pull/1848#issuecomment-8179370385). That left one question. What happened to the job already scheduled for 03:30?

## 180 jobs, 120 distinct start times

I tried a separate daily job for every minute from 01:00 through 03:59 in Tokyo. BookingSpec checked all 180 schedules from 13 to 15 March 2027. On the New York host, Saturday and Monday each gave me 180 distinct start times. Sunday gave me **120**.

Every job from 02:00 through 02:59 landed on the same minute as the job scheduled an hour later. The report and the email would both be due at 03:30. I tested the next-run calculation with invented schedules. I didn’t run a queue or send any reports.

## Try it with three lines

Open [Paste dates in BookingSpec](https://mailaustin37.github.io/bookingspec/#paste-dates). Choose **Every day** from 13 to 15 March 2027, set **Run time** to 02:30 and **Time zone** to Asia/Tokyo. Paste the New York server’s results into **Returned dates** and select **Check schedule**.

```text
2027-03-13 02:30
2027-03-14 03:30
2027-03-15 02:30
```

You’ll see **Count matches** and **Times differ**. Select **Edit dates**, remove the times from all three lines and check again. The dates match. BookingSpec fills in the scheduled time when you give it a date alone. You’ve just removed the evidence that Sunday’s report was late.

The test I’d keep freezes the clock at 00:15 in Tokyo and checks that the two jobs are due at 02:30 and 03:30. Run it once with the server set to UTC and again with it set to New York. Does the first job still have its hour?

If you try this with another scheduler, [share the two start times](https://github.com/mailaustin37/bookingspec/issues/new) and the server’s time zone.
