// Stream a real recurrence expansion into BookingSpec. Nothing connects to a calendar.
const { RRule } = require("rrule");
if (Intl.DateTimeFormat().resolvedOptions().timeZone !== "UTC") {
  console.error("Run this example with TZ=UTC.");
  process.exit(2);
}
const mode = process.argv[2] || "exact";
if (!["exact", "early"].includes(mode)) {
  console.error("Choose exact or early.");
  process.exit(2);
}
const until = mode === "exact" ? "2026-03-30T08:00:00Z" : "2026-03-30T07:59:59Z";
const cutoff = until.replace(/[-:]/g, "");
const rule = RRule.fromString(
  "DTSTART;TZID=Europe/London:20260323T090000\nRRULE:FREQ=WEEKLY;UNTIL=" + cutoff
);
const observed = rule.all().map(d => d.toISOString());
console.log(JSON.stringify({
  kind: "recurrence",
  zone: "Europe/London",
  start: "2026-03-23T09:00",
  frequency: "weekly",
  until,
  observed
}, null, 2));
