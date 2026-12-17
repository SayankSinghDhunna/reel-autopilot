// Render one reel at a time. Draft for checking; final = standard quality + loudness -14 LUFS, 48 kHz audio.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { HF, die, reelDir, ws } from "./lib.mjs";

const LOCK = () => ws(".render.lock");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

export function otherRender() {
  const lock = LOCK();
  if (fs.existsSync(lock)) {
    const pid = +fs.readFileSync(lock, "utf8");
    if (pid && pid !== process.pid && alive(pid)) return `reel-autopilot render (pid ${pid})`;
  }
  const r = spawnSync("pgrep", ["-fl", "hyperframes@[^ ]* render|hyperframes render|render\\.mjs"], { encoding: "utf8" });
  const lines = (r.stdout || "").split("\n").filter((l) => l && !l.includes("pgrep") && !l.startsWith(`${process.pid} `));
  return lines[0] || "";
}

async function waitTurn() {
  for (let i = 0; ; i++) {
    const o = otherRender();
    if (!o) break;
    if (i === 0) console.log(`another render is running (${o.slice(0, 80)}); waiting, renders go one at a time`);
    await sleep(15000);
  }
  fs.mkdirSync(path.dirname(LOCK()), { recursive: true });
  fs.writeFileSync(LOCK(), String(process.pid));
  const free = () => { try { if (+fs.readFileSync(LOCK(), "utf8") === process.pid) fs.rmSync(LOCK()); } catch {} };
  process.on("exit", free);
  return free;
}

const probe = (f, entries) => spawnSync("ffprobe", ["-v", "error", "-show_entries", entries, "-of", "csv=p=0", f], { encoding: "utf8" }).stdout.trim();

export async function render(id, { final = false } = {}) {
  const P = reelDir(id);
  if (!fs.existsSync(path.join(P, "index.html"))) die(`${id} isn't built yet: reelauto build ${id}`);
  const free = await waitTurn();
  try {
    fs.mkdirSync(path.join(P, "renders"), { recursive: true });
    const raw = path.join(P, "renders", final ? `${id}_final_raw.mp4` : `${id}_draft.mp4`);
    console.log(`rendering ${id} (${final ? "standard" : "draft"}, 1 worker)...`);
    const r = spawnSync("npx", [...HF, "render", "--quality", final ? "standard" : "draft", "--workers", "1", "-o", raw], { cwd: P, stdio: ["ignore", "pipe", "pipe"], encoding: "utf8" });
    fs.writeFileSync(path.join(P, "renders", "render.log"), (r.stdout || "") + (r.stderr || ""));
    if (r.status !== 0 || !fs.existsSync(raw)) die(`render failed: see ${path.join(P, "renders", "render.log")}`);
    if (!final) { console.log(`draft: ${raw}`); return raw; }

    const out = path.join(P, "renders", `${id}_final.mp4`);
    const m = spawnSync("ffmpeg", ["-hide_banner", "-i", raw, "-af", "loudnorm=I=-14:TP=-1:LRA=11:print_format=json", "-f", "null", "-"], { encoding: "utf8" }).stderr;
    const j = JSON.parse(m.slice(m.lastIndexOf("{"), m.lastIndexOf("}") + 1));
    const af = `loudnorm=I=-14:TP=-1:LRA=11:measured_I=${j.input_i}:measured_TP=${j.input_tp}:measured_LRA=${j.input_lra}:measured_thresh=${j.input_thresh}:offset=${j.target_offset}:linear=true`;
    // -ar 48000: loudnorm upsamples to 192 kHz otherwise, and Instagram rejects audio above 48 kHz
    const f = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-y", "-i", raw, "-af", af, "-ar", "48000", "-c:v", "copy", "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", out], { encoding: "utf8" });
    if (f.status !== 0) die(`loudness pass failed: ${f.stderr}`);
    fs.rmSync(raw);
    const sr = probe(out, "stream=sample_rate").split("\n").find(Boolean);
    const d = +probe(out, "format=duration");
    const lufs = (spawnSync("ffmpeg", ["-hide_banner", "-i", out, "-af", "ebur128", "-f", "null", "-"], { encoding: "utf8" }).stderr.match(/I:\s+(-?[\d.]+) LUFS\s*\n\s*Threshold/) || [])[1];
    const y = (spawnSync("ffmpeg", ["-hide_banner", "-ss", String(d / 2), "-i", out, "-frames:v", "1", "-vf", "signalstats,metadata=print:key=lavfi.signalstats.YAVG", "-f", "null", "-"], { encoding: "utf8" }).stderr.match(/YAVG=([\d.]+)/) || [])[1];
    const bad = [];
    if (+sr > 48000) bad.push(`audio ${sr} Hz`);
    if (lufs && Math.abs(+lufs + 14) > 1.5) bad.push(`loudness ${lufs} LUFS`);
    if (y && +y < 8) bad.push("middle frame is black");
    console.log(`final: ${out} · ${d.toFixed(1)} s · ${lufs} LUFS · ${sr} Hz${bad.length ? ` · PROBLEM: ${bad.join(", ")}` : ""}`);
    if (bad.length) process.exitCode = 2;
    return out;
  } finally { free(); }
}
