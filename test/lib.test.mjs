import { test } from "node:test";
import assert from "node:assert/strict";
import { addressed, Limiter, Ledger, Memory, clean, chunks, costUsd } from "../src/lib.mjs";

const me = { id: 999, username: "PyraAssistantBot" };
const user = { id: 1, is_bot: false };
const ent = (text, word, type = "mention") => ({ type, offset: text.indexOf(word), length: word.length });

test("private chats: every text message is a question", () => {
  assert.deepEqual(addressed({ chat: { type: "private" }, from: user, text: "how do I withdraw?" }, me), { text: "how do I withdraw?" });
});

test("groups: ignored unless mentioned or replied to", () => {
  const g = { type: "supergroup" };
  assert.equal(addressed({ chat: g, from: user, text: "gm everyone" }, me), null);
  const t = "@pyraassistantbot what is escrow?";
  assert.deepEqual(addressed({ chat: g, from: user, text: t, entities: [ent(t, "@pyraassistantbot")] }, me), { text: "what is escrow?", quoted: undefined });
  const other = "@someoneelse what is escrow?";
  assert.equal(addressed({ chat: g, from: user, text: other, entities: [ent(other, "@someoneelse")] }, me), null);
  assert.deepEqual(addressed({ chat: g, from: user, text: "and then?", reply_to_message: { from: { id: 999 }, text: "Step 1..." } }, me), { text: "and then?", quoted: "Step 1..." });
  assert.equal(addressed({ chat: g, from: user, text: "and then?", reply_to_message: { from: { id: 5 }, text: "x" } }, me), null);
});

test("commands: groups need the bot's name, private chats do not", () => {
  const g = { type: "group" };
  assert.equal(addressed({ chat: g, from: user, text: "/start", entities: [{ type: "bot_command", offset: 0, length: 6 }] }, me), null);
  const t = "/links@PyraAssistantBot";
  assert.deepEqual(addressed({ chat: g, from: user, text: t, entities: [{ type: "bot_command", offset: 0, length: t.length }] }, me), { command: "links", text: "" });
  assert.equal(addressed({ chat: g, from: user, text: "/links@OtherBot", entities: [{ type: "bot_command", offset: 0, length: 15 }] }, me), null);
  assert.deepEqual(addressed({ chat: { type: "private" }, from: user, text: "/start", entities: [{ type: "bot_command", offset: 0, length: 6 }] }, me), { command: "start", text: "" });
});

test("bots, channels and media are ignored", () => {
  assert.equal(addressed({ chat: { type: "private" }, from: { id: 2, is_bot: true }, text: "hi" }, me), null);
  assert.equal(addressed({ chat: { type: "channel" }, from: user, text: "hi" }, me), null);
  assert.equal(addressed({ chat: { type: "private" }, from: user, photo: [] }, me), null);
});

test("limiter blocks inside the window and frees after it", () => {
  let t = 0;
  const l = new Limiter([{ n: 2, ms: 1000 }], () => t);
  assert.ok(l.hit("a").ok);
  assert.ok(l.hit("a").ok);
  assert.equal(l.hit("a").ok, false);
  assert.ok(l.hit("b").ok);
  t = 1001;
  assert.ok(l.hit("a").ok);
});

test("ledger keeps the day's spend across restarts and resets at UTC midnight", () => {
  let t = Date.parse("2026-11-27T23:59:00Z");
  const l = new Ledger({}, () => t);
  l.add(4.9);
  assert.ok(l.canSpend(5));
  l.add(0.2);
  assert.equal(l.canSpend(5), false);
  const again = new Ledger(l.state, () => t);
  assert.equal(again.canSpend(5), false);
  t = Date.parse("2026-11-28T00:00:01Z");
  assert.ok(again.canSpend(5));
  assert.equal(again.state.usd, 0);
});

test("cost uses the model's rates and charges unknown models at the dearest", () => {
  const u = { input_tokens: 1000, output_tokens: 500, cache_read_input_tokens: 10000, cache_creation_input_tokens: 0 };
  assert.equal(costUsd("claude-opus-5-5", u).toFixed(6), (0.004 + 0.01 + 0.002).toFixed(6));
  assert.ok(costUsd("unknown", u) > costUsd("claude-opus-5-5", u));
});

test("clean strips control and bidi characters and rejects long text", () => {
  assert.equal(clean("a‮b\u0007c ", 10), "abc");
  assert.equal(clean("x".repeat(11), 10), null);
});

test("chunks stay under Telegram's limit and keep every word", () => {
  const text = ("word ".repeat(300) + "\n\n").repeat(6);
  const parts = chunks(text, 3900);
  assert.ok(parts.length > 1 && parts.every((p) => p.length <= 3900));
  assert.equal(parts.join(" ").replace(/\s+/g, " ").trim(), text.replace(/\s+/g, " ").trim());
});

test("memory keeps the last turns and forgets after its time limit", () => {
  let t = 0;
  const m = new Memory(2, 1000, () => t);
  m.add("k", "q1", "a1");
  m.add("k", "q2", "a2");
  m.add("k", "q3", "a3");
  assert.equal(m.get("k").length, 4);
  t = 2000;
  assert.equal(m.get("k").length, 0);
});

test("command arguments keep their letter s", () => {
  const msg = { chat: { type: "private" }, from: { id: 1 }, text: "/agent Lars stats", entities: [{ type: "bot_command", offset: 0, length: 6 }] };
  assert.equal(addressed(msg, { username: "PyraAssistantBot", id: 9 }).text, "Lars stats");
});
