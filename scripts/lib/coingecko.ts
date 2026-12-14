import { env } from './env.ts';

const BASE = env.coingeckoPlan === 'pro'
  ? 'https://pro-api.coingecko.com/api/v3'
  : 'https://api.coingecko.com/api/v3';
const HEADER = env.coingeckoPlan === 'pro' ? 'x-cg-pro-api-key' : 'x-cg-demo-api-key';
// Demo keys allow about 30 calls per minute; stay comfortably below.
const GAP_MS = env.coingeckoPlan === 'pro' ? 250 : 2300;

let last = 0;
let calls = 0;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function callCount(): number {
  return calls;
}

export async function cg<T>(path: string, params: Record<string, string | number> = {}): Promise<T> {
  const url = new URL(BASE + path);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, String(v));

  for (let attempt = 0; attempt < 5; attempt++) {
    const wait = last + GAP_MS - Date.now();
    if (wait > 0) await sleep(wait);
    last = Date.now();
    calls++;
    const res = await fetch(url, { headers: { [HEADER]: env.coingeckoKey, accept: 'application/json' } });
    if (res.ok) return (await res.json()) as T;
    if (res.status === 429 || res.status >= 500) {
      const backoff = 15000 * (attempt + 1);
      console.warn(`  CoinGecko ${res.status} on ${path}, retrying in ${backoff / 1000}s`);
      await sleep(backoff);
      continue;
    }
    const body = await res.text();
    throw new Error(`CoinGecko ${res.status} on ${path}: ${body.slice(0, 200)}`);
  }
  throw new Error(`CoinGecko kept failing on ${path}`);
}

export interface MarketRow {
  id: string;
  symbol: string;
  name: string;
  image: string;
  current_price: number | null;
  market_cap: number | null;
  total_volume: number | null;
  price_change_percentage_24h: number | null;
  last_updated: string;
}

export function marketsByCategory(category: string, perPage: number): Promise<MarketRow[]> {
  return cg<MarketRow[]>('/coins/markets', {
    vs_currency: 'usd',
    category,
    order: 'market_cap_desc',
    per_page: perPage,
    page: 1,
  });
}

export function marketsByIds(ids: string[]): Promise<MarketRow[]> {
  return cg<MarketRow[]>('/coins/markets', {
    vs_currency: 'usd',
    ids: ids.join(','),
    per_page: ids.length,
    page: 1,
  });
}

export interface MarketChart {
  prices: [number, number][];
  total_volumes: [number, number][];
}

export function dailyChart(id: string, days: number | 'max'): Promise<MarketChart> {
  return cg<MarketChart>(`/coins/${id}/market_chart`, {
    vs_currency: 'usd',
    days,
    interval: 'daily',
  });
}

export interface CategoryRow {
  category_id: string;
  name: string;
}

export function categoryList(): Promise<CategoryRow[]> {
  return cg<CategoryRow[]>('/coins/categories/list');
}

export interface CoinDetail {
  id: string;
  /** Chain the token was issued on; null for a chain's own coin (SOL). */
  asset_platform_id: string | null;
  /** Contract address per chain, e.g. { solana: '<mint>' }. */
  platforms?: Record<string, string>;
}

export function coinDetail(id: string): Promise<CoinDetail> {
  return cg<CoinDetail>(`/coins/${id}`, {
    localization: 'false',
    tickers: 'false',
    market_data: 'false',
    community_data: 'false',
    developer_data: 'false',
    sparkline: 'false',
  });
}

export interface OnchainToken {
  attributes: {
    address: string;
    total_reserve_in_usd: string | null;
    volume_usd?: { h24?: string | null };
  };
}

/** GeckoTerminal data for up to 30 Solana mints in one call. */
export async function onchainTokens(mints: string[]): Promise<OnchainToken[]> {
  if (!mints.length) return [];
  const res = await cg<{ data: OnchainToken[] }>(`/onchain/networks/solana/tokens/multi/${mints.join(',')}`);
  return res.data ?? [];
}
