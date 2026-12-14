// Self-checks for the math and the Solana encoding. Run with `npm test`.
import assert from 'node:assert/strict';
import { createPublicKey, verify } from 'node:crypto';
import { landscapeL1, ripsH1 } from './lib/tda.ts';
import { base58Decode, base58Encode, MEMO_PROGRAM } from './lib/solana.ts';
import { percentileRank } from './lib/series.ts';

let seed = 42;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

// 1. A noisy circle has exactly one long-lived loop, born at the spacing of
//    the points and filled when the inscribed equilateral triangle appears (sqrt 3).
const circle = Array.from({ length: 40 }, (_, i) => {
  const a = (i / 40) * 2 * Math.PI;
  return [Math.cos(a) + 0.04 * (rnd() - 0.5), Math.sin(a) + 0.04 * (rnd() - 0.5), 0.04 * (rnd() - 0.5)];
});
const loops = ripsH1(circle);
assert.ok(loops.length >= 1, 'circle has a loop');
assert.ok(loops[0].death - loops[0].birth > 1.3, 'the loop is long-lived');
assert.ok(Math.abs(loops[0].death - Math.sqrt(3)) < 0.08, 'dies near sqrt(3)');
assert.ok(loops.slice(1).every((l) => l.death - l.birth < 0.2), 'other loops are noise');

// 2. The representative cycle is closed: every vertex has even degree.
const degree = new Map<number, number>();
for (const [a, b] of loops[0].cycle) {
  degree.set(a, (degree.get(a) ?? 0) + 1);
  degree.set(b, (degree.get(b) ?? 0) + 1);
}
assert.ok([...degree.values()].every((d) => d % 2 === 0), 'cycle is closed');

// 3. A loop is stronger than a blob of the same size.
const blob = Array.from({ length: 40 }, () => [rnd() - 0.5, rnd() - 0.5, rnd() - 0.5]);
assert.ok(landscapeL1(loops) > 5 * landscapeL1(ripsH1(blob)), 'circle beats blob');

// 4. Percentile ranks.
assert.equal(percentileRank([1, 2, 3, 4], 4), 100);
assert.equal(percentileRank([1, 2, 3, 4], 2), 50);

// 5. Base58 round trip on the Memo program id.
const memo = base58Decode(MEMO_PROGRAM);
assert.equal(memo.length, 32);
assert.equal(base58Encode(memo), MEMO_PROGRAM);
assert.equal(base58Encode(Uint8Array.from([0, 0, 1])), '112');

// 6. Ed25519 signatures made the way the agent makes them verify.
const { generateKeyPairSync, sign } = await import('node:crypto');
const { privateKey } = generateKeyPairSync('ed25519');
const msg = Buffer.from('sismobit');
assert.ok(verify(null, msg, createPublicKey(privateKey), sign(null, msg, privateKey)));

// 7. The Memo transaction message has the expected layout.
const { joinParts, memoMessageParts } = await import('../shared/wire.ts');
const msg2 = joinParts(memoMessageParts(new Uint8Array(32), new Uint8Array(32), 'abc'));
assert.equal(msg2.length, 3 + 1 + 64 + 32 + 5 + 3, 'memo message length');
assert.deepEqual([...msg2.slice(0, 4)], [1, 0, 1, 2], 'header and account count');

// 8. Forecasts are judged against the basket's closes in the window.
const { judgeForecasts } = await import('./lib/forecasts.ts');
const mkDays = (levels: number[], scores: number[]) =>
  levels.map((index, k) => ({
    date: new Date(Date.UTC(2026, 10, 1 + k)).toISOString().slice(0, 10),
    index,
    score: scores[k] ?? null,
    l1: null, volScore: null, loops: [], drivers: [],
  }));
// Nov 1 close = 1.00; the basket then slides 12% within the week.
const sector = { id: 'memes', name: 'Memes', days: mkDays([1, 0.98, 0.95, 0.9, 0.88, 0.92, 0.95, 0.97, 1], [80]) } as never;
const t = (d: string) => Date.parse(`${d}T12:00:00Z`) / 1000;
const judged = judgeForecasts(
  {
    a: { wallet: 'W1', memo: 'sismobit:forecast|v1|memes|yes', blockTime: t('2026-11-02') },
    b: { wallet: 'W2', memo: 'sismobit:forecast|v1|memes|no', blockTime: t('2026-11-02') },
    c: { wallet: 'W1', memo: 'sismobit:forecast|v1|memes|no', blockTime: t('2026-11-02') + 60 },
  },
  [sector],
);
assert.equal(judged.forecasts.length, 2, 'one forecast per wallet per day');
assert.ok(judged.forecasts.every((f) => f.outcome === 'yes'), 'a 12% slide beats the 10% question');
assert.deepEqual(judged.crowd, { right: 1, total: 2 });
assert.deepEqual(judged.sismobit, { right: 2, total: 2 }, 'score 80 means SismoBit said yes');

console.log('All checks passed.');
