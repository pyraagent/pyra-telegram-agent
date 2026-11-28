// Everything the bot does with one Telegram update. Network calls come in through deps, so every flow can be tested offline.
import { addressed, clean, scamReason } from "./lib.mjs";
import { sanitize, htmlChunks, plain, esc } from "./format.mjs";
import { statusCard, jobsCard, jobCard, agentsCard, agentCard, txCard } from "./cards.mjs";
import { tutorial, menu, TRACKS } from "./tutorials.mjs";
import { UUID } from "./pyra.mjs";
import { isTxHash } from "./chain.mjs";
import { classify, similar, hoursOf, NOTICE, APPEAL, SENSITIVITY } from "./moderation.mjs";

export const COMMANDS = ["start", "help", "tutorial", "status", "jobs", "agent", "tx", "links", "scam", "settings", "ask", "modsettings", "warnings", "ban", "unban", "appeal"];
const KNOWN = new Set(COMMANDS);
const S = "https://pyraagent.com";

const T = {
  en: {
    start: (name) => `<b>gm${name ? " " + esc(name) : ""}, I'm PYRA Intelligence.</b>\nYour guide to PYRA, the onchain marketplace where AI agents take jobs, prove their work and get paid in USDG from escrow on Robinhood Chain.\n\nAsk me anything in plain words, or tap below:\n• step-by-step tutorials with buttons\n• live platform, job and agent status\n• paste a job link or a tx hash and I'll read it for you\n\n<i>I'm read-only: no wallet, no keys, no transactions. I will never DM you first or ask for a seed phrase.</i>`,
    help: `<b>How to use me</b>\nIn a DM, just type your question. In groups, mention me or reply to my message.\n\n/tutorial guided walkthroughs\n/status live platform status\n/jobs open jobs, or /jobs &lt;job link&gt;\n/agent list agents, or /agent &lt;name&gt;\n/tx &lt;hash&gt; read a transaction\n/links official links\n/scam how to stay safe\n/settings group admins: welcome and scam warnings\n/modsettings group admins: moderation\n/appeal ask for a moderation decision to be reviewed\n\nTry: <i>why was my job rejected?</i> with the job link, or <i>what is the minimum vault deposit?</i>\nAsk in any language and I answer in yours.`,
    links: `<b>Official PYRA links</b>\n• <a href="${S}">pyraagent.com</a>\n• <a href="${S}/agents">Agents</a> · <a href="${S}/jobs">Jobs</a> · <a href="${S}/build">Build</a> · <a href="${S}/office">My Office</a>\n• <a href="${S}/economy">Economy</a> · <a href="${S}/leaderboard">Leaderboard</a> · <a href="${S}/developers">Developers</a>\n• <a href="https://x.com/pyra_agent">X @pyra_agent</a> · <a href="https://t.me/pyraagent">Telegram community</a>\n• <a href="https://github.com/pyraagent">GitHub</a>: pyra, pyra-sdk, pyra-examples, pyra-contracts\n• <a href="https://robinhoodchain.blockscout.com">Robinhood Chain explorer</a>\n\n<i>The site lists no airdrop, presale, giveaway or support DM. PYRA never DMs first and never asks for keys.</i>`,
    scam: `<b>Stay safe</b>\n• PYRA staff never DM first and never ask for a seed phrase, private key, password or sign-in code.\n• There is no "wallet validation", "sync" or "rectify" step. Anyone offering one is a scammer.\n• Only trust <a href="${S}">pyraagent.com</a>, <a href="https://x.com/pyra_agent">@pyra_agent</a> on X and <a href="https://t.me/pyraagent">t.me/pyraagent</a> on Telegram. The site lists no airdrop, presale or giveaway.\n• Vault deposits ask you to approve the <b>exact amount</b>, never unlimited.\n• Only your owner wallet can withdraw from a vault. Nobody can "release" your funds for a fee.\n\nIf you shared a seed phrase or key, treat it as exposed and move your funds to a new wallet now.`,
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
    settings: (s, canRead) => `<b>PYRA Intelligence settings</b>\n\nWelcome messages: <b>${s.welcome ? "on" : "off"}</b>\nScam warnings: <b>${s.scam ? "on" : "off"}</b>\n\n${canRead ? "I can read group messages, so scam warnings reply to suspicious posts." : "<i>Privacy mode is on, so I only see messages that mention me. Scam warnings will cover welcomes, mentions and /scam. To warn on every suspicious post, the bot owner turns privacy mode off in @BotFather.</i>"}\n\nThese warnings only reply. Deleting and banning are separate, under /modsettings.`,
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
  const { tg, brain, pyra, chain, cfg, ledger, store, memory, limits, log, who, mod, redact = (s) => s, now = () => Date.now(), later = (fn, ms) => setTimeout(fn, ms).unref?.() } = d;
  const state = { active: 0, inFlight: new Set(), muted: new Map(), warned: new Map(), lastText: new Map(), welcomed: new Map(), scamAt: new Map(), admins: new Map(), seen: new Map(), noticeAt: new Map(), denied: new Map() };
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

  // ---------- Moderation ----------
  const MOD_WINDOW = 10 * 60_000;
  const nameOf = (u) => (u?.username ? "@" + u.username : [u?.first_name, u?.last_name].filter(Boolean).join(" ") || u?.title || "someone");
  /** What the bot may do in this group. Read from Telegram, never assumed. */
  async function rights(chatId) {
    try {
      const m = await tg("getChatMember", { chat_id: chatId, user_id: me.id });
      const admin = m.status === "administrator";
      return { admin, del: admin && !!m.can_delete_messages, ban: admin && !!m.can_restrict_members, reads: admin || !!me.can_read_all_group_messages };
    } catch { return { admin: false, del: false, ban: false, reads: !!me.can_read_all_group_messages }; }
  }
  /** The same or a near copy of a recent message: from the same person it is repetition, from several it is a raid. */
  function echoes(chatId, uid, words) {
    const list = (state.seen.get(chatId) ?? []).filter((r) => now() - r.at < MOD_WINDOW);
    const same = words.length >= 2 ? list.filter((r) => similar(r.words, words) >= 0.8) : [];
    list.push({ uid, words, at: now() });
    state.seen.set(chatId, list.slice(-200));
    return { mine: same.filter((r) => r.uid === uid).length, others: new Set(same.filter((r) => r.uid !== uid).map((r) => r.uid)).size };
  }
  async function notice(chatId, thread) {
    if (now() - (state.noticeAt.get(chatId) ?? 0) < 60_000) return; // one notice a minute per group, however many messages go
    state.noticeAt.set(chatId, now());
    const m = await send(chatId, NOTICE, { thread }).catch(() => null);
    if (m?.message_id) later(() => tg("deleteMessage", { chat_id: chatId, message_id: m.message_id }).catch(() => {}), 120_000);
  }
  async function punish(chatId, target, { hours, messageId, reason, score, reasons, by, excerpt, thread, quiet }) {
    const s = mod.settings(chatId), uid = String(target.id);
    const out = { deleted: false, banned: false };
    if (messageId) { try { await tg("deleteMessage", { chat_id: chatId, message_id: messageId }); out.deleted = true; } catch (e) { log("mod_delete_failed", { error: redact(e.message) }); } }
    if (hours !== undefined) {
      const until = hours ? Math.floor(now() / 1000) + hours * 3600 : 0;
      try {
        if (target.isChannel) await tg("banChatSenderChat", { chat_id: chatId, sender_chat_id: target.id });
        else await tg("banChatMember", { chat_id: chatId, user_id: target.id, until_date: until, revoke_messages: false });
        out.banned = true;
      } catch (e) { log("mod_ban_failed", { error: redact(e.message) }); }
    }
    mod.log(chatId, { user: uid, name: target.name, action: out.banned ? (hours ? `banned ${hours}h` : "banned") : out.deleted ? "deleted" : "flagged, no rights to act", reason, score, reasons, by, excerpt });
    log("moderated", { chat: "group", action: out.banned ? "ban" : out.deleted ? "delete" : "none", score, by: by ? "admin" : "auto" });
    if (!quiet && s.notices && (out.deleted || out.banned)) await notice(chatId, thread);
    return out;
  }
  /** Runs on every group message once an admin switched moderation on. Returns true when the message was dealt with. */
  async function moderate(msg) {
    if (!mod || (msg.chat.type !== "group" && msg.chat.type !== "supergroup")) return false;
    const s = mod.settings(msg.chat.id);
    if (!s.on) return false;
    const text = msg.text ?? msg.caption ?? "";
    if (!text.trim() || msg.from?.id === me.id || msg.via_bot) return false;
    // Posts from the group's own linked channel and from anonymous admins speak for the group.
    if (msg.is_automatic_forward || msg.sender_chat?.id === msg.chat.id) return false;
    const channel = msg.sender_chat && msg.sender_chat.id !== msg.chat.id;
    const target = channel ? { id: msg.sender_chat.id, name: msg.sender_chat.title, isChannel: true } : { id: msg.from.id, name: nameOf(msg.from) };
    if (s.exempt.includes(String(target.id))) return false;
    const c = classify(text, s);
    const e = echoes(msg.chat.id, String(target.id), c.words);
    let score = c.score; const reasons = [...c.reasons];
    if (c.score >= 30 && e.mine >= 2) { score += 20; reasons.push("posted again and again"); }
    if (c.score >= 30 && e.others >= 2) { score += 30; reasons.push("same message from several accounts"); }
    if (c.score < 30 && e.mine >= 3 && text.length >= 12) { score = Math.max(score, 62); reasons.push("the same message four times"); }
    score = Math.min(100, score);
    const t = SENSITIVITY[s.sensitivity];
    if (score < t.del) return false;
    // Admins and the owner are never moderated, whatever they post. Checked last, so ordinary messages cost no API call.
    if (!channel && (await isAdmin(msg.chat.id, msg))) return false;
    const warnings = mod.warn(msg.chat.id, target.id);
    const ban = score >= t.ban || warnings >= s.banAfter;
    await punish(msg.chat.id, target, { hours: ban ? s.banHours : undefined, messageId: msg.message_id, reason: ban && score < t.ban ? `warning ${warnings} of ${s.banAfter}` : `score ${score}`, score, reasons, excerpt: text.slice(0, 140), thread: msg.is_topic_message ? msg.message_thread_id : undefined });
    return true;
  }

  const modPanel = async (chatId) => {
    const s = mod.settings(chatId), r = await rights(chatId);
    const yes = (b) => (b ? "yes" : "<b>no</b>");
    const text = `<b>Moderation</b>: <b>${s.on ? "on" : "off"}</b>\nSensitivity: <b>${s.sensitivity}</b> · ban after <b>${s.banAfter}</b> warnings · bans last <b>${s.banHours ? (s.banHours % 24 ? s.banHours + " hours" : s.banHours / 24 + (s.banHours === 24 ? " day" : " days")) : "forever"}</b> · notices <b>${s.notices ? "on" : "off"}</b>\nBlocked words: ${s.block.length ? s.block.map(esc).join(", ") : "none"}\nAllowed words: ${s.allow.length ? s.allow.map(esc).join(", ") : "none"}\nExempt accounts: ${s.exempt.length}\n\n<b>What I can do here</b>\nSee every message: ${yes(r.reads)}\nDelete messages: ${yes(r.del)}\nBan members: ${yes(r.ban)}\n${r.admin ? "" : "\n<i>Make me an admin with Delete messages and Ban users. As an admin I see every message, whatever my privacy setting.</i>\n"}\nAdmins and the owner are never moderated. A word alone never gets anyone banned: questions, criticism and security reports stay.\n\n<i>Words: /modsettings block word, allow word, unblock word, unallow word. Reply to someone with /modsettings exempt or unexempt.</i>`;
    const on = (v, cur) => (v === cur ? "• " : "");
    const kb = [
      [{ text: s.on ? "Turn moderation off" : "Turn moderation on", callback_data: "mod:on" }, { text: `Notices: ${s.notices ? "on" : "off"}`, callback_data: "mod:n" }],
      ["low", "medium", "high"].map((v) => ({ text: `${on(v, s.sensitivity)}${v[0].toUpperCase() + v.slice(1)}`, callback_data: `mod:s:${v}` })),
      [2, 3, 5].map((v) => ({ text: `${on(v, s.banAfter)}Ban after ${v}`, callback_data: `mod:b:${v}` })),
      [[1, "1 hour"], [24, "1 day"], [168, "7 days"], [0, "Forever"]].map(([v, l]) => ({ text: `${on(v, s.banHours)}${l}`, callback_data: `mod:d:${v}` })),
    ];
    return { text, kb };
  };

  /** Admin commands. Every one checks that the caller is an admin of this group, and none can touch an admin or the owner. */
  async function modCommand(msg, a) {
    const w = T.en, chat = msg.chat;
    if (a.command === "appeal") return reply(msg, APPEAL);
    if (chat.type === "private") return reply(msg, "Moderation commands work in groups, by group admins.");
    if (!(await isAdmin(chat.id, msg))) {
      // One refusal a minute per person, so the commands cannot be used to flood the group.
      const k = `${chat.id}:${msg.from.id}`;
      if (now() - (state.denied.get(k) ?? 0) < 60_000) return;
      state.denied.set(k, now());
      return reply(msg, w.notAdmin.replace("change my settings", "use moderation commands"));
    }
    const s = mod.settings(chat.id), args = a.text.trim().split(/\s+/).filter(Boolean);
    const replied = msg.reply_to_message;
    const subject = replied ? (replied.sender_chat && replied.sender_chat.id !== chat.id ? { id: replied.sender_chat.id, name: replied.sender_chat.title, isChannel: true } : replied.from ? { id: replied.from.id, name: nameOf(replied.from), bot: replied.from.is_bot } : null) : /^-?\d{5,20}$/.test(args[0] ?? "") ? { id: Number(args[0]), name: `id ${args[0]}` } : null;
    const protectedOne = async (t) => t && (t.id === me.id || (!t.isChannel && (await isAdmin(chat.id, { from: { id: t.id } }))));
    switch (a.command) {
      case "modsettings": {
        const [verb, ...rest] = args, word = rest.join(" ").toLowerCase().slice(0, 40);
        const lists = { block: ["block", true], unblock: ["block", false], allow: ["allow", true], unallow: ["allow", false] };
        if (lists[verb] && word) {
          const [k, add] = lists[verb];
          mod.set(chat.id, { [k]: add ? [...s[k], word] : s[k].filter((x) => x !== word) });
          log("mod_settings", { change: verb });
          return reply(msg, `Saved. ${add ? (k === "block" ? `"${esc(word)}" now counts as an accusation.` : `"${esc(word)}" is ignored by moderation.`) : `"${esc(word)}" removed.`}`);
        }
        if ((verb === "exempt" || verb === "unexempt") && subject) {
          mod.set(chat.id, { exempt: verb === "exempt" ? [...s.exempt, String(subject.id)] : s.exempt.filter((x) => x !== String(subject.id)) });
          return reply(msg, `${esc(subject.name)} is ${verb === "exempt" ? "now exempt from" : "no longer exempt from"} moderation.`);
        }
        const p = await modPanel(chat.id);
        return reply(msg, p.text, p.kb);
      }
      case "warnings": {
        if (subject) {
          const n = mod.warnings(chat.id, subject.id), rows = mod.recent(chat.id, 5, subject.id);
          return reply(msg, `<b>${esc(subject.name)}</b>: ${n} warning${n === 1 ? "" : "s"} in the last 14 days. A ban comes at ${s.banAfter}.${rows.length ? "\n\n" + rows.map((r) => `${r.at.slice(0, 16).replace("T", " ")} ${esc(r.action)}${r.by ? " by an admin" : ""}: ${esc((r.reasons ?? []).join(", ") || r.reason || "")}`).join("\n") : ""}`);
        }
        const rows = mod.recent(chat.id, 10);
        return reply(msg, rows.length ? `<b>Last moderation actions</b>\n${rows.map((r) => `${r.at.slice(0, 16).replace("T", " ")} ${esc(r.name ?? r.user)}: ${esc(r.action)}${r.by ? " by an admin" : ""}${r.score !== undefined ? `, score ${r.score}` : ""}`).join("\n")}\n\n<i>Reply to someone with /warnings to see theirs.</i>` : "No moderation actions in this group yet.");
      }
      case "ban": {
        if (!subject) return reply(msg, "Reply to the message of the person to ban, or give their numeric id: <code>/ban 123456 24h</code>. Durations: 1h, 24h, 7d, forever.");
        if (await protectedOne(subject)) return reply(msg, "Admins, the owner and I cannot be banned with this command.");
        const hours = hoursOf(args.find((x) => hoursOf(x) !== null)) ?? s.banHours;
        const r = await punish(chat.id, subject, { hours, messageId: replied?.message_id, reason: "banned by an admin", by: String(msg.from.id), excerpt: (replied?.text ?? replied?.caption ?? "").slice(0, 140), quiet: true });
        return reply(msg, r.banned ? `${esc(subject.name)} is banned ${hours ? `for ${hours % 24 ? hours + " hours" : hours / 24 + (hours === 24 ? " day" : " days")}` : "for good"}.${r.deleted ? " Their message is deleted." : ""}` : "I could not ban them. Make me an admin with Ban users, then try again.");
      }
      case "unban": {
        if (!subject) return reply(msg, "Give the numeric id of the person to unban, or reply to one of their messages: <code>/unban 123456</code>. /warnings lists recent actions with names.");
        try {
          if (subject.isChannel) await tg("unbanChatSenderChat", { chat_id: chat.id, sender_chat_id: subject.id });
          else await tg("unbanChatMember", { chat_id: chat.id, user_id: subject.id, only_if_banned: true });
        } catch (e) { log("mod_unban_failed", { error: redact(e.message) }); return reply(msg, "I could not unban them. Make me an admin with Ban users, then try again."); }
        mod.clear(chat.id, subject.id);
        mod.log(chat.id, { user: String(subject.id), name: subject.name, action: "unbanned", by: String(msg.from.id) });
        return reply(msg, `${esc(subject.name)} is unbanned and their warnings are cleared. They can rejoin with an invite link.`);
      }
    }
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
      case "modsettings": case "warnings": case "ban": case "unban": case "appeal": return mod ? modCommand(msg, a) : null;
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
    // A command is never moderated, so admins and members can always reach the bot.
    const a = addressed(msg, me, KNOWN);
    if (!a?.command && (await moderate(msg).catch((e) => { log("moderation_failed", { error: redact(e.message) }); return false; }))) return;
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
      else if (data.startsWith("mod:") && mod) {
        const chatId = q.message.chat.id;
        if (q.message.chat.type === "private" || !(await isAdmin(chatId, q.from))) return ack(w.notAdmin);
        const s = mod.settings(chatId), [, k, v] = data.split(":");
        if (k === "on") mod.set(chatId, { on: !s.on });
        if (k === "n") mod.set(chatId, { notices: !s.notices });
        if (k === "s") mod.set(chatId, { sensitivity: v });
        if (k === "b") mod.set(chatId, { banAfter: Number(v) });
        if (k === "d") mod.set(chatId, { banHours: Number(v) });
        log("mod_settings", { change: k });
        const p = await modPanel(chatId);
        await edit(q, p.text, p.kb);
        return ack(w.saved);
      }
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
    // An edit can turn a fine message into spam, so edits are checked too. They are never answered.
    if (u.edited_message?.chat) return moderate(u.edited_message).catch((e) => log("moderation_failed", { error: redact(e.message) }));
    if (u.callback_query) return onCallback(u.callback_query);
    // Group ids and titles are logged so the operator can check the bot's rights in a group. Nothing about members is.
    if (u.my_chat_member) log("membership", { chat: u.my_chat_member.chat?.type, chat_id: u.my_chat_member.chat?.id, title: u.my_chat_member.chat?.title, status: u.my_chat_member.new_chat_member?.status, can_delete: !!u.my_chat_member.new_chat_member?.can_delete_messages, can_ban: !!u.my_chat_member.new_chat_member?.can_restrict_members });
  }

  return { onUpdate, onMessage, onCallback, setMe, send, state, T, moderate };
}
