import { reminderCase, reminderDays } from "./chatham.mjs";
import { cronCase, cronWeek } from "./node-cron.mjs";
import { agendaPair, weekends } from "./agenda.mjs";

const byId = (id) => document.getElementById(id);
const show = (id, visible) => {
  byId(id).hidden = !visible;
};
const text = (id, value) => {
  byId(id).textContent = value;
};
const press = (id, pressed) => byId(id).setAttribute("aria-pressed", String(pressed));
function element(tag, value, cls) {
  const el = document.createElement(tag);
  if (value !== undefined) el.textContent = value;
  if (cls) el.className = cls;
  return el;
}
const two = (n) => String(n).padStart(2, "0");
const at = (minutes) => two(Math.floor(minutes / 60) % 24) + ":" + two(minutes % 60);
const editor = byId("editor");
const form = byId("customForm");
const fields = form.elements;
const dateFields = byId("dateFields");
let guided = false;
const noteStage = stage => window.dispatchEvent(new CustomEvent("bookingspec-stage", { detail: stage }));
let openDatesOnLoad = false;
let cases,
  chatham,
  cron,
  agenda,
  server = "New York",
  example,
  recording = "reloaded",
  mode = "pr",
  revision = "baseline",
  utc = false,
  data,
  slot = 4,
  q = 0,
  ready = false,
  worker;
const key = () => [revision, byId("date").value, byId("opens").value].join("/");
const clock = (row) => (utc ? row[0] : row[1]).slice(11, 16);
const modes = ["pr", "elapsed", "patched"];
const recordings = ["entered", "reloaded", "fixed"];
const isChatham = () => example === "apscheduler";
const isAgenda = () => example === "agenda";
const servers = [...document.querySelectorAll("#agendaControls button")];
const isCron = () => example === "node-cron";
const cronContext = "A daily report is due at 09:00 UTC. Compare the week before and after saving its schedule.";
const chathamContext =
  "A daily reminder in the Chatham Islands. On 27 September 2026, the clock jumped from 02:44:59 to 03:45:00.";
const newYorkContext = byId("context").textContent;
const examples = {
  "cal-diy": {
    title: "Cal.diy slots", article: "cal-diy-appointments", reset: "New York",
    question: "Where did 13:00 go?", context: newYorkContext,
  },
  apscheduler: {
    title: "APScheduler reminders", article: "apscheduler-chatham", reset: "Chatham",
    question: "Where did Sunday’s 03:45 go?", context: chathamContext,
  },
  "node-cron": {
    title: "node-cron schedules", article: "node-cron-roundtrip", reset: "node-cron",
    question: "Where did six runs go?", context: cronContext,
  },
  agenda: {
    title: "Agenda jobs", article: "agenda-server-timezone", reset: "Tokyo",
    question: "How far apart are the jobs?", context: "Two daily jobs in Tokyo, an hour apart.",
  },
};
function chooseExample() {
  const hash = location.hash.slice(1);
  openDatesOnLoad = hash === "paste-dates";
  example = openDatesOnLoad ? "node-cron" : Object.hasOwn(examples, hash) ? hash : "cal-diy";
  const info = examples[example];
  const aps = isChatham();
  const job = isCron();
  const pair = isAgenda();
  text("question", info.question);
  text("context", info.context);
  for (const link of document.querySelectorAll(".examples a")) {
    if (link.hash === "#" + example) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  byId("article").href = "https://github.com/mailaustin37/bookingspec/blob/main/articles/" + info.article + ".md";
  document.title = info.title + " | BookingSpec Playground";
  byId("reset").title = "Reset the " + info.reset + " example";
  show("calOrigin", !aps && !job && !pair);
  show("agendaOrigin", pair);
  show("apsOrigin", aps);
  show("cronOrigin", job);
  show("custom", false);
  show("presets", !aps && !job && !pair);
  show("agendaControls", pair);
  show("reminders", aps);
  show("cronControls", job);
  byId("origin").open = false;
  if (editor.open) editor.close();
  defaults();
  preset();
}
function setReportTimes(minute) {
  const hour = weekends[byId("agendaDate").value].hour;
  const select = byId("agendaMinute");
  select.replaceChildren(...Array.from({ length: 60 }, (_, i) =>
    new Option("Report " + at(hour * 60 + i), two(i))));
  select.value = minute;
}
const defaults = () => {
  server = "New York";
  byId("agendaDate").value = "2027-03-14";
  if (isAgenda()) setReportTimes("30");
  mode = "pr";
  recording = "reloaded";
  byId("cronRange").value = "month-range";
  byId("cronFrequency").value = "daily";
  byId("reminder").value = "03:45";
  byId("date").value = "2026-03-08";
  byId("opens").value = "13:00";
  revision = "baseline";
  utc = false;
};
function busy(yes) {
  for (const button of servers) button.disabled = yes;
  for (const id of ["agendaDate", "agendaMinute", "baseline", "proposed", "date", "opens", "edit", "paste", "apply", "reset", "download",
    "reminder", ...modes, "cronRange", "cronFrequency", ...recordings])
    byId(id).disabled = yes;
}
function fail() {
  ready = false;
  busy(true);
  show("results", false);
  show("summary", false);
  show("wait", true);
  if (editor.open) editor.close();
  text(
    "wait",
    "The checker could not load. Reload the page to try again.",
  );
}
function run(raw, custom, dates = false, companion) {
  busy(true);
  worker.postMessage({ id: ++q, raw, dates, companion });
  pending = { raw, custom, dates, guided: dates && guided };
}
let pending;
function preset(keepSlot = false) {
  press("baseline", revision === "baseline");
  press("proposed", revision === "proposed");
  if (keepSlot !== true) slot = 4;
  for (const id of modes) press(id, mode === id);
  for (const id of recordings) press(id, recording === id);
  if (!ready || !cases) return;
  if (isAgenda()) {
    for (const button of servers)
      button.setAttribute("aria-pressed", String(button.textContent === server));
    const { report, email } = agendaPair(agenda, byId("agendaDate").value, server, byId("agendaMinute").value);
    return run(JSON.stringify(report, null, 2), false, false, JSON.stringify(email));
  }
  const input = isCron()
    ? cronCase(cron[byId("cronRange").value][recording], byId("cronFrequency").value)
    : isChatham() ? reminderCase(chatham, mode, byId("reminder").value) : cases[key()];
  run(JSON.stringify(input, null, 2), false);
}
function receive({ data: msg }) {
  if (msg.failed) return fail();
  if (msg.ready) {
    ready = true;
    return preset();
  }
  if (msg.id !== q) return;
  busy(false);
  if (pending.custom && !editor.open) return;
  if (msg.error) {
    if (pending.custom) {
      text("problem", msg.error);
      const field = pending.dates ? byId("dates") : byId("source");
      field.focus();
      const line = pending.dates && /^Line (\d+)\./.exec(msg.error);
      if (line) {
        const lines = field.value.split("\n");
        const index = Number(line[1]) - 1;
        const start = lines.slice(0, index).reduce((n, s) => n + s.length + 1, 0);
        field.setSelectionRange(start, start + lines[index].length);
      }
      byId("problem").scrollIntoView({ block: "nearest" });
      return;
    }
    return fail();
  }
  const input = msg.converted ?? JSON.parse(pending.raw);
  data = { ...pending, ...msg, input };
  if (pending.dates) {
    data.fields = JSON.parse(pending.raw);
    data.raw = JSON.stringify(input, null, 2);
    utc = false;
  }
  if (editor.open) editor.close();
  show("wait", false);
  show("results", true);
  show("summary", true);
  render();
  if (pending.dates) noteStage(pending.guided ? "example_check" : "other_check");
  if (openDatesOnLoad) {
    openDatesOnLoad = false;
    openEditor(true);
  }
}
function render() {
  const { report: r, custom, input: c, rows } = data;
  const day = c.date,
    wrong = !r.ok || data.companion?.report.ok === false;
  const same = r.expected_count === r.observed_count && (!data.companion ||
    data.companion.report.expected_count === data.companion.report.observed_count);
  const first = rows[0];
  const aps = !custom && isChatham();
  const job = !custom && isCron();
  const pair = !custom && isAgenda();
  const cal = !custom && !aps && !job && !pair;
  show("agendaControls", pair);
  show("agendaOrigin", pair);
  show("emailRun", pair);
  show("jobGap", pair);
  byId("dailyTable").setAttribute("aria-label", pair ? "Report and email start times" : "Daily reminder comparison");
  byId("daily").classList.toggle("agenda", pair);
  text("downloadLabel", pair ? "Download report case" : "Download case");
  show("custom", custom);
  show("customOrigin", custom);
  show("dateOrigin", data.dates);
  show("cronOrigin", job);
  show("apsOrigin", aps);
  show("calOrigin", cal);
  show("presets", cal);
  show("reminders", aps);
  show("cronControls", job);
  show("cronView", job);
  show("cronDates", job);
  show("cronRule", job);
  show("zones", !job && r.zone !== "UTC");
  text("displayLabel", pair ? "Show in" : "Display times in");
  show("displayLabel", pair);
  show("daily", aps || pair);
  show("dailyDetail", aps || pair);
  show("visual", cal);
  show("plain", custom);
  show("detail", cal);
  text("customname", r.zone + " / " + r.kind);
  text("local", custom ? r.zone : pair ? "Tokyo" : aps ? "Chatham" : "New York");
  text("head", custom ? "Comparison" : "What changed?");
  press("utc", utc);
  press("local", !utc);
  byId("edit").querySelector("span").textContent = custom ? "Edit JSON" : "Try your own JSON";
  byId("paste").querySelector("span").textContent = data.dates ? "Edit dates" : "Paste dates";
  const title = byId("question");
  if (custom) title.textContent = "Your schedule";
  else if (pair) title.textContent = wrong ? "Both jobs due at once" : "An hour between jobs";
  else if (job) {
    if (c.frequency === "weekly") {
      if (!wrong) title.textContent = "A passing test with six runs gone";
      else title.textContent = same ? "Monday expected, Sunday returned" : "Six extra runs for a Monday job";
    }
    else title.textContent = wrong ? "Where did six runs go?" : "All seven mornings match";
  } else if (aps) {
    const time = element("em", c.start.slice(11, 16));
    if (!wrong) title.replaceChildren("All three runs at ", time);
    else if (same) title.replaceChildren("One hour late on Sunday");
    else title.replaceChildren("Where did Sunday’s ", time, " go?");
  } else if (wrong) title.replaceChildren("Where did ", element("em", utc ? "17:00" : "13:00"), " go?");
  else title.replaceChildren("All ", element("em", String(r.expected_count)), " slots match.");
  text(
    "context",
    custom
      ? "Compare the declared schedule with the times returned by your system."
      : pair ? agendaContext(c) : examples[example].context,
  );
  if (data.dates) {
    const { first, last, clock, frequency } = data.fields;
    const repeat = frequency === "daily" ? "Daily" : "Weekly";
    const range = rangeLabel.formatRange(new Date(first), new Date(last));
    text("context", repeat + " at " + clock + " in " + r.zone + " · " + range);
    text("customname", data.assumed
      ? (data.assumed === 1 ? "1 date uses " : data.assumed + " dates use ") + clock + " by default."
      : "Checking the supplied times.");
    const diff = rows.find(([, , expected, n]) => n !== Number(expected));
    if (!diff) title.textContent = data.assumed ? "All expected dates match" : "All scheduled runs match";
    else {
      const stamp = utc ? diff[0] : diff[1];
      const label = !diff[3] ? "Missing" : !diff[2] ? "Unexpected" : "Duplicate";
      title.textContent = label + " run on " + dayName.format(new Date(stamp.slice(0, 10))) +
        (utc && r.zone !== "UTC" ? " (UTC)" : "");
    }
  }
  const count = same ? "Count matches" : "Counts differ";
  const unit = data.dates && data.assumed === r.observed_count ? "Dates" : "Times";
  byId("status").replaceChildren(
    element("span", count, same ? "good" : "bad"),
    element("span", unit + (wrong ? " differ" : " match"), wrong ? "bad" : "good"),
  );
  text("expected", r.expected_count + " slots");
  text("observed", r.observed_count + " slots");
  text("matched", r.expected_count - r.missing.length + " matched");
  text("missing", r.missing.length + " missing");
  text("extra", r.unexpected.length + " unexpected");
  const diffs = byId("differences");
  diffs.replaceChildren();
  if (custom) {
    const summary = [
      r.expected_count + " expected",
      r.observed_count + " returned",
      r.missing.length + " missing",
      r.unexpected.length + " unexpected",
      r.duplicates.length + (r.duplicates.length === 1 ? " duplicate copy" : " duplicate copies"),
    ];
    text("summaryText", summary.join(", ") + ".");
    const panel = byId("plain");
    const list = element("ul");
    list.tabIndex = 0;
    const visible = rows.filter(([, , exp, n]) => n !== Number(exp));
    const items = visible.length ? visible : rows;
    for (const row of items.slice(0, 200)) {
      const [z, local, exp, n] = row;
      const message = [];
      if (!exp) message.push("unexpected");
      if (!n) message.push("missing");
      if (n > 1) message.push(n - 1 + " extra " + (n === 2 ? "copy" : "copies"));
      const stamp = (utc ? z : local).replace("T", " ");
      list.append(
        element("li", stamp + "   " + (message.join(", ") || "matched"), message.length ? "warn" : ""),
      );
    }
    const desc = items.length
      ? (items.length > 200 ? "First 200 of " : "") +
        items.length +
        (visible.length ? (items.length === 1 ? " difference" : " differences") :
          (items.length === 1 ? " match" : " matches"))
      : "Both lists are empty.";
    panel.replaceChildren();
    if (data.dates) showShortSchedule(panel, rows);
    panel.append(element("p", desc));
    if (items.length) panel.append(list);
    return;
  }
  if (pair) return renderAgenda(rows, data.companion.rows);
  if (aps) return renderReminders(rows, r);
  if (job) return renderCron(rows, r);
  const zoneDelta = Number(first[0].slice(11, 13)) - Number(first[1].slice(11, 13));
  const offset = utc ? zoneDelta : 0;
  const time = (i) => at((12 + offset) * 60 + 15 * i);
  const opening = c.opens === "12:00" ? 0 : 4;
  const positions = new Map(rows.map((row) => [row[1].slice(11, 16), row]));
  const track = byId("track");
  track.replaceChildren();
  for (let h = 0; h < 7; h++) {
    const mark = element("div", time(h * 4).slice(0, 2), "hour");
    mark.style.gridArea = "1 / " + (h * 4 + 1) + " / 2 / span 4";
    const minutes = element("i", ":00");
    minutes.style.fontStyle = "normal";
    mark.append(minutes);
    if (h * 4 === opening || h === 6) {
      mark.classList.add(h === 6 ? "stop" : "start");
      mark.append(element("span", h === 6 ? "Closes" : "Opens"));
    }
    track.append(mark);
  }
  data.slots = [];
  for (let i = 0; i < 28; i++) {
    const row = positions.get(at(720 + i * 15));
    const exp = row?.[2] || false,
      n = row?.[3] || 0;
    const state = exp ? (n ? "Matched" : "Missing") : n ? "Unexpected" : "Outside hours";
    const button = element("button", undefined, "cell");
    const top = exp ? (n ? "match" : "minus") : "blank";
    const bottom = n ? (exp ? "match" : "plus") : "blank";
    button.style.gridArea = "2 / " + (i + 1);
    button.setAttribute("aria-label", time(i) + " " + (utc ? "UTC" : "New York") + ", " + state);
    button.append(
      element("span", undefined, "block " + top),
      element("span", undefined, "block " + bottom),
    );
    button.onclick = () => inspect(i);
    button.onkeydown = (e) => {
      const to = { ArrowLeft: i - 1, ArrowRight: i + 1, Home: 0, End: 27 }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      inspect(Math.min(27, Math.max(0, to)), true);
    };
    data.slots.push({
      button,
      state,
      start: time(i),
      end: time(i + 1),
      other: at((12 + (utc ? 0 : zoneDelta)) * 60 + 15 * i),
    });
    track.append(button);
  }
  inspect(slot);
  const displayZone = utc ? " UTC" : "";
  const window = time(opening) + " to " + time(24) + displayZone;
  let explanation;
  if (wrong)
    explanation =
      "Four starts are missing from the first hour of " +
      window +
      ". Four others start at or after closing.";
  else if (day !== "2026-03-08")
    explanation =
      "The clocks changed on 8 March. On this Sunday, both revisions return the full schedule from " +
      window +
      ". Try 8 March with a 13:00 opening in New York.";
  else if (opening === 0)
    explanation =
      "Both revisions agree at noon. Open an hour later in the original version and watch the last hour of the timeline.";
  else
    explanation =
      "The proposed fix uses the host’s local hours. The first slot starts at " +
      time(4) +
      " and the last starts at " +
      time(23) +
      displayZone +
      ". No slot starts at closing time.";
  text("summaryText", explanation);
  for (const [label, values, cls] of [
    ["Missing", r.missing, "lost"],
    ["Unexpected", r.unexpected, "added"],
  ]) {
    if (!values.length) continue;
    const line = element("div", undefined, "line"),
      links = element("div");
    for (const value of values) {
      const row = rows.find((item) => item[0] === value);
      const btn = element("button", clock(row), cls);
      btn.setAttribute("aria-label", "Inspect " + label.toLowerCase() + " start at " + clock(row));
      btn.onclick = () =>
        inspect(
          data.slots.findIndex((x) => x.start === clock(row)),
          true,
        );
      links.append(btn);
    }
    line.append(element("strong", label + displayZone), links);
    diffs.append(line);
  }
}
const dayName = new Intl.DateTimeFormat("en-GB", {
  weekday: "short", day: "numeric", month: "short", timeZone: "UTC",
});
const rangeLabel = new Intl.DateTimeFormat("en-GB", {
  day: "numeric", month: "short", year: "numeric", timeZone: "UTC",
});
function showShortSchedule(panel, rows) {
  if (rows.length < 2 || rows.length > 7) return;
  const dates = rows.map(row => row[utc ? 0 : 1].slice(0, 10));
  // A date strip cannot explain two different times on the same day.
  if (new Set(dates).size !== dates.length) return;
  const strip = element("ol", undefined, "date-strip");
  strip.setAttribute("aria-label", "Schedule by date");
  rows.forEach(([, , expected, n], i) => {
    const day = dayName.format(new Date(dates[i]));
    const state = !expected ? "Unexpected" : !n ? "Missing" : n > 1 ? "Duplicate" : "Matched";
    const cell = element("li", undefined, state === "Matched" ? "present" : "exception");
    cell.setAttribute("aria-label", day + ", " + state + ", " + n + " returned");
    cell.title = day + " · " + state;
    const [weekday, number, month] = day.split(" ");
    const date = element("time", number);
    date.dateTime = dates[i];
    date.append(element("span", " " + month, "wide"));
    const symbol = !expected ? "+" : !n ? "×" : n > 1 ? "×" + n : "✓";
    cell.append(element("span", weekday), date, element("b", symbol));
    strip.append(cell);
  });
  panel.append(strip);
}
function rowLabel(id, label) {
  const heading = element("th", label);
  heading.scope = "row";
  byId(id).replaceChildren(heading);
}
function renderCron(rows, report) {
  rowLabel("cronDays", "UTC");
  rowLabel("cronDue", "Expected");
  rowLabel("cronRan", "Returned");
  for (const run of cronWeek(rows)) {
    const [weekday, day] = dayName.format(run.date).split(" ");
    const label = element("th", weekday + " ");
    label.scope = "col";
    label.append(element("span", day));
    byId("cronDays").append(label);
    byId("cronDue").append(element("td", run.expected, run.expected === "Off" ? "off" : ""));
    const cell = element("td", run.returned, run.state);
    if (run.state === "extra") cell.append(element("span", "Extra"));
    byId("cronRan").append(cell);
  }
  const range = byId("cronRange").value;
  const month = range === "month-range";
  const weekly = data.input.frequency === "weekly";
  text("cronLabel", recording === "entered" ? "Entered" : "Saved");
  text("cronText", cron[range][recording].expression);
  text("cronHint", weekly
    ? "The recording is unchanged. The test now expects just Monday."
    : "Change the expectation without changing the recorded runs.");
  text("head", report.expected_count + " expected, " + report.observed_count + " returned");
  let message;
  if (weekly) {
    if (report.ok) message = "Monday was always there. The test passes because it stopped asking for Tuesday to Sunday. Choose Every day to check the original requirement.";
    else if (recording === "reloaded") message = "Both counts are one. The test expects Monday 4 January, but the saved schedule returns Sunday the 10th. Choose Every day to check the original requirement.";
    else message = "The recording contains all seven mornings. The Monday-only test treats Tuesday to Sunday as extra runs. Choose Every day to restore the original requirement.";
  } else if (recording === "entered") {
    message = month
      ? "Every January date matches the explicit range 1 to 31. The job runs daily, even with Monday selected. Try Reloaded."
      : "The last field explicitly lists the full week as a range. Every day matches, even with the 10th selected. Try Reloaded.";
  } else if (recording === "fixed") {
    message = "The author’s fix writes out " + (month ? "days 1 to 31" : "days 0 to 6") +
      " instead of replacing the range with a wildcard. All seven runs survive the save and reload.";
  } else {
    message = month
      ? "Saving replaced 1-31 with a wildcard. Only Monday still matches. Switch to Author’s fix to bring back Tuesday to Sunday."
      : "Saving replaced 0-6 with a wildcard. Only the 10th still matches. Switch to Author’s fix to bring back Monday to Saturday.";
  }
  text("summaryText", message);
}
function agendaContext(input) {
  const due = input.start.slice(11, 16);
  const email = at(Number(due.slice(0, 2)) * 60 + Number(due.slice(3)) + 60);
  return "A report at " + due + " and an email at " + email + " in Tokyo. Change the server’s time zone.";
}
function renderAgenda(rows, emailRows) {
  const reports = reminderDays(rows);
  const emails = reminderDays(emailRows);
  renderDays(reports, true);
  rowLabel("emailRun", "Email start");
  rowLabel("jobGap", "Gap");
  const gaps = reports.map(({ actual }, i) => {
    const email = emails[i].actual;
    const gap = (Date.parse(email.instant) - Date.parse(actual.instant)) / 60000;
    const stamp = utc ? email.instant : email.local;
    byId("emailRun").append(element("td", stamp.slice(11, 16)));
    byId("jobGap").append(element("td", gap + " min", gap === 0 ? "together" : ""));
    return gap;
  });
  const sunday = reports[1];
  const together = gaps[1] === 0;
  const due = sunday.expected.local.slice(11, 16);
  const actual = sunday.actual.local.slice(11, 16);
  const host = byId("agendaDate").value === "2027-03-14" ? "New York" : "London";
  text("interval", gaps[1] + (utc ? " min on Saturday UTC" : " min on Sunday"));
  text("readout", utc
    ? "Tokyo is nine hours ahead of UTC. Both Sunday jobs fall on Saturday in UTC. The server is still set to " + server + "."
    : "On the " + server + " server, the report " + (together
      ? "moves from " + due + " to " + actual + " on Sunday. The email stays at " + actual + "."
      : "stays at " + due + " each day. The email follows an hour later."));
  text("head", together ? "Six starts, one an hour late" : "All six starts match");
  text("summaryText", together
    ? "The " + host + " clock skips " + due + " that Sunday. Tokyo’s clock doesn’t. The parser moves the report forward before applying Tokyo’s time zone. Try the UTC server."
    : "Try the " + host + " server on the same dates. The jobs still belong to Tokyo, but the server skips the report’s hour that Sunday.");
}
function renderDays(days, pair) {
  const stamp = (start) => (utc ? start.instant : start.local);
  const time = (start) => stamp(start).slice(11, 16);
  rowLabel("days", utc ? "UTC" : pair ? "Tokyo" : "Chatham");
  rowLabel("planned", pair ? "Report due" : "Expected");
  rowLabel("returned", pair ? "Report start" : "Returned");
  for (const { expected, actual } of days) {
    const date = stamp(expected).slice(0, 10);
    const [weekday, ...rest] = dayName.format(new Date(date)).split(" ");
    const label = element("th", weekday + " ");
    label.append(element("span", rest.join(" ")));
    label.scope = "col";
    byId("days").append(label);
    const planned = element("td", time(expected));
    const returned = element("td", actual ? time(actual) : "Missing");
    if (expected.instant !== actual?.instant) {
      planned.className = "absent";
      returned.className = actual ? "late" : "absent";
    }
    byId("planned").append(planned);
    byId("returned").append(returned);
  }
}
function renderReminders(rows, report) {
  const days = reminderDays(rows);
  renderDays(days, false);
  const [saturday, sunday] = days;
  const hours = (Date.parse(sunday.expected.instant) - Date.parse(saturday.expected.instant)) / 3600000;
  text("interval", hours + " hours apart");
  text("readout", "Saturday and Sunday are both scheduled for " + sunday.expected.local.slice(11, 16) +
    " in Chatham. In UTC, the start moves from " + saturday.expected.instant.slice(11, 16) +
    " on Friday to " + sunday.expected.instant.slice(11, 16) + " on Saturday.");
  const due = sunday.expected.local.slice(11, 16);
  text("head", report.expected_count + " expected, " + report.observed_count + " returned");
  if (report.ok) {
    text("summaryText", "The proposed fix finds the first valid second after the jump. All three days now have a " +
      due + " reminder in Chatham. " + (utc ? "Switch to Chatham to see the local dates." : "Switch to UTC to compare the dates."));
  } else if (mode === "elapsed") {
    text("summaryText", "This experiment adds 24 hours to Saturday’s run. That puts Sunday’s reminder at " +
      sunday.actual.local.slice(11, 16) + " in Chatham, an hour late. The count looks right, but " +
      due + " is still missing. Try Proposed fix.");
  } else {
    text("summaryText", "PR #1147 moves the missing 03:00 to 04:00 and skips Sunday’s valid " + due +
      " start. Select Add 24 hours to see what happens if you fill the gap by counting from Saturday.");
  }
}
function inspect(i, focus = false) {
  slot = i;
  const { state, start, end, other, button } = data.slots[i];
  data.slots.forEach((s, j) => {
    s.button.tabIndex = i === j ? 0 : -1;
    s.button.classList.toggle("active", i === j);
    s.button.setAttribute("aria-pressed", String(i === j));
  });
  if (focus) {
    button.focus({ preventScroll: true });
    button.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
  byId("prev").disabled = i === 0;
  byId("next").disabled = i === 27;
  text("inspectTime", start);
  text("inspectTag", state);
  byId("inspectTag").className =
    "tag " + ({ Missing: "lost", Unexpected: "added", "Outside hours": "off" }[state] || "");
  const action = {
    Missing: "The scheduler skipped an expected start.",
    Matched: "Both lists include this start.",
    Unexpected: "The scheduler offered a start outside working hours.",
    "Outside hours": "Neither list includes this start.",
  }[state];
  text(
    "explain",
    start +
      " to " +
      end +
      " " +
      (utc ? "UTC" : "in New York") +
      " (" +
      other +
      (utc ? " in New York" : " UTC") +
      " start). " +
      action,
  );
}
byId("prev").onclick = () => inspect(slot - 1);
byId("next").onclick = () => inspect(slot + 1);
for (const button of servers) {
  button.onclick = () => {
    server = button.textContent;
    preset();
  };
}
byId("agendaDate").onchange = () => {
  setReportTimes(byId("agendaMinute").value);
  preset();
};
byId("agendaMinute").onchange = preset;
byId("date").onchange = preset;
byId("reminder").onchange = preset;
byId("cronRange").onchange = preset;
byId("cronFrequency").onchange = preset;
for (const id of recordings) {
  byId(id).onclick = () => {
    recording = id;
    preset();
  };
}
for (const id of modes) {
  byId(id).onclick = () => {
    mode = id;
    preset();
  };
}
byId("opens").onchange = preset;
for (const mode of ["baseline", "proposed"])
  byId(mode).onclick = () => {
    revision = mode;
    preset(true);
  };
byId("utc").onclick = () => {
  utc = true;
  render();
};
byId("local").onclick = () => {
  utc = false;
  render();
};
byId("reset").onclick = () => {
  defaults();
  preset();
};
const exampleWeek = {
  first: "2027-01-04", last: "2027-01-10", frequency: "daily", clock: "09:00", zone: "UTC",
  dates: "2027-01-04\n2027-01-06\n2027-01-07\n2027-01-08\n2027-01-09\n2027-01-10",
};
for (const zone of new Set(["UTC", "Europe/London", "America/New_York", "Pacific/Chatham",
  ...(Intl.supportedValuesOf?.("timeZone") ?? [])])) {
  byId("timeZones").append(new Option(zone, zone));
}
function hints() {
  const weekly = fields.frequency.value === "weekly";
  const first = fields.first.valueAsDate;
  const day = first?.toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" });
  text("ruleHint", weekly && first ? "Expect one run every " + day + ", starting on the first date." :
    "Check every day, including the first and last dates.");
  text("timeHint", "Dates without a time use " + (fields.clock.value || "the run time") +
    ". Times without an offset use " + (fields.zone.value.trim() || "the selected zone") + ".");
}
function fillDates(values) {
  for (const [key, value] of Object.entries(values)) fields[key].value = value;
  text("problem", "");
  hints();
}
function restore() {
  guided = Boolean(data.fields && data.guided);
  if (dateFields.hidden) byId("source").value = data.raw;
  else if (data.fields) fillDates(data.fields);
  else if (isAgenda() && !data.custom) {
    const { first, last } = weekends[byId("agendaDate").value];
    fillDates({ first, last, frequency: "daily", clock: data.input.start.slice(11, 16),
      zone: data.input.zone, dates: "" });
  } else if (isChatham() && !data.custom) {
    fillDates({ first: "2026-09-26", last: "2026-09-28", frequency: "daily",
      clock: data.input.start.slice(11, 16), zone: data.input.zone, dates: "" });
  } else {
    fillDates({ ...exampleWeek, frequency: isCron() && !data.custom ? data.input.frequency : "daily", dates: "" });
  }
  text("problem", "");
}
function openEditor(dates) {
  dateFields.hidden = dateFields.disabled = !dates;
  show("source", !dates);
  show("jsonHint", !dates);
  text("dialogTitle", dates ? "Check scheduled dates" : "Check your own schedule");
  text("reload", dates && !data.fields ? "Clear list" : "Restore input");
  restore();
  editor.showModal();
  if (dates) noteStage("form_open");
  const area = byId(dates ? "dates" : "source");
  area.focus({ preventScroll: true });
  area.setSelectionRange(0, 0);
  area.scrollTop = editor.scrollTop = 0;
}
byId("edit").onclick = () => openEditor(false);
byId("paste").onclick = () => openEditor(true);
dateFields.oninput = () => {
  text("problem", "");
  hints();
};
byId("exampleDates").onclick = () => {
  guided = true;
  fillDates(exampleWeek);
};
byId("reload").onclick = () => {
  if (dateFields.hidden || data.fields) return restore();
  guided = false;
  byId("dates").value = "";
  text("problem", "");
  byId("dates").focus();
};
byId("cancel").onclick = () => editor.close();
form.onsubmit = (e) => {
  e.preventDefault();
  text("problem", "");
  const dates = !dateFields.hidden;
  const raw = dates ? JSON.stringify(Object.fromEntries(new FormData(form))) : byId("source").value;
  run(raw, true, dates);
};
byId("download").onclick = () => {
  const url = URL.createObjectURL(new Blob([data.raw + "\n"], { type: "application/json" }));
  const link = element("a");
  link.href = url;
  if (data.custom) link.download = "bookingspec-case.json";
  else if (isAgenda()) {
    link.download = ["agenda-report", server.toLowerCase().replace(" ", "-"), byId("agendaDate").value,
      data.input.start.slice(11, 16).replace(":", "")].join("-") + ".json";
  } else if (isCron()) {
    link.download = ["node-cron", byId("cronRange").value, recording, data.input.frequency].join("-") + ".json";
  } else if (isChatham()) {
    link.download = "apscheduler-" + mode + "-" + data.input.start.slice(11, 16).replace(":", "") + ".json";
  } else {
    link.download = "cal-diy-" + revision + "-" + data.input.date + "-" + data.input.opens.slice(0, 2) + ".json";
  }
  link.click();
  if (data.dates) noteStage("download_request");
  setTimeout(() => URL.revokeObjectURL(url), 1500);
};
async function start() {
  busy(true);
  window.addEventListener("hashchange", chooseExample);
  chooseExample();
  const load = async (path) => (await fetch(path)).json();
  [cases, chatham, cron, agenda] = await Promise.all([
    load("./recordings.json"), load("./chatham.json"), load("./node-cron.json"), load("./agenda.json"),
  ]);
  for (const key of Object.keys(chatham)) {
    if (!key.startsWith("pr/")) continue;
    const time = key.split("/")[1];
    byId("reminder").add(new Option("Daily at " + time, time));
  }
  worker = new Worker("./worker.mjs", { type: "module" });
  worker.onmessage = receive;
  worker.onerror = fail;
}
start().catch(fail);
