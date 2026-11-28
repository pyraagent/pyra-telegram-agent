// Group moderation: what a message says once disguises are removed, how sure we are it is malicious, and what happens next.
// Pure logic and a small file store. No AI and no network, so every decision is reproducible and testable.
// A keyword alone never bans anyone: deleting needs an accusation actually being made, and banning needs a high score,
// a repeat offence or a coordinated raid.
import { readFileSync, writeFileSync, renameSync, mkdirSync } from "node:fs";
import { join } from "node:path";

export const NOTICE = "Zero tolerance for malicious FUD, harassment, and spam. Keep discussions constructive.";
export const APPEAL = "<b>Think a moderation action was a mistake?</b>\nMessage a group admin with what you posted and roughly when. Admins can review the log with /warnings and lift a ban with /unban. Questions, criticism and security reports are always welcome here.";

// ------------------------------------------------------------------ normalization

// Look-alike letters from other scripts and from symbol blocks. Applied only inside words that mix scripts or use symbols,
// so plain Cyrillic, Greek and other languages keep their own letters and their own word lists.
const CONFUSABLE = {
  а: "a", е: "e", о: "o", р: "p", с: "c", у: "y", х: "x", і: "i", ј: "j", ѕ: "s", к: "k", м: "m", т: "t", в: "b", н: "h", г: "r", ԁ: "d", ӏ: "l", ɡ: "g",
  α: "a", ο: "o", ρ: "p", ν: "v", υ: "u", ι: "i", κ: "k", τ: "t", μ: "u", ε: "e", η: "n",
};
const LEET = { "4": "a", "@": "a", "3": "e", "1": "i", "!": "i", "|": "l", "0": "o", "5": "s", "$": "s", "7": "t", "+": "t", "8": "b", "9": "g", "€": "e", "£": "l" };
const LATIN = /[a-z]/, OTHER = /[Ͱ-ϿЀ-ӿ]/;

/** Lower case, compatibility forms (fullwidth, bold maths letters) folded, accents and invisible characters removed. */
function fold(text) {
  return String(text ?? "").normalize("NFKC").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[​-‏‪-‮⁠-⁩﻿­]/g, "");
}
/** One word with its disguises taken off: look-alikes and digits become letters when the word is clearly a disguised word. */
function unmask(word) {
  const hasLatin = LATIN.test(word), hasOther = OTHER.test(word);
  let w = word;
  if (hasLatin && hasOther) w = [...w].map((c) => CONFUSABLE[c] ?? c).join("");
  else if (!hasLatin && hasOther && [...w].every((c) => CONFUSABLE[c] || !OTHER.test(c)) && w.length <= 8 && /[ѕіј]/.test(w)) w = [...w].map((c) => CONFUSABLE[c] ?? c).join("");
  // Digits and symbols count as letters only in a word that already has letters: "sc4m" yes, "100" no.
  if (/[a-z]/.test(w) && /[0-9@$!|+€£]/.test(w) && !/^\d+[a-z]{1,3}$/.test(w)) w = [...w].map((c) => LEET[c] ?? c).join("");
  return w;
}

/**
 * The text as a reader sees it. Returns two views:
 * - words: disguised words restored, letters spaced out with dots or dashes joined back ("r.u.g", "s c a m"), and every run of a
 *   repeated letter cut to one ("ruuug", "scaaam"), so "rugg" and "rug" read the same.
 * - plain: folded text with the original spacing, for phrases and for scripts written without spaces.
 * evasion counts the disguises found, which says something about intent.
 */
export function normalize(text) {
  const raw = String(text ?? "");
  const plain = fold(raw);
  // Fullwidth or mathematical letters, and invisible characters inside words, are disguises even though folding removes them.
  let evasion = (/[\uff10-\uff19\uff21-\uff3a\uff41-\uff5a]|[\u{1d400}-\u{1d7ff}]/u.test(raw) ? 1 : 0) + (/\p{L}[\u200b-\u200f\u2060-\u2069\ufeff\u00ad]+\p{L}/u.test(raw) ? 1 : 0);
  // Letters spaced out by single separators: "r.u.g", "s c a m", "r-u-g", "s_c_4_m".
  let t = plain.replace(/(?:^|(?<=[\s,;:(]))((?:[\p{L}\p{N}@$](?:[\s._\-*·•'/\\]+|(?=$))){3,})/gu, (m) => {
    const letters = m.replace(/[\s._\-*·•'/\\]+/g, "");
    if (letters.length >= 3 && letters.length <= 12 && /[.\-_*·•/\\]/.test(m) || (/^(?:\S\s){2,}\S\s?$/.test(m.trim() + " ") && letters.length <= 8)) { evasion++; return " " + letters + " "; }
    return m;
  });
  const words = t.split(/[^\p{L}\p{N}@$!|+€£]+/u).filter(Boolean).map((w) => {
    // Punctuation at a word's edge is punctuation ("now!!!"), not a disguised letter.
    const bare = w.replace(/^[!|+]+|[!|+]+$/g, ""), u = unmask(bare);
    if (u !== bare) evasion++;
    const squeezed = u.replace(/(\p{L})\1+/gu, "$1");
    if (/(\p{L})\1\1/u.test(u)) evasion++;
    return squeezed.replace(/[^\p{L}\p{N}]/gu, "");
  }).filter(Boolean);
  return { words, plain, evasion };
}

// ------------------------------------------------------------------ what counts

// Accusations, after squeezing repeated letters. Each is matched as a whole word or a word start.
const ACCUSE = [
  /^scam/, /^scamer/, /^rug/, /^rugpul/, /^ruged/, /^relaunch/, /^ponzi/, /^honeypot/, /^fraud/, /^frauds/, /^exitscam/, /^larp/,
  // Indonesian, Malay, Spanish, Portuguese, Italian, French, German, Turkish, Vietnamese (accents removed), Filipino
  /^penipu/, /^tipu$/, /^bodong$/, /^estafa/, /^fraude/, /^golpe/, /^golpista/, /^truffa/, /^arnaque/, /^escroc/, /^betrug/, /^betruger/, /^dolandir/, /^scamer$/,
  // Cyrillic, kept in its own script
  /^скам/, /^развод/, /^мошен/, /^кидал/, /^лохотрон/,
];
const ACCUSE_PHRASES = [/\blua dao\b/, /разработчики сбежали|сбежали с деньгами/, /\bexit scam\b/, /\brug ?pull/, /\bpump (and|&) dump\b/, /\bdevs? (dumped|sold|ran|rugged|exit)/, /\b(team|devs?) (ran|run) away\b/, /\bdead project\b/, /\bkabur bawa\b/,
  /骗局/, /骗子/, /跑路/, /割韭菜/, /诈骗/, /사기/, /먹튀/, /詐欺/, /धोखा/, /احتيال/, /نصب/];
// JavaScript's \\b knows only ASCII letters, so word lists use Unicode-aware edges and work in Cyrillic too.
const W = (list, extra = "") => new RegExp(`(?<![\\p{L}\\p{N}])(?:${list})(?![\\p{L}\\p{N}])${extra ? "|" + extra : ""}`, "u");
const TARGET = W("pyra|this|it|team|teams|devs?|developers?|founders?|admins?|project|token|coin|they|them|you guys|y'?all|ini|itu|devnya|timnya|esto|este|esta|isso|esse|questo|ce projet|c'est|c’est|cest|equipe|das|это|они|разработчики|разрабы|проект", "这个|项目|他们|이거|프로젝트");
const ASSERT = W("is|are|was|were|it's|its|total|totally|confirmed|100%|obvious|obviously|literally|just|another|pure|full|real|clear|clearly|again|adalah|cuma|es|son|é|sao|è|est|ist|это|точно|чистый", "是|了");
const PRESSURE = W("sell|dump|exit|get out|run|leave|withdraw|don'?t buy|dont buy|stay away|everyone|all of you|jual|kabur|lari|vendan|venda|vendam|vendez|сливай|бегите|сбежали", "快跑|卖");
const INSULT = W("idiots?|morons?|clowns?|retards?|losers?|scum|bodoh|tolol|goblok|anjing|bangsat|kontol|idiota|pendejo|imbecil|дебил\\p{L}*|идиот\\p{L}*|сука", "傻逼|병신");
const AT_PEOPLE = W("you|u|ya|your|you're|ur|all of you|admins?|devs?|mods?|kalian|lu|lo|kamu|ustedes|vous|ты|вы", "@\\w+|你们|你");
const THREAT = W("kys|kill yourself|kill you|i will find you|dox|doxx|swat");
const SPAM = /t\.me\/(?!pyra)\S+|join (my|our) (group|channel)|dm me for|\b(100|1000)x\b|next (100|1000)x|\bpresale\b|airdrop (live|now)|claim now|send \d+ ?(eth|usdt|sol)/g;

// Questions, criticism in good faith and security reports. These lower a score; they never raise one.
// Only openers that cannot start a statement: in Spanish or Portuguese "es" and "é" begin accusations as often as questions,
// and those questions carry a "?" anyway.
const QUESTION = /\?|^(is|are|was|were|could|can|how|what|why|when|where|who|does|do|did|should|would|apakah|kenapa|bagaimana|gimana|est-ce|правда)\b|吗|嗎|么|니까|까요/;
const AVOID = /\b(avoid|spot|recognize|report|beware|warn|warning|warnings|alert|alerts|anti-?scam|protect|safe from|careful|not a|isn'?t a|never|fake (admins?|support)|watch out|hati-hati|waspada|cuidado|evitar)\b/;
const SECURITY = /\b(bug|vulnerab\w*|exploit|reentrancy|audit\w*|cve|disclos\w*|responsible|proof of concept|poc|overflow|contract|0x[0-9a-f]{6,}|tx|transaction|bounty|security)\b/;
const OWN = /\b(my|our) (agent|bot|vault|job|project|app|token)\b/;

export const SENSITIVITY = { low: { del: 70, ban: 92 }, medium: { del: 60, ban: 88 }, high: { del: 50, ban: 82 } };
export const DEFAULTS = { on: false, sensitivity: "medium", banAfter: 3, banHours: 24, notices: true, block: [], allow: [], exempt: [] };

/**
 * How likely the message is malicious, from 0 to 100, with the reasons. `rules` are the group's own keyword lists.
 * A single accusation word scores 40: below the delete line at every sensitivity.
 */
export function classify(text, rules = {}) {
  const n = normalize(text), low = n.plain, joined = " " + n.words.join(" ") + " ";
  const reasons = [];
  const allow = (rules.allow ?? []).map((w) => normalize(w).words.join(" ")).filter(Boolean);
  const block = (rules.block ?? []).map((w) => normalize(w).words.join(" ")).filter(Boolean);
  const words = n.words.filter((w) => !allow.includes(w));
  const accused = words.filter((w) => ACCUSE.some((re) => re.test(w)) && !/^(rugby|rugs?$|scampi|relaunched? (my|our))/.test(w)) .length
    + ACCUSE_PHRASES.filter((re) => re.test(low) || re.test(joined)).length
    + block.filter((b) => joined.includes(" " + b + " ")).length;
  let score = 0;
  if (accused) { score += 40; reasons.push("accusation"); }
  if (accused > 1) { score += 8; reasons.push("repeated accusation"); }
  const targeted = TARGET.test(low) || TARGET.test(joined);
  if (accused && targeted && (ASSERT.test(low) || ASSERT.test(joined))) { score += 22; reasons.push("asserted at the project"); }
  else if (accused && targeted) { score += 10; reasons.push("aimed at the project"); }
  if (accused && n.evasion) { score += Math.min(30, 18 + 6 * n.evasion); reasons.push("disguised words"); }
  if (accused && PRESSURE.test(low)) { score += 15; reasons.push("pushes others to sell or leave"); }
  // An insult aimed at people is harassment. The same word about the product is criticism, if rude.
  if (INSULT.test(low) || INSULT.test(joined)) { score += 30; reasons.push("insult"); if (AT_PEOPLE.test(low)) { score += 35; reasons.push("aimed at people"); } }
  if (THREAT.test(low) || THREAT.test(joined)) { score += 92; reasons.push("threat"); }
  const spam = (low.match(SPAM) ?? []).length;
  if (spam) { score += 50 + 15 * (spam - 1); reasons.push("promotion or spam link"); }
  const letters = String(text ?? "").replace(/[^A-Za-z]/g, "");
  if (accused && letters.length >= 8 && letters.replace(/[^A-Z]/g, "").length / letters.length > 0.7) { score += 8; reasons.push("shouting"); }
  if (accused && (String(text).match(/!/g) ?? []).length >= 3) { score += 5; reasons.push("exclamation"); }
  // Good faith: a question, a warning about scams, a security report, or talk about one's own work.
  if (accused || score) {
    const asks = QUESTION.test(low.trim());
    if (asks && !PRESSURE.test(low) && !n.evasion) { score -= 35; reasons.push("asked as a question"); }
    if (AVOID.test(low)) { score -= 30; reasons.push("warns about scams"); }
    if (SECURITY.test(low) && !n.evasion) { score -= 30; reasons.push("security report"); }
    if (OWN.test(low)) { score -= 25; reasons.push("about their own work"); }
  }
  return { score: Math.max(0, Math.min(100, score)), reasons, accused: accused > 0, evasion: n.evasion, words: n.words };
}

/** Word shingles, for telling the same message apart from a merely similar one. */
export function similar(a, b) {
  const sh = (w) => { const s = new Set(); for (let i = 0; i < w.length; i++) s.add(w.slice(i, i + 3).join(" ")); return s; };
  const A = sh(a), B = sh(b);
  if (!A.size || !B.size) return a.join(" ") === b.join(" ") ? 1 : 0;
  let x = 0; for (const s of A) if (B.has(s)) x++;
  return x / (A.size + B.size - x);
}

// ------------------------------------------------------------------ store

const WARN_DAYS = 14, LOG_KEEP = 200;
/** Per-group settings, warnings and the moderation log, in one file in the state directory. */
export function makeModStore(dir, file = "moderation.json", now = () => Date.now()) {
  const path = dir ? join(dir, file) : null;
  let data = {};
  if (path) try { data = JSON.parse(readFileSync(path, "utf8")); } catch {}
  let timer = null;
  const save = () => {
    if (!path || timer) return;
    timer = setTimeout(() => { timer = null; try { mkdirSync(dir, { recursive: true }); writeFileSync(path + ".tmp", JSON.stringify(data)); renameSync(path + ".tmp", path); } catch {} }, 500);
    timer.unref?.();
  };
  const group = (id) => (data[String(id)] ??= { settings: {}, warn: {}, log: [] });
  const clean = (s) => ({
    on: !!s.on, sensitivity: SENSITIVITY[s.sensitivity] ? s.sensitivity : "medium", banAfter: [2, 3, 5].includes(s.banAfter) ? s.banAfter : 3,
    banHours: [1, 24, 168, 0].includes(s.banHours) ? s.banHours : 24, notices: s.notices !== false,
    block: [...new Set((s.block ?? []).map(String).map((x) => x.trim().toLowerCase().slice(0, 40)).filter(Boolean))].slice(0, 50),
    allow: [...new Set((s.allow ?? []).map(String).map((x) => x.trim().toLowerCase().slice(0, 40)).filter(Boolean))].slice(0, 50),
    exempt: [...new Set((s.exempt ?? []).map(String).filter((x) => /^-?\d{1,20}$/.test(x)))].slice(0, 100),
  });
  return {
    settings: (id) => ({ ...DEFAULTS, ...clean({ ...DEFAULTS, ...group(id).settings }) }),
    set: (id, s) => { group(id).settings = clean({ ...DEFAULTS, ...group(id).settings, ...s }); save(); return group(id).settings; },
    warnings: (id, uid) => { const w = group(id).warn[String(uid)]; return w && now() - w.at < WARN_DAYS * 86_400_000 ? w.n : 0; },
    warn: (id, uid) => { const g = group(id), k = String(uid), n = (g.warn[k] && now() - g.warn[k].at < WARN_DAYS * 86_400_000 ? g.warn[k].n : 0) + 1; g.warn[k] = { n, at: now() }; save(); return n; },
    clear: (id, uid) => { delete group(id).warn[String(uid)]; save(); },
    log: (id, entry) => { const g = group(id); g.log.push({ at: new Date(now()).toISOString(), ...entry }); if (g.log.length > LOG_KEEP) g.log.splice(0, g.log.length - LOG_KEEP); save(); },
    recent: (id, n = 10, uid) => group(id).log.filter((e) => !uid || e.user === String(uid)).slice(-n).reverse(),
    flush: () => { if (timer) { clearTimeout(timer); timer = null; } if (path) try { mkdirSync(dir, { recursive: true }); writeFileSync(path, JSON.stringify(data)); } catch {} },
  };
}

/** "24h", "7d", "1h", "forever" or "0" into hours; null when it is not a duration. */
export function hoursOf(s) {
  const t = String(s ?? "").trim().toLowerCase();
  if (/^(forever|permanent|perm|0)$/.test(t)) return 0;
  const m = /^(\d{1,4})\s*(h|hours?|d|days?)$/.exec(t);
  if (!m) return null;
  const h = Number(m[1]) * (m[2].startsWith("d") ? 24 : 1);
  return h > 0 && h <= 24 * 365 ? h : null;
}
