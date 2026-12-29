import test from "node:test";
import { strict as assert } from "node:assert";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { loadPyodide } from "pyodide";
import { connect } from "../dist/engine.mjs";
import { reminderCase, reminderDays } from "../dist/chatham.mjs";
import { agendaPair, weekends } from "../dist/agenda.mjs";
import { cronCase, cronWeek } from "../dist/node-cron.mjs";
const run = connect(await loadPyodide(), new Uint8Array(readFileSync("dist/runtime/engine.zip")));
const cases = JSON.parse(readFileSync("dist/recordings.json"));
const sample = cases["baseline/2026-03-08/13:00"];
const wheels = ["bookingspec", "tzdata"].map((name) =>
  resolve(
    ".cache",
    readdirSync(".cache").find((f) => f.startsWith(name + "-") && f.endsWith(".whl")),
  ),
);
function verify(input) {
  const raw = JSON.stringify(input);
  const { report, rows, error } = run(raw);
  assert.equal(error, undefined);
  const { stdout, stderr, status } = spawnSync(
    "python3",
    ["-B", "-m", "bookingspec", "check", "-", "--json"],
    {
      input: raw,
      encoding: "utf8",
      env: { ...process.env, PYTHONPATH: wheels.join(":"), PYTHONTZPATH: "" },
    },
  );
  assert.equal(status, report.ok ? 0 : 1, stderr);
  assert.deepEqual(JSON.parse(stdout), report);
  assert.equal(rows.filter((s) => s[2]).length, report.expected_count);
  assert.equal(
    rows.reduce((sum, s) => sum + s[3], 0),
    report.observed_count,
  );
  return { report, rows };
}
const week = {
  first: "2027-01-04", last: "2027-01-10", frequency: "daily", clock: "09:00", zone: "UTC",
};
function paste(dates, rule = {}) {
  return run(JSON.stringify({ ...week, ...rule, dates }), true);
}
function verifyList(dates, rule) {
  const output = paste(dates, rule);
  assert.equal(output.error, undefined);
  assert.deepEqual(verify(output.converted), { report: output.report, rows: output.rows });
  return output;
}
test("Pasting just Monday still checks the entire declared week", () => {
  const { report, assumed } = verifyList("2027-01-04");
  assert.equal(assumed, 1);
  assert.equal(report.missing.length, 6);
  assert.equal(report.missing[0], "2027-01-05T09:00:00Z");
  assert.equal(report.missing.at(-1), "2027-01-10T09:00:00Z");
  assert.equal(verifyList("2027-01-04", { frequency: "weekly" }).report.ok, true);
  assert.equal(verifyList("2027-01-10").report.missing[0], "2027-01-04T09:00:00Z");
});
test("Pasted rows can be unordered, blank or separated by Windows line endings", () => {
  const { report, assumed } = verifyList(" 2027-01-06 09:00 \r\n\r\n2027-01-04\r\n2027-01-05T10:00:00+01:00\r\n",
    { last: "2027-01-06" });
  assert.equal(report.ok, true);
  assert.equal(assumed, 1);
});
test("Duplicate instants do not hide a missing date, even if the count matches", () => {
  const { report } = verifyList("2027-01-04\n2027-01-04T10:00+01:00", { last: "2027-01-05" });
  assert.equal(report.observed_count, report.expected_count);
  assert.deepEqual(report.duplicates, ["2027-01-04T09:00:00Z"]);
  assert.deepEqual(report.missing, ["2027-01-05T09:00:00Z"]);
});
test("Keep unexpected dates, late starts and fractional seconds", () => {
  const { report } = verifyList("2027-01-04 09:01:00.125\n2027-01-11", { last: week.first });
  assert.deepEqual(report.unexpected, ["2027-01-04T09:01:00.125000Z", "2027-01-11T09:00:00Z"]);
  assert.deepEqual(report.missing, ["2027-01-04T09:00:00Z"]);
});
test("Weekly dates stay at local time across a London clock change", () => {
  const { report, converted } = verifyList("2026-03-23\n2026-03-30 09:00", {
    frequency: "weekly", first: "2026-03-23", last: "2026-04-02", zone: "Europe/London",
  });
  assert.equal(report.ok, true);
  assert.deepEqual(converted.observed, ["2026-03-23T09:00:00Z", "2026-03-30T08:00:00Z"]);
});
test("The Chatham replay works with just two dates, including an offset change", () => {
  const { report } = verifyList("2026-09-26\n2026-09-28", {
    first: "2026-09-26", last: "2026-09-28", zone: "Pacific/Chatham", clock: "03:45",
  });
  assert.deepEqual(report.missing, ["2026-09-26T14:00:00Z"]);
});
test("Local gaps and folds are reported by line, explicit offsets remain distinct", () => {
  const rule = { zone: "America/New_York", first: "2026-11-01", last: "2026-11-01" };
  assert.match(paste("\n2026-11-01 01:30", rule).error, /Line 2.*ambiguous/);
  assert.match(paste("2026-03-08 02:30", rule).error, /Line 1.*nonexistent/);
  assert.match(paste("2026-11-01", { ...rule, clock: "01:30" }).error, /ambiguous/);
  const { report } = verifyList("2026-11-01T01:30-04:00\n2026-11-01T01:30-05:00", rule);
  assert.equal(report.unexpected.length, 2);
  assert.equal(report.duplicates.length, 0);
});
test("Pasted data cannot silently roll over or skip a bad line", () => {
  for (const bad of ["2027-02-29", "01/04/2027", "2027-01-04 25:00", "2027-01-04T09:00+01:67", "x"]) {
    assert.match(paste("2027-01-04\n\n" + bad).error, /Line 3/);
  }
  assert.match(paste("  \n ").error, /at least one date/);
  assert.match(paste(week.first, { last: "2027-01-03" }).error, /last date/);
  assert.match(paste(week.first, { zone: "Unknown/City" }).error, /zone/);
  assert.match(paste("2027-01-04\n".repeat(10001)).error, /10,000/);
  assert.match(paste(" ".repeat(2097153)).error, /2 MiB/);
});
test("All twelve article runs agree with the native CLI", () => {
  assert.equal(Object.keys(cases).length, 12);
  for (const [key, c] of Object.entries(cases)) {
    const { report } = verify(c);
    assert.equal(report.ok, key !== "baseline/2026-03-08/13:00", key);
    assert.equal(report.expected_count, c.opens === "12:00" ? 24 : 20);
    assert.equal(report.observed_count, report.expected_count);
  }
});
test("The two apparent twenties differ at both edges in local time", () => {
  const { rows } = verify(sample);
  const times = (filter) => rows.filter(filter).map((s) => s[1].slice(11, 16));
  assert.deepEqual(
    times((s) => s[2] && !s[3]),
    ["13:00", "13:15", "13:30", "13:45"],
  );
  assert.deepEqual(
    times((s) => !s[2] && s[3]),
    ["18:00", "18:15", "18:30", "18:45"],
  );
  assert.equal(times((s) => s[2] && s[3]).length, 16);
});
test("Moving the opening later removes four slots on the proposal without adding any", () => {
  for (const mode of ["baseline", "proposed"]) {
    const origin = cases[mode + "/2026-03-08/12:00"].observed;
    const later = cases[mode + "/2026-03-08/13:00"].observed;
    assert.equal(origin.filter((t) => !later.includes(t)).length, mode === "baseline" ? 8 : 4);
    assert.equal(later.filter((t) => !origin.includes(t)).length, mode === "baseline" ? 4 : 0);
  }
});
test("Changing only the declared hours hides the mismatch in the article", () => {
  assert.equal(verify({ ...sample, opens: "14:00", closes: "19:00" }).report.ok, true);
});
test("Duplicate starts and equivalent offsets retain their meaning", () => {
  const { report } = verify({ ...sample, observed: [...sample.observed, "2026-03-08T14:00:00-04:00"] });
  assert.deepEqual(report.duplicates, ["2026-03-08T18:00:00Z"]);
});
test("A custom weekly meeting can cross the London clock change", () => {
  const { report } = verify({
    kind: "recurrence",
    zone: "Europe/London",
    start: "2026-03-23T09:00",
    frequency: "weekly",
    until: "2026-03-30T08:00Z",
    observed: ["2026-03-23T09:00:00Z"],
  });
  assert.deepEqual(report.missing, ["2026-03-30T08:00:00Z"]);
});
test("Empty output, a lunch break and ambiguous local time", () => {
  const c = {
    ...sample,
    zone: "Asia/Kathmandu",
    observed: [],
    busy: [["2026-03-08T14:00:00+05:45", "2026-03-08T15:00:00+05:45"]],
  };
  assert.equal(verify(c).report.missing.length, 16);
  assert.match(run(JSON.stringify({ ...sample, opens: "02:30" })).error, /nonexistent/);
  assert.match(run(JSON.stringify({ ...sample, date: "2026-11-01", opens: "01:30" })).error, /ambiguous/);
});
test("Reject malformed input, duplicate keys, unknown fields, unavailable zones and oversized files", () => {
  for (const raw of [
    "{",
    '{"zone":"UTC","zone":"UTC"}',
    JSON.stringify({ ...sample, zone: "Invalid/City" }),
    JSON.stringify({ ...sample, name: "unexpected" }),
    " ".repeat(2097153),
  ])
    assert.ok(run(raw).error);
});

const cron = JSON.parse(readFileSync("dist/node-cron.json"));
test("The article opens on the saved Monday-only recording with six missing starts", () => {
  const article = readFileSync("../articles/node-cron-roundtrip.md", "utf8");
  const raw = article.split("```json\n")[1].split("\n```")[0];
  assert.deepEqual(cronCase(cron["month-range"].reloaded, "daily"), JSON.parse(raw));
  assert.ok(article.includes("https://mailaustin37.github.io/bookingspec/#node-cron"));
});
test("Both saved ranges lose six mornings on the reviewed revision and none on the author's fix", () => {
  const week = Array.from({ length: 7 }, (_, i) => "2027-01-" + String(4 + i).padStart(2, "0") + "T09:00:00Z");
  for (const [key, survivor] of [["month-range", 0], ["weekday-range", 6]]) {
    const records = cron[key];
    for (const source of ["entered", "reloaded", "fixed"]) {
      const input = cronCase(records[source], "daily");
      const { report, rows } = verify(input);
      const saved = source === "reloaded";
      assert.deepEqual(input.observed, saved ? [week[survivor]] : week);
      assert.deepEqual(report.missing, saved ? week.filter((_, i) => i !== survivor) : []);
      assert.equal(report.ok, !saved);
      assert.deepEqual(cronWeek(rows).map((day) => day.state),
        week.map((_, i) => saved && i !== survivor ? "missing" : "match"));
    }
  }
  assert.equal(cron["month-range"].reloaded.expression, "0 0 9 * * 1");
  assert.equal(cron["weekday-range"].reloaded.expression, "0 0 9 10 * *");
});
test("Changing the rule leaves the seven calendar dates and the actual starts alone", () => {
  for (const [key, records] of Object.entries(cron)) {
    for (const [mode, recording] of Object.entries(records)) {
      const input = cronCase(recording, "weekly");
      assert.deepEqual(input.observed, cronCase(recording, "daily").observed);
      const { report, rows } = verify(input);
      const days = cronWeek(rows);
      assert.equal(days.length, 7);
      assert.equal(report.expected_count, 1);
      assert.equal(report.ok, key === "month-range" && mode === "reloaded");
      assert.equal(days.filter((day) => day.state === "extra").length, report.unexpected.length);
      if (key === "weekday-range" && mode === "reloaded") {
        assert.equal(report.observed_count, 1);
        assert.equal(days[0].state, "missing");
        assert.equal(days[6].state, "extra");
      }
    }
  }
});

const chatham = JSON.parse(readFileSync("dist/chatham.json"));
const minutes = Array.from({ length: 15 }, (_, i) => "03:" + (45 + i));
test("The article opens with the recorded 03:45 case", () => {
  const article = readFileSync("../articles/apscheduler-chatham.md", "utf8");
  const raw = article.split("```json\n")[1].split("\n```")[0];
  assert.deepEqual(reminderCase(chatham, "pr", "03:45"), JSON.parse(raw));
  assert.equal(Object.keys(chatham).length, 30);
});
test("Every valid Chatham start has a missing Sunday, a late control and a passing patch", () => {
  for (const time of minutes) {
    const offset = String(Number(time.slice(3)) - 45).padStart(2, "0");
    const due = "2026-09-26T14:" + offset + ":00Z";
    const late = "2026-09-26T15:" + offset + ":00Z";
    const original = reminderCase(chatham, "pr", time);
    assert.equal(original.start, "2026-09-26T" + time);
    for (const mode of ["pr", "elapsed", "patched"]) {
      const input = reminderCase(chatham, mode, time);
      assert.deepEqual({ ...input, observed: [] }, { ...original, observed: [] });
      const { report, rows } = verify(input);
      assert.equal(report.expected_count, 3);
      assert.equal(report.observed_count, mode === "pr" ? 2 : 3);
      assert.deepEqual(report.missing, mode === "patched" ? [] : [due]);
      assert.deepEqual(report.unexpected, mode === "elapsed" ? [late] : []);
      assert.equal(report.ok, mode === "patched");
      const days = reminderDays(rows);
      assert.equal(days.length, 3);
      assert.equal(days[1].expected.instant, due);
      assert.equal(days[1].expected.local, "2026-09-27T" + time + ":00+13:45");
      assert.equal(days[1].actual?.instant, { pr: undefined, elapsed: late, patched: due }[mode]);
      assert.equal(days[0].expected.instant, days[0].actual.instant);
      assert.equal(days[2].expected.instant, days[2].actual.instant);
      assert.equal(Date.parse(due) - Date.parse(days[0].expected.instant), 23 * 3600000);
    }
    assert.equal(original.observed.length, 2);
  }
});

const agenda = JSON.parse(readFileSync("dist/agenda.json"));

test("Tokyo's report and email coincide only on the host's clock-change Sunday", () => {
  for (const [weekend, affected] of [["2027-03-14", "New York"], ["2027-03-28", "London"]]) {
    for (const server of ["New York", "London", "UTC", "Tokyo"]) {
      const { report, email } = agendaPair(agenda, weekend, server, "30");
      const a = verify(report);
      const b = verify(email);
      assert.equal(a.report.observed_count, 3);
      assert.equal(a.report.expected_count, 3);
      assert.equal(b.report.ok, true);
      assert.equal(a.report.ok, affected !== server);
      const days = reminderDays(a.rows);
      const emails = reminderDays(b.rows);
      assert.equal(days[1].expected.local.slice(0, 10), weekend);
      const gap = days.map(({ actual }, i) =>
        (Date.parse(emails[i].actual.instant) - Date.parse(actual.instant)) / 60000);
      assert.deepEqual(gap, [60, server === affected ? 0 : 60, 60]);
      if (server === affected) {
        assert.deepEqual(a.report.missing, [weekend === "2027-03-14" ? "2027-03-13T17:30:00Z" : "2027-03-27T16:30:00Z"]);
        assert.deepEqual(a.report.unexpected, [emails[1].actual.instant]);
      }
    }
  }
});

test("Each selectable Agenda minute has two complete recordings and one fixed Tokyo rule", () => {
  for (const weekend of Object.keys(weekends)) {
    const affected = weekend === "2027-03-14" ? "New York" : "London";
    for (let i = 0; i < 60; i++) {
      const minute = String(i).padStart(2, "0");
      const reference = agendaPair(agenda, weekend, "UTC", minute);
      const changed = agendaPair(agenda, weekend, affected, minute);
      assert.deepEqual(changed.email, reference.email);
      assert.deepEqual({ ...changed.report, observed: reference.report.observed }, reference.report);
      assert.equal(run(JSON.stringify(reference.report)).report.ok, true);
      assert.equal(run(JSON.stringify(changed.email)).report.ok, true);
      const { report } = run(JSON.stringify(changed.report));
      assert.deepEqual(report.missing, [reference.report.observed[1]]);
      assert.deepEqual(report.unexpected, [changed.email.observed[1]]);
      assert.equal(report.observed_count, 3);
    }
  }
});
