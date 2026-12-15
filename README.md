# SismoBit

**A seismograph for the Solana market.**

An autonomous agent studies the geometry of Solana token markets, looking for structural changes that may precede major price declines. Every reading is timestamped and hashed, and the agent signs it on Solana Devnet. The few readings that could not be signed, and the historical integrity incidents, stay disclosed in the public ledger, so the research history can be verified independently, gaps included.

[Live application](https://sismobit.vercel.app) · [GitHub repository](https://github.com/gregs-dev/sismobit) · [Demo video (YouTube)](https://youtu.be/uwhx6JvckB8)

![SismoBit live reading: the 40-day point cloud, the shape score and the token network of the Solana meme basket](docs/live-reading.jpg)

- **What it investigates:** structural changes in Solana token markets before large declines.
- **How it works:** persistent homology, network curvature and a volatility baseline, each ranked against its own past.
- **What makes it verifiable:** every reading is hashed with SHA-256; signed readings carry that hash in a Solana Devnet memo, and unsigned ones are marked as such. Readings made since December 14, 2026, 19:13 UTC also publish their inputs, so anyone can recompute them; earlier ones can be checked against the chain but not recomputed.

SismoBit does not promise to predict the next crash. It investigates whether the mathematical structure of a market starts to change before a fall, and documents those changes through an autonomous agent and a public, verifiable record on Solana.

Built for the **Long Tail Hackathon — CoinGecko API × Superteam**, AI Agents track.

### For judges, in one minute

| | |
|---|---|
| **What it does** | An autonomous agent reads two baskets of 12 Solana tokens every hour, scores how unusual their market structure is, and signs its readings on Solana Devnet. It runs unattended on GitHub Actions. |
| **Why it is an agent** | A closed loop with no person in it: it **perceives** the market (CoinGecko prices, histories, DEX pools), **analyzes** it (persistent homology, network curvature), **decides** (basket membership, Quiet, Tense or Tearing, whether to alert, which witnesses count), **acts** (signs on Solana, publishes, alerts) and **verifies** its own past calls against what happened. It uses rules and mathematics fixed in advance, not a language model or machine learning; see [What Kind of Agent It Is](#what-kind-of-agent-it-is). |
| **Who it is for** | Traders and researchers who want a second, structural reading of market risk next to price charts. It is a complementary lens, not a buy or sell trigger. |
| **CoinGecko** | The only market data source: basket selection, daily history, live prices, DEX reserves and volume. See [How CoinGecko API Is Used](#how-coingecko-api-is-used). |
| **Solana** | The chain does one concrete job: it makes the agent's record tamper-evident. The agent hashes each reading and signs the hash into a Solana Memo; the website downloads every reading file, hashes it in the browser and compares it with the memo on chain; visitors can check a reading themselves and sign as witnesses with Phantom. The analysis itself runs off-chain. See [How Solana Is Used](#how-solana-is-used). |
| **Record so far** | With the ledger as published at 14:58 UTC on December 15, 2026, the in-browser audit found 97 readings: 86 signed and verified against Solana; 8 never signed (the 4 first readings, December 14 from 12:39 to 12:57 UTC, before the agent signed anything, plus both baskets of the 23:02 and 00:48 UTC cycles, when a rate-limited RPC refused them); and 3 known incidents, signed readings whose file was overwritten, explained on the site and in [Historical Record Integrity](#historical-record-integrity). No unexplained mismatch. The live figures are on the website. |
| **Results so far** | Three ecosystem crashes and two meme crashes could be judged, too few for statistics. Two of the three ecosystem declines were preceded by a shape alert, but one alert came during a month-long tense period and the other only one day before the fall; three more alerts were false alarms. No meme crash was preceded by an alert, and its five alerts were all false alarms. Every miss stays on the record. See [Backtest and Results](#backtest-and-results). |
| **Check it yourself** | `npm run reproduce -- public/data/readings/memes/20261214-191330.json` recomputes a published reading from its published inputs and prints its Solana memo to compare. Works for every reading signed since inputs were published (Dec 14, 2026, 19:13 UTC). |

**Run it:**

```bash
git clone https://github.com/gregs-dev/sismobit.git && cd sismobit && npm install
cp .env.example .env        # add a free CoinGecko Demo key
npm test && npm run agent:once && npm run dev   # tests, one full reading, site at localhost:5173
```

Full steps, including the Devnet wallet, are in [Getting Started](#getting-started).

---

## Table of Contents

- [Overview](#overview)
- [Why SismoBit](#why-sismobit)
- [Architecture](#architecture)
- [What Kind of Agent It Is](#what-kind-of-agent-it-is)
- [Market Baskets](#market-baskets)
- [Data Processing](#data-processing)
- [The Mathematics](#the-mathematics)
- [Historical Comparison](#historical-comparison)
- [Backtest and Results](#backtest-and-results)
- [Autonomous Agent](#autonomous-agent)
- [How Solana Is Used](#how-solana-is-used)
- [Interactive Features](#interactive-features)
- [Reproducible Research](#reproducible-research)
- [Verifiable Evidence](#verifiable-evidence)
- [How CoinGecko API Is Used](#how-coingecko-api-is-used)
- [Technology Stack](#technology-stack)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
- [Environment Variables](#environment-variables)
- [Hosting and Deployment](#hosting-and-deployment)
- [Validation and Tests](#validation-and-tests)
- [Known Limitations](#known-limitations)
- [Glossary](#glossary)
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
5. Signs each reading on Solana Devnet; a reading it could not sign stays in the ledger, marked unsigned.
6. Publishes the results for anyone to inspect and verify.

SismoBit is a research tool, not a proven crash-prediction system. Its misses, false alarms, and limitations are part of the public record.

### How to Use It

Read SismoBit as a complementary view of market structure: whether a basket is moving as one block, going in circles, or reorganizing. It is not a trading signal. A high score says the market looks unusual compared with its own past; it does not say a crash is coming, and it should never be used on its own to buy or sell. Researchers can use the published readings, inputs and backtest to test the same questions on their own terms.

### Research Questions

- **H1:** Does topological instability (the shape score) rise before qualifying declines?
- **H2:** Does coupling between tokens (the network score) change before qualifying declines?
- **H3:** Do the topological measures add information beyond conventional volatility?

Each question is tested on the same crashes, with parameters fixed before the first run on real data. With two or three evaluable crashes per basket, the answers so far are exploratory (see [Backtest and Results](#backtest-and-results)).

---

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

---

## Architecture

```mermaid
flowchart LR
  CG[CoinGecko API<br/>prices, categories,<br/>on-chain pools] --> AG[Autonomous agent<br/>hourly cycle]
  AG --> DP[Market data processing<br/>daily closes, log returns]
  DP --> TA[Analysis engine<br/>persistent homology,<br/>Forman-Ricci curvature,<br/>volatility]
  TA --> HS[Historical scoring<br/>percentiles, alerts,<br/>backtest]
  HS --> RJ[Reading JSON<br/>+ published inputs]
  RJ --> SH[SHA-256]
  SH --> SOL[Solana Devnet<br/>Memo transaction]
  RJ --> GH[GitHub<br/>public/data]
  GH --> VC[Vercel<br/>web app]
  VC --> BR[Visitor's browser]
  SOL --> BR
  BR -. recomputes SHA-256<br/>and compares .-> SOL
```

Every hour the agent runs the same cycle for both baskets: it collects CoinGecko data, builds the 40-day return windows, measures their geometry, ranks each measure against its own past, writes a reading file, hashes it, signs the hash into a Solana Devnet memo (a reading it cannot sign stays published, marked unsigned) and pushes the data to GitHub, which redeploys the site on Vercel. The visitor's browser then downloads each reading, hashes it locally and compares it with the memo on Solana, without trusting the site.

| Component | Responsibility | Code |
|---|---|---|
| **Data layer** | Collects prices, categories and pool liquidity from CoinGecko; builds daily closes on a common calendar; publishes the inputs of every reading | `scripts/fetch.ts`, `scripts/lib/coingecko.ts`, `scripts/lib/series.ts`, `scripts/lib/liquidity.ts` |
| **Analysis engine** | Vietoris-Rips persistent homology, persistence landscapes, correlation networks, Forman-Ricci curvature, percentiles, alerts, crashes, backtest, event study | `shared/tda.ts`, `shared/network.ts`, `scripts/lib/analyze.ts` |
| **Autonomous agent** | Runs the hourly cycle unattended, keeps one instance alive, signs readings, counts visitor witnesses, publishes data, sends alerts | `scripts/agent.ts`, `scripts/lib/witnesses.ts`, `scripts/lib/solana.ts` |
| **Verification layer** | SHA-256 of every reading, Solana Memo transactions built without an SDK, in-browser verification of the whole ledger, reproduction script | `shared/wire.ts`, `src/Proof.tsx`, `src/ProofLab.tsx`, `scripts/reproduce.ts` |

---

## What Kind of Agent It Is

SismoBit is an autonomous agent in the operational sense: it runs on its own every hour, decides what to do from the data it sees, acts on a public blockchain and keeps a record of its own work. It is **not** a language model and uses **no machine learning**. Every decision follows rules and mathematics fixed in advance and published in this repository, which is what makes its record auditable.

Its intelligence is in how it reads its environment, not in a conversational interface. Each hourly cycle closes the same loop:

| Step | What the agent does |
|---|---|
| **Perceive** | Reads live prices, a year of daily closes and Solana DEX pool data from CoinGecko; reads its own wallet balance, its ledger and visitors' witness signatures from Solana. |
| **Analyze** | Turns the last 40 days into a point cloud and measures its shape (persistent homology) and the token network's cohesion (Forman-Ricci curvature), each ranked against the basket's own past. |
| **Decide** | Chooses basket members, classifies each basket as Quiet, Tense or Tearing, decides whether to raise an alert, and judges its own past alerts as hits or false alarms. |
| **Act** | Hashes the reading, signs the hash into a Solana memo, publishes the files that redeploy the site, and sends an alert when a basket tears. |
| **Verify** | Re-reads its memos and witness signatures on chain, and keeps every miss, unsigned reading and incident in its public record. |

| Decision the agent takes on its own | Based on |
|---|---|
| Which tokens enter each basket | CoinGecko category ranking and the selection rules (issued on Solana, no pegged, wrapped, staked or tokenized assets, no broken price series) |
| Whether to rebuild a basket or only refresh its prices | The rules version and the age of the stored history |
| Whether a basket is Quiet, Tense or Tearing, and whether to raise an alert | The shape score against the 95th percentile and the 7-day cooldown |
| Whether a past alert was right or a false alarm | Crashes found in the following 14 days |
| Which visitor witness signatures count | Only those naming a reading it signed, one per wallet per reading |
| Whether it can sign, and what to publish | Wallet balance, the reading hash, the Git state |
| Whether to stop | Another agent instance holding the lock |

Automation is the hourly schedule; analysis is the mathematics; autonomy is that the agent chooses, signs and publishes without a person in the loop. There is no learned model to tune, so a reading can be recomputed exactly from its inputs (see [Reproducible Research](#reproducible-research)). A model was deliberately not added only to fit the "AI" label.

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

## Data Processing

| Step | Rule |
|---|---|
| Time zone | All dates are UTC |
| Daily close | CoinGecko's daily point stamped 00:00 UTC is the close of the previous UTC day; the current, unfinished day is dropped |
| Invalid prices | Zero or negative prices are discarded |
| Missing days | No filling. Only the days on which every basket token has a close are kept (common calendar) |
| Returns | Daily log returns, ln(close_t / close_t-1), one 12-dimensional vector per day |
| Outliers | Not clipped or winsorized: a crash day enters the analysis as it happened. Outliers are compressed only in the 3D picture on the site |
| Live point | Current price against the last daily close, appended as the newest point of the live reading |
| Basket level | Equal-weight index: the cumulative product of the mean daily return |
| History | 365 days on the CoinGecko Demo plan, 730 on paid plans |

---

## The Mathematics

SismoBit produces three measurements for each basket:

1. Shape score (topological instability).
2. Token network coupling.
3. Volatility.

Each measurement is expressed as a historical percentile from 0 to 100.

A score of 90 means that the current measurement is higher than approximately 90% of its eligible historical observations.

The calculations use historical information available at the time of each reading. They do not use future observations.

| Measurement | What it studies | Main question |
|---|---|---|
| **Shape** | Topological structure of daily return patterns | Is the geometry of market behavior becoming unusual? |
| **Network** | Correlations and graph curvature between tokens | Are tokens becoming more tightly coupled? |
| **Volatility** | Dispersion of basket returns | Is the market experiencing unusually large movements? |

**Why keep them separate?** They observe different properties. A market can be very volatile without producing the same topological change, and tokens can become more correlated without producing a persistent loop in the point cloud. Their disagreements are part of the research, so SismoBit compares their history instead of assuming one of them explains all instability. Only the shape score sets the agent's state.

### 1. Persistent Homology — Market Shape

SismoBit represents the market as a point cloud.

Each day, it calculates the daily log return of every token:

```math
r_{i,t} = \ln\left(\frac{P_{i,t}}{P_{i,t-1}}\right)
```

For twelve tokens, one day becomes a vector with twelve coordinates:

```math
X_t = (r_{1,t}, r_{2,t}, \ldots, r_{12,t})
```

For a 40-day window:

- 40 daily observations become 40 points.
- Each point exists in a 12-dimensional space.
- The distances between points describe how different the market's daily movement patterns were.

**Points represent days, not tokens.** Each point captures the collective return pattern of the whole basket on one day. If on day A most tokens rise moderately while a few fall, and day B repeats that pattern with similar sizes, A and B land close together. A day when the basket behaves very differently lands far away. The shape is not a literal market object: it is a mathematical picture of how daily return patterns relate to each other.

SismoBit then constructs a **Vietoris-Rips filtration**.

Conceptually:

1. A small bubble grows around every point.
2. Bubbles that touch become connected.
3. Connected regions can form closed loops.
4. As the scale increases, loops eventually become filled and disappear.

A loop is a geometric feature of the cloud of days. It is not a transaction route, a link between two tokens, or money moving in a circle.

Persistent homology records two values for each loop:

- **Birth** $b_i$: the scale at which the loop appears.
- **Death** $d_i$: the scale at which it is filled in and disappears.

Its persistence is $d_i - b_i$. Loops that vanish almost as soon as they appear are noise; loops that survive across a wide range of scales are structure. SismoBit studies one-dimensional homology (H1, loops), computed by an exact boundary-matrix reduction over $\mathbb{Z}_2$ up to triangles. Only zero-persistence pairs are discarded; no other persistence threshold is applied.

The resulting birth-death intervals form a persistence barcode. The [homology lab](#7-lab-build-a-market) on the website draws the bubbles, the loops and the barcode live, using the same TypeScript code as the agent.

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

This is not a count of loops: a long-lived loop contributes far more than a short-lived one.

The shape score is the historical percentile of this measurement:

- **20:** low compared with the basket's own eligible history.
- **70:** higher than about 70% of past values.
- **95:** higher than about 95% of past values.

A shape score of 95 does **not** mean a 95% probability of a crash. It means the measurement is unusual for this basket.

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

This produces a contribution percentage. The agent stores the two strongest loops of each day; the strongest is weighted 1 and the second 0.5.

The website uses these measurements to generate statements such as:

`TRUMP is pulling 20% of the shape.`

These values describe contributions within the selected mathematical representation. If TRUMP accounts for 20%, its return axis accounts for that share of the measured geometric stretch; it does **not** mean TRUMP caused 20% of the instability.

Any two-dimensional picture of the market on the website is an interpretive projection. It cannot preserve every distance of the original twelve-dimensional data, and every calculation uses the full twelve dimensions.

### 4. Volatility Baseline

The third measurement is conventional volatility.

SismoBit calculates the standard deviation of basket returns over 20 days and ranks it against its own historical distribution.

This provides a baseline for evaluating whether topological measurements add information beyond ordinary market volatility.

If the shape score does not provide additional information compared with volatility, the topological signal has not demonstrated an advantage.

### Implementation Parameters

| Parameter | Value |
|---|---|
| Homology dimension | H1 (loops) |
| Filtration | Vietoris-Rips, full complex up to triangles, exact boundary-matrix reduction over Z2 |
| Distance | Euclidean distance between daily return vectors, no rescaling |
| Window | 40 daily points (41 in the live reading, with the live point) |
| Insignificant loops | Only pairs with zero persistence are dropped; no persistence threshold |
| Persistence landscape | L1 norm summed over all levels: the sum of (d - b)^2 / 4 over all H1 pairs |
| Stored cycles | The two most persistent loops per day, each with up to 80 edges |
| Token contributions | Squared gap along each token's axis over the edges of the stored cycles, weighted by persistence (1 for the strongest loop, 0.5 for the second), divided by the total so shares sum to 1 |
| Network links | Pearson correlation of daily log returns over the window, 0.5 or more |
| Curvature | Unweighted Forman-Ricci, 4 - deg(u) - deg(v), averaged over edges; no links counts as zero coupling |
| Percentiles | Share of values at or below the day's, over all days up to and including that day (never later ones), once 60 values exist; the live reading is ranked against all daily values |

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

[Screenshot: the comparison of October 31 and November 14 in the replay](docs/compare-dates.jpg)

For the Solana Meme Tokens basket:

| Measurement | October 31 | November 14 |
|---|---:|---:|
| Shape score | 3 | 21 |
| Network links | 51 | 50 |
| Mean curvature | -14.8 | -14.5 |
| Network coupling score | 88 | 86 |

The shape score in this table is the one on each date. In between, it peaked at 68 on November 9, then fell back to 21 by November 14, the day the basket crossed the crash line; the backtest's "from 3 to 68" refers to that peak.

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

| Metric (definition) | Memes: Shape | Memes: Network | Ecosystem: Shape | Ecosystem: Network |
|---|---:|---:|---:|---:|
| Recall (crashes warned / evaluated crashes) | 0 of 2 | 0 of 2 | 2 of 3 | 0 of 3 |
| Missed crashes | 2 | 2 | 1 | 3 |
| Precision (judged alerts followed by a crash within 14 days) | 0% | 0% | 50% | not judged yet |
| False-alarm share (1 - precision) | 100% | 100% | 50% | not judged yet |
| Median lead time | none | none | 7 days | none |

Alerts younger than 14 days are not judged yet. **No confidence intervals are reported:** with two or three crashes per basket, any interval on recall or precision would span almost the whole range from 0 to 100% and say nothing. All figures are exploratory and not statistical evidence of predictive ability.

### What the Results Show

**The Meme basket**

No signal warned before either evaluated crash. The closest case was the November 14 decline, which deepened to 35% below the recent high, when the shape score rose from 3 on October 31 to a peak of 68 on November 9, without crossing the 95 alert line, and was back at 21 on November 14, the day of the fall.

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
8. Signs the hash into a Solana Memo transaction. If signing fails, the reading stays published and marked as unsigned.
9. Searches for visitor witness signatures and counts them per reading.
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

## How Solana Is Used

In short:

- **Agent wallet:** the agent signs a Memo transaction on Solana Devnet for each reading it publishes, holding the SHA-256 of the full reading file; a reading it could not sign stays in the ledger, marked unsigned.
- **On-chain reads:** the website fetches the agent's Memo history from Solana and checks every published file against it, in the visitor's browser.
- **Visitor wallets:** visitors check the latest reading against its memo in their own browser, then sign a Devnet Memo saying so, as witnesses; the agent reads them back and publishes how many independent wallets vouched for each reading.
- **Devnet relay:** the public Devnet RPC limits requests per IP, so on the hosted site witness signatures are sent and confirmed through a small Vercel Edge Function, `api/rpc.ts`, which relays only the methods the site uses. The ledger audit still reads Solana directly, so it does not depend on this site; only if the public RPC keeps refusing does it read through the relay, and the page says so. A relayed transaction cannot be altered, because the wallet's signature covers it.

Every reading is timestamped, hashed with SHA-256 and published in the public ledger. When the agent signs it, the hash goes into a Solana Devnet Memo transaction. A reading it could not sign stays marked as unsigned and is never signed afterwards, because a late signature would not prove when the reading was made. The browser checks every signed reading against its record on chain, and reports verified readings, unsigned readings and known incidents separately.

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

### Witnesses

The agent's readings are signed by the agent. Witnesses add signatures from outside it.

1. The website loads the latest signed reading of the basket, recomputes its SHA-256 in the visitor's browser and compares it with the agent's memo on Solana.
2. Only if they match, the visitor can sign a Memo from their own Phantom wallet on Devnet:

```text
sismobit:witness|v1|<basket>|<sha256 of the reading file>
```

3. On every cycle the agent finds these transactions in its own history, keeps the ones that name a reading it signed (one per wallet per reading, the first one counts) and publishes `public/data/witnesses.json`: every witness, and how many independent wallets vouched for each reading.

A witness says "I checked this file against the chain myself", stamped on Solana with the visitor's own key. It does not judge whether the analysis is right; it makes the record of what was published, and when, rest on more than the agent's word.

Each witness also carries a System transfer of 0 lamports from the visitor to the agent's address. Nothing is moved; it attaches the signature to the agent's address, so the agent finds witnesses in its own transaction history. Simply listing the agent's address is not enough: Phantom rebuilds the transaction when it signs (adding compute-budget instructions) and drops any account that no instruction uses.

Witness transactions use Devnet test SOL, not real funds.

---

## Interactive Features

The website is designed as a research interface rather than a static dashboard. It is a single page, in this order. All dates and times on it are in UTC, like the daily closes and the readings.

### 1. Live reading

The opening shows the current state of both baskets: the 40-day point cloud, the shape score with its state, the token network map, and the latest signed reading ("TRUMP is pulling 20% of the shape"). A dark band below shows every basket token with its 24-hour move and three alert cards: shape state, network coupling and the thinnest on-chain exit.

### 2. The reading

[Screenshot: one year of shape score, network coupling and volatility](docs/historical-analysis.jpg)

A one-year chart of shape score, network coupling and volatility, with crash periods, alert events and the 95th-percentile line. Hovering a day shows the three measurements.

### 3. Replay and compare two dates

Visitors move through the year and watch the point cloud and the token network change, with the shape score, how far the basket sits below its 14-day high, and the tokens pulling the shape on each day. The timeline marks alerts and crashes, and "Play the year" animates it.

"Pin this day" fixes a date; dragging to another opens the comparison described in [Historical Comparison](#historical-comparison).

![Pinning October 31 and dragging to November 14: the cloud and the token network change, and the comparison panel lists the loops and links that formed or broke](docs/network-replay.gif)

### 4. Inside today's reading

- **Pulling the shape apart:** the tokens that explain most of today's strongest loops, with their share.
- **Today's shape score, solved:** the score worked out on screen from the published numbers, line by line: each stored loop's (death − birth)² ÷ 4, the smaller loops, the L1 norm, the basket's past days of L1 sorted, and the rank that gives the score (for example 157 ÷ 325 = 48%), then where it sits between Quiet, Tense and Tearing. The figures are the live reading's own; the sum matches the published score exactly.
- **On-chain liquidity:** basket reserve in Solana DEX pools (SOL excluded), its history across readings, the thinnest exit, and a per-token table of reserve, 24-hour on-chain volume and reserve over market cap.

### 5. One crash, up close

A real decline told in three chapters, chosen automatically as the crash with the largest score rise before it: two weeks before, the build-up, the fall. For the meme basket it is November 14, 2026: in the two weeks before, the score climbed from 3 to a peak of 68 (November 9) without reaching the alert line. The headline adapts to the data ("The alarm didn't." or "The alarm rang."), and "Replay these weeks" plays exactly those days in the replay.

[Screenshot: the November 14 decline in three chapters](docs/crash-case.jpg)

### 6. Backtest

Shape, network and volatility compared on the same crashes, the best case or the closest miss in one sentence, two event-study charts against 2,000 random draws, and the fixed parameters in full.

### 7. Lab: build a market

A hands-on persistent homology laboratory. Visitors can create points representing daily observations, pick Calm, Swinging, Panic or Real basket, grow the bubbles, watch loops appear and die, and read the persistence barcode. It uses the same TypeScript topology code as the agent.

![The homology lab: bubbles grow around each day until a loop forms and dies](docs/homology-lab.gif)

### 8. Proof: change one digit

- **What the agent just did:** the last cycle in five steps (read prices, read pools, measure, sign, count witnesses), each with the CoinGecko endpoint or method it used, links to the signed transactions, and a strip of the last 24 hours.
- **Proof lab:** the exact signed reading, editable. Changing one character changes the SHA-256, the browser compares it with the Memo on Solana, and the transaction is broken down byte by byte.
- **Ledger audit:** the browser checks every record in the ledger against the chain and reports verified records, known incidents and unexplained mismatches separately (see [Historical Record Integrity](#historical-record-integrity)).

![Changing one digit of the signed reading: the SHA-256 changes and the browser reports that it no longer matches the chain](docs/proof-change-one-digit.gif)

[Screenshot: the whole ledger checked in the browser](docs/ledger-audit.jpg)

### 9. Be a witness

The browser checks the latest signed reading against Solana; if it matches, visitors sign that they checked it with Phantom on Devnet. The page shows how many independent wallets witnessed the reading and the latest witnesses (see [Witnesses](#witnesses)).

---

## Reproducible Research

Every reading signed since December 14, 2026, 19:13 UTC can be recomputed exactly by anyone, offline:

1. **Basket composition:** the reading lists its tokens (`basket`) and the rules version (`basketVersion`).
2. **Input data:** the reading names the daily closes it was computed from (`inputs.file`, under `public/data/inputs/`) and their SHA-256 (`inputs.sha256`). The agent publishes a new inputs file every time it refreshes a basket's history.
3. **Live prices:** the price of each token at the time of the reading is inside the reading itself.
4. **Recompute:** `npm run reproduce -- public/data/readings/<basket>/<file>.json` checks the inputs hash, runs the same analysis code, and compares the L1 norm, shape score, state, curvature, network score and link count with the published values.
5. **Verify the record:** the script hashes the reading, matches it with the ledger and prints the Solana Explorer link of its Memo transaction, whose memo must end with the same SHA-256.

Output for `public/data/readings/memes/20261214-191330.json`:

```text
OK   inputs file matches the hash inside the reading  (public/data/inputs/memes/20261214-171054.json)
OK   shape L1 norm  (0.00006075 vs 0.00006075)
OK   shape score  (13.85 vs 13.85)
OK   state  (quiet)
OK   network curvature  (-16 vs -16)
OK   network score  (99.08 vs 99.08)
OK   network links  (55)
OK   reading hash matches the ledger  (15f29a42...5ef4)
```

The fixed parameters live in `scripts/lib/config.ts`, the rules versions in the [method changelog](#method-changelog), and every change to the code is in the Git history. Readings signed before inputs were published (before December 14, 2026, 19:13 UTC) can be verified on chain but not recomputed.

---

## Verifiable Evidence

| Claim | Where to check it |
|---|---|
| Readings are signed on Solana | Agent wallet [Hf4qtAGJ...1sw2Q3](https://explorer.solana.com/address/Hf4qtAGJkKaEviM5Yimxo5mu2o5QN83GAeXVLF1sw2Q3?cluster=devnet); example memo [44EMMbcs...WoC](https://explorer.solana.com/tx/44EMMbcsTyvnu5uHFxq7BQkepPu5gSa8H9ivQoBgHrDFvxNKYAcPGE2THWSVudMai4nq5maUnncRLLD1BfmBYWoC?cluster=devnet) for [this reading](public/data/readings/memes/20261214-173958.json) (SHA-256 `76f97f6e...198b`) |
| Every reading file and its hash | [`public/data/readings/`](public/data/readings) and [`public/data/ledger.json`](public/data/ledger.json) |
| The data behind each reading | [`public/data/inputs/`](public/data/inputs) |
| Backtest rules hold (no look-ahead, cooldowns, crash dating) | [`scripts/test.ts`](scripts/test.ts), run with `npm test` |
| Parameters were not tuned | [`scripts/lib/config.ts`](scripts/lib/config.ts) and the [method changelog](#method-changelog) |
| Integrity incidents are disclosed | [`public/data/incidents.json`](public/data/incidents.json) and [Historical Record Integrity](#historical-record-integrity) |
| The site's numbers come from the agent | [`public/data/sismobit.json`](public/data/sismobit.json) |

---

## How CoinGecko API Is Used

In short:

- **Basket selection:** categories, market caps and coin details choose the 12 tokens per basket and confirm each is issued on Solana.
- **History and live prices:** daily closes build the return clouds; live prices make the hourly reading.
- **On-chain liquidity:** GeckoTerminal endpoints give DEX reserves and 24-hour volume for the exit check.
- **Attribution:** market data is credited to CoinGecko wherever it appears on the site.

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

These are indicators of available pool liquidity, not a guarantee that a trade of a given size can execute at the displayed price.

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
│   ├── reproduce.ts      recomputes a published reading from its published inputs
│   ├── independent-check.py  re-implements the measures in Python and checks the published data
│   ├── test.ts           automated checks
│   └── lib/
│       ├── analyze.ts    scores, crashes, backtest, event study, drivers, network
│       ├── coingecko.ts  CoinGecko API client
│       ├── config.ts     baskets, selection-rule version, fixed parameters
│       ├── env.ts        environment variables
│       ├── witnesses.ts  visitor witness signatures, counted per reading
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
├── api/rpc.ts            Vercel Edge Function: Devnet relay for sending witness signatures
├── docs/                 screenshots and GIFs of the real application
├── video/                demo video and the scripts that recorded its narration
├── public/data/
│   ├── sismobit.json     latest analysis of both baskets
│   ├── ledger.json       every reading: hash, file and Solana signature
│   ├── readings/         one JSON file per signed reading
│   ├── inputs/           daily closes behind each reading, one file per refresh
│   ├── liquidity.json    basket reserve over time
│   ├── witnesses.json    visitor witnesses, counted per reading
│   └── incidents.json    documented integrity incidents
├── .env.example
├── package.json
├── vercel.json
├── .github/workflows/agent.yml   hourly agent run on GitHub Actions
├── start.bat / setup-github.bat / setup-cloud.bat   Windows helpers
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
| `scripts/reproduce.ts` | Recomputes a published reading from its published inputs |
| `scripts/lib/analyze.ts` | Scores, crashes, backtest, event study, drivers, and projections |
| `scripts/lib/liquidity.ts` | On-chain DEX liquidity measurements |
| `scripts/lib/witnesses.ts` | Visitor witness signatures, counted per reading |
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
```

```bash
cd sismobit
```

```bash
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

The test suite checks mathematical calculations, transaction encoding, network behavior, witness counting, and backtest rules.

### Reproduce a Published Reading

```bash
npm run reproduce -- public/data/readings/<basket>/<file>.json
# for example:
npm run reproduce -- public/data/readings/memes/20261214-191330.json
```

Readings signed before Dec 14, 2026, 19:13 UTC predate published inputs; the script says so instead of guessing.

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

To test witness signing with a Phantom wallet that has no Devnet SOL, send some from the agent wallet:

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
| `SOLANA_RPC_URL` | Solana RPC the agent signs through; defaults to public Devnet. May be a private Devnet RPC with a key: it is never published |
| `DEVNET_RPC_URL` | Set in the **Vercel** project, not in `.env`: optional private Devnet RPC for the `api/rpc.ts` relay. Never published |
| `PUBLIC_SOLANA_RPC_URL` | Solana RPC the website uses to check the chain; published in `sismobit.json`, so it must be keyless (public Devnet by default) |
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

Vercel hosts the frontend; it does not run the autonomous agent.

#### Running the agent in the cloud (GitHub Actions)

The live agent runs on GitHub Actions, so no computer has to stay on. `.github/workflows/agent.yml` runs one cycle every hour (`npm run agent:once`) and commits `public/data` and the cached histories in `data/raw` after each; every push redeploys the site on Vercel. GitHub can delay or skip scheduled runs, so the agent does not rely on them: each run takes hourly readings for about five hours (inside the six-hour job limit) and then starts the next run itself. A schedule every three hours only restarts the chain if it ever stops; runs never overlap.

It needs three repository secrets (Settings → Secrets and variables → Actions): `COINGECKO_API_KEY`, `AGENT_KEYPAIR` (the contents of `.keys/agent.json`) and, optionally, `SOLANA_RPC_URL`. They are encrypted by GitHub, masked in logs, and never written to the repository; the key file is deleted before the commit step. On Windows, `setup-cloud.bat` sets them with the GitHub CLI from your local `.env` and starts the first run. Run only one agent at a time: stop the local one before enabling the workflow.

To run it on your own machine instead, keep `npm run agent` running with `PUBLISH_TO_GIT=true`.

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

The project contains 16 groups of automated checks covering the mathematics and application rules.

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

Separate tests cover witness counting (only signed readings, one per wallet per reading, the first one counts), the witness transaction layout (the agent's address stays attached through a 0-lamport transfer) and the date comparison (order of loops never changes the result, splits are reported as ambiguous, the 50% overlap boundary).

**Crash dating**

Synthetic market declines verify the crash threshold and the 30-day cooldown between counted crashes.

**Price quality**

A synthetic price series with repeated reversals is rejected, while an ordinary random-walk series passes.

### Independent Recomputation

`scripts/independent-check.py` re-implements the measures from scratch in Python with numpy, sharing no code with the TypeScript agent, and checks them against the published data (`python3 scripts/independent-check.py .`). On December 15, 2026:

| Check | Days | Result |
|---|---:|---|
| Token links (correlation ≥ 0.5), both baskets | 325 each | identical on every day |
| Mean Forman-Ricci curvature | 325 each | identical on every day |
| Network score (percentile of coupling) | 266 each | identical on every day |
| Persistent homology: L1 norm and the two strongest loops | 7 sample days, including Oct 31, Nov 9 and Nov 14 | identical (birth and death to 5 decimals) |
| Oct 31 → Nov 14 comparison (memes) | | same 3 links formed, same 4 broken (3 of them TRUMP's), same +313% total persistence |

Recomputing the shape score from the rounded L1 values in `sismobit.json` gives the published score on every day but one: 266 of 266 for the ecosystem basket, 265 of 266 for memes. The exception (May 31) is two days whose L1 values only become equal after rounding, while the agent ranks the full-precision values.

The comparison is correct, but correct is not the same as predictive: across the history, the number of links that changed over 14 days was not higher before crashes than on ordinary days (memes 10.0 against 11.1; ecosystem 9.1 against 8.5, matched or beaten by 22% of random windows). Link changes describe how the structure moved; they are not, on this sample, an early warning.

### Historical Record Integrity

The browser checks every record in the ledger, not only the latest ones. On December 14, 2026 at 17:16 UTC it reported: 54 of 61 records verified, 3 known incidents, 0 unexplained mismatches, and 4 early records that were never signed.

The two known incidents have a precise cause. While the agent was being updated, an old and a new copy ran at the same time. At 15:32 UTC each basket received two readings, signed 5 seconds apart, with the same file name, because names only carried hours and minutes. The second reading overwrote the first one's file. The second reading verifies against Solana; the first cannot be checked any more because its file is gone. Both Memo transactions remain on chain.

A third record has the same cause, found later: agent processes started before the update were still running with older code. At 16:34 UTC two of them signed a meme reading in the same second; the file on the site matches the other signature, which verifies. Between 16:34 and 17:03 UTC these old copies also published readings built with older basket rules.

The fixes: file names include seconds, and the agent takes a lock (`.agent.lock`, holding its process id) and refuses to start while another copy is running.

Two later cycles, at 23:02 UTC on December 14 and 00:48 UTC on December 15, produced readings that are in the ledger but **not signed**. The most likely cause: at that time the public Devnet RPC was refusing requests from the agent's network (HTTP 429, "Connection rate limits exceeded", seen from the same connection), partly because open copies of the website were re-checking the whole ledger every minute from the same connection. Both readings stay published and marked as unsigned; they were not signed afterwards, because a late signature would not prove when the reading was made. Since then the agent retries rate-limited RPC calls with growing pauses, the website checks the chain once per new reading instead of every minute, and a busy RPC is reported as busy rather than as records missing from the chain.

There are also no readings between 04:11 and 12:58 UTC on December 15. The agent had just moved to GitHub Actions, and GitHub skipped every scheduled run that night. Since then each run takes hourly readings for about five hours and starts the next run itself, without relying on GitHub's scheduler (see [Running the agent in the cloud](#running-the-agent-in-the-cloud-github-actions)).

The three incident records stay in the ledger for transparency. They are listed in `public/data/incidents.json`, identified by transaction signature, so any change to that list is visible in the Git history. The website labels them "Known incident" in amber, with the explanation and links to both transactions. The red "Mismatch" label is reserved for differences without an explanation; there are none.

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

Signed readings and visitor witnesses use Solana Devnet.

Devnet provides a public test environment for transaction ordering and integrity verification, but it is not Solana Mainnet.

### Data and Agent Trust

A valid signature proves that a reading matches the file committed by the agent.

It does not independently validate the accuracy of the original CoinGecko data or guarantee that the agent itself was uncompromised.

### No Financial Advice

SismoBit is a market research tool.

It does not provide investment recommendations, guarantee early warnings, or claim to predict market crashes reliably.

---

## Glossary

- **Topology:** the study of shape that survives stretching, such as how many separate pieces or loops a set of points forms.
- **Point cloud:** here, 40 days, each day a point whose coordinates are the 12 tokens' daily returns.
- **Filtration:** growing a ball around every point and watching connections, loops and filled regions appear as the radius increases.
- **Persistence:** how long a loop survives in the filtration, from the radius where it forms (birth) to where it is filled (death).
- **Persistence landscape:** a function built from all loops' lifetimes; its L1 norm is the single number behind the shape score.
- **Curvature (Forman-Ricci):** a number per network link that becomes more negative when both ends have many other links.
- **Coupling:** minus the average curvature: how much the tokens move as one block.
- **Percentile score:** where today's value sits among its own past values, from 0 to 100.

---

## Research References

The project's methodology draws on published research in topological data analysis and network curvature.

- Gidea, M. and Katz, Y. (2018). *Topological data analysis of financial time series: Landscapes of crashes.* Physica A, 491, 820-834. [doi:10.1016/j.physa.2017.09.028](https://doi.org/10.1016/j.physa.2017.09.028)
- Gidea, M., Goldsmith, D., Katz, Y., Roldan, P. and Shmalo, Y. (2020). *Topological recognition of critical transitions in time series of cryptocurrencies.* Physica A, 548, 123843. [doi:10.1016/j.physa.2019.123843](https://doi.org/10.1016/j.physa.2019.123843)
- Sandhu, R. S., Georgiou, T. T. and Tannenbaum, A. R. (2016). *Ricci curvature: An economic indicator for market fragility and systemic risk.* Science Advances, 2(5), e1501495. [doi:10.1126/sciadv.1501495](https://doi.org/10.1126/sciadv.1501495)

Sandhu et al. use Ollivier-Ricci curvature on weighted networks; SismoBit uses the simpler, unweighted Forman-Ricci curvature.

These works provide the academic context for investigating topological structures and network relationships as potential indicators of financial instability.

---

## License

SismoBit is open source under the **MIT License**.

See [LICENSE](LICENSE) for details.

---

**Data provided by CoinGecko.**

**A research tool, not financial advice.**