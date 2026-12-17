// Queue items: add an item, make it (check -> build -> render -> queue), give it a slot, approve, pull.
import fs from "node:fs";
import path from "node:path";
import { check, summary } from "./check.mjs";
import { build } from "../engine/build.mjs";
import { die, listQueue, queueFile, readItem, readQueue, reelDir, setField, slugify, stateOf, ws } from "./lib.mjs";
import { render } from "./render.mjs";

export function wallClock(date, tz) {
  const o = { year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" };
  if (tz && tz !== "local") o.timeZone = tz;
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-CA", o).formatToParts(date).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}`;
}

export function nextSlot(config, taken, now = new Date()) {
  const tz = config.posting.timezone, times = [...config.posting.times].sort();
  const earliest = wallClock(new Date(now.getTime() + (config.posting.min_lead_hours || 0) * 3600e3), tz);
  for (let d = 0; d < 60; d++) {
    const day = wallClock(new Date(now.getTime() + d * 864e5), tz).slice(0, 10);
    for (const t of times) { const s = `${day} ${t}`; if (s >= earliest && !taken.has(s)) return s; }
  }
  return null;
}

export function addItem(file, config) {
  const item = JSON.parse(fs.readFileSync(file, "utf8"));
  const date = wallClock(new Date(), config.posting.timezone).slice(0, 10);
  item.id = item.id || `${date}-${slugify(item.title || item.hook || "reel")}`;
  const P = reelDir(item.id);
  fs.mkdirSync(path.join(P, "sources"), { recursive: true });
  for (const s of item.sources || []) if (s.snapshot) {
    const from = path.resolve(path.dirname(file), s.snapshot);
    if (fs.existsSync(from) && path.resolve(P, s.snapshot) !== from) {
      const to = path.join("sources", path.basename(from));
      fs.copyFileSync(from, path.join(P, to)); s.snapshot = to;
    }
  }
  fs.writeFileSync(path.join(P, "item.json"), JSON.stringify(item, null, 2));
  writeQueueFile(item, config);
  console.log(`added ${item.id}`);
  return item.id;
}

export function writeQueueFile(item, config, extra = {}) {
  fs.mkdirSync(ws("queue"), { recursive: true });
  const old = readQueue(item.id)?.fields || {};
  const keep = (k, v) => extra[k] ?? old[k] ?? v;
  const tags = (item.hashtags || config.voice.hashtags || []).filter((h) => !String(item.caption).includes(h)).slice(0, config.voice.max_hashtags || 5);
  const caption = [String(item.caption || "").trim(), tags.join(" ")].filter(Boolean).join("\n\n");
  const lines = [
    `# ${item.title}`, "",
    `- title: ${item.title}`,
    `- kind: ${item.kind || "news"}`,
    `- check: ${keep("check", "not run")}`,
    `- video: ${keep("video", "")}`,
    `- time: ${keep("time", "")}`,
    `- approved: ${keep("approved", "no")}`,
    ...(old.status ? [`- status: ${old.status}`] : []),
    ...(old.posted ? [`- posted: ${old.posted}`] : []),
    `- sources:`,
    ...(item.sources || []).map((s) => `  - ${s.publisher}, "${s.title || ""}", ${s.date}: ${s.url}`),
    `- facts:`,
    ...(item.facts || []).map((f) => `  - "${f.quote}" (source ${f.source})`),
    `- people: ${(item.people || []).map((p) => `${p.name} (${p.role})`).join("; ") || "none"}`,
    `- rights: ${item.rights || "Our own motion graphics and synthetic voice-over (Kokoro TTS, local). Sound effects CC0. No third-party footage or music."}`,
    "", "## Caption", "", "```", caption, "```", "",
  ];
  fs.writeFileSync(queueFile(item.id), lines.join("\n"));
}

export async function runCheck(id, config) {
  const item = readItem(id);
  const r = await check(item, config);
  fs.writeFileSync(path.join(reelDir(id), "item.json"), JSON.stringify(item, null, 2)); // keeps fetched snapshot paths
  fs.writeFileSync(path.join(reelDir(id), "check.json"), JSON.stringify(r, null, 2));
  if (readQueue(id)) setField(id, "check", summary(r));
  const mark = { pass: "✓", review: "!", fail: "✗" }[r.status];
  console.log(`${mark} ${id}: ${r.status}`);
  for (const p of r.problems) console.log(`  ✗ ${p}`);
  for (const w of r.warnings) console.log(`  ! ${w}`);
  return r;
}

export function rel(f) { return path.relative(ws(), f); }

export async function queueItem(id, config, { slot } = {}) {
  const q = readQueue(id) || die(`no queue item ${id}`);
  const r = JSON.parse(fs.readFileSync(path.join(reelDir(id), "check.json"), "utf8"));
  const final = path.join(reelDir(id), "renders", `${id}_final.mp4`);
  if (!fs.existsSync(final)) die(`${id} has no final render yet: reelauto render ${id} --final`);
  setField(id, "video", rel(final));
  if (!q.fields.time) {
    const taken = new Set(listQueue().filter((x) => x.id !== id && stateOf(x) !== "pulled" && !x.fields.posted).map((x) => x.fields.time).filter(Boolean));
    setField(id, "time", slot || nextSlot(config, taken) || "no open slot in the next 60 days");
  }
  const mode = config.posting.mode, today = wallClock(new Date(), config.posting.timezone).slice(0, 10);
  let approved;
  if (r.status === "fail") approved = "no (the check failed: fix it, then reelauto check)";
  else if (mode === "autopost" && r.status === "pass") approved = `auto (autopilot, ${today})`;
  else if (mode === "autopost") approved = "no (needs a person: see the check)";
  else if (/^yes/i.test(q.fields.approved || "")) approved = q.fields.approved;
  else approved = mode === "queue" ? "no (queue mode: download it and post it yourself)" : "no (approve it to post it)";
  setField(id, "approved", approved);
  const after = readQueue(id).fields;
  console.log(`queued ${id} · ${after.time} · approved: ${approved}`);
}

export async function make(file, config, { final = true } = {}) {
  const id = fs.existsSync(file) && file.endsWith(".json") ? addItem(file, config) : file;
  const item = readItem(id);
  const r = await runCheck(id, config);
  if (r.status === "fail") { console.log(`not building ${id}: fix the check first (reels/${id}/item.json), then: reelauto make ${id}`); process.exitCode = 2; return id; }
  await build(item, config);
  const r2 = await runCheck(id, config); // re-check with the audio files in place
  if (r2.status === "fail") { process.exitCode = 2; return id; }
  const draft = await render(id, { final: false });
  setField(id, "video", `${rel(draft)} (draft)`);
  if (!final) return id;
  await render(id, { final: true });
  await queueItem(id, config);
  return id;
}

export function approve(id, config) {
  const q = readQueue(id) || die(`no queue item ${id}`);
  const r = fs.existsSync(path.join(reelDir(id), "check.json")) ? JSON.parse(fs.readFileSync(path.join(reelDir(id), "check.json"), "utf8")) : { status: "fail" };
  if (r.status === "fail") die(`${id}: the check failed, so it can't be approved. Fix it and run reelauto check ${id}`);
  if (/^pulled/i.test(q.fields.status || "")) die(`${id} is pulled: reelauto pull ${id} --undo first`);
  const today = wallClock(new Date(), config.posting.timezone).slice(0, 10);
  setField(id, "approved", `yes (you, ${today})`);
  console.log(`approved ${id}${config.posting.mode === "queue" ? " (mode is queue, so nothing posts it: set posting.mode to approve or autopost)" : ""}`);
}

export function pull(id, { undo = false } = {}) {
  readQueue(id) || die(`no queue item ${id}`);
  if (undo) { setField(id, "status", null); console.log(`${id} is back in the queue (approval unchanged)`); return; }
  setField(id, "status", `pulled (${new Date().toISOString().slice(0, 16).replace("T", " ")})`);
  console.log(`pulled ${id}: it will not be posted`);
}
