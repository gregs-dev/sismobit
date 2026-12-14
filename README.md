# SismoBit

**A seismograph for the Solana market.** An autonomous agent reads CoinGecko prices for two baskets of Solana tokens every hour, measures the *shape* of the last forty days with persistent homology, and signs every reading on Solana before anyone knows the outcome.

Price charts show where the market is. SismoBit shows its geometry and tests, in public, a hypothesis from the research literature: that the shape of a market tears before its price falls. Every reading is committed on Solana before the outcome, so the track record, good or bad, cannot be edited.

**Live:** https://sismobit.vercel.app (readings update hourly; the proof section re-checks every signature against Solana in your browser)

Built for the Long Tail hackathon (CoinGecko API x Superteam), AI Agents track. Everything in this repository was built from December 2026 for the hackathon.

## Who it is for

Traders and researchers who hold Solana tokens and want an early, checkable warning that a whole sector is getting unstable, not a single-token score. Every warning is public and timestamped on Solana, so its track record cannot be edited after the fact.

## How it works

1. **Baskets.** For each sector (Solana memes, Solana ecosystem) the agent takes the largest tokens of a CoinGecko category that have a full year of history, drops pegged and wrapped assets and near-duplicates, and keeps twelve.
2. **Point cloud.** Each day becomes one point: the vector of the twelve daily log returns. A 40-day window is a cloud of 40 points in twelve dimensions.
3. **Shape.** SismoBit builds the Vietoris-Rips filtration of each cloud and computes its one-dimensional persistent homology (loops) with an exact column reduction written in TypeScript. The L1 norm of the persistence landscape summarises how many loops appear and how long they live.
4. **Score.** Today's norm is ranked against the norm's own past (never the future) to give an instability score from 0 to 100. Above the 95th percentile the basket is *tearing* and the agent raises an alert.
5. **Token network.** In the same window, tokens become nodes and two tokens are linked when their daily returns correlate at 0.5 or more. The mean Forman-Ricci curvature of the links (4 minus the degrees of the two ends) measures how tightly the market is coupled; minus the curvature, ranked against its own past, is a second score backtested on the same crashes. A 2D map of the tokens (multidimensional scaling of correlation distance, aligned day to day) shows the network deforming in the replay. Network curvature as a fragility indicator comes from Sandhu, Georgiou and Tannenbaum, *Ricci curvature: an economic indicator for market fragility and systemic risk*, Science Advances, 2016.

   **Comparing two dates.** In the replay, a visitor can pin one day and drag to another to see what changed: shape score and total persistence, the strongest loops that were born, died or survived, and the network links that formed or broke. Only the two strongest loops of each day are stored. A loop is the same loop on both dates when the days it runs through overlap by at least half (Jaccard index of the two sets of days, 0.5 or more). Matching is done on the whole graph of such overlaps, not pair by pair: a loop that overlaps two loops on the other side is reported as a split or a merge instead of being paired arbitrarily, so the result never depends on the order of the loops. Each day sees only its own 40-day window, so a loop also disappears when its days leave the window, and two dates more than 40 days apart share no loops by construction. Representative cycles are not unique in persistent homology, so this matching describes the cycles the algorithm reports, not an exact identity of topological features.
6. **Drivers.** For the strongest loops, SismoBit measures how much of their stretch comes from each token (the squared gap between the loop's days along that token's axis, weighted by persistence), so every reading names which tokens are pulling the shape apart.
7. **Liquidity.** Each cycle the agent reads the basket's on-chain DEX reserve and 24h volume per token from CoinGecko's onchain API, flags the thinnest exit (reserve as a share of market cap) and keeps an hourly history. The reserve is included in the signed reading.
8. **Proof.** Each reading is written to a JSON file, hashed with SHA-256, and the hash is written into a Solana Memo by the agent's wallet. The site downloads the file, hashes it in the browser and compares it with the memo read straight from the chain.
9. **Alert.** When a basket starts tearing, the agent can send a Telegram message with the on-chain proof.

The method follows published work on topological early-warning signals in financial and crypto time series (Gidea and Katz, *Topological data analysis of financial time series: landscapes of crashes*, 2018; Gidea et al., *Topological recognition of critical transitions in time series of cryptocurrencies*, 2020).

### Try it yourself

SismoBit is a market tool first. Three interactive sections let any trader see how it works and check it, without a wallet or a background in topology (which also makes them useful for teaching the method):

- **Build a market.** Each day is a point (the moves of two tokens). Click to add days or pick a scenario (calm, swinging, panic, or the real basket). A scale slider grows a bubble around every day: touching bubbles connect, closed rings become loops, filled rings die, and the persistence barcode draws itself alongside. It runs the same TypeScript topology code as the agent, in the browser.
- **Change one digit, the chain will know.** The visitor edits the agent's latest signed reading and watches its SHA-256 change, compares it live with the memo read from Solana (tampering is detected), sees the byte layout of the Memo transaction (header, accounts, recent blockhash, instruction, data) and can send the same kind of transaction from Phantom on Devnet.

- **Sign your call.** Visitors answer the question SismoBit answers (will this basket fall 10% for memes, 6% for the ecosystem, below today's level within 7 days?) by signing a Memo with their own Phantom wallet on Devnet. The transaction also lists the agent's address as a read-only account, so the agent finds it in its own history, judges it with CoinGecko closes when the window ends, and publishes a scoreboard of visitors against SismoBit's call on the same days.

### Honest backtest

The site compares the shape signal and the network signal with a plain volatility baseline (20-day volatility of the basket, ranked the same way) on the same crashes: how many crashes each warned about within 14 days, the median lead, the number of alerts and the false alarms. All parameters were fixed before the first run on real data and live in `scripts/lib/config.ts`:

| Parameter | Value |
|---|---|
| Window | 40 days |
| Tokens per basket | 12 |
| History before scoring | 60 readings |
| Alert | 95th percentile, 7-day cooldown |
| Warning horizon | 14 days |
| Crash | basket 25% (memes) or 15% (ecosystem) below its 14-day high |
| Network link | correlation of daily returns of at least 0.5 over the window |

Whatever the result is, the site shows it, including misses.

**Event study.** Beyond the yes-or-no alerts, the site averages the score over the 14 days before every judged crash and compares that path with 2,000 random sets of days. It reports the gap to the score's usual level and how often luck alone produces a gap as large. With two or three judged crashes per basket, these figures are exploratory evidence: a share of 9% (the ecosystem shape score in December 2026) is a lead worth following, not statistical significance and not a demonstrated ability to predict. No correction for testing two baskets and two signals is applied, which is one more reason to read it that way. When no alert precedes a crash, the site also shows how far the score moved in the two weeks before it.

**Changelog of the method.** One rule changed after the first real run, and it was a data error, not tuning: CoinGecko's `solana-ecosystem` category also lists tokens that only have a bridged copy on Solana, and the first basket picked up gold (PAXG), a dollar yield token (USDY), Chainlink and an exchange token. Since basket version 2, a token must be issued on Solana (`asset_platform_id` is `solana`, from `GET /coins/{id}`), or be SOL itself. Version 3 closed two more leaks of the same kind: dollar and yield tokens issued on Solana (pstUSDC, ONyc) are now treated as pegged (average daily move under 1%, or USD in the symbol), and the ecosystem basket leaves out tokens already in the meme basket. Version 4 leaves out tokenized stocks (xStocks), which entered the category. Version 5 leaves out tokens with broken daily prices: Sanctum Infinity (a staked SOL token that should track SOL, yet showed a 0.37 correlation with it and daily jumps of 20-30% that reversed the next day) and Zebec (60% average daily move). The rule: daily returns with a lag-1 autocorrelation below -0.3, a price that snaps back day after day; every other token sits between -0.14 and 0.06. The staked filter now also reads the CoinGecko id. No signal parameter was changed.

## Run it

Requirements: Node.js 22.18 or newer (the scripts run as TypeScript natively, no build step) and a CoinGecko API key. A free Demo key works.

```bash
git clone https://github.com/gregs-dev/sismobit.git
cd sismobit
npm install
cp .env.example .env        # paste your CoinGecko key
npm test                    # topology, Solana encoding, network, forecasts and the backtest rules (no look-ahead, cooldowns, crash dating)
npm run wallet              # creates the agent's Devnet wallet and asks the faucet for SOL
npm run agent:once          # one full reading (about two minutes on a Demo key)
npm run dev                 # http://localhost:5173
```

To keep it running, use `npm run agent` in a second terminal. It reads every `AGENT_INTERVAL_MINUTES` (default 60), refreshes the daily history once a day and updates the site, which polls for new data every minute.

On Windows, `start.bat` does all of the above.

If the Devnet faucet is rate limited, `npm run wallet` prints the agent address: paste it into https://faucet.solana.com (Devnet). Without SOL the agent still measures and saves readings; it just does not sign them.

### Environment

See `.env.example`. No real keys are committed.

| Variable | Purpose |
|---|---|
| `COINGECKO_API_KEY` | CoinGecko key |
| `COINGECKO_PLAN` | `demo` (default) or `pro` for paid plans |
| `SOLANA_RPC_URL` | Devnet RPC, defaults to the public endpoint |
| `AGENT_INTERVAL_MINUTES` | Minutes between readings |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID` | Optional alerts |
| `PUBLISH_TO_GIT` | `true` to commit and push `public/data` after each reading |

### Hosting

The site is static: `npx vite build` outputs `dist/`, and `vercel.json` sets this up for Vercel. With `PUBLISH_TO_GIT=true`, the agent pushes each new reading to GitHub, Vercel redeploys, and the hosted page shows the latest signed readings. The proof check runs in the visitor's browser against Solana, so the hosted copy is as verifiable as the local one.

## How CoinGecko API is used

CoinGecko is the only market data source. The product is the data, transformed:

| Endpoint | Use |
|---|---|
| `GET /coins/categories/list` | Checks that each sector's category exists |
| `GET /coins/markets?category=...` | Builds each basket from the category ranked by market cap, with names and logos |
| `GET /coins/{id}` | Keeps only tokens issued on Solana (`asset_platform_id`) and finds each token's mint (`platforms.solana`), cached |
| `GET /onchain/networks/solana/tokens/multi/{mints}` | Hourly DEX reserve and 24h volume of every basket token (GeckoTerminal data) |
| `GET /coins/{id}/market_chart?interval=daily` | A year of daily closes per token (two years on paid plans), the raw material of every point cloud |
| `GET /coins/markets?ids=...` | Live prices every hour, used as the newest point of the cloud and for the live score |

The client (`scripts/lib/coingecko.ts`) paces calls under the Demo limit and backs off on 429s. A daily refresh costs about 30 to 50 calls; an hourly reading costs 2. Data is attributed on every screen where it appears ("Data provided by CoinGecko").

## How Solana is used

- **Agent wallet.** `npm run wallet` creates an Ed25519 keypair in Solana CLI format (`.keys/agent.json`, git-ignored) and funds it from the Devnet faucet.
- **Signed readings.** Every hour, for each basket, the agent sends a transaction with one instruction to the SPL Memo program carrying `sismobit:v1|sector|time|score|state|sha256=<hash of the reading file>`. The transaction is built and signed from the wire format in `scripts/lib/solana.ts`, with no SDK.
- **Verification from the chain.** The site calls `getSignaturesForAddress` on the agent wallet, reads the memos, re-hashes each reading file in the browser and shows *Verified* only when the hash matches. Links go to Solana Explorer.

- **Visitor wallets.** The site builds a Memo transaction in the browser and asks Phantom to sign and send it (`signAndSendTransaction`). Forecasts are read back with `getSignaturesForAddress` and `getTransaction`, so the scoreboard depends only on what is on-chain.

This turns the warning system into a public, append-only track record: an alert exists on Solana before the crash it warns about, or it does not exist.

## Project structure

```
scripts/
  agent.ts          the autonomous loop: read, measure, sign, warn
  fetch.ts          builds baskets from CoinGecko categories
  wallet.ts         creates and funds the agent wallet
  test.ts           self-checks
  lib/analyze.ts    scores, crashes, backtest, event study, drivers, 3D projection
  lib/liquidity.ts  on-chain DEX liquidity per token
  lib/forecasts.ts  visitors' on-chain forecasts and the scoreboard
  lib/solana.ts     base58, Memo transactions, JSON-RPC
  lib/coingecko.ts  API client
shared/types.ts     data contract between agent and site
shared/tda.ts       persistent homology, used by the agent and the browser lab
shared/network.ts   correlation network, Forman-Ricci curvature, token map
shared/wire.ts      base58 and Memo transaction layout, used by the agent and the lab
src/                React + TypeScript site
public/data/        latest data, ledger and reading files written by the agent
```

## Limits

- Twelve tokens and one year of daily data is a small sample; the backtest has few crashes and the numbers should be read as such.
- Survivorship bias: the baskets are built from the tokens that are large today and the whole year is scored with them. Tokens that collapsed and dropped out of the category are not in the history, which makes past crashes look milder than they were. Rebuilding the baskets as they stood on each past day needs historical category membership, which the API does not provide.
- The score is relative to each basket's own past, so it says "more unstable than usual", not "about to crash".
- Readings are signed on Devnet. Moving to mainnet is a change of RPC URL and a funded wallet.
- This is a research tool, not financial advice.

## License

MIT
