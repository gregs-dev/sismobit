// Every parameter below was fixed before the first run on real data.
// Changing them after looking at results would be curve fitting, so the
// README records them as the method, not as tuning knobs.

export interface SectorConfig {
  id: string;
  name: string;
  /** CoinGecko category id used to build the basket. */
  category: string;
  /** Drop of the equal-weight basket from its 14-day high that counts as a crash. */
  crashDrop: number;
  /** How many tokens of the category to consider, by market cap. */
  candidates?: number;
  /** Sectors whose tokens are left out of this basket. */
  excludeSectors?: string[];
}

/**
 * Bumped when the basket rules change, so the agent rebuilds stale baskets.
 * v2 (Dec 14): tokens must be issued on Solana. The "solana-ecosystem" category
 * also lists tokens that merely have a bridged copy on Solana (gold, a dollar
 * yield token, Chainlink, an exchange token), which are not the Solana market.
 */
export const BASKET_VERSION = 5;
// v5 (Dec 14): two ecosystem tokens had broken daily prices that jump 20-60% and
// snap back the next day (Sanctum Infinity, a staked SOL token that should track
// SOL; Zebec). Tokens whose daily returns have a lag-1 autocorrelation below -0.3
// are left out, and the staked filter also checks the CoinGecko id.
// v4 (Dec 14): tokenized stocks (xStocks such as CRCLX) are not crypto assets; left out.
// v3 (Dec 14): dollar and yield tokens issued on Solana (pstUSDC, ONyc) still
// slipped in, so anything moving less than 1% a day on average is treated as
// pegged, and the ecosystem basket leaves out tokens already in the meme basket.

export const SECTORS: SectorConfig[] = [
  { id: 'memes', name: 'Solana meme tokens', category: 'solana-meme-coins', crashDrop: 0.25 },
  { id: 'ecosystem', name: 'Solana ecosystem', category: 'solana-ecosystem', crashDrop: 0.15, candidates: 150, excludeSectors: ['memes'] },
];

export const METHOD = {
  /** Tokens per basket. */
  basketSize: 12,
  /** Candidates pulled from the category before history checks. */
  candidates: 50,
  /** Days in each point cloud. */
  window: 40,
  /** Past readings needed before a score is published. */
  minHistory: 60,
  /** Percentile at which the agent raises an alert. */
  alertPercentile: 95,
  /** Days after an alert before another one can fire. */
  alertCooldown: 7,
  /** An alert counts as a warning if a crash follows within this many days. */
  horizon: 14,
  /** Days used to find the recent high when detecting a crash. */
  crashLookback: 14,
  /** Days after a crash before another one can be counted. */
  crashCooldown: 30,
  /** Window of the volatility baseline the shape is compared against. */
  volWindow: 20,
  /** Two tokens are linked in the network when their returns correlate at least this much. */
  linkCorrelation: 0.5,
} as const;

/** Symbols that are pegged or wrapped and would add no information. */
export const EXCLUDED_SYMBOLS = new Set([
  'usdc', 'usdt', 'pyusd', 'usds', 'usde', 'dai', 'fdusd', 'usdg', 'eurc', 'usd1', 'susd',
  'usdy', 'paxg', 'xaut', 'wbtc', 'cbbtc', 'weth', 'wsol', 'sol-wormhole', 'tbtc', 'zbtc',
]);

/**
 * Public forecasts. A visitor answers: will this basket fall at least
 * `dropShare` x its crash threshold below today's level within `days` days?
 * SismoBit's own answer at the same moment is "yes" when its score is at or
 * above `tenseScore`.
 */
export const FORECAST = {
  days: 7,
  dropShare: 0.4,
  tenseScore: 70,
} as const;
