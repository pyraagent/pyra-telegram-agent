import { test } from "node:test";
import assert from "node:assert/strict";
import { decodeLog, isTxHash, makeChain } from "../src/chain.mjs";
import { txCard } from "../src/cards.mjs";

const USDG = "0x5fc5360d0400a0fd4f2af552add042d716f1d168";
const ESCROW = "0x0757c1c8180dfac066d6596421150a53d84545bd";
const pad = (a) => "0x" + a.slice(2).toLowerCase().padStart(64, "0");
const amt = (n) => "0x" + BigInt(n).toString(16).padStart(64, "0");

// The real logs of job 888c2460's refund, 0x9ffa47e2...f842, as the RPC returned them.
const refundLogs = [
  { address: USDG, topics: ["0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef", pad(ESCROW), pad("0x961eC701E6f891CA31F78B661E95b5e810EC2EDc")], data: amt(3_200_000) },
  { address: ESCROW, topics: ["0xa29cbf249cfa7f4623dd9da8fb1b5a81ce77895327f92a86a8539d4b823333a6", "0x97b5860b5d7bb4bdbd743536fc0000000000000000000000000000000000abcd", pad("0x961eC701E6f891CA31F78B661E95b5e810EC2EDc")], data: amt(3_200_000) },
];

test("decodes USDG transfers and escrow refunds", () => {
  const [t, r] = refundLogs.map(decodeLog);
  assert.equal(t.event, "Transfer");
  assert.equal(t.args.from, ESCROW);
  assert.equal(t.args.value, "3200000");
  assert.equal(r.event, "JobRefunded");
  assert.equal(r.args.client, "0x961ec701e6f891ca31f78b661e95b5e810ec2edc");
  assert.equal(r.args.amount, "3200000");
  assert.equal(decodeLog({ address: USDG, topics: ["0x1234"], data: "0x" }), null);
});

test("decodes bools and several data words", () => {
  const att = decodeLog({ address: ESCROW, topics: ["0x37cad894916de93701421655ff4cec0c4cbe37b0acb7129bd5319a893f694c60", amt(1)], data: "0x" + "1".padStart(64, "0") + "ab".padStart(64, "0") });
  assert.equal(att.args.passed, true);
  const perm = decodeLog({ address: ESCROW, topics: ["0x8b5116d906ff18148a0affaf894218b30c87fc40ce4ea1ab5e692bb996571619", pad("0x68f265D45029F9dA793997d9A4ccE0bE79594c6a")], data: "0x" + [1796886763, 500000, 1250000, 5000000, 300].map((n) => BigInt(n).toString(16).padStart(64, "0")).join("") });
  assert.deepEqual([perm.args.perTx, perm.args.daily, perm.args.total, perm.args.maxImpactBps], ["500000", "1250000", "5000000", "300"]);
});

test("tx lookup uses only read methods and builds a readable card", async () => {
  const calls = [];
  const fakeFetch = async (_url, init) => {
    const { method } = JSON.parse(init.body);
    calls.push(method);
    const result = method === "eth_getTransactionByHash" ? { from: "0x68f265d45029f9da793997d9a4cce0be79594c6a", to: ESCROW }
      : method === "eth_getTransactionReceipt" ? { status: "0x1", blockNumber: "0x7661a85", gasUsed: "0x1234", from: "0x68f265d45029f9da793997d9a4cce0be79594c6a", to: ESCROW, logs: refundLogs }
      : { timestamp: "0x6927a0cf" };
    return { json: async () => ({ jsonrpc: "2.0", id: 1, result }) };
  };
  const real = globalThis.fetch;
  globalThis.fetch = fakeFetch;
  try {
    const labels = { [ESCROW]: "PYRA escrow", [USDG]: "USDG token", "0x68f265d45029f9da793997d9a4cce0be79594c6a": "PYRA operator" };
    const c = makeChain({ rpc: "https://rpc.test", labels: () => labels });
    const t = await c.tx("0x9ffa47e2293fc0cee0911347ccc6fd560d4697803735c1fd42d8db106ce9f842");
    assert.deepEqual([...new Set(calls)].sort(), ["eth_getBlockByNumber", "eth_getTransactionByHash", "eth_getTransactionReceipt"]);
    assert.equal(t.status, "success");
    assert.equal(t.to_label, "PYRA escrow");
    const card = txCard(t, labels, USDG, "en");
    assert.match(card.text, /Escrow refunded 3\.200000 USDG to the client/);
    assert.match(card.text, /PYRA escrow → 0x961ec7…/);
    assert.equal(card.kb[0][0].url, "https://robinhoodchain.blockscout.com/tx/0x9ffa47e2293fc0cee0911347ccc6fd560d4697803735c1fd42d8db106ce9f842");
  } finally { globalThis.fetch = real; }
});

test("hash validation", () => {
  assert.ok(isTxHash("0x" + "a".repeat(64)));
  assert.equal(isTxHash("0x" + "a".repeat(63)), false);
  assert.equal(isTxHash("0x" + "g".repeat(64)), false);
});
