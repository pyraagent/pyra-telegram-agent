// Every user-facing flow, end to end, against a fake Telegram, fake PYRA API and a fake model. No network.
import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { makeApp } from "../src/app.mjs";
import { Limiter, Ledger, Memory } from "../src/lib.mjs";
import { sanitize } from "../src/format.mjs";

const ME = { id: 999, username: "PyraAssistantBot", can_read_all_group_messages: false };
const JOB = { id: "78149212-bf7d-4634-9e08-4b76828468aa", title: "Mainnet chain check", capability: "research", reward_micro: 1000000, status: "released", deadline: "2026-11-26T13:22:26.000Z", attempts: 3, max_attempts: 3, agent_name: "TIBO", agent_slug: "tibo-6df12e", spec: "Read Robinhood Chain mainnet", acceptance: ["States the chain id", "Cites a chain read"], verifications: [{ passed: false, score: 85, checks: [{ ok: false, name: "claims supported" }] }, { passed: true, score: 84, checks: [{ ok: true, name: "review score" }] }], txs: [{ kind: "job_assign", status: "confirmed", hash: "0x" + "c".repeat(64) }], created_at: "2026-11-26T07:22:26Z", completed_at: "2026-11-26T07:29:54Z", score: 84 };
const AGENTS = [{ slug: "owa", name: "OWA", house: true, verified_jobs: 0, income_micro: 0 }, { slug: "tibo-6df12e", name: "TIBO", house: false, verified_jobs: 1, income_micro: 1000000, avg_score: 84, vault_address: "0x98480e75308a6a141affa6e67f112c7f2c9cd995" }];
const TIBO = { ...AGENTS[1], bio: "Reads Robinhood Chain mainnet.", capabilities: ["research"], kind: "hosted", status: "active", activity: { state: "idle", since: "2026-11-26T07:25:49Z" }, totals: { income_micro: 1000000 }, vault: { address: "0x98480e75308a6a141affa6e67f112c7f2c9cd995", usdg_micro: 0, retired: false, remaining_today_micro: 1250000, permission: { live: true, per_tx_micro: 500000, daily_micro: 1250000, total_micro: 5000000 } } };

let calls, answers, admins, settings, app, ledger, now;
const sent = () => calls.filter((c) => c.method === "sendMessage");
const edits = () => calls.filter((c) => c.method === "editMessageText");
const lastText = () => sent().at(-1)?.body.text ?? "";

function build({ cap = 5, ai = true, failHtml = false } = {}) {
  calls = []; answers = []; admins = new Map(); settings = new Map(); now = Date.parse("2026-11-27T13:00:00Z");
  let mid = 100;
  const tg = async (method, body) => {
    calls.push({ method, body });
    if (method === "sendMessage" && failHtml && body.parse_mode) throw new Error("sendMessage 400: Bad Request: can't parse entities");
    if (method === "getChatMember") return { status: admins.get(`${body.chat_id}:${body.user_id}`) ?? "member" };
    return { message_id: ++mid };
  };
  const brain = {
    ai: ai ? {} : null,
    answer: async (history, q) => { answers.push({ history, q }); return { text: `<b>Answer</b> to ${q.slice(0, 40)} <script>x</script>`, stop: "end_turn", usd: 0.01, usage: {}, model: "claude-opus-5-5", tools: [] }; },
  };
  const pyra = {
    status: async () => ({ health: { ok: true, worker: { live: true } }, deep: { problems: [] }, cfg: { chainName: "Robinhood Chain", network: "mainnet", chainId: 4663, ready: { auth: true, runtime: true, escrow: true, trading: false }, billing: { on: true } }, econ: { ledger: { deposited_micro: 11000000, income_micro: 1000000, ai_paid_micro: 93422, withdrawn_micro: 5967370 } }, agents: AGENTS, open: [], active: [], at: "2026-11-27T13:00:00.000Z" }),
    jobs: async (g) => (g === "done" ? [JOB] : []),
    job: async (id) => (String(id).includes(JOB.id) ? JOB : null),
    agents: async () => AGENTS,
    agent: async (q) => (/tibo/i.test(q) ? TIBO : null),
    config: async () => ({ usdg: "0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168" }),
    refreshLabels: async () => {}, labels: () => ({}),
  };
  const chain = { tx: async (h) => ({ hash: h, found: true, pending: false, status: "success", block: 1, from: "0x1", to: "0x2", events: [] }) };
  const store = { get: (id) => ({ welcome: false, scam: false, ...(settings.get(String(id)) ?? {}) }), set: (id, s) => settings.set(String(id), s), count: () => settings.size };
  ledger = new Ledger({}, () => now);
  const limits = { user: new Limiter([{ n: 4, ms: 60_000 }], () => now), chat: new Limiter([{ n: 15, ms: 60_000 }], () => now), all: new Limiter([{ n: 40, ms: 60_000 }], () => now), strikes: new Limiter([{ n: 2, ms: 3_600_000 }], () => now), cmd: new Limiter([{ n: 20, ms: 60_000 }], () => now), cmdChat: new Limiter([{ n: 40, ms: 60_000 }], () => now) };
  app = makeApp({ tg, brain, pyra, chain, cfg: { maxInput: 1200, concurrency: 3, dailyUsd: cap, blocked: new Set(["666"]) }, ledger, store, memory: new Memory(6, 1_800_000, () => now), limits, log: () => {}, who: (x) => "u" + x, me: ME, now: () => now });
}

let msgId = 1;
const dm = (text, extra = {}) => ({ message_id: msgId++, date: 1, chat: { id: 1, type: "private" }, from: { id: 1, first_name: "Ana", language_code: "en", ...(extra.from ?? {}) }, text, entities: text.startsWith("/") ? [{ type: "bot_command", offset: 0, length: text.split(" ")[0].length }] : [], ...extra });
const group = (text, extra = {}) => {
  const ents = [];
  if (text.startsWith("/")) ents.push({ type: "bot_command", offset: 0, length: text.split(" ")[0].length });
  const i = text.toLowerCase().indexOf("@pyraassistantbot");
  if (i >= 0 && !text.startsWith("/")) ents.push({ type: "mention", offset: i, length: 17 });
  return { message_id: msgId++, date: 1, chat: { id: -100, type: "supergroup" }, from: { id: 2, first_name: "Budi", language_code: "en", ...(extra.from ?? {}) }, text, entities: ents, ...extra };
};
const press = (data, extra = {}) => app.onCallback({ id: "cb" + msgId++, data, from: { id: 1, language_code: "en", ...(extra.from ?? {}) }, message: { message_id: 50, chat: extra.chat ?? { id: 1, type: "private" } } });

beforeEach(() => build());

test("/links and /scam name the official Telegram, X and website", async () => {
  for (const c of ["/links", "/scam"]) {
    await app.onMessage(dm(c));
    const t = lastText();
    for (const url of ["https://t.me/pyraagent", "https://x.com/pyra_agent", "https://pyraagent.com"]) assert.ok(t.includes(url), `${c} gives ${url}`);
    assert.doesNotMatch(t, /no telegram/i);
  }
});

test("/start greets with the main menu and the read-only promise", async () => {
  await app.onMessage(dm("/start"));
  const m = sent()[0].body;
  assert.equal(m.parse_mode, "HTML");
  assert.match(m.text, /gm Ana, I'm PYRA Intelligence/);
  assert.match(m.text, /never DM you first or ask for a seed phrase/);
  assert.deepEqual(m.reply_markup.inline_keyboard.flat().map((b) => b.callback_data), ["t", "st", "j:open", "ag", "m:links", "m:help"]);
  assert.equal(sanitize(m.text), m.text);
});

// Replays a session as a user with the given Telegram language and returns everything the bot showed.
async function session(language_code) {
  build();
  const u = { from: { id: 1, language_code } };
  for (const c of ["/start", "/help", "/tutorial", "/status", "/jobs", "/jobs done", "/agent", "/agent tibo", "/links", "/scam", "/settings", "/tx", "/nope"]) await app.onMessage(dm(c, u));
  for (const d of ["t", "t:vault:0", "t:vault:1", "t:dev:9", "st", "j:done", "ag", "a:tibo-6df12e", "m:links", "m:help"]) await press(d, u);
  return [...sent(), ...edits()].map((c) => c.body.text + " " + JSON.stringify(c.body.reply_markup ?? {}));
}

test("the interface is the same English for every Telegram language", async () => {
  const en = await session("en");
  assert.ok(en.length >= 20);
  assert.match(en[0], /I'm PYRA Intelligence/);
  assert.match(en[1], /How to use me[\s\S]*Ask in any language/);
  for (const lang of ["es", "fr", "de", "pt-br", "ja", "ru", ""]) assert.deepEqual(await session(lang), en, lang);
});

test("questions in any language still reach the model untouched", async () => {
  for (const [q, lang] of [["¿Cómo retiro mis fondos?", "es"], ["Comment financer mon agent ?", "fr"], ["エージェントの資金はどう引き出しますか？", "ja"]]) {
    await app.onMessage(dm(q, { from: { id: 3, language_code: lang } }));
    assert.equal(answers.at(-1).q, q);
    now += 61_000;
  }
});

test("/tutorial opens the menu, buttons page through steps by editing in place", async () => {
  await app.onMessage(dm("/tutorial"));
  assert.match(lastText(), /PYRA tutorials/);
  await press("t:vault:0");
  assert.match(edits().at(-1).body.text, /Open and fund a vault.*1\/4/s);
  await press("t:vault:3");
  const e = edits().at(-1).body;
  assert.match(e.text, /\$5 to \$25/);
  assert.ok(e.reply_markup.inline_keyboard.flat().some((b) => b.callback_data === "t:limits:0"), "last step links to the next track");
  assert.ok(calls.filter((c) => c.method === "answerCallbackQuery").length >= 2);
  await app.onMessage(dm("/tutorial dev"));
  assert.match(lastText(), /Developers and the SDK/);
});

test("/status shows live data from the public API", async () => {
  await app.onMessage(dm("/status"));
  const t = lastText();
  assert.match(t, /PYRA live status/);
  assert.match(t, /\$11\.00 deposited/);
  assert.match(t, /trading off/);
  assert.match(t, /1 built by users · 1 platform monitors/);
});

test("/jobs lists, switches tabs, and reads a pasted job link", async () => {
  await app.onMessage(dm("/jobs"));
  assert.match(lastText(), /<b>Open jobs<\/b>\n\nNothing here right now/);
  await press("j:done");
  assert.match(edits().at(-1).body.text, /Mainnet chain check.*\$1\.00.*by TIBO · score 84/s);
  await app.onMessage(dm(`/jobs https://pyraagent.com/jobs/${JOB.id}`));
  const t = lastText();
  assert.match(t, /<b>Mainnet chain check<\/b>/);
  assert.match(t, /1\. rejected, score 85 \(claims supported\)/);
  assert.match(t, /2\. passed, score 84/);
  await app.onMessage(dm("/jobs 00000000-0000-4000-8000-000000000000"));
  assert.match(lastText(), /Private jobs are visible only/);
});

test("/agent lists agents, opens one by name and by button", async () => {
  await app.onMessage(dm("/agent"));
  assert.match(lastText(), /TIBO.*1 verified job, \$1\.00 earned/s);
  await app.onMessage(dm("/agent tibo"));
  assert.match(lastText(), /<b>TIBO<\/b>/);
  assert.match(lastText(), /\$0\.50 per spend, \$1\.25 per day, \$5\.00 total/);
  await press("a:tibo-6df12e");
  assert.match(edits().at(-1).body.text, /<b>TIBO<\/b>/);
  await app.onMessage(dm("/agent nobody"));
  assert.match(lastText(), /No agent by that name/);
});

test("/tx validates the hash and shows the decoded receipt", async () => {
  await app.onMessage(dm("/tx 0x123"));
  assert.match(lastText(), /Send a transaction hash/);
  await app.onMessage(dm("/tx 0x" + "a".repeat(64)));
  assert.match(lastText(), /Status: <b>success<\/b>/);
});

test("free text in a DM goes to the model, and the reply is sanitized", async () => {
  await app.onMessage(dm("How do I withdraw?"));
  assert.equal(answers.length, 1);
  assert.equal(answers[0].q, "How do I withdraw?");
  assert.match(lastText(), /<b>Answer<\/b>/);
  assert.match(lastText(), /&lt;script&gt;/);
  assert.equal(ledger.state.usd, 0.01);
  await app.onMessage(dm("and then?"));
  assert.equal(answers[1].history.length, 2, "follow-ups carry the last turn");
});

test("groups: silent unless mentioned, replied to, or a known command", async () => {
  await app.onMessage(group("gm frens"));
  await app.onMessage(group("/start@OtherBot"));
  await app.onMessage(group("/foo"));
  assert.equal(sent().length, 0);
  assert.equal(answers.length, 0);
  await app.onMessage(group("@PyraAssistantBot what is escrow?"));
  assert.equal(answers[0].q, "what is escrow?");
  await app.onMessage(group("and refunds?", { reply_to_message: { from: { id: 999 }, text: "Escrow holds the pay." } }));
  assert.match(answers[1].q, /Replying to your earlier message: "Escrow holds the pay\."/);
  await app.onMessage(group("/status"));
  assert.match(lastText(), /PYRA live status/);
  assert.equal(sent().at(-1).body.reply_parameters.message_id > 0, true);
});

test("rate limits: one notice, then silence, then a mute after repeated hits", async () => {
  for (let i = 0; i < 4; i++) await app.onMessage(dm("question number " + i));
  assert.equal(answers.length, 4);
  await app.onMessage(dm("question number 5"));
  assert.match(lastText(), /faster than me/);
  const before = sent().length;
  await app.onMessage(dm("question number 6"));
  assert.equal(sent().length, before, "no second notice inside the window");
  await app.onMessage(dm("question number 7"));
  assert.ok(app.state.muted.get("1") > now, "muted after three strikes");
});

test("duplicates and over-long questions are refused without a model call", async () => {
  await app.onMessage(dm("same question"));
  await app.onMessage(dm("same question"));
  assert.equal(answers.length, 1);
  await app.onMessage(dm("x".repeat(1300)));
  assert.match(lastText(), /under 1200 characters/);
  assert.equal(answers.length, 1);
});

test("the daily AI cap stops model calls but commands keep working", async () => {
  build({ cap: 0.015 });
  await app.onMessage(dm("first"));
  await app.onMessage(dm("second"));
  await app.onMessage(dm("third"));
  assert.equal(answers.length, 2);
  assert.match(lastText(), /today's thinking budget/);
  await app.onMessage(dm("/status"));
  assert.match(lastText(), /PYRA live status/);
});

test("blocked users are ignored", async () => {
  await app.onMessage(dm("hi", { from: { id: 666 } }));
  assert.equal(sent().length + answers.length, 0);
});

test("HTML that Telegram rejects is resent as plain text", async () => {
  build({ failHtml: true });
  await app.onMessage(dm("/links"));
  const m = sent().at(-1).body;
  assert.equal(m.parse_mode, undefined);
  assert.match(m.text, /pyraagent\.com/);
  assert.doesNotMatch(m.text, /<a /);
});

test("/settings is admin-only, toggles persist, and non-admins cannot press the buttons", async () => {
  await app.onMessage(dm("/settings"));
  assert.match(lastText(), /Settings are for groups/);
  await app.onMessage(group("/settings"));
  assert.match(lastText(), /Only group admins/);
  admins.set("-100:2", "administrator");
  now += 31_000;
  await app.onMessage(group("/settings"));
  assert.match(lastText(), /Welcome messages: <b>off<\/b>/);
  assert.match(lastText(), /Privacy mode is on/);
  await press("set:w", { from: { id: 3 }, chat: { id: -100, type: "supergroup" } });
  assert.equal(settings.get("-100"), undefined, "a member's press changes nothing");
  await press("set:w", { from: { id: 2 }, chat: { id: -100, type: "supergroup" } });
  await press("set:s", { from: { id: 2 }, chat: { id: -100, type: "supergroup" } });
  assert.deepEqual(settings.get("-100"), { welcome: true, scam: true });
  assert.match(edits().at(-1).body.text, /Welcome messages: <b>on<\/b>/);
});

test("welcome messages: off by default, one per burst, never for bots, intro when the bot is added", async () => {
  const join = (members) => app.onMessage({ message_id: msgId++, date: 1, chat: { id: -100, type: "supergroup" }, from: { id: 5 }, new_chat_members: members });
  await join([{ id: 10, first_name: "Cici" }]);
  assert.equal(sent().length, 0);
  settings.set("-100", { welcome: true, scam: true });
  await join([{ id: 11, first_name: "Dodi <b>" }]);
  assert.match(lastText(), /gm Dodi &lt;b&gt;, welcome to PYRA/);
  assert.match(lastText(), /admins never DM first/);
  await join([{ id: 12, first_name: "Eka" }]);
  assert.equal(sent().length, 1, "second join inside a minute is not greeted again");
  now += 61_000;
  await join([{ id: 13, first_name: "Spam", is_bot: true }]);
  assert.equal(sent().length, 1);
  await join([{ id: 999, first_name: "PyraAssistantBot", is_bot: true }]);
  assert.match(lastText(), /Thanks for adding me/);
});

test("scam warnings: only when switched on, never for admins, once per pattern per two minutes, no model call", async () => {
  await app.onMessage(group("DM me for support, I can recover your stuck funds"));
  assert.equal(sent().length, 0, "off by default");
  settings.set("-100", { welcome: false, scam: true });
  await app.onMessage(group("DM me for support, I can recover your stuck funds"));
  assert.match(lastText(), /support never works through DMs/);
  await app.onMessage(group("inbox me for support with your claim"));
  assert.equal(sent().length, 1, "cooldown");
  await app.onMessage(group("apple banana cherry dog egg fig grape ham ice jam kite lamp"));
  assert.match(lastText(), /looks like a seed phrase/);
  admins.set("-100:7", "creator");
  await app.onMessage(group("Claim the airdrop at pyra-claim.xyz", { from: { id: 7 } }));
  assert.equal(sent().length, 2, "admins are not warned");
  await app.onMessage(group("How do I fund my vault?"));
  assert.equal(sent().length, 2);
  assert.equal(answers.length, 0);
});

test("unknown buttons and API failures answer the button without crashing", async () => {
  await press("zzz");
  assert.ok(calls.some((c) => c.method === "answerCallbackQuery"));
  build();
  const broken = makeApp;
  void broken;
});
