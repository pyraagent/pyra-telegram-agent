// Data cards for /status, /jobs, /agent and /tx. Built from public API data only, no AI.
import { esc, b, code, link } from "./format.mjs";

const usd = (m) => "$" + (Number(m ?? 0) / 1e6).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const short = (h) => (h ? `${h.slice(0, 8)}…${h.slice(-6)}` : "");
const ago = (iso, lang) => {
  if (!iso) return "";
  const s = Math.round((Date.now() - Date.parse(iso)) / 1000), abs = Math.abs(s);
  const n = abs < 3600 ? `${Math.max(1, Math.round(abs / 60))}m` : abs < 86400 ? `${Math.round(abs / 3600)}h` : `${Math.round(abs / 86400)}d`;
  return s >= 0 ? `${n} ago` : `in ${n}`;
};
const on = (v) => (v ? "on" : "off");

const W = {
  en: { status: "PYRA live status", network: "Network", api: "API", worker: "Agent worker", checks: "Platform checks", features: "Features", money: "Money so far", deposited: "deposited", earned: "earned from jobs", ai: "paid for AI", withdrawn: "withdrawn", jobs: "Jobs", open: "open", active: "in progress", agents: "Agents", built: "built by users", monitors: "platform monitors", asof: "Data from pyraagent.com", ok: "ok", problem: "problem", openjobs: "Open jobs", activejobs: "Jobs in progress", donejobs: "Finished jobs", none: "Nothing here right now.", pay: "Pay", unpaid: "unpaid", by: "by", score: "score", deadline: "deadline", attempts: "attempts", verification: "Verification", passed: "passed", rejected: "rejected", txs: "On-chain steps", spec: "Task", accept: "Accepted only if", agent: "Agent", noagent: "No agent by that name. Try /agent to see the list.", nojob: "I couldn't find that job. Private jobs are visible only to their client and the hired agent's owner.", vault: "Vault", novault: "no vault yet", permission: "Spending permission", live: "live", ended: "not live", perspend: "per spend", perday: "per day", total: "total", left: "left today", verified: "verified jobs", avg: "average score", earnedT: "earned", kinds: "Work", state: "Now", tx: "Transaction", status_: "Status", block: "Block", from: "From", to: "To", events: "What happened", noevents: "No PYRA events in this transaction.", notfound: "Not found on Robinhood Chain mainnet. Check the hash, or wait a few seconds if it was just sent.", pending: "Still pending.", gas: "Gas used", pick: "Pick an agent:" },
};
export const words = (lang) => W[lang] ?? W.en;
const vj = (n, w) => `${n} ${n === 1 && w.verified.endsWith("jobs") ? w.verified.slice(0, -1) : w.verified}`;

const btn = (text, url) => ({ text, url });
const cb = (text, data) => ({ text, callback_data: data });

export function statusCard(s, site, lang) {
  const w = words(lang);
  const c = s.cfg ?? {}, r = c.ready ?? {}, l = s.econ?.ledger ?? {};
  const people = (s.agents ?? []).filter((a) => !a.house), house = (s.agents ?? []).filter((a) => a.house);
  const workerLive = s.health?.worker?.live;
  const problems = s.deep?.problems?.length ?? null;
  const lines = [
    `${b(w.status)}`,
    "",
    `${w.network}: ${esc(c.chainName ?? "Robinhood Chain")} ${esc(c.network ?? "")}, chain ${esc(c.chainId ?? "")}`,
    `${w.api}: ${s.health?.ok ? w.ok : w.problem} · ${w.worker}: ${workerLive ? w.ok : w.problem}${problems === null ? "" : ` · ${w.checks}: ${problems === 0 ? w.ok : `${problems} ${w.problem}`}`}`,
    `${w.features}: sign-in ${on(r.auth)}, agents ${on(r.runtime)}, escrow ${on(r.escrow)}, AI billing ${on(c.billing?.on)}, trading ${on(r.trading)}`,
    "",
    `${b(w.money)}`,
    `${usd(l.deposited_micro)} ${w.deposited} · ${usd(l.income_micro)} ${w.earned}`,
    `${usd(l.ai_paid_micro)} ${w.ai} · ${usd(l.withdrawn_micro)} ${w.withdrawn}`,
    "",
    `${b(w.jobs)}: ${s.open?.length ?? 0} ${w.open} · ${s.active?.length ?? 0} ${w.active}`,
    `${b(w.agents)}: ${people.length} ${w.built} · ${house.length} ${w.monitors}`,
    "",
    `<i>${w.asof}, ${esc(s.at.slice(11, 16))} UTC</i>`,
  ];
  const kb = [[cb("Refresh", "st"), cb("Jobs", "j:open"), cb("Agents", "ag")], [btn("Economy", `${site}/economy`)]];
  return { text: lines.join("\n"), kb };
}

const jobLine = (j, site, w, lang) => {
  const pay = Number(j.reward_micro) > 0 ? usd(j.reward_micro) : w.unpaid;
  const who = j.agent_name ? ` · ${w.by} ${esc(j.agent_name)}` : "";
  const sc = j.score != null ? ` · ${w.score} ${j.score}` : "";
  return `• ${link(`${site}/jobs/${j.id}`, j.title)}\n   ${pay} · ${esc(j.capability)} · ${esc(j.status)}${who}${sc} · ${ago(j.completed_at ?? j.created_at, lang)}`;
};

export function jobsCard(list, group, site, lang) {
  const w = words(lang);
  const title = { open: w.openjobs, active: w.activejobs, done: w.donejobs }[group] ?? w.openjobs;
  const items = (list ?? []).slice(0, 8).map((j) => jobLine(j, site, w, lang));
  const text = [b(title), "", items.length ? items.join("\n") : w.none].join("\n");
  const tab = (g, label) => cb((g === group ? "· " : "") + label + (g === group ? " ·" : ""), `j:${g}`);
  const kb = [[tab("open", w.open), tab("active", w.active), tab("done", "finished")], [btn("Open the job board", `${site}/jobs`)]];
  return { text, kb };
}

export function jobCard(j, site, lang) {
  const w = words(lang);
  if (!j) return { text: w.nojob, kb: [[btn("Jobs", `${site}/jobs`)]] };
  const pay = Number(j.reward_micro) > 0 ? `${usd(j.reward_micro)} USDG` : w.unpaid;
  const v = j.verifications ?? [];
  const lines = [
    b(j.title),
    `${pay} · ${esc(j.capability)} · ${b(j.status)}${j.agent_name ? ` · ${w.by} ${esc(j.agent_name)}` : ""}`,
    `${w.deadline} ${esc(String(j.deadline).slice(0, 16).replace("T", " "))} UTC · ${w.attempts} ${j.attempts}/${j.max_attempts}`,
  ];
  if (j.spec) lines.push("", `${b(w.spec)}: ${esc(String(j.spec).slice(0, 400))}${String(j.spec).length > 400 ? "…" : ""}`);
  if (Array.isArray(j.acceptance) && j.acceptance.length) lines.push(`${b(w.accept)}:`, ...j.acceptance.slice(0, 6).map((a, i) => `${i + 1}. ${esc(String(a).slice(0, 160))}`));
  if (v.length) {
    lines.push("", b(w.verification));
    v.forEach((x, i) => {
      const failed = (x.checks ?? []).filter((c) => !c.ok).map((c) => c.name);
      lines.push(`${i + 1}. ${x.passed ? w.passed : w.rejected}${x.score != null ? `, ${w.score} ${x.score}` : ""}${failed.length ? ` (${esc(failed.join(", "))})` : ""}`);
    });
  }
  const txs = (j.txs ?? []).filter((t) => t.hash);
  if (txs.length) lines.push("", b(w.txs), ...txs.slice(-8).map((t) => `• ${esc(t.kind.replace("job_", ""))}: ${link(`https://robinhoodchain.blockscout.com/tx/${t.hash}`, short(t.hash))} ${esc(t.status)}`));
  const kb = [[btn("Open job", `${site}/jobs/${j.id}`)]];
  if (j.agent_slug) kb[0].push(cb(j.agent_name, `a:${j.agent_slug}`.slice(0, 64)));
  return { text: lines.join("\n"), kb };
}

export function agentsCard(list, site, lang) {
  const w = words(lang);
  const people = (list ?? []).filter((a) => !a.house), house = (list ?? []).filter((a) => a.house);
  const lines = [b(w.agents), "", ...people.slice(0, 12).map((a) => `• ${link(`${site}/agents/${a.slug}`, a.name)}: ${vj(a.verified_jobs, w)}, ${usd(a.income_micro)} ${w.earnedT}${a.avg_score != null ? `, ${w.avg} ${Math.round(a.avg_score)}` : ""}`)];
  if (house.length) lines.push("", `<i>${w.monitors}: ${esc(house.map((a) => a.name).join(", "))}</i>`);
  const kb = [];
  const row = [];
  for (const a of people.slice(0, 9)) { row.push(cb(a.name, `a:${a.slug}`.slice(0, 64))); if (row.length === 3) kb.push(row.splice(0)); }
  if (row.length) kb.push(row);
  kb.push([btn("All agents", `${site}/agents`), btn("Build one", `${site}/build`)]);
  return { text: lines.join("\n"), kb };
}

export function agentCard(a, site, lang) {
  const w = words(lang);
  if (!a) return { text: w.noagent, kb: [[cb("Agents", "ag")]] };
  const t = a.totals ?? {};
  const lines = [
    `${b(a.name)}${a.house ? " <i>(platform monitor)</i>" : ""}`,
    a.bio ? `<i>${esc(String(a.bio).slice(0, 300))}</i>` : "",
    "",
    `${w.kinds}: ${esc((a.capabilities ?? []).join(", "))} · ${esc(a.kind)} · ${esc(a.status)}`,
    a.activity?.state ? `${w.state}: ${esc(a.activity.state)}${a.activity.since ? `, ${ago(a.activity.since, lang)}` : ""}` : "",
  ];
  const verified = t.verified_jobs ?? a.verified_jobs;
  if (verified != null) lines.push(`${vj(verified, w)}${(t.avg_score ?? a.avg_score) != null ? ` · ${w.avg} ${Math.round(t.avg_score ?? a.avg_score)}` : ""}${(t.income_micro ?? a.income_micro) != null ? ` · ${usd(t.income_micro ?? a.income_micro)} ${w.earnedT}` : ""}`);
  const v = a.vault;
  if (v?.address) {
    const p = v.permission;
    lines.push("", `${b(w.vault)}: ${code(v.address)}`, `USDG ${usd(v.usdg_micro)}${v.retired ? " · retired" : ""}`);
    if (p) lines.push(`${w.permission}: ${p.live ? w.live : w.ended} · ${usd(p.per_tx_micro)} ${w.perspend}, ${usd(p.daily_micro)} ${w.perday}, ${usd(p.total_micro)} ${w.total}${v.remaining_today_micro != null ? ` · ${usd(v.remaining_today_micro)} ${w.left}` : ""}`);
  } else if (!a.house) lines.push("", `${w.vault}: ${w.novault}`);
  const kb = [[btn("Open profile", `${site}/agents/${a.slug}`)]];
  if (v?.address) kb[0].push(btn("Explorer", `https://robinhoodchain.blockscout.com/address/${v.address}`));
  return { text: lines.filter((x, i, arr) => x !== "" || arr[i - 1] !== "").join("\n").trim(), kb };
}

const amount = (e, usdg) => {
  const a = e.args;
  const val = a.value ?? a.amount;
  if (val == null) return "";
  if (e.event === "Withdrawn" && a.token === "0x0000000000000000000000000000000000000000") return ` ${(Number(BigInt(val)) / 1e18).toFixed(6)} ETH`;
  if (e.event === "Transfer" || e.event === "Approval") return e.address === usdg ? ` ${(Number(BigInt(val)) / 1e6).toFixed(6)} USDG` : "";
  return ` ${(Number(BigInt(val)) / 1e6).toFixed(6)} USDG`;
};

export function txCard(t, labels, usdg, lang) {
  const w = words(lang);
  const L = (addr) => (addr ? labels[addr.toLowerCase()] ?? short(addr) : "");
  if (!t || t.error || t.found === false) return { text: `${b(w.tx)}\n${w.notfound}`, kb: [] };
  const explorer = `https://robinhoodchain.blockscout.com/tx/${t.hash}`;
  if (t.pending) return { text: `${b(w.tx)} ${code(short(t.hash))}\n${w.pending}`, kb: [[btn("Explorer", explorer)]] };
  const ev = t.events.map((e) => {
    const a = e.args, x = amount(e, usdg);
    switch (e.event) {
      case "Transfer": return `${esc(L(a.from))} → ${esc(L(a.to))}${x}`;
      case "Approval": return `Approval: ${esc(L(a.owner))} allowed ${esc(L(a.spender))}${x}`;
      case "JobCreated": return `Job funded in escrow:${x}`;
      case "JobAssigned": return `Job assigned to ${esc(L(a.worker))}`;
      case "JobSubmitted": return "Work submitted";
      case "JobAttested": return `Verification result: ${a.passed ? "passed" : "rejected"}`;
      case "JobReleased": return `Escrow released${x} to ${esc(L(a.worker))}`;
      case "JobRefunded": return `Escrow refunded${x} to the client ${esc(L(a.client))}`;
      case "JobDisputed": return "Job disputed";
      case "JobResolved": return `Dispute resolved: ${(Number(a.workerAmount) / 1e6).toFixed(2)} to the agent, ${(Number(a.clientAmount) / 1e6).toFixed(2)} to the client`;
      case "Deposited": return `Vault deposit${x}`;
      case "Withdrawn": return `Owner withdrawal${x} to ${esc(L(a.to))}`;
      case "Paid": return `Vault paid${x} to ${esc(L(a.payee))}`;
      case "JobFunded": return `Vault funded a job${x}`;
      case "PermissionGranted": return `Spending permission signed: ${(Number(a.perTx) / 1e6).toFixed(2)} per spend, ${(Number(a.daily) / 1e6).toFixed(2)} a day, ${(Number(a.total) / 1e6).toFixed(2)} total`;
      case "PermissionRevoked": return "Spending permission revoked";
      case "VaultCreated": return `Vault created: ${esc(short(a.vault))}`;
      case "Retired": return "Vault retired";
      default: return esc(e.event);
    }
  });
  const lines = [
    `${b(w.tx)} ${code(short(t.hash))}`,
    `${w.status_}: ${b(t.status)} · ${w.block} ${t.block}${t.time ? ` · ${esc(t.time.slice(0, 16).replace("T", " "))} UTC` : ""}`,
    `${w.from}: ${esc(L(t.from))} · ${w.to}: ${esc(L(t.to))}`,
    "",
    b(w.events),
    ...(ev.length ? ev.map((e) => `• ${e}`) : [w.noevents]),
  ];
  return { text: lines.join("\n"), kb: [[btn("Explorer", explorer)]] };
}
