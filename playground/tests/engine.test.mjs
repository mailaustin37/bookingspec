import test from "node:test";
import { strict as assert } from "node:assert";
import { readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
import { spawnSync } from "node:child_process";
import { loadPyodide } from "pyodide";
import { connect } from "../dist/engine.mjs";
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
