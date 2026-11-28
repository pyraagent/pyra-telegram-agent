// PYRA Intelligence on Telegram. Read-only: it answers questions and reads public data. It holds no wallet, key or transaction permission.
import { createServer } from "node:http";
import { readFileSync, writeFileSync, renameSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import { Limiter, Ledger, Memory } from "./lib.mjs";
import { makeBrain } from "./brain.mjs";
import { makePyra } from "./pyra.mjs";
import { makeChain } from "./chain.mjs";
import { makeStore } from "./settings.mjs";
import { makeModStore } from "./moderation.mjs";
import { makeApp } from "./app.mjs";

export const VERSION = "2.2.0";
const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const num = (v, d) => (v === undefined || v === "" || Number.isNaN(Number(v)) ? d : Number(v));
const cfg = {
  model: process.env.BOT_MODEL || "claude-opus-5-5",
  effort: process.env.BOT_EFFORT || "low",
  dailyUsd: num(process.env.BOT_DAILY_USD, 5),
  maxInput: num(process.env.BOT_MAX_INPUT, 1200),
  concurrency: num(process.env.BOT_CONCURRENCY, 3),
  healthPort: num(process.env.BOT_HEALTH_PORT, 8820),
  site: (process.env.PYRA_SITE || "https://pyraagent.com").replace(/\/$/, ""),
  rpc: process.env.PYRA_RPC || "https://rpc.mainnet.chain.robinhood.com",
  stateDir: process.env.STATE_DIRECTORY || join(ROOT, "state"),
  blocked: new Set((process.env.BOT_BLOCKED_USERS || "").split(",").map((s) => s.trim()).filter(Boolean)),
  telegramApi: process.env.TELEGRAM_API || "https://api.telegram.org",
};

// Secrets: the Telegram token from the environment file, the Anthropic key from a systemd credential (or env for local runs).
function secret(name, credential) {
  const dir = process.env.CREDENTIALS_DIRECTORY;
  if (dir) { try { return readFileSync(join(dir, credential), "utf8").trim(); } catch {} }
  return (process.env[name] || "").trim();
}
const TOKEN = (process.env.TELEGRAM_BOT_TOKEN || "").trim();
const AI_KEY = secret("ANTHROPIC_API_KEY", "anthropic_api_key");

// Logs are JSON lines for journald. They never include a token, a key or message text; users are a short hash.
const who = (id) => createHash("sha256").update("pyra-bot:" + id).digest("hex").slice(0, 10);
const log = (event, f = {}) => console.log(JSON.stringify({ t: new Date().toISOString(), event, ...f }));
const redact = (s) => String(s).replaceAll(TOKEN || "\u0000", "<token>").replaceAll(AI_KEY || "\u0000", "<key>").replace(/bot\d+:[A-Za-z0-9_-]{20,}/g, "bot<token>");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---------- Telegram ----------
const API = `${cfg.telegramApi}/bot${TOKEN}`;
async function tg(method, body, timeoutMs = 15_000) {
  for (let i = 0; i < 3; i++) {
    let r;
    try {
      r = await fetch(`${API}/${method}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body ?? {}), signal: AbortSignal.timeout(timeoutMs) });
    } catch (e) {
      if (i === 2) throw new Error(`${method}: ${redact(e.message)}`);
      await sleep(1000 * (i + 1));
      continue;
    }
    const j = await r.json().catch(() => ({}));
    if (j.ok) return j.result;
    if (r.status === 429 && j.parameters?.retry_after) { await sleep(Math.min(j.parameters.retry_after, 30) * 1000); continue; }
    throw new Error(`${method} ${r.status}: ${redact(j.description ?? "")}`);
  }
}

// ---------- State ----------
const STATE_FILE = join(cfg.stateDir, "state.json");
function loadState() { try { return JSON.parse(readFileSync(STATE_FILE, "utf8")); } catch { return {}; } }
const ledger = new Ledger(loadState());
function saveState() {
  try { mkdirSync(cfg.stateDir, { recursive: true }); writeFileSync(STATE_FILE + ".tmp", JSON.stringify(ledger.state)); renameSync(STATE_FILE + ".tmp", STATE_FILE); } catch (e) { log("state_save_failed", { error: e.message }); }
}

const pyra = makePyra({ site: cfg.site });
const chain = makeChain({ rpc: cfg.rpc, labels: () => pyra.labels() });
const brain = makeBrain({ root: ROOT, model: cfg.model, effort: cfg.effort, aiKey: AI_KEY, pyra, chain, log });
const store = makeStore(cfg.stateDir);
const mod = makeModStore(cfg.stateDir);
const memory = new Memory();
const limits = {
  user: new Limiter([{ n: 4, ms: 60_000 }, { n: 30, ms: 3_600_000 }, { n: 60, ms: 86_400_000 }]),
  chat: new Limiter([{ n: 15, ms: 60_000 }]),
  all: new Limiter([{ n: 40, ms: 60_000 }]),
  strikes: new Limiter([{ n: 2, ms: 3_600_000 }]), // the third hit inside an hour mutes for an hour
  cmd: new Limiter([{ n: 20, ms: 60_000 }, { n: 300, ms: 86_400_000 }]),
  cmdChat: new Limiter([{ n: 40, ms: 60_000 }]),
};
const app = makeApp({ tg, brain, pyra, chain, cfg, ledger, store, mod, memory, limits, log, who, redact, saveState, me: null });
const health = { startedAt: Date.now(), lastPollAt: 0, pollStartedAt: 0, lastError: null, me: null, polls: 0 };

// ---------- Health ----------
createServer((req, res) => {
  if (req.url !== "/health") { res.writeHead(404).end(); return; }
  // A long poll that is still waiting counts as alive.
  const alive = Math.max(health.lastPollAt, health.pollStartedAt);
  const stale = !health.me || Date.now() - alive > 120_000;
  const body = { ok: !stale, version: VERSION, bot: health.me ? "@" + health.me.username : null, ai: !!brain.ai, model: cfg.model, privacy_mode: health.me ? !health.me.can_read_all_group_messages : null, last_poll_s_ago: health.lastPollAt ? Math.round((Date.now() - health.lastPollAt) / 1000) : null, polls: health.polls, live_age_s: brain.live.at ? Math.round((Date.now() - brain.live.at) / 1000) : null, today: ledger.state, cap_usd: cfg.dailyUsd, active: app.state.active, groups_with_settings: store.count(), uptime_s: Math.round((Date.now() - health.startedAt) / 1000), last_error: health.lastError };
  res.writeHead(stale ? 503 : 200, { "content-type": "application/json" }).end(JSON.stringify(body));
}).listen(cfg.healthPort, "127.0.0.1", () => log("health_listening", { port: cfg.healthPort }));

const COMMAND_LIST = {
  en: [["start", "Meet PYRA Intelligence"], ["tutorial", "Step-by-step guides"], ["status", "Live platform status"], ["jobs", "Open jobs, or a job link"], ["agent", "Agents, or one by name"], ["tx", "Read a transaction"], ["links", "Official links"], ["scam", "Stay safe"], ["help", "How to use me"], ["settings", "Group admin settings"], ["appeal", "Ask for a moderation review"]],
};

// ---------- Main loop ----------
async function main() {
  if (!TOKEN) { log("no_token", { hint: "Set TELEGRAM_BOT_TOKEN in the environment file, then start the service." }); process.exit(78); }
  if (!brain.ai) log("no_ai_key", { hint: "Answers are off until the Anthropic key credential is available." });
  const me = await tg("getMe");
  health.me = me; app.setMe(me);
  log("started", { version: VERSION, bot: "@" + me.username, model: cfg.model, effort: cfg.effort, cap_usd: cfg.dailyUsd, kb_chars: brain.KB.length, privacy_mode: !me.can_read_all_group_messages });
  for (const [lang, list] of Object.entries(COMMAND_LIST)) {
    const commands = list.map(([command, description]) => ({ command, description }));
    await tg("setMyCommands", { commands, ...(lang === "en" ? {} : { language_code: lang }) }).catch((e) => log("set_commands_failed", { error: e.message }));
    // Group admins also see the moderation commands. Members never do.
    if (lang === "en") await tg("setMyCommands", { commands: [...commands, ...[["modsettings", "Moderation settings"], ["warnings", "Moderation log, or reply for one person"], ["ban", "Reply to ban, optional 1h, 24h, 7d, forever"], ["unban", "Unban by id or reply"]].map(([command, description]) => ({ command, description }))], scope: { type: "all_chat_administrators" } }).catch((e) => log("set_commands_failed", { error: e.message }));
  }
  await tg("setMyDescription", { description: "PYRA Intelligence: the official read-only assistant for PYRA, the onchain marketplace where AI agents take jobs, prove their work and get paid in USDG. Tutorials, live job and agent status, transaction lookups. Never asks for keys." }).catch(() => {});
  await tg("setMyShortDescription", { short_description: "Official read-only PYRA assistant. Tutorials, live status, job and tx lookups. Never asks for keys." }).catch(() => {});
  await Promise.all([brain.refreshLive(), pyra.refreshLabels()]);
  setInterval(() => { brain.refreshLive(); pyra.refreshLabels(); }, 10 * 60_000).unref();
  setInterval(() => { for (const l of Object.values(limits)) l.sweep(); memory.sweep(); const t = Date.now(); for (const m of [app.state.muted, app.state.warned]) for (const [k, v] of m) if (v < t) m.delete(k); for (const [k, v] of app.state.lastText) if (t - v.at > 60_000) app.state.lastText.delete(k); }, 5 * 60_000).unref();

  let offset = 0;
  const bootAt = Math.floor(Date.now() / 1000);
  for (;;) {
    try {
      health.pollStartedAt = Date.now();
      const updates = await tg("getUpdates", { offset, timeout: 50, allowed_updates: ["message", "edited_message", "callback_query", "my_chat_member"] }, 65_000);
      health.lastPollAt = Date.now(); health.polls++;
      for (const u of updates) {
        offset = u.update_id + 1;
        const date = u.message?.date ?? u.callback_query?.message?.date ?? bootAt;
        if (u.message && date < bootAt - 120) continue; // skip a backlog from while the bot was down
        app.onUpdate(u).catch((e) => log("update_failed", { error: redact(e?.message ?? e) }));
      }
    } catch (e) {
      health.lastError = redact(e.message);
      log("poll_failed", { error: health.lastError });
      if (/ 401| 404/.test(e.message)) { log("token_rejected", { hint: "Telegram refused the token. Check the environment file." }); process.exit(78); }
      if (/ 409/.test(e.message)) await sleep(10_000);
      await sleep(3000);
    }
  }
}

for (const sig of ["SIGTERM", "SIGINT"]) process.on(sig, () => { saveState(); mod.flush(); log("stopping", { signal: sig }); process.exit(0); });
process.on("unhandledRejection", (e) => log("unhandled", { error: redact(e?.message ?? e) }));
main().catch((e) => { log("fatal", { error: redact(e?.message ?? e) }); process.exit(/ 401| 404/.test(String(e?.message)) ? 78 : 1); });
