import test from "node:test";
import assert from "node:assert/strict";
import { keccak256Hex, selector } from "../docs/lib/keccak.mjs";
import { calculateBondSchedule, simulateNodeEconomics } from "../docs/lib/calculator.mjs";
import {
  DEFAULT_RPCS,
  ROCKET_STORAGE_MAINNET,
  decodeAddress,
  decodeUint256,
  decodeUintArray,
  fetchProtocolTelemetry,
  fetchWithFailover,
  inspectNodeOperator,
  isValidAddress,
  weiToEth,
} from "../docs/lib/rocketpool.mjs";

test("Keccak-256 matches Ethereum canonical test vectors", () => {
  assert.equal(
    keccak256Hex(""),
    "0xc5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470"
  );
  assert.equal(selector("getExchangeRate()"), "0xe6aa216c");
  assert.equal(selector("getAddress(bytes32)"), "0x21f8a721");
  assert.equal(selector("totalSupply()"), "0x18160ddd");
});

test("ABI decoders and validators behave deterministically", () => {
  assert.equal(isValidAddress(ROCKET_STORAGE_MAINNET), true);
  assert.equal(isValidAddress("0x1234"), false);
  assert.equal(
    decodeAddress("0x000000000000000000000000ae78736cd615f374d3085123a210448e74fc6393"),
    "0xae78736cd615f374d3085123a210448e74fc6393"
  );
  assert.equal(decodeUint256("0xde0b6b3a7640000"), 1000000000000000000n);
  assert.equal(weiToEth(1500000000000000000n), 1.5);
  const encodedArr =
    "0x" +
    "0000000000000000000000000000000000000000000000000000000000000020" +
    "0000000000000000000000000000000000000000000000000000000000000002" +
    "0000000000000000000000000000000000000000000000003782dace9d900000" +
    "0000000000000000000000000000000000000000000000006f05b59d3b200000";
  const arr = decodeUintArray(encodedArr).map(weiToEth);
  assert.deepEqual(arr, [4, 8]);
});

test("Saturn 1 bond schedule and migration economics produce higher capital efficiency", () => {
  const sched = calculateBondSchedule(4, 4, 2, 8);
  assert.equal(sched.reducedCount, 2);
  assert.equal(sched.standardCount, 2);
  assert.equal(sched.totalBondEth, 24);
  assert.equal(sched.borrowedEth, 104);
  assert.equal(sched.totalStakedEth, 128);

  const sim = simulateNodeEconomics({
    ethCapital: 16,
    baseEthAprPct: 3.2,
    nodeSharePct: 5.0,
    voterSharePct: 9.0,
    legacyCommissionPct: 14.0,
    rplStaked: 1000,
    rplEthPrice: 0.00065,
    migrationGasEth: 0.015,
    exitQueueDays: 5,
  });

  // 16 ETH -> 3 Saturn 1 Megapool validators (4 + 4 + 8 ETH) vs 2 Legacy 8 ETH minipools vs 1 Legacy 16 ETH minipool
  assert.equal(sim.megapool.validators, 3);
  assert.equal(sim.minipool8.validators, 2);
  assert.equal(sim.minipool16.validators, 1);
  assert.ok(sim.megapool.aprPct > sim.reth.aprPct, "Megapool APR must exceed passive rETH APR");
  assert.ok(sim.megapool.borrowedEth > sim.minipool8.borrowedEth, "Megapool unlocks more borrowed ETH");
});

test("Live Ethereum Mainnet RPC resolves RocketStorage and reads Saturn 1 state", async () => {
  const urls = DEFAULT_RPCS.map((r) => r.url);
  const telemetry = await fetchWithFailover(urls, (url) => fetchProtocolTelemetry(url));

  assert.ok(telemetry.blockNumber > 20_000_000, "Block number should be live Mainnet");
  assert.equal(telemetry.contracts.rocketTokenRETH, "0xae78736cd615f374d3085123a210448e74fc6393");
  assert.ok(telemetry.metrics.rethExchangeRate > 1.1, "rETH/ETH exchange rate must exceed 1.1");
  assert.ok(telemetry.metrics.rethTotalSupply > 100_000, "rETH supply must exceed 100k");
  assert.ok(telemetry.metrics.nodeCount > 3_000, "Node count must exceed 3,000");
  assert.ok(telemetry.metrics.megapoolValidatorCount > 100, "Saturn 1 Megapool validator count must be live");
  assert.ok(telemetry.metrics.nodeSharePct > 0 && telemetry.metrics.rethCommissionPct > 0);

  // Verify live node lookup on a real registered mainnet node
  const node = await inspectNodeOperator(
    telemetry.rpcUrl,
    "0xfe1f75e8e3c4516c8526911f9cec0f0570588aea",
    telemetry.contracts
  );
  assert.equal(node.exists, true);
  assert.ok(isValidAddress(node.expectedMegapool));
});
