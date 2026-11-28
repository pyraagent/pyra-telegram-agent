// Pure logic, no network: who to answer, limits, spend, text handling. Tested in test/lib.test.mjs.

/** Decide whether a Telegram message is for the bot, and return the question without the mention. */
export function addressed(msg, me, known = new Set()) {
  if (!msg || typeof msg.text !== "string" || !msg.from || msg.from.is_bot || msg.via_bot) return null;
  const type = msg.chat?.type;
  const text = msg.text;
  const handle = "@" + me.username.toLowerCase();
  const ents = msg.entities ?? [];
  const at = (e) => text.slice(e.offset, e.offset + e.length);
  let strip = text;
  for (const e of ents) if (e.type === "mention" && at(e).toLowerCase() === handle) strip = strip.replace(at(e), " ");
  strip = strip.replace(/\s+/g, " ").trim();

  const cmd = ents.find((e) => e.type === "bot_command" && e.offset === 0);
  if (cmd) {
    const [name, target] = at(cmd).slice(1).split("@");
    if (type !== "private" && target && target.toLowerCase() !== me.username.toLowerCase()) return null;
    // A bare /command in a group counts only if it is one of ours. Anything else stays with whichever bot it was meant for.
    if (type !== "private" && !target && !known.has(name.toLowerCase()) && !(msg.reply_to_message?.from?.id === me.id)) return null;
    return { command: name.toLowerCase(), text: text.slice(cmd.length).replace(new RegExp(handle, "ig"), " ").replace(/\s+/g, " ").trim() };
  }
  if (type === "private") return { text: strip };
  if (type !== "group" && type !== "supergroup") return null;
  const mentioned = ents.some((e) => (e.type === "mention" && at(e).toLowerCase() === handle) || (e.type === "text_mention" && e.user?.id === me.id));
  const replied = msg.reply_to_message?.from?.id === me.id;
  if (!mentioned && !replied) return null;
  return { text: strip, quoted: replied ? msg.reply_to_message.text ?? "" : undefined };
}

/** Sliding-window counters. hit() returns false when any window is full. */
export class Limiter {
  constructor(rules, now = () => Date.now()) { this.rules = rules; this.now = now; this.hits = new Map(); }
  check(key) {
    const t = this.now();
    const list = (this.hits.get(key) ?? []).filter((x) => t - x < this.max());
    this.hits.set(key, list);
    for (const r of this.rules) if (list.filter((x) => t - x < r.ms).length >= r.n) return { ok: false, retryMs: r.ms - (t - list.filter((x) => t - x < r.ms)[0]) };
    return { ok: true };
  }
  hit(key) { const c = this.check(key); if (c.ok) this.hits.get(key).push(this.now()); return c; }
  max() { return Math.max(...this.rules.map((r) => r.ms)); }
  sweep() { const t = this.now(); for (const [k, v] of this.hits) if (!v.some((x) => t - x < this.max())) this.hits.delete(k); }
}

// USD per million tokens: input, output, cache read, cache write (1 hour). Same rates PYRA's backend uses.
const PRICES = {
  "claude-opus-5-5": [4, 20, 0.2, 8],
  "claude-sonnet-5-5": [2, 10, 0.1, 4],
  "claude-haiku-5-5": [0.5, 2.5, 0.05, 1],
};
const DEAREST = [10, 50, 1, 20];
export function costUsd(model, u) {
  const p = PRICES[model] ?? DEAREST;
  return ((u.input_tokens ?? 0) * p[0] + (u.output_tokens ?? 0) * p[1] + (u.cache_read_input_tokens ?? 0) * p[2] + (u.cache_creation_input_tokens ?? 0) * p[3]) / 1e6;
}

export const utcDay = (t = Date.now()) => new Date(t).toISOString().slice(0, 10);

/** Daily spend and counters, kept across restarts so a restart never resets the cap. */
export class Ledger {
  constructor(state = {}, now = () => Date.now()) { this.now = now; this.s = state.day === utcDay(now()) ? state : { day: utcDay(now()), usd: 0, replies: 0, refused: 0 }; }
  roll() { if (this.s.day !== utcDay(this.now())) this.s = { day: utcDay(this.now()), usd: 0, replies: 0, refused: 0 }; }
  canSpend(capUsd) { this.roll(); return this.s.usd < capUsd; }
  add(usd) { this.roll(); this.s.usd += usd; this.s.replies += 1; }
  refuse() { this.roll(); this.s.refused += 1; }
  get state() { this.roll(); return { ...this.s }; }
}

/** Remove control characters and cap length. Returns null when the text is too long to accept. */
export function clean(text, max) {
  const t = String(text ?? "").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f​-‏‪-‮⁦-⁩]/g, "").trim();
  return t.length > max ? null : t;
}

/** Telegram allows 4096 characters per message. Split on paragraph, then line, then hard. */
export function chunks(text, size = 3900) {
  const out = [];
  let rest = text.trim();
  while (rest.length > size) {
    let cut = rest.lastIndexOf("\n\n", size);
    if (cut < size / 2) cut = rest.lastIndexOf("\n", size);
    if (cut < size / 2) cut = rest.lastIndexOf(" ", size);
    if (cut < size / 2) cut = size;
    out.push(rest.slice(0, cut).trim());
    rest = rest.slice(cut).trim();
  }
  if (rest) out.push(rest);
  return out;
}

/** Short per-chat memory so follow-up questions make sense. */
export class Memory {
  constructor(turns = 6, ttlMs = 30 * 60_000, now = () => Date.now()) { this.turns = turns; this.ttl = ttlMs; this.now = now; this.m = new Map(); }
  get(key) { const e = this.m.get(key); if (!e || this.now() - e.at > this.ttl) { this.m.delete(key); return []; } return e.msgs; }
  add(key, user, assistant) {
    const msgs = [...this.get(key), { role: "user", content: user }, { role: "assistant", content: assistant }].slice(-this.turns * 2);
    this.m.set(key, { at: this.now(), msgs });
  }
  sweep() { for (const [k, e] of this.m) if (this.now() - e.at > this.ttl) this.m.delete(k); }
}

/** Scam patterns seen in crypto groups. Local regex only: no AI, nothing stored. Returns a reason or null. */
export function scamReason(text, site = "pyraagent.com") {
  const t = String(text ?? "");
  const low = t.toLowerCase();
  const words = low.trim().split(/\s+/);
  if ((words.length === 12 || words.length === 24) && words.every((w) => /^[a-z]{3,8}$/.test(w))) return "seed";
  if (/\b(seed|recovery|secret)\s*(phrase|words)\b|\bprivate\s*key\b/.test(low) && /\b(send|share|enter|provide|submit|type|paste|give|dm|verify|kirim|bagikan|masukkan)\b/.test(low)) return "keys";
  if (/\b(validate|validation|sync|rectify|restore|recover|unlock)\b.{0,30}\bwallets?\b|\bwallets?\b.{0,20}\b(validation|sync|rectif\w*)/.test(low)) return "wallet";
  if (/\b(dm|pm|inbox|message)\s+(me|us|admin|support)\b|\bcontact\s+(admin|support)\s+(in|via|on)\s+(dm|pm|telegram)\b/.test(low) && /\b(support|help|issue|problem|airdrop|claim|refund|recover|stuck|bonus|reward)\b/.test(low)) return "dm";
  const hosts = [...t.matchAll(/(?:https?:\/\/)?((?:[a-z0-9-]+\.)+[a-z]{2,})(?:\/\S*)?/gi)].map((m) => m[1].toLowerCase());
  const official = (h) => h === site || h.endsWith("." + site) || ["x.com", "twitter.com", "github.com", "robinhoodchain.blockscout.com", "t.me"].includes(h);
  if (hosts.some((h) => !official(h)) && /\b(airdrop|claim|presale|giveaway|bonus|free\s+(tokens?|usdg|pyra)|connect\s+(your\s+)?wallet|reward|whitelist|mint)\b/.test(low)) return "link";
  if (/t\.me\/[a-z0-9_]*(support|help|admin|claim|airdrop)/i.test(t)) return "fake_support";
  return null;
}
