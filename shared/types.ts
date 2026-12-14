// Shape of public/data/sismobit.json and public/data/ledger.json.
// Shared by the agent (writer) and the web app (reader).

export type Vec3 = [number, number, number];
export type State = 'warming' | 'quiet' | 'tense' | 'tearing';

export interface Loop {
  birth: number;
  death: number;
  /** Edges of a representative cycle, as indices into `points`. */
  edges: [number, number][];
}

export interface DayReading {
  date: string;
  /** Persistence landscape L1 norm of the 40-day window ending this day. */
  l1: number | null;
  /** Percentile of l1 against its own past, 0 to 100. Null while warming up. */
  score: number | null;
  /** Same percentile for the volatility baseline. */
  volScore: number | null;
  /** Equal-weight basket level, 1 at the start. */
  index: number;
  loops: Loop[];
  /** Top tokens pulling this day's loops apart: [coin index, share 0-1]. */
  drivers: [number, number][];
  /** Mean Forman-Ricci curvature of the token network over the window. */
  curvature: number | null;
  /** Percentile of network coupling (minus the curvature) against its own past. */
  netScore: number | null;
  /** Network links [coin index, coin index] and the 2D token map. */
  links: [number, number][];
  map: [number, number][];
}

export interface Driver {
  /** Index into `coins`. */
  coin: number;
  /** Share of the strongest loops' stretch explained by this token, 0 to 1. */
  share: number;
}

/** Average score around crashes, against the same average on random days. */
export interface EventStudy {
  offsets: number[];
  mean: (number | null)[];
  /** 5th and 95th percentile of the same average over random sets of days. */
  lo: number[];
  hi: number[];
  crashes: number;
  /** Average score over all scored days. */
  baseline: number;
  /** Average score in the horizon before crashes. */
  preMean: number | null;
  /** Share of random draws whose pre-crash average is at least `preMean`. */
  chance: number | null;
}

export interface TokenLiquidity {
  id: string;
  /** USD reserve of this token across its Solana DEX pools. */
  reserve: number | null;
  volume24h: number | null;
  /** reserve / market cap. */
  depth: number | null;
}

export interface Liquidity {
  at: string;
  /** Basket reserve, leaving out `excluded` (SOL sits in almost every pool). */
  total: number;
  excluded?: string[];
  volume24h: number;
  tokens: TokenLiquidity[];
  /** Basket reserve at each agent reading since tracking began. */
  history: { at: string; total: number }[];
}

export interface MarkedDay {
  /** Index into `days`. */
  i: number;
  date: string;
  value: number;
}

export interface Warning {
  crashDate: string;
  alertDate: string;
  leadDays: number;
  drop: number;
}

export interface SignalStats {
  alerts: number;
  warned: number;
  falseAlarms: number;
  medianLead: number | null;
  /** Share of alerts followed by a crash within the horizon. */
  precision: number | null;
}

/** What the score did in the horizon before a crash, alert or not. */
export interface Precursor {
  crashDate: string;
  drop: number;
  /** Score at the start of the horizon. */
  from: number | null;
  /** Highest score inside the horizon, and when. */
  peak: number | null;
  peakDate: string | null;
}

export interface Evaluation {
  scoredFrom: string | null;
  crashes: number;
  /** Crashes with enough scored history before them to be judged. */
  evaluable: number;
  shape: SignalStats;
  network: SignalStats;
  volatility: SignalStats;
  best: Warning | null;
  precursors: Precursor[];
  eventStudy: EventStudy | null;
  networkEventStudy: EventStudy | null;
}

export interface Coin {
  id: string;
  symbol: string;
  name: string;
  image: string;
  price: number | null;
  change24h: number | null;
  marketCap: number | null;
}

export interface LiveReading {
  at: string;
  score: number | null;
  state: State;
  l1: number;
  loops: Loop[];
  /** Index into `points` of the live point (always points.length - 1). */
  point: number;
  /** Basket change since the last daily close. */
  basketChange: number;
  drivers: Driver[];
  curvature: number | null;
  netScore: number | null;
  links: [number, number][];
  map: [number, number][];
}

export interface SectorOutput {
  id: string;
  name: string;
  category: string;
  /** Drop from the 14-day high that counts as a crash for this basket. */
  crashDrop: number;
  coins: Coin[];
  days: DayReading[];
  /** One 3D point per day in `days`, then one for the live reading. */
  points: Vec3[];
  crashes: MarkedDay[];
  alerts: MarkedDay[];
  evaluation: Evaluation;
  live: LiveReading;
  /** On-chain DEX liquidity of the basket, from CoinGecko's onchain API. */
  liquidity: Liquidity | null;
}

export interface SismoData {
  version: 1;
  generatedAt: string;
  source: { name: 'CoinGecko'; plan: string; url: string };
  method: {
    window: number;
    linkCorrelation?: number;
    basketSize: number;
    minHistory: number;
    alertPercentile: number;
    alertCooldown: number;
    horizon: number;
    crashLookback: number;
    volWindow: number;
  };
  agent: { address: string | null; cluster: 'devnet'; rpc: string; intervalMinutes: number };
  sectors: SectorOutput[];
}

export interface LedgerEntry {
  sector: string;
  at: string;
  score: number | null;
  state: State;
  alert: boolean;
  /** SHA-256 of the reading file, hex. */
  hash: string;
  /** Path of the reading file, relative to the site root. */
  file: string;
  signature: string | null;
}

export function stateOf(score: number | null): State {
  if (score === null) return 'warming';
  if (score < 70) return 'quiet';
  if (score < 95) return 'tense';
  return 'tearing';
}

export interface ForecastQuestion {
  sector: string;
  name: string;
  /** Drop from the starting level that makes the answer "yes", 0 to 1. */
  drop: number;
  days: number;
  tenseScore: number;
}

export interface Forecast {
  signature: string;
  wallet: string;
  sector: string;
  call: 'yes' | 'no';
  at: string;
  /** UTC date whose close is the starting level. */
  startDate: string;
  resolvesOn: string;
  sismobitCall: 'yes' | 'no' | null;
  /** What happened, once the window has closed. */
  outcome: 'yes' | 'no' | null;
  /** Lowest basket level in the window relative to the start, once known. */
  worst: number | null;
}

export interface Tally {
  right: number;
  total: number;
}

export interface ForecastData {
  generatedAt: string;
  questions: ForecastQuestion[];
  forecasts: Forecast[];
  crowd: Tally;
  sismobit: Tally;
}
