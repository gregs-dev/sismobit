// Witnesses: visitors who checked a reading against its memo on Solana and signed
// a Memo saying so, from their own wallet. The agent finds them on-chain and
// publishes how many independent wallets vouched for each reading.
//
// Memo format:  sismobit:witness|v1|<sector>|<sha256 of the reading file>
// The transaction also carries a 0-lamport transfer to the agent, so it shows
// up in the agent's own transaction history (see shared/wire.ts).

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { rpc } from './solana.ts';
import type { LedgerEntry, Witness, WitnessData } from '../../shared/types.ts';

const CACHE = 'data/raw/witness-tx.json';
const OUT = 'public/data/witnesses.json';
const PREFIX = 'sismobit:witness|v1|';

interface Seen {
  wallet: string;
  memo: string;
  blockTime: number;
}

export async function updateWitnesses(rpcUrl: string, agent: string, ledger: LedgerEntry[]): Promise<WitnessData> {
  const cache: Record<string, Seen | null> = existsSync(CACHE) ? JSON.parse(readFileSync(CACHE, 'utf8')) : {};

  // Every transaction that touches the agent's address, newest first.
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

  const data = countWitnesses(cache, ledger);
  mkdirSync('public/data', { recursive: true });
  writeFileSync(OUT, JSON.stringify(data));
  return data;
}

/**
 * Pure part: keeps witnesses that name a signed reading of the ledger, one per
 * wallet per reading (the first one counts), and counts them per reading.
 */
export function countWitnesses(cache: Record<string, Seen | null>, ledger: LedgerEntry[]): WitnessData {
  const signed = new Map(ledger.filter((e) => e.signature).map((e) => [`${e.sector}|${e.hash}`, e]));
  const taken = new Set<string>();
  const witnesses: Witness[] = [];
  const entries = Object.entries(cache)
    .filter((e): e is [string, Seen] => e[1] !== null)
    .sort((a, b) => a[1].blockTime - b[1].blockTime);
  for (const [signature, seen] of entries) {
    const body = seen.memo.slice(seen.memo.indexOf(PREFIX) + PREFIX.length);
    const [sector, hash] = body.split('|');
    const reading = signed.get(`${sector}|${hash}`);
    if (!reading || !/^[0-9a-f]{64}$/.test(hash ?? '')) continue;
    const key = `${seen.wallet}|${hash}`;
    if (taken.has(key)) continue;
    taken.add(key);
    witnesses.push({
      signature,
      wallet: seen.wallet,
      sector,
      hash,
      at: new Date(seen.blockTime * 1000).toISOString(),
      readingAt: reading.at,
      file: reading.file,
    });
  }
  const byHash: Record<string, number> = {};
  for (const w of witnesses) byHash[w.hash] = (byHash[w.hash] ?? 0) + 1;
  return {
    generatedAt: new Date().toISOString(),
    witnesses: witnesses.reverse(),
    byHash,
    wallets: new Set(witnesses.map((w) => w.wallet)).size,
  };
}
