// doctor: names exactly what is missing, and how to get it
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { CONFIG_NAME, HOME, ROOT, loadConfig, loadEnv, ws } from "./lib.mjs";

const mac = os.platform() === "darwin";
const has = (cmd, a = ["--version"]) => { const r = spawnSync(cmd, a, { encoding: "utf8", timeout: 120000 }); return r.error || r.status === null ? null : ((r.stdout || "") + (r.stderr || "")).trim().split("\n")[0]; };

export function checks() {
  const out = [];
  const add = (name, ok, detail, fix, optional = false) => out.push({ name, ok: !!ok, detail, fix, optional });

  const nodeMajor = +process.versions.node.split(".")[0];
  add("Node.js 20+", nodeMajor >= 20, `v${process.versions.node}`, mac ? "brew install node" : "install Node 20+ from https://nodejs.org");
  const ff = has("ffmpeg", ["-version"]), fp = has("ffprobe", ["-version"]);
  add("ffmpeg + ffprobe", ff && fp, ff ? ff.split(" ").slice(0, 3).join(" ") : "not found", mac ? "brew install ffmpeg" : "sudo apt install ffmpeg");
  const py = has("python3", ["--version"]);
  add("Python 3", py, py || "not found", mac ? "brew install python" : "sudo apt install python3", true);
  const hf = has("npx", ["--yes", "hyperframes@0.6.97", "--version"]);
  add("HyperFrames 0.6.97 (render, voice, captions)", hf && /0\.6\.97/.test(hf), hf || "not found", "npx --yes hyperframes@0.6.97 doctor   (downloads it; needs internet once)");
  const chrome = has("npx", ["--yes", "hyperframes@0.6.97", "browser", "path"]);
  add("Chrome for rendering", chrome && !/not found|error/i.test(chrome), chrome ? "found" : "not found", "npx --yes hyperframes@0.6.97 browser ensure", true);
  const cl = has("claude", ["--version"]);
  add("Claude Code (daily run on your subscription)", cl, cl || "not found", "npm install -g @anthropic-ai/claude-code, then run `claude` once and log in", !!process.env.ANTHROPIC_API_KEY);
  const sdk = fs.existsSync(path.join(ROOT, "node_modules/@anthropic-ai/sdk"));
  add("Anthropic SDK (only for --engine api)", sdk, sdk ? "installed" : "not installed", `cd ${ROOT} && npm install`, true);

  const cfg = fs.existsSync(ws(CONFIG_NAME));
  add("Workspace settings", cfg, cfg ? ws(CONFIG_NAME) : `none in ${HOME}`, "reelauto init   (or --example ai-news / cafe-sample)");
  if (cfg) {
    const c = loadConfig();
    add("Posting mode", true, `${c.posting.mode}${c.posting.mode === "queue" ? " (safe default: nothing posts)" : ""}`, "");
    if (c.posting.mode !== "queue") {
      const env = loadEnv();
      add("Instagram keys in .env (IG_USER_ID, IG_ACCESS_TOKEN)", env.IG_USER_ID && env.IG_ACCESS_TOKEN, env.IG_USER_ID ? "set" : "missing", "see docs/instagram.md; keys go in your workspace .env only");
    }
  }
  const free = spawnSync("df", ["-k", HOME.split(path.sep).slice(0, 3).join(path.sep) || "/"], { encoding: "utf8" }).stdout.trim().split("\n").pop()?.split(/\s+/)[3];
  if (free) add("Free disk (5 GB+ for renders)", +free / 2 ** 20 >= 5, `${(+free / 2 ** 20).toFixed(0)} GB`, "free some space: each render needs ~1 GB of temp files", true);
  const ram = os.totalmem() / 2 ** 30;
  add("Memory", ram >= 7.5, `${ram.toFixed(0)} GB (8 GB is enough; renders run one at a time)`, "close other apps while rendering", true);
  return out;
}

export function doctor() {
  console.log(`Reel Autopilot doctor  ·  install: ${ROOT}  ·  workspace: ${HOME}\n`);
  const res = checks();
  for (const c of res) console.log(`${c.ok ? "✓" : c.optional ? "–" : "✗"} ${c.name.padEnd(50)} ${c.detail}${c.ok || !c.fix ? "" : `\n    fix: ${c.fix}`}`);
  const missing = res.filter((c) => !c.ok && !c.optional);
  console.log(missing.length ? `\n${missing.length} missing: ${missing.map((c) => c.name).join("; ")}` : "\nAll set. Try: reelauto run");
  if (missing.length) process.exitCode = 1;
}
