// The tracker: one local page with every reel, its slot, its check, its sources, and Approve / Pull it buttons.
//   reelauto tracker           writes tracker.html (buttons copy the matching command)
//   reelauto tracker --serve   also serves it on http://127.0.0.1:4747 so the buttons work directly
import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { listQueue, reelDir, stateOf, ws } from "./lib.mjs";
import { approve, pull } from "./queue.mjs";

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function data(config) {
  return listQueue().map((q) => {
    const f = q.fields, P = reelDir(q.id);
    const item = fs.existsSync(path.join(P, "item.json")) ? JSON.parse(fs.readFileSync(path.join(P, "item.json"), "utf8")) : {};
    const chk = fs.existsSync(path.join(P, "check.json")) ? JSON.parse(fs.readFileSync(path.join(P, "check.json"), "utf8")) : null;
    const video = (f.video || "").replace(/\s*\(.*\)$/, "");
    return {
      id: q.id, title: f.title, state: stateOf(q), time: f.time || "", approved: f.approved || "", status: f.status || "", posted: f.posted || "",
      check: chk ? { status: chk.status, items: [...chk.problems.map((p) => ["fail", p]), ...chk.warnings.map((w) => ["review", w])], facts: chk.facts_verified } : null,
      video, poster: fs.existsSync(path.join(P, "renders", "poster.jpg")) ? path.relative(ws(), path.join(P, "renders", "poster.jpg")) : "",
      sources: item.sources || [], facts: item.facts || [], caption: q.caption, hook: item.hook || "",
    };
  });
}

export function page(config, rows, { serve = false } = {}) {
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(config.page.name)} · Reel Autopilot</title>
<style>
:root { --navy:#14213D; --navy2:#1B2B4F; --gold:#E7B27A; --paper:#F6F3EC; --ink:#14213D; --muted:#6B7280; --line:#E4DED2; --red:#C2413A; --green:#2F7D4F; --amber:#B7791F; }
* { box-sizing:border-box; margin:0; padding:0 }
body { font:15px/1.45 "Inter", system-ui, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; background:var(--paper); color:var(--ink) }
header { background:var(--navy); color:#fff; padding:22px 32px; display:flex; align-items:center; gap:18px; flex-wrap:wrap }
header h1 { font-size:20px; font-weight:750; letter-spacing:-.01em }
header h1 span { color:var(--gold) }
.mode { margin-left:auto; display:flex; align-items:center; gap:10px; font-size:13px; color:#C9D1E3 }
.pill { display:inline-block; padding:3px 10px; border-radius:999px; font-size:12px; font-weight:700; letter-spacing:.02em }
.mode .pill { background:var(--gold); color:var(--navy) }
.stats { display:flex; gap:12px; padding:20px 32px 4px; flex-wrap:wrap }
.stat { background:#fff; border:1px solid var(--line); border-radius:12px; padding:12px 16px; min-width:130px }
.stat b { display:block; font-size:26px; font-weight:800; letter-spacing:-.02em }
.stat small { color:var(--muted); font-size:12px; text-transform:uppercase; letter-spacing:.06em }
.cols { display:grid; grid-template-columns:repeat(4, minmax(250px, 1fr)); gap:18px; padding:18px 32px 40px; align-items:start }
.col h2 { font-size:12px; text-transform:uppercase; letter-spacing:.1em; color:var(--muted); margin:6px 2px 10px; display:flex; justify-content:space-between }
.card { background:#fff; border:1px solid var(--line); border-radius:14px; overflow:hidden; margin-bottom:14px; box-shadow:0 1px 0 rgba(20,33,61,.04) }
.top { display:flex; gap:14px; padding:14px 14px 0 }
.thumb { width:112px; aspect-ratio:9/16; flex:none; border-radius:10px; background:var(--navy2); object-fit:cover; cursor:pointer; box-shadow:0 0 0 1px var(--line) }
.top .t { padding-top:2px }
.body { padding:4px 14px 14px }
.t { font-weight:750; font-size:15px; line-height:1.3 }
.meta { display:flex; gap:6px; flex-wrap:wrap; margin:8px 0 }
.ok { background:#E6F2EA; color:var(--green) } .rv { background:#FBF0DC; color:var(--amber) } .bad { background:#F8E3E1; color:var(--red) } .nt { background:#EEF0F4; color:#4B5563 }
.time { font:600 12px ui-monospace, "JetBrains Mono", Menlo, monospace; color:var(--muted) }
details { margin-top:8px; font-size:13px } summary { cursor:pointer; color:var(--navy); font-weight:650 }
details ul { margin:6px 0 0 16px } details li { margin:4px 0; color:#374151 }
details a { color:var(--navy) } .q { color:var(--muted); font-style:italic }
pre { white-space:pre-wrap; font:12.5px/1.45 ui-monospace, Menlo, monospace; background:#F8F7F3; padding:8px; border-radius:8px; margin-top:6px }
.btns { display:flex; gap:8px; margin-top:12px }
button { font:inherit; font-size:13px; font-weight:700; border-radius:9px; padding:7px 12px; cursor:pointer; border:1px solid var(--line); background:#fff; color:var(--ink) }
button.go { background:var(--navy); color:#fff; border-color:var(--navy) } button.stop { color:var(--red); border-color:#EBC9C6 }
.empty { color:var(--muted); font-size:13px; padding:12px 4px }
#toast { position:fixed; bottom:24px; left:50%; transform:translateX(-50%); background:var(--navy); color:#fff; padding:10px 16px; border-radius:10px; font-size:13px; opacity:0; transition:opacity .2s }
@media (max-width:1100px) { .cols { grid-template-columns:repeat(2, 1fr) } } @media (max-width:640px) { .cols { grid-template-columns:1fr } }
</style></head><body>
<header><h1>${esc(config.page.name)} <span>· Reel Autopilot</span></h1>
<div class="mode">Mode <span class="pill">${esc(config.posting.mode)}</span> ${{ queue: "nothing posts by itself", approve: "posts what you approve", autopost: "posts reels that pass every check" }[config.posting.mode]}</div></header>
<div class="stats" id="stats"></div>
<div class="cols" id="cols"></div>
<div id="toast"></div>
<script>
const ROWS = ${JSON.stringify(rows).replace(/</g, "\\u003c")};
const SERVE = ${serve};
const COLS = [["review","Needs you"],["approved","Up next"],["posted","Posted"],["pulled","Pulled"]];
const e = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;"}[c]));
const col = (r) => r.state === "failed" || r.state === "rendering" ? "review" : r.state;
const badge = (r) => !r.check ? '<span class="pill nt">not checked</span>' : r.check.status === "pass" ? '<span class="pill ok">check passed · ' + r.check.facts + ' facts sourced</span>' : r.check.status === "review" ? '<span class="pill rv">needs a look</span>' : '<span class="pill bad">check failed</span>';
function card(r) {
  const appr = /^(yes|auto)/i.test(r.approved) ? '<span class="pill ok">' + (/^auto/i.test(r.approved) ? "auto-approved" : "approved") + '</span>' : r.state === "posted" ? "" : '<span class="pill nt">not approved</span>';
  const btn = r.state === "pulled" ? '<button onclick="act(\\'undo\\',\\'' + r.id + '\\')">Undo pull</button>'
    : r.state === "posted" ? (r.posted.match(/https?:\\S+/) ? '<a href="' + e(r.posted.match(/https?:[^\\s)]+/)[0]) + '" target="_blank"><button>Open post</button></a>' : "")
    : (/^(yes|auto)/i.test(r.approved) || r.check?.status === "fail" ? "" : '<button class="go" onclick="act(\\'approve\\',\\'' + r.id + '\\')">Approve</button>') + '<button class="stop" onclick="act(\\'pull\\',\\'' + r.id + '\\')">Pull it</button>';
  return '<div class="card"><div class="top">' + (r.video ? '<video class="thumb" src="' + e(r.video) + '"' + (r.poster ? ' poster="' + e(r.poster) + '"' : '') + ' preload="metadata" playsinline title="Click to play" onclick="this.paused ? this.play() : this.pause()"></video>' : '') +
    '<div><div class="t">' + e(r.title) + '</div><div class="meta">' + badge(r) + appr + '</div><div class="time">' + e(r.posted ? "posted " + r.posted.replace(/^yes \\(|\\)$/g, "").split(",")[0] : r.time ? "slot " + r.time : "no slot yet") + '</div></div></div><div class="body">' +
    (r.check && r.check.items.length ? '<details open><summary>Check</summary><ul>' + r.check.items.map(([k, t]) => '<li>' + (k === "fail" ? "✗ " : "! ") + e(t) + '</li>').join("") + '</ul></details>' : '') +
    '<details><summary>Sources (' + r.sources.length + ')</summary><ul>' + r.sources.map((s) => '<li><a href="' + e(s.url) + '" target="_blank">' + e(s.publisher) + '</a>, ' + e(s.date) + '<br>' + e(s.title || "") + '</li>').join("") +
    r.facts.map((f) => '<li class="q">"' + e(f.quote) + '"</li>').join("") + '</ul></details>' +
    '<details><summary>Caption</summary><pre>' + e(r.caption) + '</pre></details><div class="btns">' + btn + '</div></div></div>';
}
function draw() {
  const n = (k) => ROWS.filter((r) => col(r) === k).length;
  document.getElementById("stats").innerHTML = [["Needs you", n("review")], ["Up next", n("approved")], ["Posted", n("posted")], ["Pulled", n("pulled")]].map(([l, v]) => '<div class="stat"><b>' + v + '</b><small>' + l + '</small></div>').join("");
  document.getElementById("cols").innerHTML = COLS.map(([k, l]) => { const rs = ROWS.filter((r) => col(r) === k).sort((a, b) => (a.time > b.time ? 1 : -1));
    return '<div class="col"><h2>' + l + '<span>' + rs.length + '</span></h2>' + (rs.map(card).join("") || '<div class="empty">Nothing here.</div>') + '</div>'; }).join("");
}
function toast(t) { const el = document.getElementById("toast"); el.textContent = t; el.style.opacity = 1; setTimeout(() => (el.style.opacity = 0), 2600); }
async function act(what, id) {
  if (SERVE) { const r = await fetch("/api/" + what + "/" + encodeURIComponent(id), { method: "POST" }); const j = await r.json(); toast(j.message); if (j.ok) location.reload(); return; }
  const cmd = "reelauto " + (what === "undo" ? "pull " + id + " --undo" : what + " " + id);
  try { await navigator.clipboard.writeText(cmd); toast("Copied: " + cmd); } catch { toast("Run: " + cmd); }
}
draw();
</script></body></html>`;
}

export function writeTracker(config, opts = {}) {
  const f = ws("tracker.html");
  fs.writeFileSync(f, page(config, data(config), opts));
  return f;
}

export function serve(config, port = 4747) {
  process.env.REELAUTO_THROW = "1";
  const types = { ".html": "text/html", ".mp4": "video/mp4", ".jpg": "image/jpeg", ".png": "image/png" };
  http.createServer((req, res) => {
    const send = (code, body, type = "application/json") => { res.writeHead(code, { "content-type": type }); res.end(body); };
    const m = req.url.match(/^\/api\/(approve|pull|undo)\/([\w-]+)$/);
    if (req.method === "POST" && m) {
      const log = console.log, out = []; console.log = (...a) => out.push(a.join(" "));
      try {
        if (m[1] === "approve") approve(m[2], config); else pull(m[2], { undo: m[1] === "undo" });
        writeTracker(config, { serve: true });
        send(200, JSON.stringify({ ok: true, message: out.join(" ") }));
      } catch (e) { send(400, JSON.stringify({ ok: false, message: e.message })); } finally { console.log = log; }
      return;
    }
    const rel = decodeURIComponent(req.url.split("?")[0]).replace(/^\/+/, "") || "tracker.html";
    const file = path.resolve(ws(), rel);
    if (!file.startsWith(ws()) || !/^(tracker\.html|reels\/[\w-]+\/renders\/[\w.-]+\.(mp4|jpg|png))$/.test(rel) || !fs.existsSync(file)) return send(404, "not found", "text/plain");
    if (rel === "tracker.html") writeTracker(config, { serve: true });
    res.writeHead(200, { "content-type": types[path.extname(file)] || "application/octet-stream" });
    fs.createReadStream(file).pipe(res);
  }).listen(port, "127.0.0.1", () => console.log(`tracker on http://127.0.0.1:${port}  (local only; Ctrl+C to stop)`));
}
