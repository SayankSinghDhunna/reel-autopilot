// Instagram Reels posting through the official Graph API. Dry run unless --live.
// A reel posts only when ALL of these hold: posting.mode is approve or autopost; the item is approved (yes, or auto in
// autopost mode); it isn't pulled or posted; the safety check passes again right now; the video is a final render
// with H.264/HEVC video and <= 48 kHz audio; the caption fits Instagram's limits; its slot has come.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { check } from "./check.mjs";
import { die, listQueue, loadEnv, readItem, readQueue, setField, ws } from "./lib.mjs";
import { wallClock } from "./queue.mjs";

export async function gates(q, config, { now = new Date() } = {}) {
  const f = q.fields, problems = [], mode = config.posting.mode;
  if (mode === "queue") problems.push("posting.mode is queue (nothing posts; set approve or autopost to post from here)");
  if (/^pulled/i.test(f.status || "")) problems.push("pulled");
  if (f.posted || fs.existsSync(ws("posted", `${q.id}.md`))) problems.push("already posted");
  if (!/^(yes|auto)/i.test(f.approved || "")) problems.push("not approved");
  if (mode === "approve" && /^auto/i.test(f.approved || "")) problems.push("approve mode needs your own yes, not auto");
  let r;
  try { r = await check(readItem(q.id), config, { today: now }); } catch (e) { r = { status: "fail", problems: [e.message] }; }
  if (r.status === "fail") problems.push(`safety check fails now: ${r.problems[0]}`);
  if (r.status === "review" && !/^yes/i.test(f.approved || "")) problems.push(`check needs a person: ${r.warnings[0]}`);
  const video = f.video ? path.resolve(ws(), f.video.replace(/\s*\(.*\)$/, "")) : "";
  let info = "";
  if (!video || !fs.existsSync(video)) problems.push("video file missing");
  else if (/draft/i.test(path.basename(video))) problems.push("video is a draft render");
  else {
    const pr = JSON.parse(spawnSync("ffprobe", ["-v", "error", "-show_entries", "stream=codec_type,codec_name,width,height,sample_rate:format=duration", "-of", "json", video], { encoding: "utf8" }).stdout || "{}");
    const v = (pr.streams || []).find((s) => s.codec_type === "video"), a = (pr.streams || []).find((s) => s.codec_type === "audio");
    const d = +(pr.format?.duration || 0);
    info = `${v?.width}x${v?.height} ${d.toFixed(1)} s`;
    if (!v || !["h264", "hevc"].includes(v.codec_name)) problems.push("video must be H.264 or HEVC");
    if (a && +a.sample_rate > 48000) problems.push(`audio is ${a.sample_rate} Hz (48 kHz max)`);
    if (d < 3 || d > 900) problems.push(`duration ${d.toFixed(1)} s (3 s to 15 min)`);
  }
  if (!q.caption) problems.push("no caption");
  if (q.caption.length > 2200) problems.push("caption over 2,200 characters");
  if ((q.caption.match(/#\w+/g) || []).length > 30) problems.push("more than 30 hashtags");
  return { problems, video, info };
}

function isDue(q, config, now) {
  const t = (q.fields.time || "").slice(0, 16);
  if (!/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/.test(t)) return false;
  const nowW = wallClock(now, config.posting.timezone), lateW = wallClock(new Date(now.getTime() - 3 * 3600e3), config.posting.timezone);
  return t <= nowW && t >= lateW; // its slot started less than 3 h ago
}

export async function post(ids, config, { live = false, due = false } = {}) {
  const now = new Date();
  const items = due ? listQueue().filter((q) => isDue(q, config, now)) : ids.map((id) => readQueue(id) || die(`no queue item ${id}`));
  if (due && !items.length) { console.log("nothing due"); return; }
  const env = loadEnv();
  let failed = false;
  for (const q of items) {
    const g = await gates(q, config, { now });
    if (g.problems.length) { console.log(`✗ ${q.id}: ${g.problems.join("; ")}`); failed = true; continue; }
    if (!live) { console.log(`✓ ${q.id}: would post · ${g.info} · caption ${q.caption.length} chars (dry run, nothing sent)`); continue; }
    if (!env.IG_USER_ID || !env.IG_ACCESS_TOKEN) die(`Live posting needs IG_USER_ID and IG_ACCESS_TOKEN in ${ws(".env")} (see docs/instagram.md)`);
    try {
      const link = await publish(g.video, q.caption, env);
      if (link.dup) { setField(q.id, "posted", `yes (found already live, ${link.url})`); console.log(`✓ ${q.id}: already live, marked posted`); continue; }
      const stamp = wallClock(new Date(), config.posting.timezone);
      fs.mkdirSync(ws("posted"), { recursive: true });
      fs.writeFileSync(ws("posted", `${q.id}.md`), `# Posted · ${q.fields.title}\n\n- queue: ${q.id}.md\n- when: ${stamp}\n- link: ${link.url}\n- media_id: ${link.id}\n- views: \n- avg_watched: \n- shares: \n- saves: \n- follows: \n`);
      setField(q.id, "posted", `yes (${stamp}, ${link.url})`);
      console.log(`✓ ${q.id}: published ${link.url}`);
    } catch (e) {
      failed = true;
      console.log(`✗ ${q.id}: ${e.message} (it may or may not have gone live: the next run checks before posting again)`);
      fs.appendFileSync(ws("failures.log"), `${new Date().toISOString()} · ${q.id} · ${e.message}\n`);
    }
  }
  if (failed) process.exitCode = 2;
}

async function publish(video, caption, env) {
  const token = env.IG_ACCESS_TOKEN, ig = env.IG_USER_ID;
  const G = token.startsWith("IG") ? "https://graph.instagram.com/v21.0" : "https://graph.facebook.com/v21.0";
  const H = { Authorization: `Bearer ${token}` };
  const get = async (u) => { const r = await fetch(u, { headers: H }); const b = await r.json().catch(() => ({})); if (!r.ok || b.error) throw new Error(b.error?.message || `HTTP ${r.status}`); return b; };
  const norm = (s) => String(s || "").replace(/\s+/g, " ").trim();
  // never twice: the same caption live in the last 24 h counts as posted
  const recent = await get(`${G}/${ig}/media?fields=caption,permalink,timestamp&limit=15`);
  const dup = (recent.data || []).find((m) => norm(m.caption) === norm(caption) && Date.now() - new Date(m.timestamp) < 864e5);
  if (dup) return { dup: true, url: dup.permalink };
  const c = await (await fetch(`${G}/${ig}/media`, { method: "POST", headers: H, body: new URLSearchParams({ media_type: "REELS", upload_type: "resumable", caption, share_to_feed: "true" }) })).json();
  if (!c.id) throw new Error(`create container failed: ${c.error?.message || "unknown"}`);
  const size = fs.statSync(video).size;
  const up = await fetch(c.uri || `https://rupload.facebook.com/ig-api-upload/v21.0/${c.id}`, { method: "POST", headers: { Authorization: `OAuth ${token}`, offset: "0", file_size: String(size) }, body: fs.readFileSync(video) });
  const uj = await up.json().catch(() => ({}));
  if (!up.ok || uj.success === false) throw new Error(`upload failed: ${up.status} ${uj.debug_info?.message || ""}`.trim());
  let st = "";
  for (let i = 0; i < 60 && !["FINISHED", "ERROR", "EXPIRED"].includes(st); i++) {
    await new Promise((r) => setTimeout(r, 10000));
    st = (await get(`${G}/${c.id}?fields=status_code`)).status_code;
  }
  if (st !== "FINISHED") throw new Error(`Instagram processing ended with ${st || "a timeout"}`);
  const p = await (await fetch(`${G}/${ig}/media_publish`, { method: "POST", headers: H, body: new URLSearchParams({ creation_id: c.id }) })).json();
  if (!p.id) throw new Error(`publish failed: ${p.error?.message || "unknown"}`);
  const m = await get(`${G}/${p.id}?fields=permalink`);
  return { id: p.id, url: m.permalink };
}
