// The safety check. Runs before a reel can be queued, and again before anything posts.
//   fail   = something is wrong (uncited number, quote not in its source, blocked topic, outside audio): never posts
//   review = a person must look (risky word, a name the sources don't back up, style): never auto-approved
//   pass   = every fact traced to a cited source and nothing to flag
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { ROOT, reelDir } from "./lib.mjs";

export const norm = (s) => String(s || "")
  .toLowerCase()
  .replace(/[‘’‛′]/g, "'").replace(/[“”″]/g, '"')
  .replace(/[‐-―−]/g, "-").replace(/ /g, " ")
  .replace(/\s+/g, " ").trim();

// "1,200" -> "1200", "18%" -> "18", "2.5x" -> "2.5". Years and every other figure count.
export function numbers(text) {
  const out = new Set();
  const t = String(text || "").replace(/#[\p{L}_][\p{L}\p{N}_]*/gu, " "); // hashtags, not "#1"
  for (const m of t.matchAll(/(?<![\w.])(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?/g)) out.add(m[0].replace(/,/g, "").replace(/\.0+$/, ""));
  return [...out];
}

export function htmlToText(html) {
  return String(html)
    .replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>|<\/(p|div|li|h\d|tr)>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;|&rsquo;|&lsquo;/g, "'")
    .replace(/&ldquo;|&rdquo;/g, '"').replace(/&mdash;/g, "-").replace(/&ndash;/g, "-")
    .replace(/[ \t]+/g, " ").replace(/\n\s+/g, "\n").trim();
}

// The page text a source's quotes are checked against. A snapshot the check fetched itself is trusted; one written by
// someone else (the writer) is used only when the URL can't be fetched now, and then a person has to look.
export async function sourceText(src, dir) {
  const snapFile = src.snapshot ? path.resolve(dir, src.snapshot) : "";
  const saved = snapFile && fs.existsSync(snapFile) ? fs.readFileSync(snapFile, "utf8") : null;
  if (saved && (src.fixture || saved.startsWith(`${src.url}\nfetched `))) return { text: saved, trusted: true };
  if (/^https?:\/\//.test(src.url || "")) {
    try {
      const r = await fetch(src.url, { headers: { "user-agent": "reel-autopilot (fact check)" }, signal: AbortSignal.timeout(20000) });
      if (r.ok) {
        const text = htmlToText(await r.text());
        const snap = `sources/${crypto.createHash("sha1").update(src.url).digest("hex").slice(0, 10)}.txt`;
        fs.mkdirSync(path.join(dir, "sources"), { recursive: true });
        fs.writeFileSync(path.join(dir, snap), `${src.url}\nfetched ${new Date().toISOString()}\n\n${text}`);
        src.snapshot = snap;
        return { text, trusted: true };
      }
    } catch {}
  }
  return saved != null ? { text: saved, trusted: false } : null;
}

const wordRe = (w) => new RegExp(`(^|[^\\p{L}\\p{N}])${w.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(?=$|[^\\p{L}\\p{N}])`, "iu");

export function onScreenText(item) {
  const beats = (item.beats || []).flatMap((b) => [b.text, b.label, b.who, b.value != null ? `${b.prefix || ""}${b.value}${b.suffix || ""}` : "", ...(b.items || [])]);
  return [item.hook, item.script, item.caption, item.title, ...beats].filter(Boolean).join("\n");
}

const sha = (f) => crypto.createHash("sha1").update(fs.readFileSync(f)).digest("hex");

export async function check(item, config, { dir = reelDir(item.id), today = new Date() } = {}) {
  const problems = [], warnings = [];
  const P = (m) => problems.push(m), W = (m) => warnings.push(m);

  for (const k of ["title", "hook", "script", "caption"]) if (!item[k]) P(`missing "${k}"`);
  if (!Array.isArray(item.sources) || !item.sources.length) P("no sources: every reel needs at least one cited source");
  if (!Array.isArray(item.facts) || !item.facts.length) P("no facts: list each claim with the exact quote and the source it comes from");

  // 1. sources: complete, fresh, readable
  const texts = [];
  for (const [i, s] of (item.sources || []).entries()) {
    if (!s.url || !s.publisher || !s.date) P(`source ${i}: needs url, publisher and date`);
    if (s.date && !/^\d{4}-\d{2}-\d{2}$/.test(s.date)) P(`source ${i}: date must be YYYY-MM-DD`);
    const maxAge = +config.news.max_age_days || 0;
    if (s.date && maxAge > 0 && !item.evergreen) {
      const age = (today - new Date(`${s.date}T00:00:00Z`)) / 864e5;
      if (age > maxAge + 1) P(`source ${i} is ${Math.floor(age)} days old (news.max_age_days is ${maxAge}; set "evergreen": true if it isn't news)`);
    }
    const t = await sourceText(s, dir);
    if (t == null) P(`source ${i} (${s.url}) could not be read: save the page text as a snapshot file`);
    else if (!t.trusted) W(`source ${i} couldn't be fetched now, so its quotes were checked against a saved copy: a person should open the link`);
    texts.push(t == null ? "" : norm(t.text));
  }

  // 2. every fact's quote is word for word in its source
  const verified = [];
  for (const [i, f] of (item.facts || []).entries()) {
    if (!f.quote || f.source == null) { P(`fact ${i}: needs "quote" and "source"`); continue; }
    const t = texts[f.source];
    if (t === undefined) { P(`fact ${i}: source ${f.source} doesn't exist`); continue; }
    if (!t.includes(norm(f.quote))) P(`fact ${i}: quote not found in source ${f.source}: "${String(f.quote).slice(0, 90)}"`);
    else verified.push(norm(f.quote));
  }

  // 3. every number on screen, in the voice-over or in the caption is in a verified quote
  const all = onScreenText(item);
  if (config.rules.require_numbers_in_quotes !== false) {
    const backed = new Set(verified.flatMap(numbers));
    const loose = numbers(all).filter((n) => !backed.has(n));
    for (const n of loose) P(`number "${n}" isn't in any cited quote: cite it or take it out`);
  }

  // 4. blocked topics (politics etc.): fail
  for (const w of config.rules.blocked_topics || []) if (wordRe(w).test(all)) P(`blocked topic word "${w}" (rules.blocked_topics)`);

  // 5. words that can defame: a person decides
  for (const w of config.rules.review_words || []) if (wordRe(w).test(all)) W(`"${w}" can read as an accusation: a person should check it`);

  // 6. people: public figures only, each listed with a role and named in a source
  const sourceAll = texts.join("\n");
  for (const [i, p] of (item.people || []).entries()) {
    if (!p.name || !p.role) P(`person ${i}: needs name and public role`);
    else if (p.public !== true) P(`${p.name} isn't marked as a public figure: leave private people out`);
    else if (!sourceAll.includes(norm(p.name))) W(`${p.name} isn't named in any cited source`);
  }
  const listed = new Set((item.people || []).map((p) => norm(p.name)));
  const names = new Set();
  for (const m of String(item.script || "").matchAll(/(?<=[a-z,;:] )([A-Z][a-z]+ [A-Z][a-z]+)\b/g)) names.add(m[1]);
  for (const n of names) if (!listed.has(norm(n)) && !sourceAll.includes(norm(n))) W(`"${n}" looks like a name that no source backs up: add it to people or remove it`);

  // 7. audio: our voice-over and the bundled CC0 effects only. No music.
  const assets = path.join(dir, "assets");
  if (fs.existsSync(assets)) {
    const ok = new Set(fs.readdirSync(path.join(ROOT, "assets/sfx")).filter((n) => n.endsWith(".wav")).map((n) => sha(path.join(ROOT, "assets/sfx", n))));
    const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
    for (const f of walk(assets).filter((f) => /\.(wav|mp3|m4a|aac|ogg|flac|aiff?)$/i.test(f))) {
      const rel = path.relative(dir, f);
      if (rel === path.join("assets", "vo.wav")) continue;
      if (!ok.has(sha(f))) P(`${rel}: only the voice-over and the bundled CC0 sound effects are allowed (no music)`);
    }
  }

  // 8. caption limits and house style
  const cap = String(item.caption || "");
  const tags = (cap.match(/#[\p{L}\p{N}_]+/gu) || []).length + (item.hashtags || []).filter((h) => !cap.includes(h)).length;
  if (cap.length > 2200) P(`caption is ${cap.length} characters (Instagram allows 2,200)`);
  if (tags > (config.voice.max_hashtags || 30)) W(`${tags} hashtags (voice.max_hashtags is ${config.voice.max_hashtags})`);
  if (config.rules.no_em_dashes && /—/.test(all)) W("em dash found (rules.no_em_dashes)");
  const secs = String(item.script || "").split(/\s+/).length / 2.6;
  const [lo, hi] = config.voice.length_seconds || [10, 60];
  if (secs < lo - 3 || secs > hi + 5) W(`script reads in about ${Math.round(secs)} s (voice.length_seconds is ${lo}-${hi})`);

  const status = problems.length ? "fail" : warnings.length ? "review" : "pass";
  return { status, problems, warnings, checked: new Date().toISOString(), facts_verified: verified.length };
}

export function summary(r) {
  return r.status === "pass" ? `pass (${r.facts_verified} facts traced to sources)`
    : `${r.status} (${[...r.problems, ...r.warnings].length} to fix: ${[...r.problems, ...r.warnings][0]}${[...r.problems, ...r.warnings].length > 1 ? " ..." : ""})`;
}
