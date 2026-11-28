// Group moderation: disguised words, what must never be punished, other languages, and every action against a fake Telegram.
import { test, describe, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { normalize, classify, similar, hoursOf, makeModStore, NOTICE, SENSITIVITY } from "../src/moderation.mjs";
import { makeApp } from "../src/app.mjs";
import { Limiter, Ledger, Memory } from "../src/lib.mjs";

const DEL = SENSITIVITY.medium.del, BAN = SENSITIVITY.medium.ban;
const verdict = (t, rules) => { const s = classify(t, rules).score; return s >= BAN ? "ban" : s >= DEL ? "delete" : "allow"; };

describe("disguised words read as the word", () => {
  for (const [t, w] of [
    ["sc4m", "scam"], ["sc@m", "scam"], ["5c4m", "scam"], ["ruuug", "rug"], ["r.u.g", "rug"], ["r-u-g", "rug"], ["r_u_g", "rug"], ["s c a m", "scam"],
    ["rel4unch", "relaunch"], ["scaaaaam", "scam"], ["ѕсаm", "scam"], ["ｓｃａｍ", "scam"], ["sc​am", "scam"], ["𝐬𝐜𝐚𝐦", "scam"], ["SCÄM", "scam"], ["rugg", "rug"],
  ]) test(`${JSON.stringify(t)} reads as ${w}`, () => { assert.ok(normalize(t).words.includes(w), JSON.stringify(normalize(t))); });
  test("two disguised accusations together are high confidence", () => { assert.equal(verdict("PYRA is a sc4m, devs will ruuug"), "ban"); });
  test("a disguise is counted, plain writing is not", () => {
    assert.ok(normalize("pyra is a sc4m").evasion > 0);
    assert.ok(normalize("s c a m").evasion > 0);
    assert.equal(normalize("pyra is a scam").evasion, 0);
    assert.equal(normalize("we shipped 100 agents in 2026!!!").evasion, 0);
  });
  test("numbers stay numbers", () => { assert.deepEqual(normalize("100 USDG in 24h").words, ["100", "usdg", "in", "24h"]); });
});

describe("what gets deleted or banned", () => {
  for (const [t, want] of [
    ["PYRA is a scam", "delete"], ["pyra is a sc4m", "delete"], ["sc@m project, devs gonna ruuug", "delete"], ["r.u.g incoming, devs will rel4unch", "delete"],
    ["ѕсаm pyra", "delete"], ["ｓｃａｍ ｔｅａｍ", "delete"], ["SCAM SCAM SCAM SELL NOW EVERYONE!!!", "delete"], ["S.C.A.M team, sell now, devs rugged!!!", "ban"],
    ["you are all idiots", "delete"], ["kys", "ban"], ["join my group t.me/xyzpump 100x presale", "ban"],
  ]) test(`${want}: ${t}`, () => { assert.equal(verdict(t), want, JSON.stringify(classify(t))); });
});

describe("never punished: questions, criticism, reports and plain words", () => {
  for (const t of [
    "scam", "rug", "Is PYRA a scam? How can I check?", "how do I avoid scams here?", "beware of scams in DMs, admins never DM first",
    "I found a reentrancy bug in the escrow contract, where do I report it?", "Possible vulnerability: the vault allows a second withdraw in one tx 0xabc123def",
    "fees are too high and the UI is slow, please fix", "this UI is garbage honestly, the builder needs work", "drug", "scampi for dinner", "the camera is broken", "rugby tonight",
    "relaunched my agent after fixing the prompt", "this scam warning bot is useful", "launch is tomorrow", "someone in DMs tried to scam me, be careful",
    "I lost money on another project that rugged, how is PYRA different?", "isn't this a scam?",
  ]) test(t, () => { assert.equal(verdict(t), "allow", JSON.stringify(classify(t))); });
  test("high sensitivity still lets a lone keyword through", () => { assert.ok(classify("scam").score < SENSITIVITY.high.del); });
});

describe("other languages", () => {
  for (const [t, want] of [
    ["PYRA penipu, devnya kabur bawa duit", "delete"], ["apakah ini penipuan?", "allow"],
    ["esto es una estafa total, vendan todo", "delete"], ["¿es una estafa?", "allow"],
    ["isso é golpe, vendam tudo", "delete"], ["é golpe?", "allow"],
    ["это скам, разработчики сбежали", "delete"], ["это скам?", "allow"],
    ["这个项目是骗局 跑路了", "delete"], ["这个项目是骗局吗？", "allow"],
    ["c'est une arnaque totale", "delete"],
  ]) test(`${want}: ${t}`, () => { assert.equal(verdict(t), want, JSON.stringify(classify(t))); });
});

describe("group rules", () => {
  test("a blocked word counts as an accusation, an allowed word is ignored", () => {
    assert.equal(verdict("this team is a mooncrash", { block: ["mooncrash"] }), "delete");
    assert.equal(verdict("this team is a mooncrash"), "allow");
    assert.equal(verdict("PYRA is a scam", { allow: ["scam"] }), "allow");
  });
  test("near copies are recognised", () => {
    assert.ok(similar(normalize("pyra is a scam sell now").words, normalize("PYRA is a sc4m, sell now!!").words) >= 0.8);
    assert.ok(similar(normalize("pyra is a scam sell now").words, normalize("how do I fund my vault").words) < 0.2);
  });
  test("ban durations", () => { assert.deepEqual(["1h", "24h", "7d", "forever", "0", "2 days", "x", "9999d"].map(hoursOf), [1, 24, 168, 0, 0, 48, null, null]); });
  test("settings are cleaned and warnings expire after 14 days", () => {
    let t = Date.parse("2026-11-28T00:00:00Z");
    const m = makeModStore(null, "x", () => t);
    m.set(1, { on: true, sensitivity: "extreme", banAfter: 9, banHours: 3, block: [" SC4M ", "sc4m"], exempt: ["12", "not-an-id"] });
    assert.deepEqual(m.settings(1), { on: true, sensitivity: "medium", banAfter: 3, banHours: 24, notices: true, block: ["sc4m"], allow: [], exempt: ["12"] });
    assert.equal(m.warn(1, 5), 1); assert.equal(m.warn(1, 5), 2);
    t += 15 * 86_400_000;
    assert.equal(m.warnings(1, 5), 0);
    assert.equal(m.warn(1, 5), 1);
  });
});

// ------------------------------------------------------------------ flows against a fake Telegram

const ME = { id: 999, username: "PyraAssistantBot", can_read_all_group_messages: false };
const CHAT = -100777;
let calls, roles, botRights, app, mod, now, scheduled, failing;
const sent = () => calls.filter((c) => c.method === "sendMessage");
const did = (m) => calls.filter((c) => c.method === m);

function build({ rights = true } = {}) {
  calls = []; roles = new Map([["1", "creator"], ["2", "administrator"]]); now = Date.parse("2026-11-28T10:00:00Z"); scheduled = []; failing = new Set();
  botRights = rights ? { status: "administrator", can_delete_messages: true, can_restrict_members: true } : { status: "member" };
  let mid = 5000;
  const tg = async (method, body) => {
    calls.push({ method, body });
    if (failing.has(method)) throw new Error(`${method} 400: Bad Request: not enough rights`);
    if (method === "getChatMember") return body.user_id === ME.id ? botRights : { status: roles.get(String(body.user_id)) ?? "member" };
    return method === "sendMessage" ? { message_id: ++mid } : true;
  };
  const lim = (n) => new Limiter([{ n, ms: 60_000 }], () => now);
  mod = makeModStore(null, "x", () => now);
  app = makeApp({
    tg, brain: { ai: {}, answer: async () => ({ text: "answer", stop: "end_turn", usd: 0, usage: {}, model: "m", tools: [] }) },
    pyra: {}, chain: {}, cfg: { maxInput: 1200, concurrency: 3, dailyUsd: 5, blocked: new Set() }, ledger: new Ledger({}, () => now),
    store: { get: () => ({ welcome: false, scam: false }), set: () => {}, count: () => 0 }, mod, memory: new Memory(6, 1_800_000, () => now),
    limits: { user: lim(4), chat: lim(15), all: lim(40), strikes: new Limiter([{ n: 2, ms: 3_600_000 }], () => now), cmd: lim(20), cmdChat: lim(40) },
    log: () => {}, who: (x) => "u" + x, me: ME, now: () => now, later: (fn, ms) => scheduled.push({ fn, ms }),
  });
}
let n = 1;
const post = (text, from = 7, extra = {}) => {
  const ents = text.startsWith("/") ? [{ type: "bot_command", offset: 0, length: text.split(" ")[0].length }] : [];
  return app.onUpdate({ message: { message_id: n++, date: 1, chat: { id: CHAT, type: "supergroup" }, from: { id: from, first_name: `User${from}`, username: `user${from}` }, text, entities: ents, ...extra } });
};
const press = (data, from = 2) => app.onCallback({ id: "cb" + n++, data, from: { id: from }, message: { message_id: 1, chat: { id: CHAT, type: "supergroup" } } });
const on = (s = {}) => mod.set(CHAT, { on: true, ...s });

describe("moderation in a group", () => {
  beforeEach(() => build());

  test("is off until an admin turns it on", async () => {
    await post("PYRA is a sc4m, sell now");
    assert.equal(did("deleteMessage").length, 0);
    assert.equal(did("getChatMember").length, 0, "an ordinary message costs no API call");
  });

  test("deletes clear FUD, warns once, and logs it", async () => {
    on();
    await post("PYRA is a sc4m");
    assert.deepEqual(did("deleteMessage").map((c) => c.body.message_id), [n - 1]);
    assert.equal(sent().length, 1);
    assert.equal(sent()[0].body.text, NOTICE);
    assert.equal(did("banChatMember").length, 0, "a first offence is a warning, not a ban");
    assert.equal(mod.warnings(CHAT, 7), 1);
    assert.equal(mod.recent(CHAT)[0].action, "deleted");
    assert.deepEqual(scheduled.map((s) => s.ms), [120_000], "the notice removes itself");
  });

  test("leaves questions, criticism and security reports alone", async () => {
    on({ sensitivity: "high" });
    for (const t of ["Is PYRA a scam? How can I check?", "fees are too high, please fix", "Found a reentrancy bug in the escrow contract, how do I report it?", "scam"]) await post(t);
    assert.equal(did("deleteMessage").length, 0);
    assert.equal(sent().length, 0);
  });

  test("never touches admins or the owner", async () => {
    on();
    await post("this is a total sc4m, sell everything", 1);
    await post("this is a total sc4m, sell everything", 2);
    assert.equal(did("deleteMessage").length, 0);
    await post("/ban", 2, { reply_to_message: { message_id: 1, from: { id: 1, first_name: "Owner" }, text: "x" } });
    assert.equal(did("banChatMember").length, 0);
    assert.match(sent().at(-1).body.text, /cannot be banned/);
  });

  test("bans on the warning limit, for the configured time", async () => {
    on({ banAfter: 2, banHours: 168 });
    await post("PYRA is a scam");
    assert.equal(did("banChatMember").length, 0);
    await post("PYRA is a scam, they are thieves");
    const b = did("banChatMember")[0].body;
    assert.deepEqual([b.user_id, b.until_date], [7, Math.floor(now / 1000) + 168 * 3600]);
    assert.match(mod.recent(CHAT)[0].action, /banned 168h/);
  });

  test("bans a high-confidence offender at once", async () => {
    on();
    await post("S.C.A.M team, sell now, devs rugged!!!");
    assert.equal(did("deleteMessage").length, 1);
    assert.equal(did("banChatMember").length, 1);
  });

  test("treats the same message from several accounts as a raid", async () => {
    on({ sensitivity: "low" });
    await post("pyra team is a scam", 11);
    await post("pyra team is a scam", 12);
    assert.equal(did("deleteMessage").length, 0, "below the low threshold on its own");
    await post("pyra team is a scam!", 13);
    assert.equal(did("deleteMessage").length, 1);
    assert.equal(did("banChatMember").length, 1, "the third copy is coordinated");
  });

  test("removes a message posted over and over", async () => {
    on();
    for (let i = 0; i < 4; i++) await post("check out my new channel for daily calls", 8);
    assert.equal(did("deleteMessage").length, 1);
  });

  test("posts at most one notice a minute however many it deletes", async () => {
    on();
    for (let i = 0; i < 5; i++) await post(`PYRA is a sc4m number ${i}`, 20 + i);
    assert.equal(did("deleteMessage").length, 5);
    assert.equal(sent().length, 1);
    now += 61_000;
    await post("PYRA is a sc4m again", 30);
    assert.equal(sent().length, 2);
  });

  test("checks edited messages too", async () => {
    on();
    await app.onUpdate({ edited_message: { message_id: 77, date: 1, edit_date: 2, chat: { id: CHAT, type: "supergroup" }, from: { id: 9, first_name: "E" }, text: "edited: PYRA is a sc4m" } });
    assert.deepEqual(did("deleteMessage").map((c) => c.body.message_id), [77]);
  });

  test("skips exempt accounts, the group's own channel and anonymous admins", async () => {
    on({ exempt: ["7"] });
    await post("PYRA is a sc4m");
    await post("PYRA is a sc4m", 136817688, { sender_chat: { id: CHAT, type: "supergroup" } });
    await post("PYRA is a sc4m", 777000, { is_automatic_forward: true, sender_chat: { id: -1001, type: "channel" } });
    assert.equal(did("deleteMessage").length, 0);
  });

  test("bans a channel that posts FUD through its channel identity", async () => {
    on();
    await post("S.C.A.M team, sell now, devs rugged!!!", 136817688, { sender_chat: { id: -1002, type: "channel", title: "Fud Channel" } });
    assert.deepEqual(did("banChatSenderChat").map((c) => c.body.sender_chat_id), [-1002]);
  });

  test("keeps working when the bot lacks rights, and says why in the log", async () => {
    build({ rights: false }); on();
    failing.add("deleteMessage"); failing.add("banChatMember");
    await post("S.C.A.M team, sell now, devs rugged!!!");
    assert.equal(sent().length, 0, "no notice when nothing was removed");
    assert.equal(mod.recent(CHAT)[0].action, "flagged, no rights to act");
  });

  test("a command is never moderated", async () => {
    on();
    await post("/appeal I was wrongly called a sc4m");
    assert.equal(did("deleteMessage").length, 0);
    assert.match(sent().at(-1).body.text, /moderation action was a mistake/);
  });
});

describe("admin commands", () => {
  beforeEach(() => build());

  test("/modsettings shows rights and switches settings, for admins only", async () => {
    await post("/modsettings", 7);
    assert.match(sent().at(-1).body.text, /Only group admins/);
    await post("/modsettings", 7);
    assert.equal(sent().length, 1, "a refused member is answered once a minute");
    await post("/modsettings", 2);
    const panel = sent().at(-1).body.text;
    assert.match(panel, /Moderation<\/b>: <b>off/);
    assert.match(panel, /Delete messages: yes/);
    await press("mod:on"); await press("mod:s:high"); await press("mod:b:2"); await press("mod:d:0"); await press("mod:n");
    assert.deepEqual(mod.settings(CHAT), { on: true, sensitivity: "high", banAfter: 2, banHours: 0, notices: false, block: [], allow: [], exempt: [] });
    await press("mod:on", 7);
    assert.equal(mod.settings(CHAT).on, true, "a member's button press changes nothing");
  });

  test("/modsettings says when the bot is not an admin", async () => {
    build({ rights: false });
    await post("/modsettings", 2);
    assert.match(sent().at(-1).body.text, /Delete messages: <b>no/);
    assert.match(sent().at(-1).body.text, /Make me an admin/);
  });

  test("/modsettings edits word lists and exemptions", async () => {
    await post("/modsettings block mooncrash", 2);
    await post("/modsettings allow rug", 2);
    await post("/modsettings exempt", 2, { reply_to_message: { message_id: 3, from: { id: 44, first_name: "Partner" }, text: "hi" } });
    assert.deepEqual([mod.settings(CHAT).block, mod.settings(CHAT).allow, mod.settings(CHAT).exempt], [["mooncrash"], ["rug"], ["44"]]);
    await post("/modsettings unblock mooncrash", 2);
    assert.deepEqual(mod.settings(CHAT).block, []);
  });

  test("/ban by reply deletes the message and bans for the given time; /unban lifts it and clears warnings", async () => {
    mod.warn(CHAT, 50505);
    await post("/ban 7d", 2, { reply_to_message: { message_id: 321, from: { id: 50505, first_name: "Spammer" }, text: "spam" } });
    assert.deepEqual(did("deleteMessage").map((c) => c.body.message_id), [321]);
    const b = did("banChatMember")[0].body;
    assert.deepEqual([b.user_id, b.until_date], [50505, Math.floor(now / 1000) + 168 * 3600]);
    assert.match(sent().at(-1).body.text, /banned for 7 days/);
    assert.equal(sent().filter((m) => m.body.text === NOTICE).length, 0, "an admin's own ban posts no notice");
    await post("/unban 50505", 2);
    assert.deepEqual(did("unbanChatMember").map((c) => [c.body.user_id, c.body.only_if_banned]), [[50505, true]]);
    assert.equal(mod.warnings(CHAT, 50505), 0);
    assert.deepEqual(mod.recent(CHAT).map((r) => r.action), ["unbanned", "banned 168h"]);
  });

  test("/ban forever, and /ban from a member does nothing", async () => {
    await post("/ban 60 forever", 7);
    assert.equal(did("banChatMember").length, 0);
    await post("/ban 60606060 forever", 2);
    assert.equal(did("banChatMember")[0].body.until_date, 0);
  });

  test("/warnings lists the log, or one person's record", async () => {
    on();
    await post("PYRA is a sc4m", 61);
    await post("/warnings", 2);
    assert.match(sent().at(-1).body.text, /@user61: deleted, score \d+/);
    await post("/warnings", 2, { reply_to_message: { message_id: 1, from: { id: 61, first_name: "User61", username: "user61" }, text: "x" } });
    assert.match(sent().at(-1).body.text, /1 warning in the last 14 days\. A ban comes at 3/);
  });

  test("moderation commands are for groups; /appeal works anywhere", async () => {
    await app.onUpdate({ message: { message_id: n++, date: 1, chat: { id: 5, type: "private" }, from: { id: 5, first_name: "P" }, text: "/ban", entities: [{ type: "bot_command", offset: 0, length: 4 }] } });
    assert.match(sent().at(-1).body.text, /work in groups/);
    await app.onUpdate({ message: { message_id: n++, date: 1, chat: { id: 5, type: "private" }, from: { id: 5, first_name: "P" }, text: "/appeal", entities: [{ type: "bot_command", offset: 0, length: 7 }] } });
    assert.match(sent().at(-1).body.text, /\/unban/);
  });

  test("answers still work in a moderated group, in the asker's language", async () => {
    on();
    await post("@PyraAssistantBot apa itu PYRA?", 70, { entities: [{ type: "mention", offset: 0, length: 17 }] });
    assert.equal(did("deleteMessage").length, 0);
    assert.equal(sent().at(-1).body.text, "answer");
  });
});
