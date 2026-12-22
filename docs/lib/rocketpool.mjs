// Zero-backend Rocket Pool Saturn 1 Ethereum Mainnet RPC client.
// Resolves all contract addresses trustlessly from RocketStorage on Ethereum Mainnet.

import { keccak256Hex, selector } from "./keccak.mjs";

export const ROCKET_STORAGE_MAINNET = "0x1d8f8f00cfa6758d7bE78336684788Fb0ee0Fa46";

export const DEFAULT_RPCS = [
  { id: "publicnode", label: "PublicNode (Mainnet)", url: "https://ethereum-rpc.publicnode.com" },
  { id: "drpc", label: "dRPC (Mainnet)", url: "https://eth.drpc.org" },
  { id: "flashbots", label: "Flashbots Protect", url: "https://rpc.flashbots.net" },
];

export const CORE_CONTRACT_NAMES = [
  "rocketTokenRETH",
  "rocketTokenRPL",
  "rocketDepositPool",
  "rocketNetworkPrices",
  "rocketNetworkBalances",
  "rocketNodeManager",
  "rocketMinipoolManager",
  "rocketMegapoolManager",
  "rocketMegapoolFactory",
  "rocketDAOProtocolSettingsDeposit",
  "rocketDAOProtocolSettingsNode",
  "rocketDAOProtocolSettingsMegapool",
  "rocketDAOProtocolSettingsNetwork",
];

const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";

export function isValidAddress(addr) {
  return typeof addr === "string" && /^0x[0-9a-fA-F]{40}$/.test(addr.trim());
}

export function padAddress(addr) {
  return addr.trim().toLowerCase().replace(/^0x/, "").padStart(64, "0");
}

export function padUint256(n) {
  return BigInt(n).toString(16).padStart(64, "0");
}

export function decodeUint256(hex) {
  if (!hex || hex === "0x") return 0n;
  return BigInt(hex);
}

export function decodeAddress(hex) {
  if (!hex || hex.length < 42) return ZERO_ADDRESS;
  return "0x" + hex.slice(-40).toLowerCase();
}

export function decodeString(hex) {
  if (!hex || hex === "0x" || hex.length < 130) return "";
  const clean = hex.slice(2);
  const offsetBytes = parseInt(clean.slice(0, 64), 16);
  const lenPos = offsetBytes * 2;
  const strLen = parseInt(clean.slice(lenPos, lenPos + 64), 16);
  const dataHex = clean.slice(lenPos + 64, lenPos + 64 + strLen * 2);
  const bytes = new Uint8Array(strLen);
  for (let i = 0; i < strLen; i++) {
    bytes[i] = parseInt(dataHex.slice(i * 2, i * 2 + 2), 16);
  }
  return new TextDecoder().decode(bytes);
}

export function decodeUintArray(hex) {
  if (!hex || hex === "0x" || hex.length < 130) return [];
  const clean = hex.slice(2);
  const offsetBytes = parseInt(clean.slice(0, 64), 16);
  const lenPos = offsetBytes * 2;
  const count = parseInt(clean.slice(lenPos, lenPos + 64), 16);
  const items = [];
  for (let i = 0; i < count; i++) {
    const start = lenPos + 64 + i * 64;
    items.push(BigInt("0x" + clean.slice(start, start + 64)));
  }
  return items;
}

export function weiToEth(wei) {
  const big = typeof wei === "bigint" ? wei : BigInt(wei || 0);
  const whole = big / 1000000000000000000n;
  const frac = big % 1000000000000000000n;
  return Number(whole) + Number(frac) / 1e18;
}

export function storageKeyForContract(name) {
  return keccak256Hex("contract.address" + name).slice(2);
}

export async function rpcBatch(rpcUrl, requests, fetchImpl = fetch) {
  const chunks = [];
  const CHUNK_SIZE = 10;
  for (let i = 0; i < requests.length; i += CHUNK_SIZE) {
    chunks.push(requests.slice(i, i + CHUNK_SIZE));
  }
  const allResults = [];
  for (const chunk of chunks) {
    const payload = chunk.map((req, idx) => ({
      jsonrpc: "2.0",
      id: idx + 1,
      method: req.method,
      params: req.params,
    }));
    const resp = await fetchImpl(rpcUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    if (!resp.ok) {
      throw new Error(`RPC HTTP ${resp.status} from ${rpcUrl}`);
    }
    const json = await resp.json();
    const arr = Array.isArray(json) ? json : [json];
    arr.sort((a, b) => a.id - b.id);
    for (const item of arr) {
      allResults.push(item.error ? null : item.result);
    }
  }
  return allResults;
}

export async function resolveRocketContracts(rpcUrl, fetchImpl = fetch) {
  const getAddrSel = selector("getAddress(bytes32)");
  const calls = CORE_CONTRACT_NAMES.map((name) => ({
    method: "eth_call",
    params: [{ to: ROCKET_STORAGE_MAINNET, data: getAddrSel + storageKeyForContract(name) }, "latest"],
  }));
  const results = await rpcBatch(rpcUrl, calls, fetchImpl);
  const contracts = {};
  CORE_CONTRACT_NAMES.forEach((name, idx) => {
    contracts[name] = decodeAddress(results[idx]);
  });
  return contracts;
}

export async function fetchProtocolTelemetry(rpcUrl, fetchImpl = fetch) {
  const started = Date.now();
  const contracts = await resolveRocketContracts(rpcUrl, fetchImpl);

  const calls = [
    { method: "eth_blockNumber", params: [] },
    { method: "eth_call", params: [{ to: contracts.rocketTokenRETH, data: selector("getExchangeRate()") }, "latest"] },
    { method: "eth_call", params: [{ to: contracts.rocketTokenRETH, data: selector("totalSupply()") }, "latest"] },
    { method: "eth_call", params: [{ to: contracts.rocketDepositPool, data: selector("getBalance()") }, "latest"] },
    { method: "eth_call", params: [{ to: contracts.rocketDepositPool, data: selector("getNodeBalance()") }, "latest"] },
    { method: "eth_call", params: [{ to: contracts.rocketDepositPool, data: selector("getMaximumDepositAmount()") }, "latest"] },
    { method: "eth_call", params: [{ to: contracts.rocketNetworkPrices, data: selector("getRPLPrice()") }, "latest"] },
    { method: "eth_call", params: [{ to: contracts.rocketNetworkBalances, data: selector("getTotalETHBalance()") }, "latest"] },
    { method: "eth_call", params: [{ to: contracts.rocketNetworkBalances, data: selector("getStakingETHBalance()") }, "latest"] },
    { method: "eth_call", params: [{ to: contracts.rocketNodeManager, data: selector("getNodeCount()") }, "latest"] },
    { method: "eth_call", params: [{ to: contracts.rocketMinipoolManager, data: selector("getActiveMinipoolCount()") }, "latest"] },
    { method: "eth_call", params: [{ to: contracts.rocketMinipoolManager, data: selector("getMinipoolCount()") }, "latest"] },
    { method: "eth_call", params: [{ to: contracts.rocketMegapoolManager, data: selector("getValidatorCount()") }, "latest"] },
    { method: "eth_call", params: [{ to: contracts.rocketDAOProtocolSettingsNetwork, data: selector("getNodeShare()") }, "latest"] },
    { method: "eth_call", params: [{ to: contracts.rocketDAOProtocolSettingsNetwork, data: selector("getVoterShare()") }, "latest"] },
    { method: "eth_call", params: [{ to: contracts.rocketDAOProtocolSettingsNetwork, data: selector("getRethCommission()") }, "latest"] },
    { method: "eth_call", params: [{ to: contracts.rocketDAOProtocolSettingsNode, data: selector("getBaseBondArray()") }, "latest"] },
    { method: "eth_call", params: [{ to: contracts.rocketDAOProtocolSettingsMegapool, data: selector("getTimeBeforeDissolve()") }, "latest"] },
  ];

  const r = await rpcBatch(rpcUrl, calls, fetchImpl);
  const latencyMs = Date.now() - started;

  const blockNumber = Number(decodeUint256(r[0]));
  const rethExchangeRate = weiToEth(decodeUint256(r[1]));
  const rethTotalSupply = weiToEth(decodeUint256(r[2]));
  const depositPoolBalanceEth = weiToEth(decodeUint256(r[3]));
  const depositPoolNodeBalanceEth = weiToEth(decodeUint256(r[4]));
  const maxDepositAmountEth = weiToEth(decodeUint256(r[5]));
  const rplEthPrice = weiToEth(decodeUint256(r[6]));
  const totalEthBalance = weiToEth(decodeUint256(r[7]));
  const stakingEthBalance = weiToEth(decodeUint256(r[8]));
  const nodeCount = Number(decodeUint256(r[9]));
  const activeMinipoolCount = Number(decodeUint256(r[10]));
  const totalMinipoolCount = Number(decodeUint256(r[11]));
  const megapoolValidatorCount = Number(decodeUint256(r[12]));
  const nodeSharePct = weiToEth(decodeUint256(r[13])) * 100;
  const voterSharePct = weiToEth(decodeUint256(r[14])) * 100;
  const rethCommissionPct = weiToEth(decodeUint256(r[15])) * 100;
  const baseBondArrayEth = decodeUintArray(r[16]).map((v) => weiToEth(v));
  const megapoolDissolveDays = Number(decodeUint256(r[17])) / 86400;

  const totalActiveValidators = activeMinipoolCount + megapoolValidatorCount;
  const megapoolSharePct = totalActiveValidators > 0
    ? (megapoolValidatorCount / totalActiveValidators) * 100
    : 0;

  return {
    rpcUrl,
    latencyMs,
    fetchedAt: new Date().toISOString(),
    blockNumber,
    rocketStorage: ROCKET_STORAGE_MAINNET,
    contracts,
    metrics: {
      rethExchangeRate,
      rethTotalSupply,
      rethTvlEth: rethTotalSupply * rethExchangeRate,
      depositPoolBalanceEth,
      depositPoolNodeBalanceEth,
      maxDepositAmountEth,
      rplEthPrice,
      totalEthBalance,
      stakingEthBalance,
      nodeCount,
      activeMinipoolCount,
      totalMinipoolCount,
      megapoolValidatorCount,
      totalActiveValidators,
      megapoolSharePct,
      nodeSharePct,
      voterSharePct,
      rethCommissionPct,
      baseBondArrayEth: baseBondArrayEth.length ? baseBondArrayEth : [4, 4, 8],
      megapoolDissolveDays,
    },
  };
}

export async function inspectNodeOperator(rpcUrl, nodeAddress, contractsInput = null, fetchImpl = fetch) {
  if (!isValidAddress(nodeAddress)) {
    throw new Error("Invalid Ethereum address format (expected 0x + 40 hex chars).");
  }
  const addr = nodeAddress.trim().toLowerCase();
  const contracts = contractsInput || (await resolveRocketContracts(rpcUrl, fetchImpl));
  const padded = padAddress(addr);

  const calls = [
    { method: "eth_getBalance", params: [addr, "latest"] },
    { method: "eth_call", params: [{ to: contracts.rocketNodeManager, data: selector("getNodeExists(address)") + padded }, "latest"] },
    { method: "eth_call", params: [{ to: contracts.rocketNodeManager, data: selector("getNodeTimezoneLocation(address)") + padded }, "latest"] },
    { method: "eth_call", params: [{ to: contracts.rocketMinipoolManager, data: selector("getNodeMinipoolCount(address)") + padded }, "latest"] },
    { method: "eth_call", params: [{ to: contracts.rocketNodeManager, data: selector("getMegapoolAddress(address)") + padded }, "latest"] },
    { method: "eth_call", params: [{ to: contracts.rocketMegapoolFactory, data: selector("getExpectedAddress(address)") + padded }, "latest"] },
    { method: "eth_call", params: [{ to: contracts.rocketTokenRPL, data: selector("balanceOf(address)") + padded }, "latest"] },
    { method: "eth_call", params: [{ to: contracts.rocketTokenRETH, data: selector("balanceOf(address)") + padded }, "latest"] },
  ];

  const r = await rpcBatch(rpcUrl, calls, fetchImpl);
  const ethBalance = weiToEth(decodeUint256(r[0]));
  const exists = decodeUint256(r[1]) === 1n;
  const timezone = decodeString(r[2]) || "Unregistered";
  const minipoolCount = Number(decodeUint256(r[3]));
  const deployedMegapool = decodeAddress(r[4]);
  const expectedMegapool = decodeAddress(r[5]);
  const rplWalletBalance = weiToEth(decodeUint256(r[6]));
  const rethWalletBalance = weiToEth(decodeUint256(r[7]));
  const hasMegapool = deployedMegapool !== ZERO_ADDRESS;

  let megapoolState = null;
  if (hasMegapool) {
    const mgCalls = [
      { method: "eth_getBalance", params: [deployedMegapool, "latest"] },
      { method: "eth_call", params: [{ to: deployedMegapool, data: selector("getActiveValidatorCount()") }, "latest"] },
      { method: "eth_call", params: [{ to: deployedMegapool, data: selector("getNodeBond()") }, "latest"] },
      { method: "eth_call", params: [{ to: deployedMegapool, data: selector("getUserCapital()") }, "latest"] },
    ];
    const mg = await rpcBatch(rpcUrl, mgCalls, fetchImpl);
    megapoolState = {
      address: deployedMegapool,
      ethBalance: weiToEth(decodeUint256(mg[0])),
      activeValidators: Number(decodeUint256(mg[1])),
      nodeBondEth: weiToEth(decodeUint256(mg[2])),
      userCapitalEth: weiToEth(decodeUint256(mg[3])),
    };
  }

  return {
    address: addr,
    exists,
    timezone,
    ethBalance,
    rplWalletBalance,
    rethWalletBalance,
    minipoolCount,
    hasMegapool,
    deployedMegapool: hasMegapool ? deployedMegapool : null,
    expectedMegapool,
    megapoolState,
  };
}

export async function fetchWithFailover(rpcUrls, fn) {
  let lastError = null;
  for (const url of rpcUrls) {
    try {
      return await fn(url);
    } catch (err) {
      lastError = err;
    }
  }
  throw lastError || new Error("All Ethereum RPC endpoints failed.");
}
