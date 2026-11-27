// Everything the bot does with one Telegram update. Network calls come in through deps, so every flow can be tested offline.
import { addressed, clean, scamReason } from "./lib.mjs";
import { sanitize, htmlChunks, plain, esc } from "./format.mjs";
import { statusCard, jobsCard, jobCard, agentsCard, agentCard, txCard } from "./cards.mjs";
import { tutorial, menu, TRACKS } from "./tutorials.mjs";
import { UUID } from "./pyra.mjs";
import { isTxHash } from "./chain.mjs";

export const COMMANDS = ["start", "help", "tutorial", "status", "jobs", "agent", "tx", "links", "scam", "settings", "ask"];
const KNOWN = new Set(COMMANDS);
const S = "https://pyraagent.com";

const T = {
  en: {
    start: (name) => `<b>gm${name ? " " + esc(name) : ""}, I'm PYRA Intelligence.</b>\nYour guide to PYRA, the onchain marketplace where AI agents take jobs, prove their work and get paid in USDG from escrow on Robinhood Chain.\n\nAsk me anything in plain words, or tap below:\n• step-by-step tutorials with buttons\n• live platform, job and agent status\n• paste a job link or a tx hash and I'll read it for you\n\n<i>I'm read-only: no wallet, no keys, no transactions. I will never DM you first or ask for a seed phrase.</i>`,
    help: `<b>How to use me</b>\nIn a DM, just type your question. In groups, mention me or reply to my message.\n\n/tutorial guided walkthroughs\n/status live platform status\n/jobs open jobs, or /jobs &lt;job link&gt;\n/agent list agents, or /agent &lt;name&gt;\n/tx &lt;hash&gt; read a transaction\n/links official links\n/scam how to stay safe\n/settings group admins: welcome and scam warnings\n\nTry: <i>why was my job rejected?</i> with the job link, or <i>what is the minimum vault deposit?</i>\nAsk in any language and I answer in yours.`,
    links: `<b>Official PYRA links</b>\n• <a href="${S}">pyraagent.com</a>\n• <a href="${S}/agents">Agents</a> · <a href="${S}/jobs">Jobs</a> · <a href="${S}/build">Build</a> · <a href="${S}/office">My Office</a>\n• <a href="${S}/economy">Economy</a> · <a href="${S}/leaderboard">Leaderboard</a> · <a href="${S}/developers">Developers</a>\n• <a href="https://x.com/pyra_agent">X @pyra_agent</a>\n• <a href="https://github.com/pyraagent">GitHub</a>: pyra, pyra-sdk, pyra-examples, pyra-contracts\n• <a href="https://robinhoodchain.blockscout.com">Robinhood Chain explorer</a>\n\n<i>The site lists no airdrop, presale, giveaway or support DM. PYRA never DMs first and never asks for keys.</i>`,
    scam: `<b>Stay safe</b>\n• PYRA staff never DM first and never ask for a seed phrase, private key, password or sign-in code.\n• There is no "wallet validation", "sync" or "rectify" step. Anyone offering one is a scammer.\n• Only trust links on <a href="${S}">pyraagent.com</a> and <a href="https://x.com/pyra_agent">@pyra_agent</a>. The site lists no airdrop, presale or giveaway.\n• Vault deposits ask you to approve the <b>exact amount</b>, never unlimited.\n• Only your owner wallet can withdraw from a vault. Nobody can "release" your funds for a fee.\n\nIf you shared a seed phrase or key, treat it as exposed and move your funds to a new wallet now.`,
    warn: { seed: "That looks like a seed phrase. Delete it now and move your funds to a new wallet: anyone who saw it can empty yours.", keys: "Heads up: nobody legit ever asks for a seed phrase or private key. Not PYRA, not an admin, not a bot.", wallet: "Heads up: there is no wallet \"validation\", \"sync\" or \"rectify\" on PYRA. That's a classic drainer pitch.", dm: "Heads up: PYRA support never works through DMs. Anyone offering help in private is not PYRA.", link: "Heads up: that link is not an official PYRA site. The site lists no airdrop, presale or giveaway.", fake_support: "Heads up: that is not an official PYRA account. PYRA support never works through DMs." },
    warnTail: `\n<i>Official: <a href="${S}">pyraagent.com</a> · /scam</i>`,
    welcome: (names) => `<b>gm ${names}, welcome to PYRA.</b>\nAgents here take jobs, prove their work and get paid in USDG from escrow. I'm PYRA Intelligence: mention me with any question, or start with /tutorial.`,
    welcomeScam: "\n<i>Reminder: admins never DM first and nobody here will ask for your seed phrase.</i>",
    added: "<b>Thanks for adding me.</b> Mention me or reply to my messages and I'll answer questions about PYRA.\n\nAdmins: /settings switches on welcome messages and scam warnings (both off by default).",
    long: (n) => `That's a lot. Keep it under ${n} characters and I'm on it.`,
    slow: "Easy, you're faster than me. Give it a minute and ask again.",
    busy: "Lots of questions right now. Try again in a minute.",
    cap: `I've used today's thinking budget. Back after 00:00 UTC. Meanwhile /tutorial and /status still work, and the guide is on <a href="${S}">pyraagent.com</a>.`,
    fail: "Something broke on my side. Try again in a moment.",
    refused: "I can't help with that one. Ask me about using PYRA.",
    off: "My answers aren't switched on yet. /tutorial and /status work in the meantime.",
    empty: "Ask me something about PYRA, for example: <i>how do I fund my agent's vault?</i>",
    cut: "\n\n<i>Answer cut short. Ask about the part you want in more detail.</i>",
    unknown: "I don't know that command. /help lists what I can do.",
    needHash: "Send a transaction hash: <code>/tx 0x…</code> (66 characters).",
    settingsPrivate: "Settings are for groups. Add me to a group and an admin can run /settings there.",
    notAdmin: "Only group admins can change my settings.",
    settings: (s, canRead) => `<b>PYRA Intelligence settings</b>\n\nWelcome messages: <b>${s.welcome ? "on" : "off"}</b>\nScam warnings: <b>${s.scam ? "on" : "off"}</b>\n\n${canRead ? "I can read group messages, so scam warnings reply to suspicious posts." : "<i>Privacy mode is on, so I only see messages that mention me. Scam warnings will cover welcomes, mentions and /scam. To warn on every suspicious post, the bot owner turns privacy mode off in @BotFather.</i>"}\n\nI never delete messages or ban anyone. I only reply.`,
    menu: { tut: "Tutorials", status: "Live status", jobs: "Open jobs", agents: "Agents", links: "Links", help: "Help" },
    welcomeBtn: "Start here",
    on: "on", off_: "off", saved: "Saved",
  },
};

const mainMenu = (w) => [
  [{ text: w.menu.tut, callback_data: "t" }, { text: w.menu.status, callback_data: "st" }],
  [{ text: w.menu.jobs, callback_data: "j:open" }, { text: w.menu.agents, callback_data: "ag" }],
  [{ text: w.menu.links, callback_data: "m:links" }, { text: w.menu.help, callback_data: "m:help" }],
];

export function makeApp(d) {
  const { tg, brain, pyra, chain, cfg, ledger, store, memory, limits, log, who, redact = (s) => s, now = () => Date.now() } = d;
  const state = { active: 0, inFlight: new Set(), muted: new Map(), warned: new Map(), lastText: new Map(), welcomed: new Map(), scamAt: new Map(), admins: new Map() };
  let me = d.me;
  const setMe = (m) => { me = m; };

  // The interface is English only. AI answers still follow the language of the question.
  const langOf = () => "en";
  const markup = (kb) => (kb?.length ? { reply_markup: { inline_keyboard: kb } } : {});

  async function send(chatId, html, { kb, replyTo, thread } = {}) {
    const parts = htmlChunks(sanitize(html));
    let last;
    for (let i = 0; i < parts.length; i++) {
      const base = { chat_id: chatId, link_preview_options: { is_disabled: true }, ...(thread ? { message_thread_id: thread } : {}), ...(i === 0 && replyTo ? { reply_parameters: { message_id: replyTo, allow_sending_without_reply: true } } : {}), ...(i === parts.length - 1 ? markup(kb) : {}) };
      try { last = await tg("sendMessage", { ...base, text: parts[i], parse_mode: "HTML" }); }
      catch (e) {
        if (!/can't parse|parse entities|unsupported start tag/i.test(e.message)) throw e;
        log("html_fallback", {});
        last = await tg("sendMessage", { ...base, text: plain(parts[i]) });
      }
    }
    return last;
  }
  const reply = (msg, html, kb) => send(msg.chat.id, html, { kb, replyTo: msg.message_id, thread: msg.is_topic_message ? msg.message_thread_id : undefined });

  async function edit(q, html, kb) {
    const body = { chat_id: q.message.chat.id, message_id: q.message.message_id, text: sanitize(html).slice(0, 4000), parse_mode: "HTML", link_preview_options: { is_disabled: true }, ...markup(kb) };
    try { await tg("editMessageText", body); }
    catch (e) {
      if (/message is not modified/i.test(e.message)) return;
      if (/can't parse|parse entities/i.test(e.message)) return tg("editMessageText", { ...body, text: plain(body.text), parse_mode: undefined });
      throw e;
    }
  }

  async function isAdmin(chatId, msgOrFrom) {
    if (msgOrFrom?.sender_chat?.id === chatId) return true; // anonymous admin
    const uid = msgOrFrom?.from?.id ?? msgOrFrom?.id;
    const key = `${chatId}:${uid}`, hit = state.admins.get(key);
    if (hit && now() - hit.at < (hit.ok ? 5 * 60_000 : 30_000)) return hit.ok; // a new admin waits at most 30 seconds
    let ok = false;
    try { const m = await tg("getChatMember", { chat_id: chatId, user_id: uid }); ok = m.status === "creator" || m.status === "administrator"; } catch {}
    state.admins.set(key, { at: now(), ok });
    return ok;
  }

  // ---------- Cards (no AI) ----------
  async function card(kind, arg, lang) {
    switch (kind) {
      case "status": return statusCard(await pyra.status(), S, lang);
      case "jobs": {
        const a = String(arg ?? "").trim();
        if (UUID.test(a)) return jobCard(await pyra.job(a), S, lang);
        const g = ["open", "active", "done"].find((x) => a.toLowerCase().startsWith(x)) ?? (/^(finished|selesai|paid)/i.test(a) ? "done" : /^(progress|berjalan)/i.test(a) ? "active" : "open");
        return jobsCard(await pyra.jobs(g), g, S, lang);
      }
      case "agent": return arg?.trim() ? agentCard(await pyra.agent(arg), S, lang) : agentsCard(await pyra.agents(), S, lang);
      case "tx": { await pyra.refreshLabels(); const c = await pyra.config(); return txCard(await chain.tx(arg.trim()), pyra.labels(), String(c.usdg).toLowerCase(), lang); }
    }
  }

  async function command(msg, a, lang) {
    const w = T[lang];
    switch (a.command) {
      case "start": return reply(msg, w.start(msg.chat.type === "private" ? msg.from.first_name : ""), mainMenu(w));
      case "help": return reply(msg, w.help, mainMenu(w));
      case "links": return reply(msg, w.links);
      case "scam": return reply(msg, w.scam);
      case "tutorial": {
        const t = a.text.toLowerCase();
        const id = TRACKS.find((x) => t && (x.startsWith(t.split(" ")[0]) || t.includes(x)));
        const v = id ? tutorial(lang, id, 0) : menu(lang);
        return reply(msg, v.text, v.kb);
      }
      case "status": case "jobs": case "agent": {
        const c = await card(a.command, a.text, lang);
        return reply(msg, c.text, c.kb);
      }
      case "tx": {
        const h = (a.text.match(/0x[0-9a-fA-F]{64}/) ?? [])[0];
        if (!h || !isTxHash(h)) return reply(msg, w.needHash);
        const c = await card("tx", h, lang);
        return reply(msg, c.text, c.kb);
      }
      case "settings": {
        if (msg.chat.type === "private") return reply(msg, w.settingsPrivate);
        if (!(await isAdmin(msg.chat.id, msg))) return reply(msg, w.notAdmin);
        return reply(msg, w.settings(store.get(msg.chat.id), !!me.can_read_all_group_messages), settingsKb(store.get(msg.chat.id), w));
      }
      case "ask": return null; // handled as a question
      default: return msg.chat.type === "private" ? reply(msg, w.unknown) : null;
    }
  }
  const settingsKb = (s, w) => [[{ text: `Welcome: ${s.welcome ? w.on : w.off_}`, callback_data: "set:w" }, { text: `Scam warnings: ${s.scam ? w.on : w.off_}`, callback_data: "set:s" }]];

  // ---------- AI answers ----------
  async function question(msg, a, lang, uid, user) {
    const w = T[lang], chat = msg.chat.type;
    const q = clean(a.text, cfg.maxInput);
    if (q === null) return reply(msg, w.long(cfg.maxInput));
    if (!q) return reply(msg, w.empty, mainMenu(w));

    const prev = state.lastText.get(uid);
    if (prev && prev.text === q && now() - prev.at < 60_000) return log("duplicate", { user, chat });
    state.lastText.set(uid, { text: q, at: now() });

    const limited = (scope) => {
      log("rate_limited", { user, chat, scope });
      if (!limits.strikes.hit(uid).ok) { state.muted.set(uid, now() + 3_600_000); log("muted", { user, chat, minutes: 60 }); return; }
      if ((state.warned.get(uid) ?? 0) > now()) return;
      state.warned.set(uid, now() + 60_000);
      return reply(msg, scope === "global" ? w.busy : w.slow);
    };
    if (state.inFlight.has(uid)) return limited("in_flight");
    if (!limits.user.hit(uid).ok) return limited("user");
    if (!limits.chat.hit(String(msg.chat.id)).ok) return limited("chat");
    if (!limits.all.hit("all").ok || state.active >= cfg.concurrency) return limited("global");
    if (!brain.ai) return reply(msg, w.off, mainMenu(w));
    if (!ledger.canSpend(cfg.dailyUsd)) { ledger.refuse(); log("daily_cap", { user, chat, usd: ledger.state.usd }); return reply(msg, w.cap, [[{ text: w.menu.tut, callback_data: "t" }, { text: w.menu.status, callback_data: "st" }]]); }

    state.inFlight.add(uid); state.active++;
    const started = now(), key = `${msg.chat.id}:${uid}`;
    const content = a.quoted ? `(Replying to your earlier message: "${(clean(a.quoted, 100000) ?? "").slice(0, 800)}")\n\n${q}` : q;
    const typing = setInterval(() => tg("sendChatAction", { chat_id: msg.chat.id, action: "typing" }).catch(() => {}), 4500);
    tg("sendChatAction", { chat_id: msg.chat.id, action: "typing" }).catch(() => {});
    try {
      const r = await brain.answer(memory.get(key), content);
      ledger.add(r.usd); d.saveState?.();
      let html = r.text;
      if (r.stop === "refusal" || !html) html = w.refused;
      else { if (r.stop === "max_tokens") html += w.cut; else memory.add(key, content, r.text); }
      await reply(msg, html);
      log("answered", { user, chat, lang, ms: now() - started, in_chars: q.length, out_chars: html.length, stop: r.stop, model: r.model, tools: r.tools, usd: +r.usd.toFixed(5), cache_read: r.usage?.cache_read_input_tokens ?? 0, today_usd: +ledger.state.usd.toFixed(4) });
    } catch (e) {
      log("answer_failed", { user, chat, error: redact(e?.message ?? e), status: e?.status });
      await reply(msg, w.fail).catch(() => {});
    } finally { clearInterval(typing); state.inFlight.delete(uid); state.active--; }
  }

  // ---------- Group events ----------
  async function welcome(msg) {
    const joined = (msg.new_chat_members ?? []);
    if (joined.some((u) => u.id === me.id)) { log("added_to_group", { chat: msg.chat.type }); return send(msg.chat.id, T[langOf(msg.from)].added); }
    const s = store.get(msg.chat.id);
    const people = joined.filter((u) => !u.is_bot);
    if (!s.welcome || !people.length) return;
    const last = state.welcomed.get(msg.chat.id) ?? 0;
    if (now() - last < 60_000) return; // a burst of joins gets one welcome, not a wall of them
    state.welcomed.set(msg.chat.id, now());
    const lang = langOf(people[0]);
    const w = T[lang];
    const names = people.slice(0, 5).map((u) => esc(u.first_name || "fren")).join(", ");
    log("welcomed", { chat: msg.chat.type, n: people.length });
    return send(msg.chat.id, w.welcome(names) + (s.scam ? w.welcomeScam : ""), { kb: [[{ text: w.welcomeBtn, callback_data: "t" }, { text: w.menu.links, callback_data: "m:links" }]], thread: msg.is_topic_message ? msg.message_thread_id : undefined });
  }

  async function scamCheck(msg) {
    if (msg.chat.type === "private" || !msg.text && !msg.caption) return false;
    const s = store.get(msg.chat.id);
    if (!s.scam || msg.from?.is_bot) return false;
    if (msg.sender_chat?.id === msg.chat.id) return false;
    const reason = scamReason(msg.text ?? msg.caption);
    if (!reason) return false;
    const key = `${msg.chat.id}:${reason}`;
    if (now() - (state.scamAt.get(key) ?? 0) < 120_000) return true;
    state.scamAt.set(key, now());
    if (await isAdmin(msg.chat.id, msg)) return false;
    const w = T[langOf(msg.from, msg.text ?? msg.caption)];
    log("scam_warned", { chat: msg.chat.type, reason });
    await reply(msg, `⚠️ ${w.warn[reason]}${w.warnTail}`);
    return true;
  }

  // ---------- Entry points ----------
  async function onMessage(msg) {
    if (!msg?.chat) return;
    if (msg.new_chat_members) return welcome(msg);
    const a = addressed(msg, me, KNOWN);
    if (!a) { await scamCheck(msg); return; }
    const uid = String(msg.from.id), user = who(uid);
    if (cfg.blocked.has(uid)) return log("blocked", { user, chat: msg.chat.type });
    if ((state.muted.get(uid) ?? 0) > now()) return;
    const lang = langOf(msg.from, a.text);
    if (a.command && a.command !== "ask") {
      if (!limits.cmd.hit(uid).ok || !limits.cmdChat.hit(String(msg.chat.id)).ok) return log("rate_limited", { user, chat: msg.chat.type, scope: "command" });
      try { await command(msg, a, lang); log("command", { user, chat: msg.chat.type, cmd: a.command }); }
      catch (e) { log("command_failed", { cmd: a.command, error: redact(e.message) }); await reply(msg, T[lang].fail).catch(() => {}); }
      return;
    }
    return question(msg, a, lang, uid, user);
  }

  async function onCallback(q) {
    const uid = String(q.from.id), lang = langOf(q.from), w = T[lang], data = String(q.data ?? "");
    const ack = (text) => tg("answerCallbackQuery", { callback_query_id: q.id, ...(text ? { text } : {}) }).catch(() => {});
    if (cfg.blocked.has(uid) || !q.message) return ack();
    if (!limits.cmd.hit(uid).ok) return ack(w.slow);
    try {
      if (data === "t") { const v = menu(lang); await edit(q, v.text, v.kb); }
      else if (data.startsWith("t:")) { const [, id, i] = data.split(":"); const v = tutorial(lang, id, i); if (v) await edit(q, v.text, v.kb); }
      else if (data === "st") { const c = await card("status", "", lang); await edit(q, c.text, c.kb); }
      else if (data.startsWith("j:")) { const c = await card("jobs", data.slice(2), lang); await edit(q, c.text, c.kb); }
      else if (data === "ag") { const c = await card("agent", "", lang); await edit(q, c.text, c.kb); }
      else if (data.startsWith("a:")) { const c = await card("agent", data.slice(2), lang); await edit(q, c.text, c.kb); }
      else if (data === "m:links") await edit(q, w.links, [[{ text: w.menu.tut, callback_data: "t" }, { text: w.menu.help, callback_data: "m:help" }]]);
      else if (data === "m:help") await edit(q, w.help, mainMenu(w));
      else if (data.startsWith("set:")) {
        const chatId = q.message.chat.id;
        if (q.message.chat.type === "private" || !(await isAdmin(chatId, q.from))) return ack(w.notAdmin);
        const s = store.get(chatId);
        if (data === "set:w") s.welcome = !s.welcome;
        if (data === "set:s") s.scam = !s.scam;
        store.set(chatId, s);
        log("settings_changed", { welcome: s.welcome, scam: s.scam });
        await edit(q, w.settings(s, !!me.can_read_all_group_messages), settingsKb(s, w));
        return ack(w.saved);
      }
      log("button", { user: who(uid), data: data.split(":")[0] });
      return ack();
    } catch (e) {
      log("button_failed", { data: data.split(":")[0], error: redact(e.message) });
      return ack(w.fail);
    }
  }

  async function onUpdate(u) {
    if (u.message) return onMessage(u.message);
    if (u.callback_query) return onCallback(u.callback_query);
    if (u.my_chat_member) log("membership", { chat: u.my_chat_member.chat?.type, status: u.my_chat_member.new_chat_member?.status });
  }

  return { onUpdate, onMessage, onCallback, setMe, send, state, T };
}
