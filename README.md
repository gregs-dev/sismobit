# SismoBit

**A seismograph for the Solana market.**

An autonomous agent studies the geometry of Solana token markets, looking for structural changes that may precede major price declines. Every reading is timestamped, hashed, and recorded on Solana Devnet, creating a public and independently verifiable research history.

[Live application](https://sismobit.vercel.app) · [GitHub repository](https://github.com/gregs-dev/sismobit)

Built for the **Long Tail Hackathon — CoinGecko API × Superteam**, AI Agents track.

---

## Table of Contents

- [Overview](#overview)
- [Why SismoBit](#why-sismobit)
- [How It Works](#how-it-works)
- [Market Baskets](#market-baskets)
- [The Mathematics](#the-mathematics)
  - [Persistent Homology](#1-persistent-homology--market-shape)
  - [Token Network](#2-token-network--forman-ricci-curvature)
  - [Token Contributions](#3-token-contributions)
  - [Volatility Baseline](#4-volatility-baseline)
- [Historical Comparison](#historical-comparison)
- [Backtest and Results](#backtest-and-results)
- [Autonomous Agent](#autonomous-agent)
- [Solana Verification](#solana-verification)
- [Interactive Features](#interactive-features)
- [CoinGecko Integration](#coingecko-integration)
- [Technology Stack](#technology-stack)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
- [Environment Variables](#environment-variables)
- [Hosting and Deployment](#hosting-and-deployment)
- [Validation and Tests](#validation-and-tests)
- [Known Limitations](#known-limitations)
- [Research References](#research-references)
- [License](#license)

---

## Overview

Traditional price charts show how much an asset has moved. SismoBit investigates something different: **the mathematical structure formed by the movements of an entire market.**

The project applies topological data analysis to two baskets of Solana tokens, transforming their daily returns into geometric structures. It measures persistent loops, analyzes relationships between tokens, and tracks changes in the resulting structures over time.

The central research question is:

> **The Solana market has a shape. Does it tear before it falls?**

The hypothesis comes from academic research by Gidea and Katz (2018), who investigated whether topological changes in financial time series could provide early-warning signals before market crashes.

SismoBit brings this approach to Solana token markets through an autonomous agent that:

1. Collects market and on-chain data from CoinGecko.
2. Builds rolling geometric representations of token returns.
3. Measures topological instability and network coupling.
4. Compares the measurements against their historical distributions.
5. Signs every reading on Solana Devnet.
6. Publishes the results for anyone to inspect and verify.

SismoBit is a research tool, not a proven crash-prediction system. Its misses, false alarms, and limitations are part of the public record.

## Why SismoBit

A market can change structurally before a large price movement becomes obvious.

Tokens that previously moved independently may begin behaving as a single block. Relationships may appear or disappear. Persistent geometric structures may become more pronounced or change rapidly.

SismoBit investigates whether these transformations contain information beyond conventional volatility measurements.

Its approach combines three perspectives:

| Perspective | What it investigates |
|---|---|
| Persistent homology | The geometric structure of market returns |
| Forman-Ricci curvature | The relationships and coupling between tokens |
| Volatility | A conventional baseline for comparison |

The objective is not to assume that unusual geometry means a crash is coming. It is to test whether topological measurements provide useful information about market instability.

## How It Works

Every hour, the autonomous agent executes the same pipeline for both baskets.

```text
CoinGecko API
     |
     v
Build token baskets
     |
     v
Collect prices and DEX liquidity
     |
     v
Create 40-day return windows
     |
     v
Measure market geometry
     |
     +------ Persistent Homology
     |
     +------ Token Network
     |
     +------ Volatility
     |
     v
Calculate historical percentiles
     |
     v
Detect alerts and evaluate forecasts
     |
     v
Generate reading JSON
     |
     v
Calculate SHA-256
     |
     v
Sign and record on Solana Devnet
     |
     v
Publish data to GitHub
     |
     v
Vercel updates the application
```

The website refreshes its displayed data automatically every minute.

The agent refreshes the daily price history every 20 hours. The basket composition stays fixed until the selection rules change version.

---

## Market Baskets

SismoBit monitors two independent baskets built from CoinGecko categories.

| Basket | CoinGecko category | Tokens | Crash threshold |
|---|---|---:|---:|
| Solana Meme Tokens | `solana-meme-coins` | 12 | 25% below the 14-day high |
| Solana Ecosystem | `solana-ecosystem` | 12 | 15% below the 14-day high |

### Solana Meme Tokens

The current basket contains:

`TRUMP`, `PENGU`, `BONK`, `WIF`, `USELESS`, `FARTCOIN`, `BAN`, `MELANIA`, `BOME`, `MOODENG`, `ZEREBRO`, `POPCAT`.

### Solana Ecosystem

The current basket contains:

`SOL`, `PUMP`, `JUP`, `PYTH`, `RAY`, `GRASS`, `SOON`, `CARDS`, `KMNO`, `BC`, `MET`, `DBR`.

### Selection Rules

The agent selects the largest eligible tokens from each CoinGecko category, subject to the following rules:

- Tokens must be issued on Solana.
- Tokens must have approximately one year of usable price history.
- Stablecoins and pegged assets are excluded.
- Wrapped, bridged, and staked representations are excluded.
- Tokenized stocks, gold, bonds, and similar assets are excluded.
- Near-duplicate assets with return correlation above 0.97 are excluded.
- Tokens already included in the other basket are excluded.
- Broken daily price series are filtered out.

The composition is chosen once per version of these rules and then kept fixed: every 20 hours the agent refreshes the daily closes of the same tokens, but does not rank the category again. A basket only gets new tokens when the rules change version. Re-ranking by market cap every day would swap tokens in and out, and the backtest of a basket that changes under it would change with it (see [Sensitivity to Basket Composition](#sensitivity-to-basket-composition)).

A fresh clone has no stored basket, so its first run picks the tokens from the category ranking of that day, which may differ from the published one. The published composition is in `public/data/sismobit.json`.

The current selection rules are version 5. Their evolution is documented in the [method changelog](#method-changelog).

---

## The Mathematics

SismoBit produces three measurements for each basket:

1. Shape instability.
2. Token network coupling.
3. Volatility.

Each measurement is expressed as a historical percentile from 0 to 100.

A score of 90 means that the current measurement is higher than approximately 90% of its eligible historical observations.

The calculations use historical information available at the time of each reading. They do not use future observations.

### 1. Persistent Homology — Market Shape

SismoBit represents the market as a point cloud.

Each day becomes a point whose coordinates are the daily logarithmic returns of the 12 basket tokens.

For a 40-day window:

- 40 daily observations become 40 points.
- Each point exists in a 12-dimensional space.
- The distances between points describe how different the market's daily movement patterns were.

SismoBit then constructs a **Vietoris-Rips filtration**.

Conceptually:

1. A small bubble grows around every point.
2. Bubbles that touch become connected.
3. Connected regions can form closed loops.
4. As the scale increases, loops eventually become filled and disappear.

Persistent homology records when each loop is born and when it dies.

The resulting birth-death intervals form a persistence barcode.

#### Persistence Landscape

Long-lived loops represent persistent geometric structures in the return cloud.

SismoBit summarizes their persistence using the L1 norm of the persistence landscape:

```math
\| \lambda \|_1 = \sum_i \frac{(d_i-b_i)^2}{4}
```

Where:

- $b_i$ is the birth scale of a loop.
- $d_i$ is its death scale.
- $d_i - b_i$ is its persistence.

The shape score is the historical percentile of this measurement.

Shape scoring starts only after 60 days of shape history, so the first scores appear about 100 days into the data.

The persistent homology implementation is written in TypeScript and shared between the autonomous agent and the browser-based laboratory.

### 2. Token Network — Forman-Ricci Curvature

The second measurement represents tokens as a network.

- Each token is a node.
- Two nodes are connected when their daily returns have a Pearson correlation of at least 0.5 over the latest 40 days.

For the current unweighted graph, the Forman-Ricci curvature of an edge is:

```math
F(u,v) = 4 - \deg(u) - \deg(v)
```

Where:

- $\deg(u)$ is the degree of node $u$.
- $\deg(v)$ is the degree of node $v$.

More negative average curvature indicates stronger structural coupling in this graph representation.

SismoBit defines coupling as the negative of the mean edge curvature.

The network score is the historical percentile of this coupling measurement.

#### Network Visualization

A two-dimensional map positions tokens using multidimensional scaling of correlation distances.

Procrustes alignment rotates each new map to maintain visual continuity between consecutive readings.

This allows the replay to show the network evolving without arbitrary day-to-day rotations making the visualization difficult to follow.

### 3. Token Contributions

SismoBit also investigates which tokens contribute most to the strongest persistent loops.

For each token, the agent measures the squared gap between the loop's days along that token's return axis, weighted by persistence.

This produces a contribution percentage.

The website uses these measurements to generate statements such as:

`TRUMP is pulling 20% of the shape.`

These values describe contributions within the selected mathematical representation. They do not establish that a token caused the market's movement.

### 4. Volatility Baseline

The third measurement is conventional volatility.

SismoBit calculates the standard deviation of basket returns over 20 days and ranks it against its own historical distribution.

This provides a baseline for evaluating whether topological measurements add information beyond ordinary market volatility.

If shape instability does not provide additional information compared with volatility, the topological signal has not demonstrated an advantage.

---

## Historical Comparison

SismoBit includes a date comparison feature inside the replay.

Visitors can pin one date and compare it with another, investigating how the market's geometry changed between the two observations.

The comparison includes four areas:

| Area | What changes are displayed |
|---|---|
| Shape score | Score and total persistence variation |
| Strongest loops | Loops born, dead, or surviving between dates |
| Token network | Connections, curvature, and coupling |
| Changed links | Connections formed and connections broken |

### Matching Persistent Loops

Only the two strongest loops from each daily reading are stored.

Two loops are considered the same when their sets of days overlap by at least 50%, measured using the Jaccard index:

```math
J(A,B) = \frac{|A \cap B|}{|A \cup B|}
```

Matching is performed across the complete overlap graph rather than pairing loops one by one.

This matters because a loop may overlap with multiple loops in the other configuration. Such cases are reported as splits or merges instead of being assigned an arbitrary one-to-one identity.

Each reading uses its own 40-day window. Consequently:

- A loop can disappear when its days leave the rolling window.
- Two dates more than 40 days apart cannot share loops by construction.
- Representative cycles in persistent homology are not unique.

The comparison describes the representative cycles reported by the algorithm, not the exact identity of topological features.

### Example: October 31 vs. November 14, 2026

For the Solana Meme Tokens basket:

| Measurement | October 31 | November 14 |
|---|---:|---:|
| Shape score | 3 | 21 |
| Network links | 51 | 50 |
| Mean curvature | -14.8 | -14.5 |
| Network coupling score | 88 | 86 |

Total persistence increased by **313%**.

The two strongest loops from the first date disappeared, while two new loops appeared in the later configuration.

The two loops of October 31 ran through late September, so part of their disappearance is simply their days leaving the 40-day window. The new loops run from October 6 and October 10 to November 13.

In the token network, the number of links went from 51 to 50 and the mean curvature from -14.8 to -14.5. Three links formed (PENGU with BAN, PENGU with BOME, BOME with MOODENG) and four broke, three of them TRUMP's: in the two weeks before the decline, TRUMP decoupled from the rest of the basket. On the map, new links glow, kept links fade and broken links are dashed.

This comparison is particularly useful for investigating the structural changes around the November market decline.

---

## Backtest and Results

SismoBit evaluates shape instability and network coupling against a conventional volatility baseline.

The same crash events are used to compare the signals.

An alert is considered successful when a qualifying crash occurs within the following 14 days.

An alert becomes a false alarm only after its full 14-day evaluation window passes without a qualifying crash.

### Fixed Parameters

The signal parameters were established before the first run on real market data and have not been changed to improve the reported results.

| Parameter | Value |
|---|---|
| Rolling window | 40 days |
| Tokens per basket | 12 |
| Minimum history before scoring | 60 days of each measurement |
| Crash cooldown | 30 days between counted crashes |
| Alert threshold | 95th percentile |
| Alert cooldown | 7 days |
| Warning horizon | 14 days |
| Meme basket crash | 25% below its 14-day high |
| Ecosystem basket crash | 15% below its 14-day high |
| Network connection | Return correlation of at least 0.5 |

### Current Backtest Snapshot

The following results reflect the basket composition fixed on December 14, 2026 at 17:12 UTC and the history available then. The website always shows the live figures.

| Metric | Memes: Shape | Memes: Network | Ecosystem: Shape | Ecosystem: Network |
|---|---:|---:|---:|---:|
| Evaluated crashes | 2 | 2 | 3 | 3 |
| Crashes warned | 0 | 0 | 2 | 0 |
| Alerts | 5 | 2 | 6 | 1 |
| False alarms | 5 | 1 | 3 | 0 |
| Mean before crashes | 51 | 39 | 54 | 38 |
| Mean on ordinary days | 48 | 35 | 49 | 26 |
| Random samples with equal or higher mean | 47% | 44% | 39% | 12% |

The volatility baseline produced no alerts in either basket.

### What the Results Show

**The Meme basket**

No signal warned before either evaluated crash. The closest case was the November 14 decline of 35%, when the shape score rose from 3 to 68 without crossing the 95 alert line.

**The Ecosystem basket**

The shape signal warned before two of three evaluated crashes, with three false alarms out of six alerts. Read closely, the two warnings are weaker than the count suggests:

- The October 16 alert came 13 days before the 25% decline of October 29. It is one of five weekly alerts between October 2 and October 30: the score stayed near the top for the whole month, so the warning reflects a long tense period more than a precise call.
- The May 16 alert came one day before the 17% decline of May 17, too late to act on.

The network coupling averaged 38 in the two weeks before the ecosystem crashes, against 26 on ordinary days; 12% of random samples matched it. With three crashes this is exploratory evidence, not statistical significance and not demonstrated predictive ability.

### Sensitivity to Basket Composition

The ecosystem results depend heavily on which twelve tokens are in the basket. On December 14, 2026 the agent rebuilt the ecosystem basket twice under the same rules, an hour apart, and the market-cap ranking had moved: JTO was in the first basket and DBR replaced it in the second. That one swap changed the results:

| Ecosystem basket | With JTO (16:26 UTC) | With DBR (17:12 UTC) |
|---|---:|---:|
| Crashes warned by shape | 1 of 3 | 2 of 3 |
| Shape false alarms | 5 of 6 | 3 of 6 |
| Random samples matching the shape mean | 9% | 39% |
| Random samples matching the network mean | 43% | 12% |

A result that moves this much when one token out of twelve changes is not robust. This is why the composition is now fixed per rules version, and why none of these figures should be read as evidence of predictive ability. The composition kept is the second one, the one live when the rule was introduced; it was not chosen for its results.

### Event Study

In addition to evaluating individual alerts, SismoBit performs an event study.

It:

1. Calculates the average signal score during the 14 days before each evaluated crash.
2. Compares that average with the ordinary-day baseline.
3. Generates 2,000 random samples of days.
4. Measures how often those random samples produce an equal or higher average.

The result is exploratory evidence, not proof of predictive ability.

No correction for testing two baskets and two signals is applied.

### Method Changelog

The basket selection rules have been revised to improve data quality. These changes are documented separately from the signal parameters.

| Version | Change |
|---|---|
| V1 | Initial category-based basket selection |
| V2 | Required Solana issuance using `asset_platform_id`, with SOL allowed |
| V3 | Excluded pegged dollar and yield assets and prevented overlap between baskets |
| V4 | Excluded tokenized stocks such as xStocks |
| V5 | Excluded broken daily price series and improved staked-token filtering |

The V5 price-quality filter excludes tokens whose lag-1 autocorrelation of daily returns is below -0.3.

This addressed two problematic series:

- Sanctum Infinity (INF), a staked SOL token that should track SOL, yet showed a 0.37 correlation with it and daily jumps of 20-30% that reversed the next day (lag-1 autocorrelation of -0.39).

Every other token sits between -0.14 and 0.06, so the line separates the two groups with a wide margin.
- Zebec (ZBCN), with an average daily move of 60% and the same snap-back pattern (lag-1 autocorrelation of -0.50).

The staked-token filter also checks the CoinGecko identifier.

These revisions address data-quality problems. No alert threshold or signal parameter was changed.

---

## Autonomous Agent

The SismoBit agent is written in TypeScript and runs directly on Node.js.

It does not require a separate application server or database.

Every cycle performs the following operations:

1. Chooses the basket tokens when there is no stored basket or the selection rules changed version; otherwise keeps the same tokens and refreshes their daily closes every 20 hours.
2. Collects historical and live token prices.
3. Retrieves Solana DEX liquidity and volume.
4. Calculates shape, network, and volatility measurements.
5. Evaluates alert conditions.
6. Generates a JSON reading for each basket.
7. Calculates the SHA-256 hash of each reading.
8. Records the hash in a Solana Memo transaction.
9. Searches for visitor forecasts and evaluates those whose windows have ended.
10. Publishes updated files to GitHub.

If configured, the agent can also send Telegram notifications when a basket enters the Tearing state.

### Agent States

| State | Meaning |
|---|---|
| Warming up | Insufficient historical data |
| Quiet | Shape score below 70 |
| Tense | Shape score from 70 to just under 95 |
| Tearing | Shape score of 95 or more |

The alert threshold is the 95th historical percentile.

After an alert, a seven-day cooldown prevents repeated alerts from being generated too frequently.

---

## Solana Verification

Every reading becomes a public, independently verifiable record on Solana Devnet.

The agent calculates the SHA-256 hash of the complete JSON reading and places that hash inside a Memo transaction.

### Signed Reading Format

```text
sismobit:v1|sector|timestamp|score=...|state|sha256=<hash>
```

The transaction is assembled and signed directly from its wire format, without relying on a Solana SDK.

The implementation includes:

- Base58 encoding.
- Transaction message construction.
- Account metadata.
- Memo program instruction.
- Ed25519 signing.
- Solana JSON-RPC interaction.

### Browser Verification

The website performs the verification independently:

1. Downloads the original JSON reading.
2. Calculates its SHA-256 hash locally.
3. Retrieves the agent's Memo transactions from Solana.
4. Extracts the corresponding recorded hash.
5. Compares the two values.

If the hashes match, the reading is marked as verified.

If even one character changes in the original file, the hash changes and the browser detects the mismatch.

This makes the reading's integrity independently checkable without requiring visitors to trust the website's displayed status.

**Important:** A valid hash proves that the checked file matches the signed record. It does not independently prove that the original market data was accurate or that the agent's calculations were free of errors.

### Agent Wallet

The agent uses a dedicated Solana Devnet wallet.

The public address is:

```text
Hf4qtAGJkKaEviM5Yimxo5mu2o5QN83GAeXVLF1sw2Q3
```

The private key is stored locally and must never be committed to the repository.

### Visitor Forecasts

Visitors can submit their own forecasts using Phantom on Devnet.

The question is:

> Will the basket fall X% or more below today's level at any point in the next 7 days?

The thresholds are:

| Basket | Forecast threshold |
|---|---:|
| Solana Meme Tokens | 10% |
| Solana Ecosystem | 6% |

Visitors choose:

- Yes, it tears.
- No, it holds.

The forecast is signed through a Solana Memo transaction using the visitor's Phantom wallet.

Each forecast includes the agent's public address as a read-only account, allowing the agent to discover forecasts through its own transaction history.

Rules:

- One forecast per wallet, per basket, per day.
- The starting point is the previous day's close.
- The outcome is evaluated after seven subsequent daily closes.
- Forecasts use CoinGecko closing prices.
- The agent's corresponding answer is Yes when the shape score reaches 70 or higher.

The visitor scoreboard compares participants with SismoBit over the same evaluated days.

All forecast transactions use Devnet test SOL, not real funds.

---

## Interactive Features

The website is designed as a research interface rather than a static dashboard. It is a single page, in this order.

### 1. Live reading

The opening shows the current state of both baskets: the 40-day point cloud, the shape score with its state, the token network map, and the latest signed reading ("TRUMP is pulling 20% of the shape"). A dark band below shows every basket token with its 24-hour move and three alert cards: shape state, network coupling and the thinnest on-chain exit.

### 2. The reading

A one-year chart of shape score, network coupling and volatility, with crash periods, alert events and the 95th-percentile line. Hovering a day shows the three measurements.

### 3. Replay and compare two dates

Visitors move through the year and watch the point cloud and the token network change, with the score, the basket level and the tokens pulling the shape on each day. The timeline marks alerts and crashes, and "Play the year" animates it.

"Pin this day" fixes a date; dragging to another opens the comparison described in [Historical Comparison](#historical-comparison).

### 4. Inside today's reading

- **Pulling the shape apart:** the tokens that explain most of today's strongest loops, with their share.
- **On-chain liquidity:** basket reserve in Solana DEX pools (SOL excluded), its history across readings, the thinnest exit, and a per-token table of reserve, 24-hour on-chain volume and reserve over market cap.

### 5. One crash, up close

A real decline told in three chapters, chosen automatically as the crash with the largest score rise before it: two weeks before, the build-up, the fall. For the meme basket it is November 14, 2026, when the score climbed from 3 to 68 without reaching the alert line. The headline adapts to the data ("The alarm didn't." or "The alarm rang."), and "Replay these weeks" plays exactly those days in the replay.

### 6. Backtest

Shape, network and volatility compared on the same crashes, the best case or the closest miss in one sentence, two event-study charts against 2,000 random draws, and the fixed parameters in full.

### 7. Lab: build a market

A hands-on persistent homology laboratory. Visitors can create points representing daily observations, pick Calm, Swinging, Panic or Real basket, grow the bubbles, watch loops appear and die, and read the persistence barcode. It uses the same TypeScript topology code as the agent.

### 8. Proof: change one digit

- **What the agent just did:** the last cycle in five steps (read prices, read pools, measure, sign, check forecasts), each with the CoinGecko endpoint or method it used, links to the signed transactions, and a strip of the last 24 hours.
- **Proof lab:** the exact signed reading, editable. Changing one character changes the SHA-256, the browser compares it with the Memo on Solana, and the transaction is broken down byte by byte.
- **Ledger audit:** the browser checks every record in the ledger against the chain and reports verified records, known incidents and unexplained mismatches separately (see [Historical Record Integrity](#historical-record-integrity)).

### 9. Sign your call

Visitors submit their own forecasts with Phantom on Devnet. The page shows recent forecasts and the scoreboard of visitors against SismoBit.

---

## CoinGecko Integration

CoinGecko is the project's only market data provider.

Its data powers basket selection, historical return calculations, live prices, liquidity measurements, and volume analysis.

| Endpoint | Purpose |
|---|---|
| `/coins/categories/list` | Checks the availability of basket categories |
| `/coins/markets?category=...` | Retrieves category candidates ranked by market capitalization |
| `/coins/markets?ids=...` | Retrieves live prices, market changes, and token metadata |
| `/coins/{id}` | Checks Solana issuance and retrieves token mint addresses |
| `/coins/{id}/market_chart` | Retrieves historical daily prices |
| `/onchain/networks/solana/tokens/multi/{mints}` | Retrieves DEX reserves and 24-hour on-chain volume |

### Liquidity Measurements

For every token, the agent retrieves:

- DEX pool reserves.
- 24-hour on-chain trading volume.
- Reserve relative to market capitalization.

The total basket reserve excludes SOL because SOL appears in a large number of token pools and would otherwise inflate the aggregate.

The website identifies the narrowest exit by comparing each token's available DEX reserves with its market capitalization.

### API Usage

The client spaces requests to respect the CoinGecko Demo rate limit and retries temporary errors such as HTTP 429 and 5xx responses with increasing delays.

Rebuilding the baskets, every 20 hours, takes a few dozen calls, most of them yearly price histories of candidate tokens; token details are cached. An hourly reading needs only a few calls: live prices for both baskets and the on-chain pool data.

CoinGecko attribution is displayed throughout the application.

---

## Technology Stack

| Area | Technology |
|---|---|
| Frontend | React 19 |
| Language | TypeScript |
| Build tool | Vite 7 |
| Runtime | Node.js 22.18+ |
| Market data | CoinGecko API |
| On-chain data | GeckoTerminal data through CoinGecko |
| Blockchain | Solana Devnet |
| Wallet | Phantom |
| Cryptography | SHA-256, Ed25519, Base58 |
| Topological analysis | Custom persistent homology implementation |
| Network analysis | Correlation graphs and Forman-Ricci curvature |
| Visualization | Multidimensional scaling and Procrustes alignment |
| Hosting | Vercel |
| Data publication | GitHub |

The mathematical and transaction-encoding implementations are written in TypeScript and shared between the agent and browser wherever applicable.

---

## Project Structure

```text
sismobit/
├── scripts/
│   ├── agent.ts          hourly loop: fetch, analyze, sign, publish
│   ├── fetch.ts          builds the baskets from CoinGecko categories
│   ├── wallet.ts         creates the agent wallet and asks the faucet for SOL
│   ├── fund.ts           sends Devnet SOL from the agent wallet to another wallet
│   ├── test.ts           automated checks
│   └── lib/
│       ├── analyze.ts    scores, crashes, backtest, event study, drivers, network
│       ├── coingecko.ts  CoinGecko API client
│       ├── config.ts     baskets, selection-rule version, fixed parameters
│       ├── env.ts        environment variables
│       ├── forecasts.ts  visitor forecasts and scoreboard
│       ├── liquidity.ts  on-chain DEX liquidity
│       ├── series.ts     returns, percentiles, price-quality check
│       ├── solana.ts     keypair, Memo transactions, JSON-RPC
│       └── tda.ts        re-export of the shared topology code
├── shared/
│   ├── compare.ts        loop and link matching between two dates
│   ├── network.ts        correlation network, Forman-Ricci curvature, token map
│   ├── tda.ts            persistent homology
│   ├── types.ts          data contracts
│   └── wire.ts           Base58 and transaction encoding
├── src/                  React application
├── public/data/
│   ├── sismobit.json     latest analysis of both baskets
│   ├── ledger.json       last 300 signed readings
│   ├── readings/         one JSON file per signed reading
│   ├── liquidity.json    basket reserve over time
│   ├── forecasts.json    visitor forecasts and scoreboard
│   └── incidents.json    documented integrity incidents
├── .env.example
├── package.json
├── vercel.json
├── start.bat / setup-github.bat   Windows helpers
└── README.md
```

### Main Modules

| Module | Responsibility |
|---|---|
| `scripts/agent.ts` | Autonomous collection, analysis, signing, and publishing loop |
| `scripts/fetch.ts` | Builds token baskets from CoinGecko categories |
| `scripts/wallet.ts` | Creates and funds the agent wallet |
| `scripts/fund.ts` | Sends Devnet SOL from the agent wallet to another wallet |
| `scripts/lib/config.ts` | Baskets, selection-rule version and fixed parameters |
| `scripts/lib/series.ts` | Returns, percentiles and the price-quality check |
| `scripts/test.ts` | Automated tests |
| `scripts/lib/analyze.ts` | Scores, crashes, backtest, event study, drivers, and projections |
| `scripts/lib/liquidity.ts` | On-chain DEX liquidity measurements |
| `scripts/lib/forecasts.ts` | Visitor forecasts and scoreboard |
| `scripts/lib/solana.ts` | Base58, Memo transactions, and JSON-RPC |
| `scripts/lib/coingecko.ts` | CoinGecko API client |
| `shared/tda.ts` | Persistent homology implementation |
| `shared/network.ts` | Correlation network, Forman-Ricci curvature, and token map |
| `shared/wire.ts` | Base58 and Memo transaction encoding |
| `shared/compare.ts` | Loop and link matching between two dates |
| `shared/types.ts` | Shared data contracts |

---

## Getting Started

### Requirements

- Node.js 22.18 or newer.
- npm.
- A CoinGecko API key.
- A Solana Devnet RPC endpoint (the public endpoint is used by default).

A free CoinGecko Demo key is sufficient for the standard setup.

### Installation

```bash
git clone https://github.com/gregs-dev/sismobit.git

cd sismobit

npm install
```

### Environment Setup

Create a local environment file:

```bash
cp .env.example .env
```

Add your CoinGecko API key:

```env
COINGECKO_API_KEY=your_api_key
```

### Run the Tests

```bash
npm test
```

The test suite checks mathematical calculations, transaction encoding, network behavior, forecast evaluation, and backtest rules.

### Create the Agent Wallet

```bash
npm run wallet
```

This creates a dedicated Devnet wallet and attempts to request test SOL from the faucet.

The private key is stored locally in `.keys/agent.json`, which must remain git-ignored.

### Run One Reading

```bash
npm run agent:once
```

This executes one complete collection, analysis, and publication cycle.

On a Demo API key, a first cycle that builds both baskets takes several minutes (about seven on December 14, 2026); later hourly cycles reuse the stored histories and are much faster.

### Start the Website

```bash
npm run dev
```

The local website becomes available at:

```text
http://localhost:5173
```

### Run the Autonomous Agent

In a separate terminal:

```bash
npm run agent
```

The agent runs continuously, using `AGENT_INTERVAL_MINUTES` as its interval (60 minutes by default).

On Windows, `start.bat` provides a convenience setup.

If the Devnet faucet is rate-limited, the wallet address is printed in the terminal. You can request test SOL manually at:

[Solana Devnet Faucet](https://faucet.solana.com)

The agent can still calculate and save readings without SOL, but it cannot sign them until the wallet is funded.

To test visitor forecasts with a Phantom wallet that has no Devnet SOL, send some from the agent wallet:

```bash
npm run fund -- <your-devnet-address> 0.2
```

The amount is in SOL (0.2 by default, at most 1). The script refuses to run unless the RPC is Devnet or a local validator.

---

## Environment Variables

All available variables are documented in `.env.example`.

| Variable | Description |
|---|---|
| `COINGECKO_API_KEY` | CoinGecko API key |
| `COINGECKO_PLAN` | `demo` by default, or `pro` for a paid plan |
| `SOLANA_RPC_URL` | Solana RPC endpoint; defaults to Devnet |
| `AGENT_INTERVAL_MINUTES` | Time between agent cycles |
| `TELEGRAM_BOT_TOKEN` | Optional Telegram bot token |
| `TELEGRAM_CHAT_ID` | Optional Telegram destination |
| `PUBLISH_TO_GIT` | Set to `true` to publish updated data to GitHub |

Never commit private keys, API keys, or other secrets.

---

## Hosting and Deployment

The frontend is a static Vite application.

Build it with:

```bash
npx vite build
```

The production output is generated in `dist/`.

Vercel uses the repository's `vercel.json` configuration to deploy the application.

When `PUBLISH_TO_GIT=true`, the agent commits and pushes updated files from `public/data`. GitHub then triggers a new Vercel deployment.

The hosted website verifies signed readings directly against Solana from the visitor's browser.

The agent must remain running on its host machine for continuous hourly readings. Vercel hosts the frontend; it does not run the autonomous agent.

---

## Validation and Tests

### End-to-End Validation — December 14, 2026

The restarted agent completed a full cycle at 13:26 Brasília time (16:26 UTC).

The following checks passed:

| Check | Result |
|---|---|
| Full agent cycle | Passed |
| Single active agent process | Passed |
| CoinGecko price comparison | Passed |
| Basket composition and filters | Passed |
| DEX liquidity collection | Passed |
| SHA-256 reading verification | Passed for all new readings; 2 older records are documented incidents |
| Solana Memo verification | Passed |
| Browser-side signature verification | Passed |
| Automated mathematical and backtest tests | Passed |

The recorded price checks closely matched the public CoinGecko API:

| Token | Recorded price | Later API comparison |
|---|---:|---:|
| SOL | $57.68 | $57.60 |
| JUP | $0.1974 | $0.1970 |
| JTO | $0.1598 | $0.1595 |

JTO was in the ecosystem basket at the time of this check; it was later replaced by DBR (see [Sensitivity to Basket Composition](#sensitivity-to-basket-composition)).

The basket reserves at the time of validation were:

| Basket | Total DEX reserves |
|---|---:|
| Solana Meme Tokens | $33.7M |
| Solana Ecosystem | $35.3M |

These totals exclude SOL.

### Automated Test Coverage

The project contains 15 groups of automated checks covering the mathematics and application rules.

Important backtest tests include:

**No look-ahead bias**

The same synthetic market is analyzed twice: once with 200 days and once with only the first 150 days.

All readings, network links, and alerts across those first 150 days must remain identical.

They do.

**Alert cooldown**

A score remaining above 95 for 21 days produces alerts on days 0, 7, and 14, respecting the seven-day cooldown.

**Alert evaluation**

Tests verify:

- Correct warning lead time.
- False alarm classification.
- Unresolved alerts within the evaluation window.
- Alerts occurring too early to count as warnings.

Separate tests cover visitor-forecast judging (one per wallet per day, outcome after seven closes) and the date comparison (order of loops never changes the result, splits are reported as ambiguous, the 50% overlap boundary).

**Crash dating**

Synthetic market declines verify the crash threshold and the 30-day cooldown between counted crashes.

**Price quality**

A synthetic price series with repeated reversals is rejected, while an ordinary random-walk series passes.

### Historical Record Integrity

The browser checks every record in the ledger, not only the latest ones. On December 14, 2026 at 17:16 UTC it reported: 54 of 61 records verified, 3 known incidents, 0 unexplained mismatches, and 4 early records that were never signed.

The two known incidents have a precise cause. While the agent was being updated, an old and a new copy ran at the same time. At 15:32 UTC each basket received two readings, signed 5 seconds apart, with the same file name, because names only carried hours and minutes. The second reading overwrote the first one's file. The second reading verifies against Solana; the first cannot be checked any more because its file is gone. Both Memo transactions remain on chain.

A third record has the same cause, found later: agent processes started before the update were still running with older code. At 16:34 UTC two of them signed a meme reading in the same second; the file on the site matches the other signature, which verifies. Between 16:34 and 17:03 UTC these old copies also published readings built with older basket rules.

The fixes: file names include seconds, and the agent takes a lock (`.agent.lock`, holding its process id) and refuses to start while another copy is running.

The two records stay in the ledger for transparency. They are listed in `public/data/incidents.json`, identified by transaction signature, so any change to that list is visible in the Git history. The website labels them "Known incident" in amber, with the explanation and links to both transactions. The red "Mismatch" label is reserved for differences without an explanation; there are none.

---

## Known Limitations

SismoBit is an experimental research project. Its results should be interpreted within the following limitations.

### Limited Historical Sample

The available Demo API history covers approximately one year.

The number of evaluated crashes is small, making the backtest exploratory rather than conclusive.

### Survivorship Bias

The baskets are built from the largest eligible tokens today and applied retrospectively to the available historical period.

Tokens that collapsed or disappeared from the categories are not necessarily represented in the historical basket.

This can make historical declines appear less severe than they actually were.

Correcting this requires historical category membership data that the current API workflow does not provide.

### Small, Fragile Sample

Each basket has two or three judged crashes, and swapping one token out of twelve changed the ecosystem backtest substantially (see [Sensitivity to Basket Composition](#sensitivity-to-basket-composition)). The figures describe this sample; they are not evidence that the method predicts crashes.

### Relative Scores

The scores are percentiles relative to each basket's own historical measurements.

A high score means that the measurement is unusual compared with that basket's past. It does not mean a crash is certain or imminent.

### Simplified Network Model

The current Forman-Ricci calculation uses an unweighted graph with a fixed correlation threshold.

It is a model of relationships between assets, not a complete representation of market structure or causality.

### Devnet

Signed readings and visitor forecasts use Solana Devnet.

Devnet provides a public test environment for transaction ordering and integrity verification, but it is not Solana Mainnet.

### Data and Agent Trust

A valid signature proves that a reading matches the file committed by the agent.

It does not independently validate the accuracy of the original CoinGecko data or guarantee that the agent itself was uncompromised.

### No Financial Advice

SismoBit is a market research tool.

It does not provide investment recommendations, guarantee early warnings, or claim to predict market crashes reliably.

---

## Research References

The project's methodology draws on published research in topological data analysis and network curvature.

- Gidea, M. and Katz, Y. (2018). *Topological data analysis of financial time series: Landscapes of crashes.*
- Gidea, M. et al. (2020). *Topological recognition of critical transitions in time series of cryptocurrencies.*
- Sandhu, R., Georgiou, T. and Tannenbaum, A. (2016). *Ricci curvature: An economic indicator for market fragility and systemic risk.* Science Advances.

These works provide the academic context for investigating topological structures and network relationships as potential indicators of financial instability.

---

## License

SismoBit is open source under the **MIT License**.

See [LICENSE](LICENSE) for details.

---

**Data provided by CoinGecko.**

**A research tool, not financial advice.**