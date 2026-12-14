// Recomputes a published reading from its published inputs and checks it.
//   npm run reproduce -- public/data/readings/memes/20261214-180000.json
// No network: the daily closes come from public/data/inputs, the live prices
// from the reading itself. The script then hashes the reading and looks up its
// Solana signature in the ledger, so the memo can be checked on the explorer.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { analyze } from './lib/analyze.ts';
import type { MarketRow } from './lib/coingecko.ts';
import type { RawSector } from './lib/series.ts';
import type { LedgerEntry } from '../shared/types.ts';

const path = process.argv[2];
if (!path || !existsSync(path)) {
  console.error('Usage: npm run reproduce -- public/data/readings/<basket>/<file>.json');
  process.exit(1);
}
const bytes = readFileSync(path);
const reading = JSON.parse(bytes.toString('utf8'));
if (!reading.inputs) {
  console.error('This reading predates published inputs (added on Dec 14, 2026). Pick a newer one.');
  process.exit(1);
}

const inputPath = `public/${reading.inputs.file}`;
const inputBytes = readFileSync(inputPath);
const inputHash = createHash('sha256').update(inputBytes).digest('hex');
const ok = (b: boolean) => (b ? 'OK  ' : 'FAIL');
let failures = 0;
const check = (label: string, pass: boolean, detail = '') => {
  if (!pass) failures++;
  console.log(`${ok(pass)} ${label}${detail ? `  (${detail})` : ''}`);
};

check('inputs file matches the hash inside the reading', inputHash === reading.inputs.sha256, inputPath);

const inputs = JSON.parse(inputBytes.toString('utf8'));
const raw: RawSector = { ...inputs, category: '', plan: '' };
// Live prices exactly as the agent saw them, from the reading's basket.
const rows = reading.basket.map((b: { id: string; price: number | null }) => ({ id: b.id, current_price: b.price }) as MarketRow);
const out = analyze(raw, rows);

const close = (a: number | null, b: number | null) => (a === null || b === null ? a === b : Math.abs(a - b) < 1e-6);
check('shape L1 norm', close(out.live.l1, reading.l1), `${out.live.l1} vs ${reading.l1}`);
check('shape score', close(out.live.score, reading.score), `${out.live.score} vs ${reading.score}`);
check('state', out.live.state === reading.state, out.live.state);
check('network curvature', close(out.live.curvature, reading.network.curvature), `${out.live.curvature} vs ${reading.network.curvature}`);
check('network score', close(out.live.netScore, reading.network.score), `${out.live.netScore} vs ${reading.network.score}`);
check('network links', out.live.links.length === reading.network.links, String(out.live.links.length));

const hash = createHash('sha256').update(bytes).digest('hex');
const rel = path.replace(/^public\//, '');
const ledger: LedgerEntry[] = existsSync('public/data/ledger.json') ? JSON.parse(readFileSync('public/data/ledger.json', 'utf8')) : [];
const entry = ledger.find((e) => e.file === rel);
check('reading hash matches the ledger', entry?.hash === hash, hash);
if (entry?.signature) {
  console.log(`\nMemo on Solana Devnet: https://explorer.solana.com/tx/${entry.signature}?cluster=devnet`);
  console.log(`It should end with sha256=${hash}`);
}
console.log(failures ? `\n${failures} check(s) failed.` : '\nReading reproduced exactly.');
process.exit(failures ? 1 : 0);
