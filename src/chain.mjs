// Read-only Robinhood Chain lookups over public JSON-RPC: a receipt, its status, and PYRA events decoded.
// It only calls eth_getTransactionReceipt, eth_getTransactionByHash and eth_getBlockByNumber. It never signs or sends.

const EVENTS = {
  "0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef": "Transfer(address indexed from, address indexed to, uint256 value)",
  "0x8c5be1e5ebec7d5bd14f71427d1e84f3dd0314c0f7b2291e5b200ac8c7c3b925": "Approval(address indexed owner, address indexed spender, uint256 value)",
  "0x73a19dd210f1a7f902193214c0ee91dd35ee5b4d920cba8d519eca65a7b488ca": "Deposited(address indexed from, uint256 amount, uint256 principal)",
  "0x91fb9d98b786c57d74c099ccd2beca1739e9f6a81fb49001ca465c4b7591bbe2": "Withdrawn(address indexed token, address indexed to, uint256 amount, uint256 principal)",
  "0x8b5116d906ff18148a0affaf894218b30c87fc40ce4ea1ab5e692bb996571619": "PermissionGranted(address indexed operator, uint64 expiresAt, uint128 perTx, uint128 daily, uint128 total, uint16 maxImpactBps)",
  "0x3541f93cbae8c4be65491b824efe1570976e740b18c6aa441db5291f4de4c921": "PermissionRevoked(address indexed operator)",
  "0x035f6e75c72a95350cabcd5914215a5f5a5e96c779308f343cae5da3f13a7f01": "Paid(address indexed payee, uint256 amount, bytes32 indexed ref)",
  "0x471b4acde832c4dec051f5cd13c3e5269c5ac177e1f757aa28b742229c5123cd": "JobFunded(address indexed escrow, bytes32 indexed jobId, uint256 amount, bytes32 indexed ref)",
  "0xc15f68f0a72806ff3f8bf2435385a67c4c22413f1c7931ef7bcea718e6ffcf03": "Retired()",
  "0x5fc82289990be1fbf29d342f6783ce37256c887a0a9d9f32a24c95a9b991a4ef": "VaultCreated(address indexed owner, bytes32 indexed agentId, address vault)",
  "0x6782796622cc94fe81fdeb5f13a571f0536c6a673c8e1b61f692aacf0e0f2d0e": "JobCreated(bytes32 indexed jobId, address indexed client, uint256 amount, uint64 deadline, uint32 reviewPeriod, bytes32 specHash)",
  "0x6d9400c77bd5f18f64fd64198f82de05854b956caf8412288278cf378bf3a420": "JobAssigned(bytes32 indexed jobId, address indexed worker)",
  "0xf7a40410c7391bef553113a99685aacbe58c8563547ec9a8b610c70fea00b1ce": "JobSubmitted(bytes32 indexed jobId, bytes32 evidenceHash)",
  "0x37cad894916de93701421655ff4cec0c4cbe37b0acb7129bd5319a893f694c60": "JobAttested(bytes32 indexed jobId, bool passed, bytes32 reportHash)",
  "0x69dc5b5b0868890e5d51ac77964293ac42461990f49816061b0e058819f37e9e": "JobReleased(bytes32 indexed jobId, address indexed worker, uint256 amount)",
  "0xa29cbf249cfa7f4623dd9da8fb1b5a81ce77895327f92a86a8539d4b823333a6": "JobRefunded(bytes32 indexed jobId, address indexed client, uint256 amount)",
  "0x255e0866e15cf1b27945aea684f8e537ba1e43e1a35ed8a74c102ef9c0ea195f": "JobDisputed(bytes32 indexed jobId)",
  "0xcc6634048644b569edb6f0c7e2b1bc229dbb1c886997c105101cb1e4ace94a58": "JobResolved(bytes32 indexed jobId, uint256 workerAmount, uint256 clientAmount)",
};

/** Parse "Name(type indexed a, type b)" into { name, params: [{ type, indexed, name }] }. */
function sig(s) {
  const name = s.slice(0, s.indexOf("("));
  const inner = s.slice(s.indexOf("(") + 1, -1).trim();
  const params = inner ? inner.split(",").map((p) => { const w = p.trim().split(/\s+/); return { type: w[0], indexed: w.includes("indexed"), name: w[w.length - 1] }; }) : [];
  return { name, params };
}

const word = (hex) => BigInt("0x" + (hex || "0"));
function value(type, hex) {
  if (type === "address") return "0x" + hex.slice(-40);
  if (type === "bool") return word(hex) !== 0n;
  if (type.startsWith("uint")) return word(hex).toString();
  return "0x" + hex;
}

/** Decode one log if it is an event PYRA uses. Static types only, which is all these events have. */
export function decodeLog(log) {
  const s = EVENTS[log.topics?.[0]];
  if (!s) return null;
  const { name, params } = sig(s);
  const data = (log.data || "0x").slice(2);
  const args = {};
  let t = 1, d = 0;
  for (const p of params) {
    if (p.indexed) { args[p.name] = value(p.type, (log.topics[t++] || "0x").slice(2).padStart(64, "0")); continue; }
    args[p.name] = value(p.type, data.slice(d * 64, d * 64 + 64)); d++;
  }
  return { event: name, address: log.address.toLowerCase(), args };
}

export const isTxHash = (s) => /^0x[0-9a-fA-F]{64}$/.test(s);

export function makeChain({ rpc, labels, timeoutMs = 8000 }) {
  let id = 0;
  async function call(method, params) {
    const r = await fetch(rpc, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }), signal: AbortSignal.timeout(timeoutMs) });
    const j = await r.json();
    if (j.error) throw new Error(j.error.message || "rpc error");
    return j.result;
  }
  const label = (a) => (a ? labels()[a.toLowerCase()] ?? null : null);

  /** Everything the chain says about one transaction, in plain fields. */
  async function tx(hash) {
    if (!isTxHash(hash)) return { error: "not a transaction hash" };
    const [t, r] = await Promise.all([call("eth_getTransactionByHash", [hash]), call("eth_getTransactionReceipt", [hash])]);
    if (!t) return { hash, found: false };
    if (!r) return { hash, found: true, pending: true, from: t.from, to: t.to, to_label: label(t.to) };
    const block = await call("eth_getBlockByNumber", [r.blockNumber, false]).catch(() => null);
    const events = r.logs.map(decodeLog).filter(Boolean).map((e) => ({ ...e, contract_label: label(e.address) }));
    return {
      hash, found: true, pending: false,
      status: r.status === "0x1" ? "success" : "reverted",
      block: Number(BigInt(r.blockNumber)),
      time: block ? new Date(Number(BigInt(block.timestamp)) * 1000).toISOString() : null,
      from: r.from, from_label: label(r.from), to: r.to, to_label: label(r.to),
      gas_used: Number(BigInt(r.gasUsed)),
      events,
      other_logs: r.logs.length - events.length,
    };
  }
  return { tx };
}
