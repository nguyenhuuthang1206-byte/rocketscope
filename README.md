# RocketScope

Zero-backend Saturn 1 telemetry, Megapool migration calculator, and Node Operator inspector for Rocket Pool. Everything runs in the browser directly against Ethereum Mainnet JSON-RPC with no API keys, no indexer, and no server to maintain.

- **Live App:** https://nguyenhuuthang1206-byte.github.io/rocketscope/
- **On-Chain Proof Snapshot:** [`docs/live-proof.json`](./docs/live-proof.json)
- **License:** MIT

## Why this exists

After Saturn 1 launched on Ethereum Mainnet, Node Operators frequently need three quick checks without setting up Grafana or trusting a third-party backend:

1. **Current protocol state straight from `RocketStorage`**: `rETH/ETH` exchange rate, Deposit Pool balance, active Saturn 1 Megapool validator count vs. legacy minipools, live `RPL/ETH` oracle price, and on-chain commission splits (`getNodeShare`, `getVoterShare`, `getRethCommission`).
2. **Migration math for 4 ETH / 8 ETH Megapools**: Comparing capital efficiency, borrowed ETH, projected net APR, and exit-queue break-even days across Saturn 1 Megapools, legacy 8 ETH / 16 ETH minipools, and passive rETH using live contract parameters.
3. **Quick Node Operator inspection**: Checking any node address for registration status, timezone, wallet balances (ETH / RPL / rETH), legacy minipool count, and deterministic vs. deployed Megapool contract state.

You can switch between public CORS-enabled Mainnet RPCs (`PublicNode`, `dRPC`, `Flashbots`) or point the app at your own local execution client (`http://localhost:8545`).

## Architecture

- `docs/lib/keccak.mjs`: Pure JavaScript Keccak-256 implementation (zero npm dependencies) used to compute `RocketStorage` storage keys (`keccak256("contract.address" + name)`) and ABI function selectors directly in the browser.
- `docs/lib/rocketpool.mjs`: Batch JSON-RPC client with automatic endpoint failover. Resolves all 13 core Rocket Pool contracts dynamically from `RocketStorage` (`0x1d8f8f00cfa6758d7bE78336684788Fb0ee0Fa46`) so contract upgrades do not break hardcoded addresses.
- `docs/lib/calculator.mjs`: Pure math module for Saturn 1 bond schedules, commission splits, RPL vote-eligible boost estimates, and migration break-even days.
- `docs/`: Static web interface (`index.html`, `styles.css`, `app.mjs`, `live-proof.json`) ready for GitHub Pages or local `file`/HTTP hosting.

## Verification & Tests

Requires Node.js 18+. No `npm install` step is needed.

```bash
# Run unit tests + live Ethereum Mainnet RPC integration test
npm test

# Refresh docs/live-proof.json from Ethereum Mainnet
npm run proof
```

## Limitations & Trade-offs

- **Public RPC rate limits**: Public endpoints can occasionally throttle bursts. Requests are chunked to 10 calls per JSON-RPC batch with automatic failover across 3 endpoints, and operators can connect a local node at any time.
- **RPL voter boost estimate**: Consensus APR and RPL voter-share rewards fluctuate by reward interval; the simulator uses live on-chain `RPL/ETH` price and `getVoterShare()` while letting operators adjust base consensus APR, exit queue days, and migration gas manually.
