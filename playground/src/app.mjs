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
let cases,
  revision = "baseline",
  utc = false,
  data,
  slot = 4,
  q = 0,
  ready = false,
  worker;
const key = () => [revision, byId("date").value, byId("opens").value].join("/");
const clock = (row) => (utc ? row[0] : row[1]).slice(11, 16);
const defaults = () => {
  byId("date").value = "2026-03-08";
  byId("opens").value = "13:00";
  revision = "baseline";
  utc = false;
};
function busy(yes) {
  for (const id of ["baseline", "proposed", "date", "opens", "edit", "apply", "reset", "download"])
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
    "Could not load the local checker. Start the playground using the launcher, then reload this page.",
  );
}
function run(raw, custom) {
  busy(true);
  worker.postMessage({ id: ++q, raw });
  pending = { raw, custom };
}
let pending;
function preset(keepSlot = false) {
  press("baseline", revision === "baseline");
  press("proposed", revision === "proposed");
  if (keepSlot !== true) slot = 4;
  if (ready && cases) run(JSON.stringify(cases[key()], null, 2), false);
}
function receive({ data: msg }) {
  if (msg.failed) return fail();
  if (msg.ready) {
    ready = true;
    return preset();
  }
  if (msg.id !== q) return;
  busy(false);
  if (msg.error) {
    if (pending.custom) {
      text("problem", msg.error);
      byId("source").focus();
      return;
    }
    return fail();
  }
  if (pending.custom && !editor.open) return;
  data = { ...pending, ...msg, input: JSON.parse(pending.raw) };
  if (editor.open) editor.close();
  show("wait", false);
  show("results", true);
  show("summary", true);
  render();
}
function render() {
  const { report: r, custom, input: c, rows } = data;
  const day = c.date,
    wrong = !r.ok;
  const same = r.expected_count === r.observed_count;
  const first = rows[0];
  const zoneDelta = custom ? 0 : Number(first[0].slice(11, 13)) - Number(first[1].slice(11, 13));
  show("custom", custom);
  show("presets", !custom);
  show("visual", !custom);
  show("plain", custom);
  show("detail", !custom);
  text("customname", r.zone + " / " + r.kind);
  text("local", custom ? r.zone : "New York");
  text("head", custom ? "Comparison" : "What changed?");
  press("utc", utc);
  press("local", !utc);
  byId("edit").querySelector("span").textContent = custom ? "Edit JSON" : "Try your own JSON";
  const title = byId("question");
  if (custom) title.textContent = "Your schedule";
  else if (wrong) title.replaceChildren("Where did ", element("em", utc ? "17:00" : "13:00"), " go?");
  else title.replaceChildren("All ", element("em", String(r.expected_count)), " slots match.");
  text(
    "context",
    custom
      ? "Compare the declared schedule with the times returned by your system."
      : "Compare Cal.diy’s 15-minute slots across the clock change in New York.",
  );
  const count = same ? "Count matches" : "Counts differ";
  byId("status").replaceChildren(
    element("span", count, same ? "good" : "bad"),
    element("span", wrong ? "Times differ" : "Times match", wrong ? "bad" : "good"),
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
      r.duplicates.length + " duplicate copies",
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
        (visible.length ? " differing times" : " matching times")
      : "Both lists are empty.";
    panel.replaceChildren(element("p", desc));
    if (items.length) panel.append(list);
    return;
  }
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
byId("date").onchange = preset;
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
function restore() {
  byId("source").value = data.raw;
  text("problem", "");
}
byId("edit").onclick = () => {
  restore();
  editor.showModal();
  byId("source").focus();
  byId("source").setSelectionRange(0, 0);
  byId("source").scrollTop = 0;
};
byId("reload").onclick = restore;
byId("cancel").onclick = () => editor.close();
byId("customForm").onsubmit = (e) => {
  e.preventDefault();
  text("problem", "");
  run(byId("source").value, true);
};
byId("download").onclick = () => {
  const url = URL.createObjectURL(new Blob([data.raw + "\n"], { type: "application/json" }));
  const link = element("a");
  link.href = url;
  link.download = data.custom
    ? "bookingspec-case.json"
    : "cal-diy-" + revision + "-" + data.input.date + "-" + data.input.opens.slice(0, 2) + ".json";
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
};
async function start() {
  busy(true);
  defaults();
  cases = await (await fetch("./recordings.json")).json();
  worker = new Worker("./worker.mjs", { type: "module" });
  worker.onmessage = receive;
  worker.onerror = fail;
}
start().catch(fail);
