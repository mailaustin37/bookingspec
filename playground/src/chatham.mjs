// Use the recorded trigger output for both revisions. The middle option is
// the article's experiment: advance Saturday's instant by 24 elapsed hours.
export function reminderCase(cases, mode, time) {
  if (mode !== "elapsed") return cases[mode + "/" + time];
  const original = cases["pr/" + time];
  const [first, last] = original.observed;
  const late = new Date(Date.parse(first) + 24 * 3600000).toISOString().replace(".000Z", "+00:00");
  return { ...original, observed: [first, late, last] };
}

// Group by local calendar date even when displaying UTC. A late reminder
// must share a column with the start it was supposed to replace.
export function reminderDays(rows) {
  const days = new Map();
  for (const [instant, local, expected, count] of rows) {
    const date = local.slice(0, 10);
    if (!days.has(date)) days.set(date, {});
    const day = days.get(date);
    const start = { instant, local };
    if (expected) day.expected = start;
    if (count) day.actual = start;
  }
  return [...days.values()];
}
