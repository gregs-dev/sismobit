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

// 8. Witnesses: only signed readings count, one per wallet per reading, first one wins.
const { countWitnesses } = await import('./lib/witnesses.ts');
{
  const h1 = 'a'.repeat(64);
  const h2 = 'b'.repeat(64);
  const ledger = [
    { sector: 'memes', at: '2026-12-15T01:00:00Z', score: 20, state: 'quiet', alert: false, hash: h1, file: 'data/readings/memes/1.json', signature: 'S1' },
    { sector: 'memes', at: '2026-12-15T02:00:00Z', score: 21, state: 'quiet', alert: false, hash: h2, file: 'data/readings/memes/2.json', signature: null },
  ] as never;
  const w = (wallet: string, memo: string, t: number) => ({ wallet, memo, blockTime: t });
  const out = countWitnesses(
    {
      a: w('W1', `sismobit:witness|v1|memes|${h1}`, 100),
      b: w('W1', `sismobit:witness|v1|memes|${h1}`, 200), // same wallet, same reading: ignored
      c: w('W2', `sismobit:witness|v1|memes|${h1}`, 300),
      d: w('W3', `sismobit:witness|v1|memes|${h2}`, 400), // reading never signed: ignored
      e: w('W4', `sismobit:witness|v1|ecosystem|${h1}`, 500), // wrong basket for that hash: ignored
      f: w('W5', 'sismobit:witness|v1|memes|nothex', 600),
      g: null,
    },
    ledger,
  );
  assert.equal(out.witnesses.length, 2, 'two valid witnesses');
  assert.equal(out.byHash[h1], 2);
  assert.equal(out.wallets, 2);
  assert.equal(out.witnesses[0].wallet, 'W2', 'newest first');
  assert.equal(out.witnesses[1].signature, 'a', 'the first signature of a wallet counts');
}

// 9. Token network: links, Forman-Ricci curvature and the token map.
const { correlationMatrix, thresholdEdges, formanRicci, meanCurvature, tokenMap } = await import('../shared/network.ts');
// K4: every node has degree 3, so every edge has curvature 4 - 3 - 3 = -2.
const k4: [number, number][] = [[0, 1], [0, 2], [0, 3], [1, 2], [1, 3], [2, 3]];
assert.deepEqual(formanRicci(4, k4), [-2, -2, -2, -2, -2, -2]);
// A path a-b-c: degrees 1, 2, 1, so both edges have curvature 1.
assert.deepEqual(formanRicci(3, [[0, 1], [1, 2]]), [1, 1]);
assert.equal(meanCurvature(3, []), null, 'no links, no curvature');
// Tokens A and B move together, C moves against them.
const days = Array.from({ length: 40 }, (_, i) => {
  const m = Math.sin(i * 1.7) * 0.05;
  return [m, m * 0.9 + 0.001 * Math.cos(i), -m];
});
const corr = correlationMatrix(days);
assert.ok(corr[0][1] > 0.95 && corr[0][2] < -0.95, 'correlations');
assert.deepEqual(thresholdEdges(corr, 0.5), [[0, 1]], 'only A and B are linked');
const map = tokenMap(corr);
const dist = (i: number, j: number) => Math.hypot(map[i][0] - map[j][0], map[i][1] - map[j][1]);
assert.ok(dist(0, 1) < dist(0, 2), 'linked tokens sit closer on the map');
// Aligning with a rotated copy of itself reproduces the original positions.
const rotated = map.map(([x, y]) => [-y, x] as [number, number]);
const aligned = tokenMap(corr, rotated);
assert.ok(aligned.every(([x, y], i) => Math.hypot(x - rotated[i][0], y - rotated[i][1]) < 1e-6), 'map follows the previous day');
// A tighter market (more links) has a more negative mean curvature.
assert.ok((meanCurvature(4, k4) ?? 0) < (meanCurvature(4, [[0, 1], [2, 3]]) ?? 0), 'coupling lowers curvature');

// 10. The full analysis emits the network signal and judges it on the same crashes.
const { analyze } = await import('./lib/analyze.ts');
let s2 = 3;
const r2 = () => ((s2 = (s2 * 16807) % 2147483647) / 2147483647);
const g2 = () => Math.sqrt(-2 * Math.log(r2() + 1e-12)) * Math.cos(2 * Math.PI * r2());
const closes = Array.from({ length: 8 }, () => ({} as Record<string, number>));
const lv = new Array(8).fill(1);
for (let d = 0; d < 200; d++) {
  const mkt = 0.03 * g2() - (d > 150 && d < 158 ? 0.06 : 0);
  const date = new Date(Date.UTC(2026, 0, 1 + d)).toISOString().slice(0, 10);
  for (let c = 0; c < 8; c++) {
    lv[c] *= Math.exp(mkt + 0.03 * g2());
    closes[c][date] = lv[c];
  }
}
const out = analyze({
  sectorId: 'memes',
  category: 'x',
  fetchedAt: '',
  plan: 'demo',
  coins: closes.map((cl, i) => ({ id: `t${i}`, symbol: `t${i}`, name: `T${i}`, image: '', closes: cl })),
});
const scored = out.days.filter((d) => d.netScore !== null);
assert.ok(scored.length > 50, 'network scores are published');
assert.ok(out.days.every((d) => d.netScore === null || (d.netScore >= 0 && d.netScore <= 100)), 'scores in range');
assert.equal(out.days.findIndex((d) => d.netScore !== null), out.days.findIndex((d) => d.score !== null), 'both signals start on the same day');
assert.ok(out.crashes.length >= 1, 'the synthetic crash is detected');
assert.equal(typeof out.evaluation.network.warned, 'number');
assert.ok(out.days.at(-1)!.map.length === 8 && out.live.map.length === 8, 'token map for every day and live');

// 11. Backtest rules, checked directly.
const { alertDays, judge } = await import('./lib/analyze.ts');
// Cooldown: a score stuck above the line fires once every 7 days, not every day.
assert.deepEqual(alertDays(Array.from({ length: 21 }, () => 99)), [0, 7, 14], 'alerts respect the 7-day cooldown');
assert.deepEqual(alertDays([null, 50, 94.9, 95, 96, null, 10]), [3], 'alert only from 95 up');
// Judging: alert 10 warns the crash on day 20 (10 days ahead), alert 50 is a false
// alarm, alert 95 is younger than the 14-day horizon so it is not judged yet.
const j = judge([10, 50, 95], [{ i: 20, date: 'c', value: -0.3 }], 0, 100);
assert.equal(j.warned, 1, 'one crash warned');
assert.equal(j.medianLead, 10, 'lead counted in days');
assert.equal(j.falseAlarms, 1, 'only the judged alert without a crash is false');
assert.equal(j.precision, 0.5, 'precision over judged alerts only');
// An alert more than 14 days before a crash does not count as a warning.
assert.equal(judge([5], [{ i: 20, date: 'c', value: -0.3 }], 0, 100).warned, 0, 'warning window is 14 days');
// A crash too early to have a scored 14-day run-up is not judged.
assert.equal(judge([], [{ i: 20, date: 'c', value: -0.3 }], 10, 100).warned, 0);

// 12. No look-ahead: scoring the first 150 days alone gives exactly the same
// scores for those days as scoring all 200.
const cut = closes.map((cl) => Object.fromEntries(Object.entries(cl).slice(0, 150)));
const early = analyze({
  sectorId: 'memes',
  category: 'x',
  fetchedAt: '',
  plan: 'demo',
  coins: cut.map((cl, i) => ({ id: `t${i}`, symbol: `t${i}`, name: `T${i}`, image: '', closes: cl })),
});
assert.ok(early.days.length > 100, 'truncated run has days');
early.days.forEach((d, k) => {
  const f = out.days[k];
  assert.equal(d.date, f.date);
  assert.equal(d.score, f.score, `shape score on ${d.date} does not depend on later days`);
  assert.equal(d.netScore, f.netScore, `network score on ${d.date} does not depend on later days`);
  assert.equal(d.volScore, f.volScore, `volatility score on ${d.date} does not depend on later days`);
  assert.deepEqual(d.links, f.links, `links on ${d.date} do not depend on later days`);
});
assert.deepEqual(
  early.alerts.map((a) => a.date),
  out.alerts.filter((a) => a.i < early.days.length).map((a) => a.date),
  'alerts are the same with or without the future',
);

// 13. Crashes: a 30% fall is caught on the day it crosses 25%, a second fall
// inside the 30-day cooldown is ignored, a third one after it is counted.
let s3 = 9;
const r3 = () => ((s3 = (s3 * 16807) % 2147483647) / 2147483647);
const shock = (d: number) => (d >= 100 && d < 103 ? -0.12 : d >= 112 && d < 115 ? -0.12 : d >= 160 && d < 163 ? -0.12 : 0);
const cc = Array.from({ length: 6 }, () => ({} as Record<string, number>));
const lv3 = new Array(6).fill(1);
for (let d = 0; d < 200; d++) {
  const date = new Date(Date.UTC(2026, 0, 1 + d)).toISOString().slice(0, 10);
  const m = 0.004 * (r3() - 0.5);
  for (let c = 0; c < 6; c++) {
    lv3[c] *= Math.exp(shock(d) + m + 0.004 * (r3() - 0.5));
    cc[c][date] = lv3[c];
  }
}
const cr = analyze({
  sectorId: 'memes',
  category: 'x',
  fetchedAt: '',
  plan: 'demo',
  coins: cc.map((cl, i) => ({ id: `t${i}`, symbol: `t${i}`, name: `T${i}`, image: '', closes: cl })),
});
assert.equal(cr.crashes.length, 2, 'cooldown merges the second fall into the first');
const firstCross = cr.days.findIndex((d, k) => {
  const from = Math.max(0, k - 14);
  const hi = Math.max(...cr.days.slice(from, k + 1).map((x) => x.index), from === 0 ? 1 : 0);
  return d.index / hi - 1 <= -0.25;
});
assert.equal(cr.crashes[0].i, firstCross, 'crash marked on the first day below -25%');
assert.ok(cr.crashes[1].i - cr.crashes[0].i >= 30, 'next crash only after the cooldown');
assert.ok(cr.crashes.every((c) => c.value <= -0.25), 'crash depth reported');

// 14. Comparing two days: links and loops that appeared or broke.
const { linkDiff, loopDiff } = await import('../shared/compare.ts');
const ld = linkDiff([[0, 1], [1, 2]], [[2, 1], [2, 3]]);
assert.deepEqual(ld.gained, [[2, 3]], 'new link found');
assert.deepEqual(ld.lost, [[0, 1]], 'broken link found');
assert.equal(ld.kept, 1, 'a link is the same whichever way it is written');
const loopAt = (days: number[], birth: number, death: number) => ({
  birth,
  death,
  edges: days.map((d, i) => [d, days[(i + 1) % days.length]] as [number, number]),
});
const lp = loopDiff(
  [loopAt([10, 11, 12, 13], 0.1, 0.3), loopAt([20, 21, 22], 0.1, 0.2)],
  [loopAt([10, 11, 12, 14], 0.1, 0.4), loopAt([30, 31, 32], 0.2, 0.3)],
);
assert.equal(lp.kept.length, 1, 'a loop through mostly the same days is the same loop');
assert.equal(lp.born.length, 1, 'a loop through new days is new');
assert.equal(lp.died.length, 1, 'a loop that is no longer there is gone');
// The result does not depend on the order of the loops.
const swapped = loopDiff(
  [loopAt([20, 21, 22], 0.1, 0.2), loopAt([10, 11, 12, 13], 0.1, 0.3)],
  [loopAt([30, 31, 32], 0.2, 0.3), loopAt([10, 11, 12, 14], 0.1, 0.4)],
);
assert.deepEqual(
  [swapped.kept.length, swapped.born.length, swapped.died.length],
  [lp.kept.length, lp.born.length, lp.died.length],
  'order of loops does not change the match',
);
assert.ok(Math.abs(lp.kept[0].overlap - 0.6) < 1e-9, 'overlap is shared days over all days: 3 of 5');
// One loop at A close to two at B is a split: reported as ambiguous, never forced into a pair.
const split = loopDiff([loopAt([1, 2, 3, 4], 0, 1)], [loopAt([1, 2, 3], 0, 1), loopAt([2, 3, 4], 0, 1)]);
assert.equal(split.kept.length, 0, 'no arbitrary pick');
assert.equal(split.ambiguous.length, 1, 'split reported as ambiguous');
assert.deepEqual([split.ambiguous[0].from.length, split.ambiguous[0].to.length], [1, 2]);
// Exactly half of the days in common counts as the same loop; less does not.
assert.equal(loopDiff([loopAt([1, 2, 3, 4], 0, 1)], [loopAt([1, 2, 3, 5, 6], 0, 1)]).kept.length, 1, '3 shared of 6 days is exactly half: same loop');
assert.equal(loopDiff([loopAt([1, 2, 3, 4], 0, 1)], [loopAt([1, 2, 5, 6], 0, 1)]).kept.length, 0, '2 shared of 6 days: a different loop');

// 15. Broken pricing: a price that jumps and snaps back is caught, a trend is not.
const { lag1Autocorrelation } = await import('./lib/series.ts');
assert.ok(lag1Autocorrelation(Array.from({ length: 100 }, (_, i) => (i % 2 ? 0.2 : -0.2))) < -0.9, 'zig-zag is caught');
assert.ok(Math.abs(lag1Autocorrelation(Array.from({ length: 300 }, () => g2() * 0.05))) < 0.2, 'random walk passes');
// 16. A witness stays attached to the agent's address even after a wallet rebuilds it:
// the agent is used by a 0-lamport System transfer, not merely listed (wallets drop unused accounts).
{
  const { base58Decode: dec, MEMO_PROGRAM: MEMO } = await import('../shared/wire.ts');
  const payer = new Uint8Array(32).fill(7);
  const agent = new Uint8Array(32).fill(9);
  const m = joinParts(memoMessageParts(payer, new Uint8Array(32).fill(5), 'sismobit:witness|v1|memes|' + 'c'.repeat(64), [agent]));
  // Parse the legacy message back.
  let o = 0;
  const header = [...m.slice(0, 3)]; o = 3;
  const nKeys = m[o++];
  const keys = Array.from({ length: nKeys }, (_, k) => m.slice(o + 32 * k, o + 32 * (k + 1)));
  o += 32 * nKeys + 32; // keys, then the blockhash
  const nIx = m[o++];
  const ixs = Array.from({ length: nIx }, () => {
    const program = m[o++];
    const nAcc = m[o++];
    const accounts = [...m.slice(o, o + nAcc)]; o += nAcc;
    const len = m[o++];
    const data = m.slice(o, o + len); o += len;
    return { program, accounts, data };
  });
  assert.equal(o, m.length, 'the whole message parses');
  assert.deepEqual(header, [1, 0, 2], 'one signer, two read-only programs');
  assert.deepEqual([...keys[1]], [...agent], 'the agent is the first unsigned, writable account');
  assert.deepEqual([...keys[2]], new Array(32).fill(0), 'System Program');
  assert.deepEqual([...keys[3]], [...dec(MEMO)], 'Memo program');
  assert.equal(ixs.length, 2);
  assert.deepEqual([ixs[0].program, ...ixs[0].accounts], [2, 0, 1], 'transfer from the payer to the agent');
  assert.deepEqual([...ixs[0].data], [2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0], 'System Transfer of 0 lamports');
  assert.deepEqual([ixs[1].program, ...ixs[1].accounts], [3, 0], 'memo signed by the payer');
  assert.equal(new TextDecoder().decode(ixs[1].data), 'sismobit:witness|v1|memes|' + 'c'.repeat(64));
  // Without watchers the agent's own memo keeps its original layout.
  assert.deepEqual([...joinParts(memoMessageParts(payer, payer, 'x')).slice(0, 4)], [1, 0, 1, 2]);
}

console.log('All checks passed.');
