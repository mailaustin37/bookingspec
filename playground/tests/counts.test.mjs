import test from "node:test";
import assert from "node:assert/strict";
import { inPilot, pageCounter } from "../dist/counts.mjs";

const start = Date.parse("2026-12-28T21:50:00Z");
const end = Date.parse("2027-01-27T21:50:00Z");

test("The pilot lasts 30 days with an exclusive close", () => {
  assert.equal(end - start, 30 * 86400000);
  assert.equal(inPilot(start - 1), false);
  assert.equal(inPilot(start), true);
  assert.equal(inPilot(end - 1), true);
  assert.equal(inPilot(end), false);
});

test("Sharing requires a choice and expires even on an open page", t => {
  const clock = t.mock.method(Date, "now", () => start);
  const sent = [];
  const counter = pageCounter(async (url, options) => sent.push({ url, options }));
  counter.count("form_open");
  assert.equal(sent.length, 0);
  counter.choose(true);
  counter.count("example_check");
  counter.count("example_check");
  counter.count("2027-01-07");
  counter.choose(false);
  counter.count("other_check");
  counter.choose(true);
  counter.count("example_check");
  clock.mock.mockImplementation(() => end);
  counter.count("download_request");
  assert.equal(sent.length, 1);
  const { url, options } = sent[0];
  assert.equal(new URL(url).pathname, "/count");
  assert.equal(options.body, "example_check");
  assert.equal(options.credentials, "omit");
  assert.equal(options.referrerPolicy, "no-referrer");
  assert.equal(options.redirect, "error");
});

test("Blocked requests are dropped without retrying or breaking the page", t => {
  t.mock.method(Date, "now", () => start);
  let attempts = 0;
  const counter = pageCounter(() => { attempts++; throw new Error("blocked"); });
  counter.choose(true);
  counter.count("form_open");
  counter.count("form_open");
  assert.equal(attempts, 1);
});
