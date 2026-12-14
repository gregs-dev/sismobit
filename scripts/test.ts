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

console.log('All checks passed.');
