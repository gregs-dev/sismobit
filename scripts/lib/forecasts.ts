// Visitors' forecasts, read from Solana and judged with the agent's own
// CoinGecko data. A forecast is a Memo transaction signed by the visitor's
// wallet that also lists the agent's address, so it shows up when the agent
// asks Solana for its own transaction history.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { FORECAST, SECTORS } from './config.ts';
import { rpc } from './solana.ts';
import type { Forecast, ForecastData, ForecastQuestion, SectorOutput, Tally } from '../../shared/types.ts';

const CACHE = 'data/raw/forecast-tx.json';
const OUT = 'public/data/forecasts.json';
const PREFIX = 'sismobit:forecast|v1|';

export interface Seen {
  wallet: string;
  memo: string;
  blockTime: number;
}

const day = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const addDays = (d: string, n: number) => day(Date.parse(`${d}T00:00:00Z`) + n * 864e5);

export function forecastQuestions(sectors: SectorOutput[]): ForecastQuestion[] {
  return sectors.map((s) => {
    const cfg = SECTORS.find((c) => c.id === s.id);
    return {
      sector: s.id,
      name: s.name,
      drop: Math.round((cfg?.crashDrop ?? 0.2) * FORECAST.dropShare * 1000) / 1000,
      days: FORECAST.days,
      tenseScore: FORECAST.tenseScore,
    };
  });
}

export async function updateForecasts(rpcUrl: string, agent: string, sectors: SectorOutput[]): Promise<number> {
  const cache: Record<string, Seen | null> = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, 'utf8')) : {};

  // Every transaction that lists the agent's address, newest first.
  const sigs = await rpc<{ signature: string; memo: string | null; err: unknown; blockTime: number | null }[]>(
    rpcUrl,
    'getSignaturesForAddress',
    [agent, { limit: 1000, commitment: 'confirmed' }],
  );
  for (const s of sigs) {
    if (s.err || !s.memo || !s.memo.includes(PREFIX) || s.signature in cache) continue;
    // Who signed it: the first account of the transaction.
    const tx = await rpc<{ transaction: { message: { accountKeys: string[] } } } | null>(rpcUrl, 'getTransaction', [
      s.signature,
      { encoding: 'json', commitment: 'confirmed', maxSupportedTransactionVersion: 0 },
    ]);
    const wallet = tx?.transaction.message.accountKeys[0];
    cache[s.signature] =
      wallet && s.blockTime ? { wallet, memo: s.memo.replace(/^\[\d+\]\s*/, ''), blockTime: s.blockTime } : null;
  }
  mkdirSync('data/raw', { recursive: true });
  writeFileSync(CACHE, JSON.stringify(cache));

  const data = judgeForecasts(cache, sectors);
  mkdirSync('public/data', { recursive: true });
  writeFileSync(OUT, JSON.stringify(data));
  return data.forecasts.length;
}

/** Pure part: turns the on-chain forecasts into judged results and tallies. */
export function judgeForecasts(cache: Record<string, Seen | null>, sectors: SectorOutput[]): ForecastData {
  const questions = forecastQuestions(sectors);
  const forecasts: Forecast[] = [];
  const taken = new Set<string>();

  const entries = Object.entries(cache)
    .filter((e): e is [string, Seen] => e[1] !== null)
    .sort((a, b) => a[1].blockTime - b[1].blockTime);

  for (const [signature, seen] of entries) {
    const body = seen.memo.slice(seen.memo.indexOf(PREFIX) + PREFIX.length);
    const [sectorId, call] = body.split('|');
    const sector = sectors.find((s) => s.id === sectorId);
    const q = questions.find((x) => x.sector === sectorId);
    if (!sector || !q || (call !== 'yes' && call !== 'no')) continue;

    const at = new Date(seen.blockTime * 1000).toISOString();
    const today = at.slice(0, 10);
    // One forecast per wallet, per basket, per day: the first one counts.
    const key = `${seen.wallet}|${sectorId}|${today}`;
    if (taken.has(key)) continue;
    taken.add(key);

    // Start: the last daily close before the forecast. Window: the next `days` closes.
    const startDate = addDays(today, -1);
    const resolvesOn = addDays(today, q.days - 1);
    const byDate = new Map(sector.days.map((d) => [d.date, d]));
    const start = byDate.get(startDate);
    const sismobitScore = start?.score ?? null;
    const sismobitCall = sismobitScore === null ? null : sismobitScore >= q.tenseScore ? 'yes' : 'no';

    let outcome: Forecast['outcome'] = null;
    let worst: number | null = null;
    if (start && byDate.has(resolvesOn)) {
      let low = Infinity;
      for (let k = 0; k < q.days; k++) {
        const d = byDate.get(addDays(today, k));
        if (d) low = Math.min(low, d.index);
      }
      worst = Math.round((low / start.index - 1) * 10000) / 10000;
      outcome = worst <= -q.drop ? 'yes' : 'no';
    }

    forecasts.push({
      signature,
      wallet: seen.wallet,
      sector: sectorId,
      call,
      at,
      startDate,
      resolvesOn,
      sismobitCall,
      outcome,
      worst,
    });
  }

  const tally = (pick: (f: Forecast) => 'yes' | 'no' | null): Tally => {
    const done = forecasts.filter((f) => f.outcome !== null && pick(f) !== null);
    return { right: done.filter((f) => pick(f) === f.outcome).length, total: done.length };
  };

  return {
    generatedAt: new Date().toISOString(),
    questions,
    forecasts: forecasts.slice(-300).reverse(),
    crowd: tally((f) => f.call),
    sismobit: tally((f) => f.sismobitCall),
  };
}
