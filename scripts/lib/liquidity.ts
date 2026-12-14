// On-chain DEX liquidity of each basket, from CoinGecko's onchain (GeckoTerminal) API.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { coinDetail, onchainTokens } from './coingecko.ts';
import type { Liquidity, SectorOutput } from '../../shared/types.ts';

const MINTS = 'data/raw/mints.json';
const HISTORY = 'public/data/liquidity.json';
const WSOL = 'So11111111111111111111111111111111111111112';

type History = { at: string; sectors: Record<string, number> }[];

/** Solana mint of a CoinGecko coin, cached on disk. */
async function mintOf(id: string): Promise<string | null> {
  if (id === 'solana') return WSOL;
  const cache: Record<string, string | null> = existsSync(MINTS) ? JSON.parse(readFileSync(MINTS, 'utf8')) : {};
  if (!(id in cache)) {
    const d = await coinDetail(id);
    cache[id] = d.platforms?.solana || null;
    mkdirSync('data/raw', { recursive: true });
    writeFileSync(MINTS, JSON.stringify(cache));
  }
  return cache[id];
}

const num = (s: string | null | undefined): number | null => {
  const n = s === null || s === undefined ? NaN : Number(s);
  return Number.isFinite(n) ? n : null;
};

/** Fills `sector.liquidity` and appends the basket total to the shared history. */
export async function attachLiquidity(sectors: SectorOutput[]): Promise<void> {
  const history: History = existsSync(HISTORY) ? JSON.parse(readFileSync(HISTORY, 'utf8')) : [];
  const at = new Date().toISOString();
  const entry: History[number] = { at, sectors: {} };

  for (const s of sectors) {
    const mints = new Map<string, string>();
    for (const c of s.coins) {
      const m = await mintOf(c.id);
      if (m) mints.set(c.id, m);
    }
    const rows = await onchainTokens([...mints.values()]);
    const byMint = new Map(rows.map((r) => [r.attributes.address, r.attributes]));

    const tokens = s.coins.map((c) => {
      const a = byMint.get(mints.get(c.id) ?? '');
      const reserve = num(a?.total_reserve_in_usd);
      return {
        id: c.id,
        reserve,
        volume24h: num(a?.volume_usd?.h24),
        depth: reserve !== null && c.marketCap ? reserve / c.marketCap : null,
      };
    });
    // SOL is one side of almost every Solana pool, so its reserve would swamp
    // the basket total. It still appears per token.
    const counted = tokens.filter((x) => x.id !== 'solana');
    const total = counted.reduce((t, x) => t + (x.reserve ?? 0), 0);
    const volume24h = counted.reduce((t, x) => t + (x.volume24h ?? 0), 0);
    entry.sectors[s.id] = total;

    const liquidity: Liquidity = {
      at,
      total,
      excluded: tokens.length !== counted.length ? ['SOL'] : [],
      volume24h,
      tokens,
      history: [...history, entry]
        .filter((h) => h.sectors[s.id] !== undefined)
        .slice(-500)
        .map((h) => ({ at: h.at, total: h.sectors[s.id] })),
    };
    s.liquidity = liquidity;
  }

  mkdirSync('public/data', { recursive: true });
  writeFileSync(HISTORY, JSON.stringify([...history, entry].slice(-2000)));
}
