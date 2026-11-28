// What the model is told. Regression tests for wrong answers seen in the group: the assistant said it does not moderate,
// could not trace its own moderation notice, and said PYRA lists no Telegram group. No network, no model.
import { test } from "node:test";
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { PERSONA, knowledge, systemPrompt } from "../src/brain.mjs";
import { NOTICE, SENSITIVITY } from "../src/moderation.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const KB = knowledge(root), ALL = systemPrompt(root);
const section = (name) => { const i = KB.indexOf(`## ${name}`); assert.ok(i >= 0, `knowledge has "## ${name}"`); const j = KB.indexOf("\n## ", i + 3); return KB.slice(i, j < 0 ? undefined : j); };

test("the official links are all there: website, Telegram and X", () => {
  for (const url of ["https://pyraagent.com", "https://t.me/pyraagent", "https://x.com/pyra_agent"]) {
    assert.ok(KB.includes(url), `knowledge gives ${url}`);
    assert.ok(PERSONA.includes(url) || url === "https://pyraagent.com" || KB.includes(url), url);
  }
  assert.ok(PERSONA.includes("https://t.me/pyraagent"), "the persona names the official Telegram");
});

test("nothing says PYRA has no Telegram", () => {
  const wrong = [/lists no telegram/i, /no (official )?telegram (group|channel)/i, /doesn't list any telegram/i, /does not list any telegram/i, /never invent a telegram/i];
  for (const re of wrong) assert.doesNotMatch(ALL, re);
});

test("moderation is described, owned and traceable to its notice", () => {
  const m = section("Telegram and moderation");
  assert.ok(m.includes(NOTICE), "the exact notice text is in the knowledge, so the assistant can say where it comes from");
  assert.ok(PERSONA.includes(NOTICE), "and in the persona");
  assert.match(m, /@PyraAssistantBot/);
  assert.match(m, /moderat/i);
  assert.match(m, /\/appeal/);
  assert.match(m, /never say you do not moderate/i);
  assert.match(PERSONA, /Never deny that/);
  for (const re of [/I don't moderate/i, /do not moderate chats/i, /moderation is not available/i, /cannot moderate/i]) assert.doesNotMatch(ALL, re);
});

test("the knowledge explains moderation without exposing what triggers it", () => {
  const m = section("Telegram and moderation");
  assert.match(m, /Never reveal or guess the words, phrases, scores or thresholds/);
  assert.match(PERSONA, /Never reveal or guess which words, phrases, scores or thresholds/);
  // Terms from the private lists and the score lines must not appear.
  for (const w of ["rug", "ponzi", "honeypot", "fraud", "relaunch", "larp", "penipu", "estafa", "golpe", "arnaque", "скам"]) assert.ok(!m.toLowerCase().includes(w), `no "${w}" in the moderation knowledge`);
  const lines = Object.values(SENSITIVITY).flatMap((s) => [s.del, s.ban]);
  for (const n of [...lines, 40]) assert.doesNotMatch(m, new RegExp(`\\b${n}\\b`), `no score threshold ${n}`);
  assert.doesNotMatch(m, /sensitivity (low|medium|high)/i);
});

test("current production features are in the knowledge", () => {
  for (const [what, re] of [
    ["guest builder", /without signing in/], ["claim page", /pyraagent\.com\/claim/], ["new agents", /pyraagent\.com\/agents\/new/],
    ["unclaimed limits", /cannot run, use AI, take jobs/], ["workbench", /office\/workbench/], ["approvals", /waits for their approval/],
    ["daily rewards", /50, 30 and 20 percent/], ["review window", /2 days \(48 hours\)/], ["token", /0xcbAcbb43819a29f4D864a6B9DE51E9Be1F244210/],
    ["vault limits", /\$5 to \$25 USDG/], ["sign-in", /email or wallet/],
  ]) assert.match(KB, re, what);
  assert.doesNotMatch(KB, /Checked against the live server and code on 27 November/, "facts are dated to the latest check");
});
