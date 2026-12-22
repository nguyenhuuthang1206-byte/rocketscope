import {
  DEFAULT_RPCS,
  ROCKET_STORAGE_MAINNET,
  fetchProtocolTelemetry,
  fetchWithFailover,
  inspectNodeOperator,
} from "./lib/rocketpool.mjs";
import { simulateNodeEconomics } from "./lib/calculator.mjs";

const state = {
  telemetry: null,
  activeRpcUrl: DEFAULT_RPCS[0].url,
};

const $ = (id) => document.getElementById(id);

function fmt(n, digits = 2) {
  if (!Number.isFinite(n)) return "—";
  return n.toLocaleString("en-US", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}

function fmtInt(n) {
  if (!Number.isFinite(n)) return "—";
  return Math.round(n).toLocaleString("en-US");
}

function shortAddr(addr) {
  if (!addr || addr.length < 12) return addr || "—";
  return `${addr.slice(0, 8)}…${addr.slice(-6)}`;
}

function setStatus(mode, text) {
  const pill = $("status-pill");
  pill.className = `status-pill status-${mode}`;
  $("status-text").textContent = text;
}

function renderTelemetry(data) {
  state.telemetry = data;
  const m = data.metrics;

  $("metric-reth-rate").textContent = `${fmt(m.rethExchangeRate, 6)} ETH`;
  $("metric-node-share").textContent = `${fmt(m.nodeSharePct, 1)}%`;
  $("metric-voter-share").textContent = `${fmt(m.voterSharePct, 1)}%`;
  $("metric-reth-fee").textContent = `${fmt(m.rethCommissionPct, 1)}%`;

  $("adoption-summary").textContent = `${fmt(m.megapoolSharePct, 1)}% of ${fmtInt(m.totalActiveValidators)} active`;
  $("adoption-fill").style.width = `${Math.min(100, Math.max(0, m.megapoolSharePct)).toFixed(2)}%`;
  $("metric-megapools").textContent = fmtInt(m.megapoolValidatorCount);
  $("metric-minipools").textContent = fmtInt(m.activeMinipoolCount);

  $("metric-tvl").textContent = `${fmt(m.rethTvlEth, 0)} ETH`;
  $("metric-supply").textContent = `${fmt(m.rethTotalSupply, 0)} rETH supply`;
  $("metric-dp-bal").textContent = `${fmt(m.depositPoolBalanceEth, 2)} ETH`;
  $("metric-dp-node").textContent = `${fmt(m.depositPoolNodeBalanceEth, 0)} ETH node bal`;
  $("metric-nodes").textContent = fmtInt(m.nodeCount);
  $("metric-bond-curve").textContent = `Base bonds: ${(m.baseBondArrayEth || [4, 8]).join(" / ")} ETH`;
  $("metric-rpl-price").textContent = `${fmt(m.rplEthPrice, 6)}`;
  $("metric-rpl-price").nextElementSibling.textContent = "ETH · rocketNetworkPrices";

  $("metric-block").textContent = `Block ${fmtInt(data.blockNumber)}`;
  $("meta-storage").textContent = shortAddr(data.rocketStorage || ROCKET_STORAGE_MAINNET);
  $("meta-latency").textContent = data.latencyMs != null ? `${data.latencyMs} ms` : "Snapshot";
  $("meta-updated").textContent = (data.fetchedAt || "").replace("T", " ").slice(0, 19);
  $("meta-dissolve").textContent = m.megapoolDissolveDays ? `${fmtInt(m.megapoolDissolveDays)} days` : "365 days";

  $("note-splits").textContent = `${fmt(m.nodeSharePct, 1)}% NO / ${fmt(m.voterSharePct, 1)}% Voter`;

  const list = $("contracts-list");
  list.innerHTML = "";
  Object.entries(data.contracts || {}).forEach(([name, addr]) => {
    const li = document.createElement("li");
    li.innerHTML = `<span>${name}</span><a href="https://etherscan.io/address/${addr}" target="_blank" rel="noopener">${shortAddr(addr)}</a>`;
    list.appendChild(li);
  });

  renderSimulator();
}

function renderSimulator() {
  const m = state.telemetry?.metrics || {
    nodeSharePct: 5.0,
    voterSharePct: 9.0,
    rethCommissionPct: 14.0,
    rplEthPrice: 0.00065,
  };

  const sim = simulateNodeEconomics({
    ethCapital: Number($("in-capital").value),
    baseEthAprPct: Number($("in-base-apr").value),
    nodeSharePct: m.nodeSharePct,
    voterSharePct: m.voterSharePct,
    legacyCommissionPct: m.rethCommissionPct,
    rplStaked: Number($("in-rpl").value),
    rplEthPrice: m.rplEthPrice,
    migrationGasEth: Number($("in-gas").value),
    exitQueueDays: Number($("in-exit-days").value),
    reducedSlots: Number($("in-reduced-slots").value),
  });

  $("sim-mega-apr").textContent = `${fmt(sim.megapool.aprPct, 2)}%`;
  $("sim-breakeven").textContent = sim.migration.breakEvenDays
    ? `${fmtInt(sim.migration.breakEvenDays)} days`
    : "No gain";
  $("sim-delta").textContent = `${sim.migration.annualDeltaEth >= 0 ? "+" : ""}${fmt(sim.migration.annualDeltaEth, 4)} ETH/yr vs ${sim.migration.baselineLabel}`;

  const rows = [
    { name: "Saturn 1 Megapool", primary: true, ...sim.megapool },
    { name: "Legacy 8 ETH Minipool", primary: false, ...sim.minipool8 },
    { name: "Legacy 16 ETH Minipool", primary: false, ...sim.minipool16 },
    { name: "Passive rETH", primary: false, validators: 0, borrowedEth: 0, ...sim.reth },
  ];

  const maxApr = Math.max(...rows.map((r) => r.aprPct), 1);
  const chart = $("apr-chart");
  chart.innerHTML = rows
    .map((r) => {
      const pct = Math.min(100, (r.aprPct / maxApr) * 100);
      return `<div class="chart-row">
        <span>${r.name}</span>
        <div class="chart-track"><div class="chart-fill ${r.primary ? "primary" : ""}" style="width:${pct.toFixed(1)}%"></div></div>
        <span class="chart-val mono">${fmt(r.aprPct, 2)}%</span>
      </div>`;
    })
    .join("");

  const tbody = $("sim-tbody");
  tbody.innerHTML = rows
    .map(
      (r) => `<tr class="${r.primary ? "row-highlight" : ""}">
        <td>${r.name}</td>
        <td class="num">${r.validators || "—"}</td>
        <td class="num">${fmt(r.usedEth, 2)}</td>
        <td class="num">${fmt(r.borrowedEth, 2)}</td>
        <td class="num">${fmt(r.annualEth, 4)}</td>
        <td class="num">${fmt(r.aprPct, 2)}%</td>
      </tr>`
    )
    .join("");

  state.lastSim = sim;
}

async function loadTelemetry(preferredUrl = null) {
  setStatus("loading", "Querying Ethereum Mainnet…");
  const urls = preferredUrl
    ? [preferredUrl]
    : [state.activeRpcUrl, ...DEFAULT_RPCS.map((r) => r.url).filter((u) => u !== state.activeRpcUrl)];

  try {
    const data = await fetchWithFailover(urls, (url) => fetchProtocolTelemetry(url));
    state.activeRpcUrl = data.rpcUrl;
    renderTelemetry(data);
    setStatus("live", `Live · Block ${fmtInt(data.blockNumber)}`);
  } catch (err) {
    try {
      const fallback = await fetch("./live-proof.json").then((r) => r.json());
      renderTelemetry({
        rpcUrl: fallback.rpcEndpoint,
        latencyMs: null,
        fetchedAt: fallback.verifiedAtUtc,
        blockNumber: fallback.blockNumber,
        rocketStorage: fallback.rocketStorage,
        contracts: fallback.resolvedContracts,
        metrics: fallback.protocolMetrics,
      });
      setStatus("error", "Offline snapshot");
    } catch {
      setStatus("error", err.message || "RPC failed");
    }
  }
}

async function runNodeLookup(address) {
  const errBox = $("node-error");
  const resBox = $("node-result");
  errBox.hidden = true;
  $("inspect-btn").disabled = true;
  $("inspect-btn").textContent = "Querying…";

  try {
    const node = await inspectNodeOperator(
      state.activeRpcUrl,
      address,
      state.telemetry?.contracts || null
    );
    $("nd-status").textContent = node.exists ? "Registered Node" : "Not Registered";
    $("nd-tz").textContent = node.timezone;
    $("nd-minipools").textContent = fmtInt(node.minipoolCount);
    $("nd-eth").textContent = `${fmt(node.ethBalance, 4)} ETH`;
    $("nd-tokens").textContent = `${fmt(node.rplWalletBalance, 2)} RPL · ${fmt(node.rethWalletBalance, 4)} rETH`;

    if (node.hasMegapool && node.megapoolState) {
      $("nd-megapool-status").textContent = `Deployed · ${node.megapoolState.activeValidators} active validators (${fmt(node.megapoolState.nodeBondEth, 2)} ETH bond)`;
      $("nd-megapool-addr").textContent = `Contract: ${node.deployedMegapool}`;
    } else {
      $("nd-megapool-status").textContent = "Not Yet Deployed";
      $("nd-megapool-addr").textContent = `Deterministic expected address: ${node.expectedMegapool}`;
    }
    resBox.hidden = false;
  } catch (err) {
    errBox.textContent = err.message || "Failed to inspect node address.";
    errBox.hidden = false;
    resBox.hidden = true;
  } finally {
    $("inspect-btn").disabled = false;
    $("inspect-btn").textContent = "Inspect On-Chain";
  }
}

function setupEvents() {
  $("refresh-btn").addEventListener("click", () => loadTelemetry(state.activeRpcUrl));

  $("rpc-select").addEventListener("change", (e) => {
    const val = e.target.value;
    if (val === "custom") {
      $("custom-rpc-wrap").hidden = false;
    } else {
      $("custom-rpc-wrap").hidden = true;
      state.activeRpcUrl = val;
      loadTelemetry(val);
    }
  });

  $("apply-rpc-btn").addEventListener("click", () => {
    const url = $("custom-rpc-input").value.trim();
    if (!url) return;
    state.activeRpcUrl = url;
    loadTelemetry(url);
  });

  $("toggle-contracts-btn").addEventListener("click", () => {
    const drawer = $("contracts-drawer");
    const open = drawer.hidden;
    drawer.hidden = !open;
    $("toggle-contracts-btn").setAttribute("aria-expanded", String(open));
  });

  $("export-proof-btn").addEventListener("click", () => {
    if (!state.telemetry) return;
    const blob = new Blob([JSON.stringify(state.telemetry, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `rocketscope-proof-block-${state.telemetry.blockNumber}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  });

  // Tabs
  const tabs = [
    { btn: $("tab-sim"), panel: $("panel-sim") },
    { btn: $("tab-node"), panel: $("panel-node") },
  ];
  tabs.forEach(({ btn, panel }) => {
    btn.addEventListener("click", () => {
      tabs.forEach((t) => {
        const active = t.btn === btn;
        t.btn.classList.toggle("active", active);
        t.btn.setAttribute("aria-selected", String(active));
        t.panel.hidden = !active;
      });
    });
  });

  // Simulator live recalculation
  $("sim-form").addEventListener("input", renderSimulator);

  $("copy-report-btn").addEventListener("click", async () => {
    if (!state.lastSim) return;
    const s = state.lastSim;
    const block = state.telemetry?.blockNumber || "latest";
    const md = [
      `### RocketScope Saturn 1 Migration Estimate (Block ${block})`,
      `- Capital: ${s.inputs.ethCapital} ETH | Base APR: ${s.inputs.baseEthAprPct}% | Staked RPL: ${s.inputs.rplStaked}`,
      `- Saturn 1 Megapool: ${s.megapool.validators} validators, ${fmt(s.megapool.borrowedEth, 0)} ETH borrowed, **${fmt(s.megapool.aprPct, 2)}% APR** (${fmt(s.megapool.annualEth, 4)} ETH/yr)`,
      `- Legacy 8 ETH Minipool: ${s.minipool8.validators} validators, **${fmt(s.minipool8.aprPct, 2)}% APR** (${fmt(s.minipool8.annualEth, 4)} ETH/yr)`,
      `- Migration Break-Even: ${s.migration.breakEvenDays ? `${s.migration.breakEvenDays} days` : "N/A"}`,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(md);
      $("copy-report-btn").textContent = "Copied";
      setTimeout(() => ($("copy-report-btn").textContent = "Copy Markdown"), 1500);
    } catch {
      $("copy-report-btn").textContent = "Copy failed";
    }
  });

  // Node inspector
  $("node-form").addEventListener("submit", (e) => {
    e.preventDefault();
    runNodeLookup($("node-address-input").value);
  });

  document.querySelectorAll(".chip[data-node]").forEach((chip) => {
    chip.addEventListener("click", () => {
      const addr = chip.getAttribute("data-node");
      $("node-address-input").value = addr;
      runNodeLookup(addr);
    });
  });
}

setupEvents();
loadTelemetry();
