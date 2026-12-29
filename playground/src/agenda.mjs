// The two jobs have independent daily rules. The server only selects a recording.
export const weekends = {
  "2027-03-14": { first: "2027-03-13", last: "2027-03-15", hour: 2 },
  "2027-03-28": { first: "2027-03-27", last: "2027-03-29", hour: 1 },
};

export function agendaPair(recordings, weekend, server, minute) {
  const { first, last, hour } = weekends[weekend];
  const samples = recordings[weekend];
  // Equal recordings are stored once. Only the host changing clocks differs.
  const starts = samples[server] ?? samples.reference;
  function job(h) {
    const time = "0" + h + ":" + minute;
    return {
      kind: "recurrence", frequency: "daily", zone: "Asia/Tokyo",
      start: first + "T" + time + ":00",
      until: last + "T23:59:00+09:00",
      observed: starts[time],
    };
  }
  return { report: job(hour), email: job(hour + 1) };
}
