// Builds one reel: item.json -> voice-over (Kokoro, local) -> word timings (whisper, local) -> HyperFrames project.
// The project is plain HTML + GSAP in reels/<id>/index.html: preview it with `npm run dev` there and edit freely.
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { HF, ROOT, die, reelDir } from "../src/lib.mjs";

export const LOOKS = {
  paper: { bg: "#F4EEDF", ink: "#1D1D1F", panel: "#FFFDF6", line: "#14213D", accent: "#D64541", highlight: "#E9B949", capBg: "#14213D", capInk: "#F4EEDF", muted: "#6B6458", note: "#F7D85C", hand: true },
  navy: { bg: "#14213D", ink: "#F4EEDF", panel: "#1B2B4F", line: "#E7B27A", accent: "#E7B27A", highlight: "#E7B27A", capBg: "rgba(0,0,0,0)", capInk: "#FFFFFF", muted: "#9AA6BF", note: "#E7B27A", hand: false },
  mono: { bg: "#FAFAF7", ink: "#111111", panel: "#FFFFFF", line: "#111111", accent: "#111111", highlight: "#FFFFFF", capBg: "#111111", capInk: "#8C8C8C", muted: "#777777", note: "#FFFFFF", hand: false },
};

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const key = (w) => String(w).toLowerCase().replace(/[^\p{L}\p{N}%.]/gu, "").replace(/\.$/, "");
const run = (cmd, a, opts = {}) => {
  const r = spawnSync(cmd, a, { encoding: "utf8", ...opts });
  if (r.status !== 0) die(`${cmd} ${a.slice(0, 3).join(" ")} failed:\n${(r.stderr || r.stdout || "").slice(-1500)}`);
  return r.stdout;
};

// Script words keep their spelling; whisper's words give the timing. LCS on normalised tokens, gaps interpolated.
export function align(scriptText, heard) {
  const sw = String(scriptText).split(/\s+/).filter(Boolean);
  const hw = heard.map((h) => key(h.text));
  const n = sw.length, m = hw.length;
  const L = Array.from({ length: n + 1 }, () => new Int32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--)
    L[i][j] = key(sw[i]) === hw[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const out = sw.map((w) => ({ w, t: null, e: null }));
  for (let i = 0, j = 0; i < n && j < m;) {
    if (key(sw[i]) === hw[j]) { out[i].t = heard[j].start; out[i].e = heard[j].end; i++; j++; }
    else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++;
  }
  const end = heard.length ? heard[heard.length - 1].end : n * 0.38;
  for (let i = 0; i < n; i++) if (out[i].t == null) {
    let a = i - 1; while (a >= 0 && out[a].t == null) a--;
    let b = i + 1; while (b < n && out[b].t == null) b++;
    const t0 = a >= 0 ? out[a].e : 0, t1 = b < n ? out[b].t : end, k = b - a;
    for (let x = a + 1; x < b; x++) { out[x].t = +(t0 + ((t1 - t0) * (x - a - 1)) / (k - 1)).toFixed(3); out[x].e = +(t0 + ((t1 - t0) * (x - a)) / (k - 1)).toFixed(3); }
    i = b - 1;
  }
  return out;
}

export function wordTime(words, ref, fallback = 0) {
  if (ref == null) return fallback;
  if (typeof ref === "number") return ref;
  let [w, n] = String(ref).split("#"); n = +n || 1;
  const k = key(w);
  for (const x of words) if (key(x.w) === k && --n === 0) return x.t;
  const part = words.find((x) => key(x.w).startsWith(k));
  return part ? part.t : fallback;
}

export function phrases(words) {
  const ph = []; let cur = [];
  words.forEach((x, i) => {
    cur.push(x);
    const nx = words[i + 1];
    if (!nx || /[.,?!:;]$/.test(x.w) || cur.length >= 4 || nx.t - x.e > 0.45) { ph.push(cur); cur = []; }
  });
  return ph;
}

function fmtDate(d) {
  const dt = new Date(`${d}T00:00:00Z`);
  return isNaN(dt) ? d : dt.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
}

export function compose(item, config, words, voDur) {
  const style = LOOKS[item.look] ? item.look : LOOKS[config.look.style] ? config.look.style : "paper";
  const look = { ...LOOKS[style] };
  if (config.look.colors?.accent && style === "paper") look.accent = config.look.colors.accent;
  if (config.look.colors?.highlight && style !== "mono") look.highlight = config.look.colors.highlight;
  const C = look, tail = 2.2, dur = +(voDur + tail).toFixed(2), endAt = +(voDur + 0.25).toFixed(2);
  const src = item.sources?.[0] || {};
  const firstStop = words.findIndex((x) => /[.!?]$/.test(x.w));
  const hookEnd = Math.max(1.6, Math.min(4.5, (words[firstStop >= 0 ? firstStop : Math.min(words.length - 1, 7)]?.e ?? 2) + 0.15));
  const html = [], js = [], sfx = [];
  const snd = (name, at, vol) => sfx.push([name, Math.max(0, at), vol]);

  // hook card
  html.push(`<div id="hook" class="full"><div class="hk">${esc(item.hook)}</div><svg class="ul" viewBox="0 0 600 30"><path class="ln" pathLength="1" d="M8 18 C 150 6, 420 30, 592 12"/></svg><div class="hsrc">${esc(src.publisher || "")}${src.date ? ` · ${esc(fmtDate(src.date))}` : ""}</div></div>`);
  js.push(`tl.fromTo("#hook .hk", {y: 40, autoAlpha: 0}, {y: 0, autoAlpha: 1, duration: 0.35, ease: "power3.out"}, 0.02);`);
  js.push(`tl.fromTo("#hook .hsrc", {autoAlpha: 0}, {autoAlpha: 1, duration: 0.3}, 0.75);`);
  js.push(`tl.fromTo("#hook .ln", {strokeDashoffset: 1, autoAlpha: 1}, {strokeDashoffset: 0, duration: 0.5, ease: "power2.inOut"}, 0.45);`);
  js.push(`tl.fromTo("#hook", {yPercent: 0}, {yPercent: -100, duration: 0.45, ease: "power3.inOut", immediateRender: false}, ${(hookEnd - 0.2).toFixed(3)});`);
  snd("whoosh", hookEnd - 0.25, 0.22);

  // source clipping: what the story is based on
  html.push(`<div id="clip" class="clip"><div class="pub"><b>${esc(src.publisher || "Source")}</b><span>${esc(fmtDate(src.date || ""))}</span></div><div class="hl">${esc(src.title || item.title)}</div><div class="rule"></div></div>`);
  js.push(`tl.fromTo("#clip", {y: 60, autoAlpha: 0, rotation: 1.5}, {y: 0, autoAlpha: 1, rotation: -1, duration: 0.5, ease: "power3.out"}, ${(hookEnd - 0.1).toFixed(3)});`);
  js.push(`tl.fromTo("#clip", {scale: 1}, {scale: 1.03, duration: ${(endAt - hookEnd).toFixed(2)}, ease: "none", immediateRender: false}, ${hookEnd.toFixed(3)});`);

  // beats
  const beats = (item.beats || []).map((b) => ({ ...b, a: Math.max(hookEnd + 0.15, wordTime(words, b.at, hookEnd + 0.3)) })).sort((x, y) => x.a - y.a);
  beats.forEach((b, i) => {
    const id = `b${i}`, a = b.a, z = Math.min(beats[i + 1]?.a ?? endAt, endAt) - 0.05;
    let inner = "";
    if (b.type === "number") inner = `<div class="num"><span>${esc(b.prefix || "")}</span><span id="${id}n">0</span><span>${esc(b.suffix || "")}</span></div><div class="lab">${esc(b.label || "")}</div>`;
    else if (b.type === "stamp") inner = `<div class="stamp">${esc(b.text)}</div>`;
    else if (b.type === "quote") inner = `<div class="q">"${esc(b.text)}"</div><div class="who">${esc(b.who || src.publisher || "")}</div>`;
    else if (b.type === "list") inner = `<div class="list">${(b.items || []).map((t, k) => `<div class="li" id="${id}i${k}"><i></i>${esc(t)}</div>`).join("")}</div>`;
    else inner = `<div class="note-t">${esc(b.text)}</div>`;
    html.push(`<div id="${id}" class="beat b-${esc(b.type || "note")}">${inner}</div>`);
    js.push(`tl.fromTo("#${id}", {scale: 0.86, y: 30, autoAlpha: 0}, {scale: 1, y: 0, autoAlpha: 1, duration: 0.32, ease: "back.out(1.7)"}, ${a.toFixed(3)});`);
    js.push(`tl.fromTo("#${id}", {autoAlpha: 1}, {autoAlpha: 0, duration: 0.2, ease: "power1.in", immediateRender: false}, ${(z - 0.2).toFixed(3)});`);
    snd("pop", a, 0.2);
    js.push(`tl.fromTo("#${id}", {scale: 1}, {scale: 1.035, duration: ${Math.max(0.3, z - a - 0.5).toFixed(2)}, ease: "none", immediateRender: false}, ${(a + 0.32).toFixed(3)});`);
    js.push(`tl.fromTo("#clip", {y: 0}, {y: -10, duration: 0.12, ease: "power2.out", immediateRender: false}, ${a.toFixed(3)});`);
    js.push(`tl.fromTo("#clip", {y: -10}, {y: 0, duration: 0.35, ease: "power2.inOut", immediateRender: false}, ${(a + 0.12).toFixed(3)});`);
    if (b.type === "number") {
      const v = +b.value || 0, dec = String(b.value).includes(".") ? String(b.value).split(".")[1].length : 0;
      js.push(`(function(){const o={v:0},el=document.getElementById("${id}n");tl.fromTo(o,{v:0},{v:${v},duration:0.9,ease:"power2.out",onUpdate:()=>{el.textContent=o.v.toLocaleString("en-US",{minimumFractionDigits:${dec},maximumFractionDigits:${dec}})}},${a.toFixed(3)});})();`);
    }
    if (b.type === "stamp") js.push(`tl.fromTo("#${id} .stamp", {scale: 2.2, rotation: -16}, {scale: 1, rotation: -7, duration: 0.22, ease: "power4.in"}, ${a.toFixed(3)});`);
    if (b.type === "stamp") snd("pop", a + 0.18, 0.25);
    if (b.type === "list") (b.items || []).forEach((_, k) => {
      const at = Math.min(z - 0.4, a + 0.35 + k * Math.max(0.35, (z - a - 0.6) / Math.max(1, (b.items || []).length)));
      js.push(`tl.fromTo("#${id}i${k}", {x: -30, autoAlpha: 0}, {x: 0, autoAlpha: 1, duration: 0.25, ease: "power2.out"}, ${at.toFixed(3)});`);
      if (k) snd("pop", at, 0.12);
    });
  });

  // captions, current word highlighted
  phrases(words).forEach((p, i, all) => {
    const a = p[0].t - 0.05, b = (all[i + 1]?.[0].t ?? endAt) - 0.05;
    if (b <= hookEnd) return;
    const s = Math.max(a, hookEnd);
    html.push(`<div id="c${i}" class="cap">${p.map((w, j) => `<span id="c${i}_${j}" class="cw">${esc(w.w.replace(/,$/, ""))}</span>`).join(" ")}</div>`);
    js.push(`tl.fromTo("#c${i}", {autoAlpha: 0, y: 12}, {autoAlpha: 1, y: 0, duration: 0.1}, ${s.toFixed(3)});`);
    js.push(`tl.fromTo("#c${i}", {autoAlpha: 1}, {autoAlpha: 0, duration: 0.05, immediateRender: false}, ${(b - 0.06).toFixed(3)});`);
    p.forEach((w, j) => js.push(`tl.fromTo("#c${i}_${j}", {color: "${C.capInk}"}, {color: "${C.highlight}", duration: 0.05}, ${Math.max(w.t, s).toFixed(3)});`));
  });

  // end card
  html.push(`<div id="end" class="full end"><div class="brand">${esc(config.look.brand)}</div><div class="cta">${esc(config.look.end_card || "")}</div><div class="srcs">Sources in the caption</div></div>`);
  js.push(`tl.fromTo("#end", {clipPath: "circle(0% at 50% 50%)", autoAlpha: 1}, {clipPath: "circle(80% at 50% 50%)", duration: 0.5, ease: "power3.inOut"}, ${endAt.toFixed(3)});`);
  js.push(`tl.fromTo("#end .brand", {y: 30, autoAlpha: 0}, {y: 0, autoAlpha: 1, duration: 0.35, ease: "power3.out"}, ${(endAt + 0.3).toFixed(3)});`);
  js.push(`tl.fromTo("#end .cta, #end .srcs", {autoAlpha: 0}, {autoAlpha: 1, duration: 0.3, stagger: 0.12}, ${(endAt + 0.55).toFixed(3)});`);
  snd("whoosh", endAt - 0.05, 0.2);
  js.push(`tl.fromTo("#bar", {scaleX: 0}, {scaleX: 1, duration: ${endAt.toFixed(2)}, ease: "none"}, 0);`);

  const audio = [`<audio id="vo" src="assets/vo.wav" data-start="0" data-duration="${(voDur + 0.2).toFixed(2)}" data-track-index="2" data-volume="1"></audio>`,
    ...sfx.sort((x, y) => x[1] - y[1]).map(([n, at, v], k) => `<audio id="sfx${k}" src="assets/sfx/${n}.wav" data-start="${at.toFixed(3)}" data-duration="0.8" data-track-index="${10 + k}" data-volume="${v}"></audio>`)];

  const hand = C.hand ? `"Caveat", ` : "";
  return `<!doctype html>
<html><head><meta charset="utf-8"><title>${esc(item.id)}</title>
<style>
@font-face { font-family: "Inter Tight"; src: url(assets/fonts/inter-tight-latin.woff2) format("woff2"); font-weight: 100 900; }
@font-face { font-family: "Caveat"; src: url(assets/fonts/caveat-latin.woff2) format("woff2"); font-weight: 400 700; }
@font-face { font-family: "JB Mono"; src: url(assets/fonts/jetbrains-mono-latin.woff2) format("woff2"); font-weight: 400 800; }
* { box-sizing: border-box; margin: 0; padding: 0; }
body { background: ${C.bg}; }
#root { position: relative; width: 1080px; height: 1920px; overflow: hidden; background: ${C.bg}; color: ${C.ink}; font-family: "Inter Tight", sans-serif; }
.kick { position: absolute; left: 90px; top: 150px; font: 700 28px "JB Mono", monospace; letter-spacing: .14em; color: ${C.ink}; z-index: 35; }
.kick b { background: ${C.accent}; color: ${C.bg}; padding: 5px 14px; margin-right: 16px; }
.full { position: absolute; inset: 0; z-index: 30; background: ${C.bg}; display: flex; flex-direction: column; justify-content: center; padding: 0 90px; }
.hk { font: 900 124px/1.02 "Inter Tight"; letter-spacing: -.035em; visibility: hidden; }
.ul { width: 620px; height: 34px; margin-top: 26px; }
.hsrc { margin-top: 34px; font: 600 28px "JB Mono", monospace; color: ${C.muted}; letter-spacing: .04em; visibility: hidden; }
.ln { fill: none; stroke: ${C.accent}; stroke-width: 10; stroke-linecap: round; stroke-dasharray: 1; stroke-dashoffset: 1; visibility: hidden; }
.clip { position: absolute; left: 90px; right: 90px; top: 260px; padding: 44px 48px 40px; background: ${C.panel}; border: 3px solid ${C.line}; border-radius: ${style === "mono" ? 0 : 18}px; visibility: hidden; z-index: 4; box-shadow: ${style === "paper" ? "0 16px 36px rgba(20,33,61,.18)" : "none"}; }
.pub { display: flex; justify-content: space-between; font: 600 26px "JB Mono", monospace; color: ${C.muted}; letter-spacing: .04em; }
.pub b { color: ${C.ink}; font-weight: 800; }
.hl { margin-top: 24px; font: 800 66px/1.06 "Inter Tight"; letter-spacing: -.02em; color: ${C.ink}; }
.rule { margin-top: 30px; height: 6px; width: 140px; background: ${C.accent}; }
.beat { position: absolute; left: 90px; right: 90px; top: 760px; min-height: 380px; z-index: 10; visibility: hidden; display: flex; flex-direction: column; justify-content: center; }
.num { font: 900 230px/0.95 "Inter Tight"; letter-spacing: -.05em; color: ${C.accent}; display: flex; align-items: baseline; }
.num span:first-child { font-size: 170px; margin-right: 6px; }
.num span:last-child { font-size: 120px; letter-spacing: -.02em; margin-left: 10px; }
.lab { margin-top: 30px; font: 700 50px/1.12 "Inter Tight"; color: ${C.ink}; }
.b-note .note-t { align-self: flex-start; max-width: 860px; background: ${C.note}; color: ${style === "navy" ? C.bg : C.ink}; padding: 34px 40px; font: ${C.hand ? `700 76px/1.0` : `800 56px/1.12`} ${hand}"Inter Tight"; transform: rotate(-2deg); box-shadow: 0 12px 26px rgba(0,0,0,.16); border: ${style === "mono" ? `3px solid ${C.ink}` : "none"}; }
.stamp { align-self: flex-start; border: 9px solid ${C.accent}; color: ${C.accent}; font: 900 120px/1 "Inter Tight"; padding: 14px 34px; border-radius: 12px; letter-spacing: .02em; text-transform: uppercase; }
.q { font: ${C.hand ? `700 84px/1.02` : `800 60px/1.14`} ${hand}"Inter Tight"; color: ${C.ink}; }
.who { margin-top: 22px; font: 600 30px "JB Mono", monospace; color: ${C.muted}; }
.li { display: flex; align-items: center; gap: 28px; font: 800 56px/1.1 "Inter Tight"; margin: 16px 0; visibility: hidden; }
.li i { width: 46px; height: 46px; flex: none; border-radius: ${style === "mono" ? 0 : 10}px; background: ${C.accent}; }
.cap { position: absolute; left: 70px; right: 70px; top: 1330px; text-align: center; z-index: 20; visibility: hidden; line-height: 1.32; }
.cw { display: inline-block; font: 800 64px/1.1 "Inter Tight"; color: ${C.capInk}; background: ${C.capBg}; padding: 6px 10px; margin: 0 -4px; letter-spacing: -.01em; ${style === "navy" ? "text-shadow: 0 3px 14px rgba(0,0,0,.45);" : ""} }
.src { position: absolute; left: 90px; right: 90px; top: 1640px; font: 500 24px "JB Mono", monospace; color: ${C.muted}; z-index: 5; }
#bar { position: absolute; left: 0; bottom: 0; height: 10px; width: 100%; background: ${C.accent}; transform-origin: 0 50%; z-index: 40; }
.end { align-items: center; text-align: center; visibility: hidden; }
.brand { font: 900 104px/1 "Inter Tight"; letter-spacing: -.03em; color: ${C.accent}; }
.cta { margin-top: 30px; font: 700 52px "Inter Tight"; }
.srcs { margin-top: 26px; font: 600 28px "JB Mono", monospace; color: ${C.muted}; letter-spacing: .06em; }
</style></head><body>
<div id="root" data-composition-id="main" data-start="0" data-duration="${dur}" data-width="1080" data-height="1920">
  <div class="kick"><b>${esc(config.look.kicker)}</b>${esc(config.look.brand)}</div>
  ${html.join("\n  ")}
  <div class="src">Source: ${esc(src.publisher || "")}${src.date ? `, ${esc(fmtDate(src.date))}` : ""}</div>
  <div id="bar"></div>
  ${audio.join("\n  ")}
  <script src="https://cdn.jsdelivr.net/npm/gsap@3.14.2/dist/gsap.min.js"></script>
  <script>
  window.__timelines = window.__timelines || {};
  const tl = gsap.timeline({ paused: true });
  ${js.join("\n  ")}
  window.__timelines["main"] = tl;
  </script>
</div></body></html>`;
}

export async function build(item, config, { redoVoice = false } = {}) {
  const P = reelDir(item.id), A = path.join(P, "assets");
  fs.mkdirSync(path.join(A, "fonts"), { recursive: true });
  fs.mkdirSync(path.join(A, "sfx"), { recursive: true });
  fs.mkdirSync(path.join(P, "build"), { recursive: true });
  for (const f of fs.readdirSync(path.join(ROOT, "assets/fonts")).filter((n) => n.endsWith(".woff2"))) fs.copyFileSync(path.join(ROOT, "assets/fonts", f), path.join(A, "fonts", f));
  for (const f of ["whoosh.wav", "pop.wav"]) fs.copyFileSync(path.join(ROOT, "assets/sfx", f), path.join(A, "sfx", f));

  const vo = path.join(A, "vo.wav"), said = path.join(P, "build", "script.txt"), tr = path.join(P, "build", "transcript.json");
  const changed = !fs.existsSync(said) || fs.readFileSync(said, "utf8") !== item.script;
  if (redoVoice || changed || !fs.existsSync(vo)) {
    fs.writeFileSync(said, item.script);
    console.log(`voice-over (${config.voice.tts_voice}, local Kokoro TTS)...`);
    run("npx", [...HF, "tts", said, "-v", config.voice.tts_voice, "-s", String(config.voice.tts_speed || 1), "-o", vo, "--json"], { cwd: P });
    if (fs.existsSync(tr)) fs.rmSync(tr);
  }
  if (!fs.existsSync(tr)) {
    console.log("word timings (local whisper)...");
    run("npx", [...HF, "transcribe", vo, "-d", path.join(P, "build"), "-m", "small.en", "--json"], { cwd: P });
  }
  const heard = JSON.parse(fs.readFileSync(tr, "utf8"));
  const voDur = +run("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", vo]).trim();
  const words = align(item.script, heard);
  fs.writeFileSync(path.join(P, "build", "words.json"), JSON.stringify(words, null, 1));
  fs.writeFileSync(path.join(P, "index.html"), compose(item, config, words, voDur));
  const pj = path.join(P, "package.json");
  if (!fs.existsSync(pj)) fs.writeFileSync(pj, JSON.stringify({ name: `reel-${item.id}`, private: true, scripts: {
    dev: "npx --yes hyperframes@0.6.97 preview",
    check: "npx --yes hyperframes@0.6.97 lint && npx --yes hyperframes@0.6.97 validate",
    render: "npx --yes hyperframes@0.6.97 render --workers 1" } }, null, 2));
  console.log(`built ${path.join(P, "index.html")} · ${(voDur + 2.2).toFixed(1)} s · ${(item.beats || []).length} beats · look ${LOOKS[item.look] ? item.look : config.look.style}`);
  return { dur: voDur + 2.2 };
}
