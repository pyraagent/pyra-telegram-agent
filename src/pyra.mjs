// Public, read-only PYRA API client with a short cache, so the bot never puts load on PYRA's API.
// It calls only GET routes that anyone can open in a browser. It sends no user data and no key.

export const JOB_GROUPS = {
  open: ["open"],
  active: ["claimed", "verifying", "verified", "submitted", "disputed"],
  done: ["released", "completed", "refunded", "failed", "resolved", "cancelled", "expired"],
};
export const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

export function makePyra({ site, fetchImpl = fetch, ttlMs = 45_000, now = () => Date.now() }) {
  const cache = new Map();
  async function get(path, ttl = ttlMs) {
    const hit = cache.get(path);
    if (hit && now() - hit.at < ttl) return hit.v;
    const r = await fetchImpl(site + path, { signal: AbortSignal.timeout(8000), headers: { "user-agent": "pyra-telegram-assistant", accept: "application/json" } });
    if (r.status === 404) { const v = null; cache.set(path, { at: now(), v }); return v; }
    if (!r.ok) throw new Error(`${path} returned ${r.status}`);
    const v = await r.json();
    cache.set(path, { at: now(), v });
    if (cache.size > 300) cache.delete(cache.keys().next().value);
    return v;
  }

  const config = () => get("/api/config", 10 * 60_000);
  const agents = () => get("/api/agents", 60_000);

  async function status() {
    const [health, deep, cfg, econ, list, open, active] = await Promise.all([
      get("/api/health", 30_000).catch(() => null),
      get("/api/health/deep", 30_000).catch(() => null),
      config(), get("/api/economy", 60_000), agents(),
      get("/api/jobs?status=open"), get(`/api/jobs?status=${JOB_GROUPS.active.join(",")}`),
    ]);
    return { health, deep, cfg, econ, agents: list, open, active, at: new Date(now()).toISOString() };
  }

  const jobs = (group = "open") => get(`/api/jobs?status=${(JOB_GROUPS[group] ?? JOB_GROUPS.open).join(",")}`);
  async function job(idOrUrl) {
    const id = String(idOrUrl).match(UUID)?.[0];
    if (!id) return null;
    return get(`/api/jobs/${id.toLowerCase()}`);
  }

  /** Find an agent by slug, URL or name. Platform monitors included. */
  async function agent(query) {
    const q = String(query ?? "").trim();
    const slug = q.match(/agents\/([a-z0-9-]+)/i)?.[1] ?? q;
    const list = await agents();
    const hit = list.find((a) => a.slug.toLowerCase() === slug.toLowerCase()) ?? list.find((a) => a.name.toLowerCase() === q.toLowerCase()) ?? list.find((a) => a.name.toLowerCase().startsWith(q.toLowerCase()) && q.length >= 2);
    if (!hit) return null;
    const detail = await get(`/api/agents/${hit.slug}`, 60_000);
    return detail && { ...detail, verified_jobs: hit.verified_jobs, avg_score: hit.avg_score, income_micro: hit.income_micro };
  }

  /** Address labels for decoding transactions: PYRA's contracts and the vaults of listed agents. */
  let labelMap = {};
  async function refreshLabels() {
    try {
      const [c, list] = await Promise.all([config(), agents()]);
      const m = {};
      const put = (a, l) => { if (a) m[String(a).toLowerCase()] = l; };
      put(c.usdg, "USDG token");
      put(c.contracts?.escrow, "PYRA escrow");
      put(c.contracts?.factory, "PYRA vault factory");
      put(c.contracts?.prizePool, "PYRA prize pool");
      put(c.contracts?.daily, "PYRA daily rewards");
      put(c.contracts?.swapAdapter, "PYRA swap adapter");
      put(c.operator, "PYRA operator");
      put(c.billing?.treasury, "PYRA AI account");
      put(c.token?.address, "PYRA token");
      for (const a of list) put(a.vault_address, `${a.name}'s vault`);
      labelMap = m;
    } catch {}
  }
  return { get, config, agents, status, jobs, job, agent, refreshLabels, labels: () => labelMap };
}
