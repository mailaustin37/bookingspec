// The rule comes from the report owner. Never infer it from the saved cron text.
export function cronCase(recording, frequency) {
  return {
    kind: "recurrence",
    zone: "UTC",
    frequency,
    start: "2027-01-04T09:00:00",
    until: "2027-01-10T23:59:00Z",
    observed: recording.observed,
  };
}

// Keep the whole week visible even when the test expects only Monday.
export function cronWeek(rows) {
  const byDate = new Map(rows.map(([instant, , expected, count]) => [
    instant.slice(0, 10), { time: instant.slice(11, 16), expected, count },
  ]));
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(Date.UTC(2027, 0, 4 + index));
    const run = byDate.get(date.toISOString().slice(0, 10));
    const expected = run?.expected;
    const actual = run?.count;
    return {
      date,
      expected: expected ? run.time : "Off",
      returned: actual ? run.time : expected ? "Missing" : "Off",
      state: expected ? (actual ? "match" : "missing") : (actual ? "extra" : "off"),
    };
  });
}
