// Builds each sector basket from CoinGecko and stores a year (or more) of
// daily closes in data/raw/<sector>.json.
//
//   npm run data

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { env, requireCoingeckoKey } from './lib/env.ts';
import { callCount, categoryList, coinDetail, dailyChart, marketsByCategory } from './lib/coingecko.ts';
import { BASKET_VERSION, EXCLUDED_SYMBOLS, METHOD, SECTORS } from './lib/config.ts';
import { correlation, lag1Autocorrelation, logReturns, std, toDailyCloses, type CoinHistory, type RawSector } from './lib/series.ts';

// Demo keys reach back 365 days; paid keys can read two years.
const DAYS = env.coingeckoPlan === 'pro' ? 730 : 365;

const PLATFORM_CACHE = 'data/raw/platforms.json';

/** True when the token was issued on Solana (or is SOL itself). Cached on disk. */
async function issuedOnSolana(id: string): Promise<boolean> {
  if (id === 'solana') return true;
  const cache: Record<string, string | null> = existsSync(PLATFORM_CACHE)
    ? JSON.parse(readFileSync(PLATFORM_CACHE, 'utf8'))
    : {};
  if (!(id in cache)) {
    cache[id] = (await coinDetail(id)).asset_platform_id;
    mkdirSync('data/raw', { recursive: true });
    writeFileSync(PLATFORM_CACHE, JSON.stringify(cache));
  }
  return cache[id] === 'solana';
}

export async function fetchSector(sectorId: string): Promise<RawSector> {
  const sector = SECTORS.find((s) => s.id === sectorId);
  if (!sector) throw new Error(`Unknown sector ${sectorId}`);
  console.log(`\n${sector.name}  (category ${sector.category})`);

  const rows = await marketsByCategory(sector.category, sector.candidates ?? METHOD.candidates);
  const candidates = rows.filter(
    (r) =>
      !EXCLUDED_SYMBOLS.has(r.symbol.toLowerCase()) &&
      // The id is checked too: Sanctum Infinity is named neutrally but listed as socean-staked-sol.
      !/wrapped|bridged|staked|liquid staking|stake pool|\busd\b|dollar|gold|yield|xstock|tokenized/i.test(`${r.name} ${r.id}`),
  );

  const excluded = new Set<string>();
  for (const other of sector.excludeSectors ?? []) {
    const path = `data/raw/${other}.json`;
    if (existsSync(path)) for (const c of (JSON.parse(readFileSync(path, 'utf8')) as RawSector).coins) excluded.add(c.id);
  }

  const chosen: (CoinHistory & { returns: number[] })[] = [];
  const minDays = DAYS - 6;

  for (const row of candidates) {
    if (chosen.length >= METHOD.basketSize) break;
    if (excluded.has(row.id)) {
      console.log(`  skip ${row.symbol.toUpperCase().padEnd(8)} already in another basket`);
      continue;
    }
    if (/usd/i.test(row.symbol)) {
      console.log(`  skip ${row.symbol.toUpperCase().padEnd(8)} dollar token`);
      continue;
    }
    if (!(await issuedOnSolana(row.id))) {
      console.log(`  skip ${row.symbol.toUpperCase().padEnd(8)} not issued on Solana`);
      continue;
    }
    const chart = await dailyChart(row.id, DAYS);
    const closes = toDailyCloses(chart.prices);
    const dates = Object.keys(closes).sort();
    if (dates.length < minDays) {
      console.log(`  skip ${row.symbol.toUpperCase().padEnd(8)} only ${dates.length} days of history`);
      continue;
    }
    const returns = logReturns(dates.map((d) => closes[d]));
    if (std(returns) < 0.01) {
      console.log(`  skip ${row.symbol.toUpperCase().padEnd(8)} price barely moves (pegged)`);
      continue;
    }
    if (lag1Autocorrelation(returns) < -0.3) {
      console.log(`  skip ${row.symbol.toUpperCase().padEnd(8)} price snaps back day to day (unreliable pricing)`);
      continue;
    }
    const twin = chosen.find((c) => correlation(c.returns, returns) > 0.97);
    if (twin) {
      console.log(`  skip ${row.symbol.toUpperCase().padEnd(8)} moves like ${twin.symbol.toUpperCase()}`);
      continue;
    }
    chosen.push({ id: row.id, symbol: row.symbol, name: row.name, image: row.image, closes, returns });
    console.log(`  take ${row.symbol.toUpperCase().padEnd(8)} ${dates.length} days`);
  }

  if (chosen.length < 6) {
    throw new Error(`Only ${chosen.length} usable tokens in ${sector.category}; need at least 6.`);
  }

  return {
    basketVersion: BASKET_VERSION,
    sectorId: sector.id,
    category: sector.category,
    fetchedAt: new Date().toISOString(),
    plan: env.coingeckoPlan,
    coins: chosen.map(({ returns: _r, ...c }) => c),
  };
}

/**
 * Refreshes the daily closes of an existing basket without choosing its tokens
 * again. The composition stays fixed for a given rules version: re-ranking by
 * market cap every day would swap tokens in and out, and the backtest of a
 * basket that changes under it would change with it.
 */
export async function refreshSector(raw: RawSector): Promise<RawSector> {
  const coins = [];
  for (const c of raw.coins) {
    try {
      const closes = toDailyCloses((await dailyChart(c.id, DAYS)).prices);
      coins.push({ ...c, closes: Object.keys(closes).length ? closes : c.closes });
    } catch (e) {
      console.log(`  keep ${c.symbol.toUpperCase().padEnd(8)} previous history (${e instanceof Error ? e.message : e})`);
      coins.push(c);
    }
  }
  return { ...raw, fetchedAt: new Date().toISOString(), plan: env.coingeckoPlan, coins };
}

export async function fetchAll(): Promise<void> {
  mkdirSync('data/raw', { recursive: true });
  const known = new Set((await categoryList()).map((c) => c.category_id));
  for (const s of SECTORS) {
    if (!known.has(s.category)) {
      console.warn(`Category ${s.category} not found on CoinGecko, skipping ${s.name}.`);
      continue;
    }
    const raw = await fetchSector(s.id);
    writeFileSync(`data/raw/${s.id}.json`, JSON.stringify(raw));
  }
  console.log(`\nDone. ${callCount()} CoinGecko calls.`);
}

if (process.argv[1]?.endsWith('fetch.ts')) {
  requireCoingeckoKey();
  fetchAll().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
