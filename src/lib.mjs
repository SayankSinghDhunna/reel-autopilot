// Shared paths, config and queue-file helpers.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
export const HOME = path.resolve(process.env.REELAUTO_HOME || path.join(os.homedir(), "reel-autopilot"));
export const CONFIG_NAME = "reel-autopilot.config.json";
export const HF = ["--yes", "hyperframes@0.6.97"];
export const MODES = ["queue", "approve", "autopost"];

export const ws = (...p) => path.join(HOME, ...p);
export const reelDir = (id) => ws("reels", id);
export const queueFile = (id) => ws("queue", `${id}.md`);

export function die(msg, code = 1) {
  if (process.env.REELAUTO_THROW) throw new Error(msg);
  console.error(msg); process.exit(code);
}

export function loadConfig({ required = true } = {}) {
  const f = ws(CONFIG_NAME);
  if (!fs.existsSync(f)) {
    if (!required) return null;
    die(`No settings at ${f}. Run: reelauto init   (or set REELAUTO_HOME to your workspace)`);
  }
  let c;
  try { c = JSON.parse(fs.readFileSync(f, "utf8")); } catch (e) { die(`${f} is not valid JSON: ${e.message}`); }
  return withDefaults(c);
}

export function withDefaults(c) {
  const t = JSON.parse(fs.readFileSync(path.join(ROOT, "templates", CONFIG_NAME), "utf8"));
  const out = { ...t, ...c };
  for (const k of ["page", "news", "voice", "look", "posting", "rules", "engine"]) out[k] = { ...t[k], ...(c[k] || {}) };
  out.look.colors = { ...t.look.colors, ...((c.look || {}).colors || {}) };
  if (!MODES.includes(out.posting.mode)) die(`posting.mode must be one of ${MODES.join(", ")} (got "${out.posting.mode}")`);
  return out;
}

export function slugify(s) {
  return String(s).toLowerCase().normalize("NFKD").replace(/[^\w\s-]/g, "").trim().replace(/[\s_]+/g, "-").replace(/-+/g, "-").slice(0, 48).replace(/-$/, "");
}

// ---- queue files: markdown with "- key: value" lines and a ```caption``` block -------------------------------
export function readQueue(id) {
  const f = queueFile(id);
  if (!fs.existsSync(f)) return null;
  return parseQueue(fs.readFileSync(f, "utf8"), id);
}

export function parseQueue(text, id) {
  const fields = {};
  for (const line of text.split("\n")) {
    const m = line.match(/^- ([a-z_0-9]+):\s*(.*)$/i);
    if (m && !(m[1].toLowerCase() in fields)) fields[m[1].toLowerCase()] = m[2].trim();
  }
  const cap = text.match(/## Caption\s*```[a-z]*\n([\s\S]*?)```/);
  return { id, text, fields, caption: cap ? cap[1].trim() : "" };
}

export function setField(id, key, value) {
  const f = queueFile(id);
  let text = fs.readFileSync(f, "utf8");
  const re = new RegExp(`^- ${key}:.*$`, "m");
  if (value === null) text = text.replace(new RegExp(`^- ${key}:.*\\n`, "m"), "");
  else if (re.test(text)) text = text.replace(re, `- ${key}: ${value}`);
  else text = text.replace(/^(- title:.*)$/m, `$1\n- ${key}: ${value}`);
  fs.writeFileSync(f, text);
}

export function listQueue() {
  const d = ws("queue");
  if (!fs.existsSync(d)) return [];
  return fs.readdirSync(d).filter((n) => n.endsWith(".md")).sort().map((n) => readQueue(n.slice(0, -3)));
}

export function stateOf(q) {
  const f = q.fields;
  if (/^pulled/i.test(f.status || "")) return "pulled";
  if (f.posted) return "posted";
  if (/^(yes|auto)/i.test(f.approved || "")) return "approved";
  if (/^fail/i.test(f.check || "")) return "failed";
  if (!f.video || /draft/i.test(f.video)) return "rendering";
  return "review";
}

export function readItem(id) {
  const f = path.join(reelDir(id), "item.json");
  if (!fs.existsSync(f)) die(`No item.json for ${id} (looked in ${f})`);
  return JSON.parse(fs.readFileSync(f, "utf8"));
}

export function loadEnv() {
  const f = ws(".env"), env = {};
  if (fs.existsSync(f)) for (const line of fs.readFileSync(f, "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/);
    if (m && m[2] && !m[2].startsWith("#")) env[m[1]] = m[2].replace(/^["']|["']$/g, "");
  }
  return { ...env, ...Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(IG_|REELAUTO_)/.test(k))) };
}

export function args(argv) {
  const pos = [], opt = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const k = a.slice(2);
      if (argv[i + 1] !== undefined && !argv[i + 1].startsWith("--")) opt[k] = argv[++i]; else opt[k] = true;
    } else pos.push(a);
  }
  return { pos, opt };
}
