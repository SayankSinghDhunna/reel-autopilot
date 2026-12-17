import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";

const home = fs.mkdtempSync(path.join(os.tmpdir(), "reelauto-test-"));
process.env.REELAUTO_HOME = home;
process.env.REELAUTO_THROW = "1";

const { check, numbers, norm } = await import("../src/check.mjs");
const { align, wordTime, phrases } = await import("../engine/build.mjs");
const { withDefaults, parseQueue, setField, queueFile } = await import("../src/lib.mjs");
const { nextSlot, addItem, approve, pull } = await import("../src/queue.mjs");
const { gates } = await import("../src/post.mjs");

const ROOT = path.resolve(import.meta.dirname, "..");
const SAMPLE = path.join(ROOT, "examples/cafe-sample");
const config = withDefaults(JSON.parse(fs.readFileSync(path.join(SAMPLE, "reel-autopilot.config.json"), "utf8")));
const item = (name) => JSON.parse(fs.readFileSync(path.join(SAMPLE, "items", `${name}.json`), "utf8"));
const dir = path.join(SAMPLE, "items");

test("numbers: commas, decimals, percents, hashtags ignored", () => {
  assert.deepEqual(numbers("from $2.20 to $1.80, a drop of 18% and 1,200 cups #top10").sort(), ["1.80", "1200", "18", "2.20"].sort());
  assert.deepEqual(numbers("Vela 2 costs $6,900"), ["2", "6900"]);
  assert.deepEqual(numbers("Duplex 1, the #1 model, 2,000 voices, #ai"), ["1", "2000"]);
});

test("norm: curly quotes and dashes match straight ones", () => {
  assert.equal(norm("It’s “fast” — really"), norm(`It's "fast" - really`));
});

test("every sample item passes the check", async () => {
  for (const n of ["oat-milk", "saturday-rush", "vela-espresso"]) {
    const r = await check(item(n), config, { dir });
    assert.equal(r.status, "pass", `${n}: ${[...r.problems, ...r.warnings].join("; ")}`);
  }
});

test("a number that isn't in a quote fails", async () => {
  const it = item("oat-milk");
  it.script += " Prices may fall another 7% next year.";
  const r = await check(it, config, { dir });
  assert.equal(r.status, "fail");
  assert.ok(r.problems.some((p) => p.includes('"7"')));
});

test("a quote that isn't on the page fails", async () => {
  const it = item("oat-milk");
  it.facts[0].quote = "Oat milk fell 18% because of a tariff cut.";
  const r = await check(it, config, { dir });
  assert.ok(r.problems.some((p) => p.startsWith("fact 0: quote not found")));
});

test("blocked topics fail, accusation words need a person", async () => {
  const a = item("oat-milk"); a.caption += "\n\nThe minister said nothing.";
  assert.ok((await check(a, config, { dir })).problems.some((p) => p.includes('"minister"')));
  const b = item("oat-milk"); b.caption += "\n\nOne supplier was accused of overcharging.";
  const rb = await check(b, config, { dir });
  assert.equal(rb.status, "review");
});

test("private people fail; public people need a role", async () => {
  const it = item("oat-milk");
  it.people = [{ name: "Jo Bloggs", role: "a customer", public: false }];
  assert.ok((await check(it, config, { dir })).problems.some((p) => p.includes("public figure")));
});

test("no sources, no facts: fail", async () => {
  const it = item("oat-milk"); it.sources = []; it.facts = [];
  const r = await check(it, config, { dir });
  assert.equal(r.status, "fail");
});

test("old news fails unless evergreen", async () => {
  const c = withDefaults({ ...config, news: { ...config.news, max_age_days: 3 } });
  const it = item("oat-milk");
  const later = new Date("2027-02-01T00:00:00Z");
  assert.ok((await check(it, c, { dir, today: later })).problems.some((p) => p.includes("days old")));
  it.evergreen = true;
  assert.equal((await check(it, c, { dir, today: later })).status, "pass");
});

test("music or any outside audio in a reel fails", async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "reel-"));
  fs.mkdirSync(path.join(tmp, "assets/sfx"), { recursive: true });
  fs.mkdirSync(path.join(tmp, "sources"));
  fs.copyFileSync(path.join(SAMPLE, "sources/brewline-oat-milk.txt"), path.join(tmp, "sources/s.txt"));
  fs.copyFileSync(path.join(ROOT, "assets/sfx/pop.wav"), path.join(tmp, "assets/sfx/pop.wav"));
  fs.writeFileSync(path.join(tmp, "assets/vo.wav"), "voice");
  const it = item("oat-milk"); it.sources[0].snapshot = "sources/s.txt";
  assert.equal((await check(it, config, { dir: tmp })).status, "pass");
  fs.writeFileSync(path.join(tmp, "assets/bed.mp3"), "a song");
  assert.ok((await check(it, config, { dir: tmp })).problems.some((p) => p.includes("no music")));
});

test("a snapshot the writer saved (not fetched by the check) needs a person", async () => {
  const it = item("oat-milk"); delete it.sources[0].fixture; it.sources[0].url = "https://invalid.invalid/x";
  const r = await check(it, config, { dir });
  assert.equal(r.status, "review");
});

test("align keeps script spelling and whisper timing", () => {
  const heard = [{ text: "Oat", start: 0.1, end: 0.2 }, { text: "Milk", start: 0.3, end: 0.5 }, { text: "got", start: 0.6, end: 0.8 }, { text: "18%", start: 0.9, end: 1.3 }];
  const w = align("Oat milk just got 18% cheaper.", heard);
  assert.deepEqual(w.map((x) => x.w), ["Oat", "milk", "just", "got", "18%", "cheaper."]);
  assert.equal(w[1].t, 0.3);
  assert.ok(w[2].t >= 0.5 && w[2].t <= 0.6);
  assert.equal(wordTime(w, "18%"), 0.9);
  assert.ok(phrases(w).length >= 2);
});

test("next slot skips taken slots and respects lead time", () => {
  const c = withDefaults({ posting: { mode: "queue", timezone: "UTC", times: ["10:00", "18:00"], min_lead_hours: 2 } });
  const now = new Date("2026-12-17T09:00:00Z");
  assert.equal(nextSlot(c, new Set(), now), "2026-12-17 18:00");
  assert.equal(nextSlot(c, new Set(["2026-12-17 18:00"]), now), "2026-12-18 10:00");
});

test("queue file fields, approve and pull", () => {
  fs.mkdirSync(path.join(home, "reels"), { recursive: true });
  const id = addItem(path.join(SAMPLE, "items/oat-milk.json"), config);
  const q = parseQueue(fs.readFileSync(queueFile(id), "utf8"), id);
  assert.equal(q.fields.approved, "no");
  assert.ok(q.caption.includes("#cafeowner"));
  fs.writeFileSync(path.join(home, "reels", id, "check.json"), JSON.stringify({ status: "pass", problems: [], warnings: [] }));
  approve(id, config);
  assert.match(parseQueue(fs.readFileSync(queueFile(id), "utf8"), id).fields.approved, /^yes/);
  pull(id);
  assert.match(parseQueue(fs.readFileSync(queueFile(id), "utf8"), id).fields.status, /^pulled/);
  pull(id, { undo: true });
  assert.equal(parseQueue(fs.readFileSync(queueFile(id), "utf8"), id).fields.status, undefined);
});

test("posting gates: queue mode never posts; pulled, unapproved and drafts are refused", async () => {
  const id = fs.readdirSync(path.join(home, "queue"))[0].replace(/\.md$/, "");
  const read = () => parseQueue(fs.readFileSync(queueFile(id), "utf8"), id);
  let g = await gates(read(), config);
  assert.ok(g.problems.some((p) => p.includes("mode is queue")));
  const auto = withDefaults({ ...config, posting: { ...config.posting, mode: "approve" } });
  setField(id, "approved", "auto (autopilot)");
  g = await gates(read(), auto);
  assert.ok(g.problems.some((p) => p.includes("needs your own yes")));
  setField(id, "video", "reels/x/renders/x_draft.mp4");
  setField(id, "status", "pulled (test)");
  g = await gates(read(), auto);
  assert.ok(g.problems.includes("pulled"));
  assert.ok(g.problems.some((p) => p.includes("video")));
});
