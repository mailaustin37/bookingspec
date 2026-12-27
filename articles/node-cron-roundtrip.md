# How a daily cron job became a Monday job

By Augustine Nwabuwe

On Monday 4 January 2027 at 08:55 UTC, a daily report is due in five minutes. You save the schedule, reload it and check the next run. It still says 09:00. Would you ship it?

Both schedules agreed about Monday. I had to ask for the following run to see the problem. The original said Tuesday 5 January. The saved copy said Monday 11 January.

I was reviewing [spokodev’s pull request for kelektiv/node-cron](https://github.com/kelektiv/node-cron/pull/1070) at [484cd86](https://github.com/kelektiv/node-cron/commit/484cd86619aafed58a0d44297710e274a75d1ce1). You might know the library by its npm name, `cron`. I used [BookingSpec](https://github.com/mailaustin37/bookingspec) to compare a week of starts from the same revision, before and after saving the schedule.

[Replay the missing week](https://mailaustin37.github.io/bookingspec/#node-cron). Switch between **As entered**, **Reloaded** and **Author’s fix** to see which days survive.

## What changed when I saved it?

I took a schedule from [issue #1122](https://github.com/kelektiv/node-cron/issues/1122) and set it to 09:00 UTC. The first field here specifies seconds.

| Schedule | Expression | Runs from 4 to 10 January |
| --- | --- | --- |
| As entered | `0 0 9 1-31 * 1` | Monday through Sunday |
| Saved and reloaded | `0 0 9 * * 1` | Monday only |

The fourth field selects days 1 to 31 of the month. The last field selects Monday. Under the rule in this PR, when both fields are explicitly restricted, a match on **either** is enough. Tuesday 5 January qualifies because 5 falls within the range 1 to 31.

The [formatter](https://github.com/kelektiv/node-cron/blob/484cd86619aafed58a0d44297710e274a75d1ce1/src/time.ts#L478) sees every possible day of the month and writes `*`. That looks like a harmless shortcut. Read the result back and the day of the month is now unrestricted. Monday alone decides when the job runs.

To reproduce it, I called `toString()` on a `CronTime` object and used the result to create a second one, again in UTC. Keeping the original input string avoids this conversion.

## Which two schedules should the Action compare?

I used JavaScript to record each run the scheduler returned. Then I ran the [BookingSpec GitHub Action](https://github.com/mailaustin37/bookingspec/blob/345ac16ec3c988897fac054b4ec534abe24eef89/action.yml) comparison step locally. I gave it two recordings and one independent rule, a daily run at 09:00 UTC from Monday to Sunday.

In `regressions` mode, the Action fails when the second recording introduces a new discrepancy. I tried two ways of choosing the recordings.

| What I compared | What the Action reported |
| --- | --- |
| Old and proposed versions, both reloaded | Both missed six runs. The Action flagged them but let the check pass. |
| Same PR, original and reloaded | Only the reloaded job missed Tuesday to Sunday. The check failed. |

For this job, BookingSpec expected seven starts. It counted seven in the original and one in the saved copy. It listed 09:00 UTC on each day from 5 to 10 January as missing.

The revision I reviewed fixed the schedule as entered. The reload problem already existed, so a branch comparison alone could leave CI green. In `strict` mode, either comparison would have failed.

## Try changing the test

Open the [node-cron example](https://mailaustin37.github.io/bookingspec/#node-cron) with **Reloaded** selected. Leave the recording alone and change **Expected** from **Every day** to **Mondays only**. The check turns green. Switch back to **Every day** to see the six missing runs again.

To repeat the experiment in **Try your own JSON**, start with this case.

```json
{
  "kind": "recurrence",
  "zone": "UTC",
  "frequency": "daily",
  "start": "2027-01-04T09:00:00",
  "until": "2027-01-10T23:59:00Z",
  "observed": ["2027-01-04T09:00:00Z"]
}
```

You should see six missing starts. Change only `daily` to `weekly` and check again. It passes. You haven’t restored a single run. You’ve changed what the test expects.

That’s why I keep the intended schedule separate from the saved expression. If I’d used the saved text to decide what was due, Monday alone would have looked right.

## What else went missing?

I [shared two regression cases on the PR](https://github.com/kelektiv/node-cron/pull/1070#pullrequestreview-6516817115). The second swaps the roles of the fields. Pick the 10th of the month and all seven days of the week. After reloading, only the 10th survives.

Across 120 targeted schedules in four time zones, 40 lost starts after reloading. The 80 controls still matched. A local change that kept the explicit day range where it mattered restored all 252 missing starts.

## What happened after the review?

On 27 December 2026, [spokodev confirmed the problem](https://github.com/kelektiv/node-cron/pull/1070#issuecomment-8127856650) and [changed the formatter](https://github.com/kelektiv/node-cron/commit/02db5dcd953762bac50b030c52cd0a3e02619706). When replacing a full range with a wildcard would change the matching days, the formatter now writes out the individual days. The author wrote regression tests for both cases from my description.

I replayed the same 120 schedules against that commit. All 252 missing starts were back. Saving the schedule as a string or as a JSON array of fields gave the same runs as the original in every case. The PR was still open when I ran the check.

## What I’d keep in the test suite

The assertion I’d keep is simple. Start the test just after Monday’s run and ask both objects for the next one. Both should give you Tuesday, whatever text the formatter produces.

If your scheduler saves recurring jobs, try a week of your own. If the two calendars disagree, [share an example with invented dates](https://github.com/mailaustin37/bookingspec/issues/new). Which run disappeared first?
