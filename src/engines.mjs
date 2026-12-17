// The daily run. Two engines do the research and writing; the CLI does checking, building, rendering and queueing.
//   claude (default): a Claude Code chat on your Claude subscription (`claude -p`). No API key.
//   api:              the Claude API with web search + web fetch (needs ANTHROPIC_API_KEY or `ant auth login`).
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { ROOT, die, listQueue, ws } from "./lib.mjs";
import { make, wallClock } from "./queue.mjs";
import { writeTracker } from "./tracker.mjs";

export function brief(config, n) {
  const done = listQueue().map((q) => `- ${q.fields.title}`).join("\n") || "(none yet)";
  const fmt = fs.readFileSync(path.join(ROOT, "docs", "item-format.md"), "utf8");
  return `You write short vertical news reels for a faceless page.

Page: ${config.page.name}. Niche: ${config.page.niche}. Audience: ${config.page.audience}. Language: ${config.page.language}.
Topics: ${config.news.topics.join("; ")}.
Preferred sources: ${config.news.sources.map((s) => `${s.name} (${s.url})`).join("; ") || "any reputable primary source"}.
Search hints: ${(config.news.search_hints || []).join(", ") || "none"}.
Today is ${wallClock(new Date(), config.posting.timezone).slice(0, 10)}. Only use news published in the last ${config.news.max_age_days} days.
Tone: ${config.voice.tone}
Hook rule: ${config.voice.hook_rule}
Length: ${config.voice.length_seconds.join("-")} seconds of voice-over (about 2.6 words a second).
Caption: open with "${config.voice.caption_cta}", then 2-3 short plain paragraphs, then credit the sources by name. Hashtags from: ${config.voice.hashtags.join(" ")}.

Already made (skip these stories):
${done}

Find the ${n} strongest stories for this audience. Prefer primary sources (the company's own post, the official filing).
For each, read the source page itself, then write one item in this format:

${fmt}

Hard rules, checked by code after you answer (an item that breaks one is thrown away):
- Every number anywhere in hook, script, beats or caption must appear inside one of your fact quotes.
- Every quote must be copied word for word from the page at that URL.
- No politics, elections, religion or war. No claims about private people; public figures only, listed in "people".
- No accusations (fraud, scam, lied and so on) unless the source itself is the official record of it; when unsure, skip the story.
- Write numbers as digits. No em dashes.

Answer with a JSON array of items inside one \`\`\`json block and nothing after it.`;
}

export function runClaude(config, n) {
  const prompt = `Run Reel Autopilot for the workspace ${ws()} (the plugin is at ${ROOT}). Read ${path.join(ROOT, "skills/autopilot/SKILL.md")} and follow it exactly. Make up to ${n} reels.`;
  const cli = `node ${JSON.stringify(path.join(ROOT, "src/cli.mjs"))}`;
  console.log(`starting a Claude Code run on your subscription (claude -p) in ${ws()} ...`);
  const r = spawnSync("claude", ["-p", prompt, "--add-dir", ROOT,
    "--allowedTools", `WebSearch,WebFetch,Read,Write,Edit,Glob,Grep,Bash(reelauto:*),Bash(${cli}:*),Bash(node:*)`],
    { cwd: ws(), stdio: "inherit", env: { ...process.env, REELAUTO_HOME: ws() } });
  if (r.error) die("Claude Code isn't installed or not on PATH: npm install -g @anthropic-ai/claude-code, then run `claude` once to log in");
  process.exitCode = r.status || 0;
}

export async function runApi(config, n) {
  let Anthropic;
  try { ({ default: Anthropic } = await import("@anthropic-ai/sdk")); }
  catch { die(`The API engine needs the SDK: cd ${ROOT} && npm install`); }
  const client = new Anthropic(); // ANTHROPIC_API_KEY, or a profile from `ant auth login`
  const messages = [{ role: "user", content: brief(config, n) }];
  let msg;
  for (let turn = 0; turn < 6; turn++) {
    const stream = client.beta.messages.stream({
      model: config.engine.api_model || "claude-opus-5-5",
      max_tokens: 64000,
      thinking: { type: "adaptive" },
      output_config: { effort: config.engine.api_effort || "high" },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      tools: [{ type: "web_search_20260318", name: "web_search", max_uses: 12 }, { type: "web_fetch_20260318", name: "web_fetch", max_uses: 12 }],
      messages,
    });
    msg = await stream.finalMessage();
    if (msg.stop_reason !== "pause_turn") break;
    messages.push({ role: "assistant", content: msg.content }); // long server-tool turn: send it back to continue
  }
  if (msg.stop_reason === "refusal") die("The model declined this request; try different topics.");
  const text = msg.content.filter((b) => b.type === "text").map((b) => b.text).join("\n");
  const m = text.match(/```json\s*([\s\S]*?)```/);
  if (!m) die(`No JSON block in the answer:\n${text.slice(-800)}`);
  let items; try { items = JSON.parse(m[1]); } catch (e) { die(`The JSON didn't parse: ${e.message}`); }
  fs.mkdirSync(ws("inbox"), { recursive: true });
  for (const [i, it] of (Array.isArray(items) ? items : [items]).entries()) {
    const f = ws("inbox", `${Date.now()}-${i}.json`);
    fs.writeFileSync(f, JSON.stringify(it, null, 2));
    console.log(`\n== ${it.title}`);
    await make(f, config);
  }
  writeTracker(config);
  console.log(`\ntracker: ${ws("tracker.html")}`);
}
