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
  volatility: SignalStats;
  best: Warning | null;
  precursors: Precursor[];
}

export interface Coin {
  id: string;
  symbol: string;
  name: string;
  image: string;
  price: number | null;
  change24h: number | null;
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
}

export interface SismoData {
  version: 1;
  generatedAt: string;
  source: { name: 'CoinGecko'; plan: string; url: string };
  method: {
    window: number;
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
