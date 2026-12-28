const endpoint = "https://bookingspec-pilot.mailnosa60.workers.dev/count";
const start = Date.parse("2026-12-28T21:50:00Z");
const end = start + 30 * 86400000;
const stages = new Set(["form_open", "example_check", "other_check", "download_request"]);

export function inPilot(now) {
  return now >= start && now < end;
}

export function pageCounter(send) {
  const seen = new Set();
  let enabled = false;
  return {
    choose(value) {
      enabled = value === true && inPilot(Date.now());
    },
    count(stage) {
      if (!enabled || !inPilot(Date.now()) || !stages.has(stage) || seen.has(stage)) return;
      seen.add(stage);
      try {
        void send(endpoint, {
          method: "POST", body: stage, credentials: "omit", referrerPolicy: "no-referrer",
          cache: "no-store", redirect: "error", signal: AbortSignal.timeout(3500),
        }).catch(() => {});
      } catch {
        // Keep the comparison usable if a privacy setting blocks the request.
      }
    },
  };
}

function install() {
  const counter = pageCounter((url, options) => fetch(url, options));
  const editor = document.getElementById("editor");
  const dates = document.getElementById("dateFields");
  const sections = ["countEditor", "countSettings"].map(id => document.getElementById(id));
  const boxes = [];

  function choose(value) {
    counter.choose(value);
    for (const box of boxes) box.checked = value;
    if (value && editor.open && !dates.hidden) counter.count("form_open");
  }
  for (const section of sections) {
    section.innerHTML = `
      <label class="countChoice">
        <input type="checkbox" autocomplete="off" aria-describedby="${section.id}Hint">
        <span>Share usage counts for this page</span>
      </label>
      <p class="countHint" id="${section.id}Hint">Optional. Count the open form, completed checks (example or other list) and download requests once each. Dates and results stay in this tab. Untick to stop.</p>
      <details class="countNotice">
        <summary>How counting works</summary>
        <p>To see how people use Paste dates, BookingSpec sends only an event name to Cloudflare. Cloudflare processes network information such as your IP address. The counter stores daily totals for up to 30 days, with no cookies or visitor IDs.</p>
        <p>Reloading turns sharing off. Stopping leaves previous totals in place. The pilot ends on 27 January 2027 at 21:50 UTC. <a href="https://www.cloudflare.com/privacypolicy/" target="_blank" rel="noopener noreferrer">Cloudflare privacy policy</a></p>
      </details>`;
    const box = section.querySelector("input");
    box.checked = false;
    boxes.push(box);
    box.addEventListener("change", () => choose(box.checked));
  }

  function refresh() {
    const active = inPilot(Date.now());
    for (const section of sections) section.hidden = !active;
    if (!active) choose(false);
  }
  window.addEventListener("pageshow", () => { choose(false); refresh(); });
  window.addEventListener("pagehide", () => choose(false));
  document.addEventListener("visibilitychange", refresh);
  window.addEventListener("bookingspec-stage", event => counter.count(event.detail));
  function checkWindow() {
    refresh();
    const now = Date.now();
    if (now < end) setTimeout(checkWindow, Math.min(86400000, Math.max(10, (now < start ? start : end) - now)));
  }
  checkWindow();
}

if (typeof location !== "undefined" && location.origin === "https://mailaustin37.github.io"
    && location.pathname.startsWith("/bookingspec/") && Date.now() < end) {
  install();
}
