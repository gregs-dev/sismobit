import type { LedgerEntry, Loop, SectorOutput, SismoData, Vec3 } from '../shared/types.ts';

export type Theme = 'dark' | 'light' | 'navy';

/** Mutable state read by the background canvas on every frame. */
export interface Scene {
  sector: SectorOutput | null;
  /** Index into `sector.points` of the last day of the window shown. */
  end: number;
  anchorX: number;
  anchorY: number;
  size: number;
  opacity: number;
  mesh: boolean;
  theme: Theme;
}

export async function loadData(): Promise<SismoData | null> {
  try {
    const res = await fetch(`/data/sismobit.json?t=${Date.now()}`);
    if (!res.ok) return null;
    return normalize((await res.json()) as SismoData);
  } catch {
    return null;
  }
}

/** Fills fields that older agent versions did not write, so the page never breaks on stale data. */
function normalize(d: SismoData): SismoData {
  for (const s of d.sectors ?? []) {
    s.live.drivers ??= [];
    s.live.loops ??= [];
    s.liquidity ??= null;
    s.evaluation.precursors ??= [];
    s.evaluation.eventStudy ??= null;
    s.evaluation.networkEventStudy ??= null;
    s.evaluation.network ??= { alerts: 0, warned: 0, falseAlarms: 0, medianLead: null, precision: null };
    s.live.links ??= [];
    s.live.map ??= [];
    s.live.curvature ??= null;
    s.live.netScore ??= null;
    for (const day of s.days) {
      day.drivers ??= [];
      day.links ??= [];
      day.map ??= [];
      day.curvature ??= null;
      day.netScore ??= null;
    }
    for (const c of s.coins) c.marketCap ??= null;
  }
  return d;
}

export async function loadLedger(): Promise<LedgerEntry[]> {
  try {
    const res = await fetch(`/data/ledger.json?t=${Date.now()}`);
    if (!res.ok) return [];
    return (await res.json()) as LedgerEntry[];
  } catch {
    return [];
  }
}

/** Points and loops of the window that ends at `end`. */
export function windowOf(sector: SectorOutput, end: number, size: number): { pts: Vec3[]; loops: Loop[]; first: number } {
  const first = Math.max(0, end - size + 1);
  const pts = sector.points.slice(first, end + 1);
  const isLive = end === sector.points.length - 1;
  const loops = isLive ? sector.live.loops : (sector.days[end]?.loops ?? []);
  return { pts, loops, first };
}

export function scoreAt(sector: SectorOutput, end: number): number | null {
  if (end === sector.points.length - 1) return sector.live.score;
  return sector.days[end]?.score ?? null;
}

export const fmtScore = (s: number | null): string => (s === null ? '—' : String(Math.round(s)));

export const fmtPct = (x: number | null, digits = 1): string =>
  x === null || !Number.isFinite(x) ? '—' : `${x > 0 ? '+' : ''}${(x * 100).toFixed(digits)}%`;

export function fmtDate(iso: string): string {
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso);
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
}

export function fmtTime(iso: string): string {
  return new Date(iso).toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
}

export function ago(iso: string): string {
  const m = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (m < 1) return 'just now';
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  return h < 48 ? `${h} h ago` : `${Math.round(h / 24)} days ago`;
}

export async function sha256Hex(buf: ArrayBuffer): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', buf);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export interface ChainMemo {
  signature: string;
  memo: string;
  blockTime: number | null;
}

/** Reads the agent's recent memos straight from Solana. */
export async function chainMemos(rpc: string, address: string, limit = 100): Promise<ChainMemo[]> {
  const res = await fetch(rpc, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'getSignaturesForAddress',
      params: [address, { limit, commitment: 'confirmed' }],
    }),
  });
  const body = (await res.json()) as {
    result?: { signature: string; memo: string | null; blockTime: number | null; err: unknown }[];
  };
  return (body.result ?? [])
    .filter((r) => r.memo && !r.err)
    .map((r) => ({
      signature: r.signature,
      // The RPC prefixes memos with their length, e.g. "[142] sismobit:v1|...".
      memo: (r.memo as string).replace(/^\[\d+\]\s*/, ''),
      blockTime: r.blockTime,
    }));
}

export const explorerTx = (sig: string) => `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
export const explorerAddr = (a: string) => `https://explorer.solana.com/address/${a}?cluster=devnet`;
