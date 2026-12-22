import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  DEFAULT_RPCS,
  ROCKET_STORAGE_MAINNET,
  fetchProtocolTelemetry,
  fetchWithFailover,
  inspectNodeOperator,
  rpcBatch,
} from "../docs/lib/rocketpool.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outPath = path.resolve(__dirname, "../docs/live-proof.json");

const SAMPLE_MAINNET_NODE = "0xfe1f75e8e3c4516c8526911f9cec0f0570588aea";

async function main() {
  const urls = DEFAULT_RPCS.map((r) => r.url);
  const telemetry = await fetchWithFailover(urls, (url) => fetchProtocolTelemetry(url));

  const codeCheck = await rpcBatch(telemetry.rpcUrl, [
    { method: "eth_getCode", params: [ROCKET_STORAGE_MAINNET, "latest"] },
    { method: "eth_getCode", params: [telemetry.contracts.rocketTokenRETH, "latest"] },
    { method: "eth_getCode", params: [telemetry.contracts.rocketMegapoolManager, "latest"] },
  ]);

  const sampleNode = await inspectNodeOperator(
    telemetry.rpcUrl,
    SAMPLE_MAINNET_NODE,
    telemetry.contracts
  );

  const proof = {
    schema: "rocketscope.live-proof.v1",
    chain: "ethereum-mainnet",
    chainId: 1,
    verifiedAtUtc: telemetry.fetchedAt,
    rpcEndpoint: telemetry.rpcUrl,
    rpcLatencyMs: telemetry.latencyMs,
    blockNumber: telemetry.blockNumber,
    rocketStorage: ROCKET_STORAGE_MAINNET,
    bytecodeVerified: {
      rocketStorageBytes: codeCheck[0] ? (codeCheck[0].length - 2) / 2 : 0,
      rocketTokenRETHBytes: codeCheck[1] ? (codeCheck[1].length - 2) / 2 : 0,
      rocketMegapoolManagerBytes: codeCheck[2] ? (codeCheck[2].length - 2) / 2 : 0,
    },
    resolvedContracts: telemetry.contracts,
    protocolMetrics: telemetry.metrics,
    sampleNodeVerification: sampleNode,
  };

  fs.writeFileSync(outPath, JSON.stringify(proof, null, 2) + "\n", "utf8");
  console.log(
    `Wrote live-proof.json | block=${proof.blockNumber} | rETH/ETH=${proof.protocolMetrics.rethExchangeRate.toFixed(6)} | megapoolValidators=${proof.protocolMetrics.megapoolValidatorCount} | baseBonds=${JSON.stringify(proof.protocolMetrics.baseBondArrayEth)}`
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
