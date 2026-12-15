// The SismoBit agent. Every cycle it:
//   1. reads live prices from CoinGecko (and refreshes daily history once a day),
//   2. measures the shape of each sector basket,
//   3. writes the reading to disk and signs its SHA-256 on Solana Devnet,
//   4. sends a Telegram message when a sector crosses into "tearing".
//
//   npm run agent          runs forever, every AGENT_INTERVAL_MINUTES
//   npm run agent:once     runs one cycle and exits

import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, unlinkSync, writeFileSync } from 'node:fs';
import { env, requireCoingeckoKey } from './lib/env.ts';
import { BASKET_VERSION, METHOD, SECTORS } from './lib/config.ts';
import { marketsByIds } from './lib/coingecko.ts';
import { analyze } from './lib/analyze.ts';
import { attachLiquidity } from './lib/liquidity.ts';
import { updateWitnesses } from './lib/witnesses.ts';
import { fetchSector, refreshSector } from './fetch.ts';
import { explorerTx, getBalance, loadKeypair, sendMemo } from './lib/solana.ts';
import type { RawSector } from './lib/series.ts';
import type { LedgerEntry, SectorOutput, SismoData } from '../shared/types.ts';

const OUT = 'public/data/sismobit.json';
const LEDGER = 'public/data/ledger.json';
const READINGS = 'public/data/readings';
const RAW_MAX_AGE_H = 20;

const args = new Set(process.argv.slice(2));
const once = args.has('--once');
const offlineChain = args.has('--no-chain');

function log(msg: string): void {
  console.log(`[${new Date().toISOString().slice(11, 19)}] ${msg}`);
}

async function loadRaw(sectorId: string): Promise<RawSector> {
  const path = `data/raw/${sectorId}.json`;
  const stored = existsSync(path) ? (JSON.parse(readFileSync(path, 'utf8')) as RawSector) : null;
  mkdirSync('data/raw', { recursive: true });
  // New rules version, or no basket yet: choose the tokens.
  if (!stored || stored.basketVersion !== BASKET_VERSION) {
    log(`Building the ${sectorId} basket from CoinGecko (rules v${BASKET_VERSION})`);
    const raw = await fetchSector(sectorId);
    writeFileSync(path, JSON.stringify(raw));
    return raw;
  }
  // Same rules: keep the tokens, refresh their daily closes once they are old.
  // Age from the fetch time stored in the file, not the file's modification time: a fresh Git
  // checkout (as on GitHub Actions) gives every file a new mtime and would hide stale data.
  const fetched = Date.parse(stored.fetchedAt);
  if (Number.isFinite(fetched) && Date.now() - fetched < RAW_MAX_AGE_H * 3600e3) return stored;
  log(`Refreshing daily closes for the ${sectorId} basket (same ${stored.coins.length} tokens)`);
  const raw = await refreshSector(stored);
  writeFileSync(path, JSON.stringify(raw));
  return raw;
}

function readLedger(): LedgerEntry[] {
  if (!existsSync(LEDGER)) return [];
  try {
    return JSON.parse(readFileSync(LEDGER, 'utf8')) as LedgerEntry[];
  } catch {
    return [];
  }
}

async function telegram(text: string): Promise<void> {
  if (!env.telegramToken || !env.telegramChat) return;
  try {
    await fetch(`https://api.telegram.org/bot${env.telegramToken}/sendMessage`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ chat_id: env.telegramChat, text, disable_web_page_preview: true }),
    });
  } catch (e) {
    log(`Telegram failed: ${e instanceof Error ? e.message : e}`);
  }
}

function bulletin(s: SectorOutput): string {
  const score = s.live.score === null ? 'warming up' : `${Math.round(s.live.score)}/100`;
  const loops = s.live.loops.length
    ? `largest loop persists from ${s.live.loops[0].birth.toFixed(3)} to ${s.live.loops[0].death.toFixed(3)}`
    : 'no loops';
  const pull = s.live.drivers
    .slice(0, 3)
    .map((d) => `${s.coins[d.coin]?.symbol} ${Math.round(d.share * 100)}%`)
    .join(', ');
  const liq = s.liquidity ? `; DEX liquidity $${(s.liquidity.total / 1e6).toFixed(1)}M` : '';
  return `${s.name}: instability ${score}, ${s.live.state}; ${loops}; pulled by ${pull || 'no one'}; basket ${(s.live.basketChange * 100).toFixed(2)}% since the daily close${liq}.`;
}

/**
 * Publishes the daily closes a reading was computed from, once per refresh,
 * so anyone can recompute the reading (npm run reproduce). Returns the file
 * and its SHA-256, which go into the signed reading.
 */
function publishInputs(raw: RawSector): { file: string; sha256: string } {
  const dir = `public/data/inputs/${raw.sectorId}`;
  const name = `${raw.fetchedAt.slice(0, 19).replace(/[-:]/g, '').replace('T', '-')}.json`;
  const path = `${dir}/${name}`;
  if (!existsSync(path)) {
    mkdirSync(dir, { recursive: true });
    const body = {
      sectorId: raw.sectorId,
      basketVersion: raw.basketVersion,
      fetchedAt: raw.fetchedAt,
      coins: raw.coins.map((c) => ({ id: c.id, symbol: c.symbol, name: c.name, image: c.image, closes: c.closes })),
    };
    writeFileSync(path, JSON.stringify(body));
  }
  const sha256 = createHash('sha256').update(readFileSync(path)).digest('hex');
  return { file: path.replace(/^public\//, ''), sha256 };
}

const inputsBySector = new Map<string, { file: string; sha256: string }>();

async function cycle(): Promise<void> {
  const sectors: SectorOutput[] = [];
  for (const cfg of SECTORS) {
    try {
      const raw = await loadRaw(cfg.id);
      inputsBySector.set(cfg.id, publishInputs(raw));
      const live = await marketsByIds(raw.coins.map((c) => c.id));
      sectors.push(analyze(raw, live));
    } catch (e) {
      log(`${cfg.name} failed: ${e instanceof Error ? e.message : e}`);
    }
  }
  if (!sectors.length) throw new Error('No sector could be measured.');
  try {
    await attachLiquidity(sectors);
  } catch (e) {
    log(`On-chain liquidity unavailable this cycle: ${e instanceof Error ? e.message : e}`);
  }

  const kp = offlineChain ? null : loadKeypair();
  let canSign = false;
  if (kp) {
    try {
      canSign = (await getBalance(env.solanaRpc, kp.address)) > 10000;
      if (!canSign) log('Agent wallet has no Devnet SOL; run `npm run wallet`. Readings are saved but not signed.');
    } catch (e) {
      log(`Solana RPC unreachable: ${e instanceof Error ? e.message : e}`);
    }
  } else if (!offlineChain) {
    log('No agent wallet yet; run `npm run wallet` to sign readings on Solana.');
  }

  const data: SismoData = {
    version: 1,
    generatedAt: new Date().toISOString(),
    source: { name: 'CoinGecko', plan: env.coingeckoPlan, url: 'https://www.coingecko.com/en/api' },
    method: {
      window: METHOD.window,
      basketSize: METHOD.basketSize,
      minHistory: METHOD.minHistory,
      alertPercentile: METHOD.alertPercentile,
      alertCooldown: METHOD.alertCooldown,
      horizon: METHOD.horizon,
      crashLookback: METHOD.crashLookback,
      volWindow: METHOD.volWindow,
      linkCorrelation: METHOD.linkCorrelation,
    },
    agent: { address: kp?.address ?? null, cluster: 'devnet', rpc: env.publicRpc, intervalMinutes: env.intervalMinutes },
    sectors,
  };
  mkdirSync('public/data', { recursive: true });
  writeFileSync(OUT, JSON.stringify(data));

  const ledger = readLedger();
  // Seconds in the name, so two runs in the same minute never overwrite each other's signed file.
  const stamp = data.generatedAt.slice(0, 19).replace(/[-:]/g, '').replace('T', '-');
  for (const s of sectors) {
    const previous = ledger.filter((e) => e.sector === s.id).at(-1);
    const alert = s.live.state === 'tearing' && previous?.state !== 'tearing';

    // The reading file is what gets hashed and signed. Anyone can download it,
    // hash it and compare with the memo on Solana.
    const reading = {
      agent: 'SismoBit',
      sector: s.id,
      at: s.live.at,
      source: 'CoinGecko API',
      basket: s.coins.map((c) => ({ id: c.id, price: c.price })),
      window: METHOD.window,
      l1: s.live.l1,
      score: s.live.score,
      state: s.live.state,
      loops: s.live.loops.map((l) => ({ birth: l.birth, death: l.death })),
      drivers: s.live.drivers.slice(0, 3).map((d) => ({ token: s.coins[d.coin]?.symbol, share: d.share })),
      dexLiquidityUsd: s.liquidity ? Math.round(s.liquidity.total) : null,
      network: { curvature: s.live.curvature, score: s.live.netScore, links: s.live.links.length },
      basketVersion: BASKET_VERSION,
      inputs: inputsBySector.get(s.id) ?? null,
    };
    const dir = `${READINGS}/${s.id}`;
    mkdirSync(dir, { recursive: true });
    const file = `${dir}/${stamp}.json`;
    const bytes = Buffer.from(JSON.stringify(reading, null, 2));
    writeFileSync(file, bytes);
    const hash = createHash('sha256').update(bytes).digest('hex');

    let signature: string | null = null;
    if (kp && canSign) {
      const scoreText = s.live.score === null ? 'na' : String(Math.round(s.live.score));
      const memo = `sismobit:v1|${s.id}|${s.live.at.slice(0, 16)}Z|score=${scoreText}|${s.live.state}|sha256=${hash}`;
      try {
        signature = await sendMemo(env.solanaRpc, kp, memo);
        log(`${s.name} signed on Solana  ${explorerTx(signature)}`);
      } catch (e) {
        log(`Could not sign ${s.name}: ${e instanceof Error ? e.message : e}`);
      }
    }

    ledger.push({
      sector: s.id,
      at: s.live.at,
      score: s.live.score,
      state: s.live.state,
      alert,
      hash,
      file: file.replace(/^public\//, ''),
      signature,
    });
    log(bulletin(s));

    if (alert) {
      await telegram(
        `SismoBit alert\n${bulletin(s)}\n` +
          (signature ? `Signed on Solana before the outcome: ${explorerTx(signature)}` : ''),
      );
    }
  }
  // The full ledger is kept: every signed reading must stay checkable, so nothing is trimmed.
  writeFileSync(LEDGER, JSON.stringify(ledger, null, 1));

  if (kp) {
    try {
      const w = await updateWitnesses(env.solanaRpc, kp.address, ledger);
      log(`${w.witnesses.length} witness signature${w.witnesses.length === 1 ? '' : 's'} on record, from ${w.wallets} wallet${w.wallets === 1 ? '' : 's'}.`);
    } catch (e) {
      log(`Could not read witnesses from Solana: ${e instanceof Error ? e.message : e}`);
    }
  }
}

/** Commits the new readings and pushes them, so the hosted site (Vercel) redeploys. */
function publish(): void {
  if (!env.publishToGit) return;
  try {
    const git = (...a: string[]) => execFileSync('git', a, { stdio: 'pipe' }).toString();
    git('add', 'public/data');
    try {
      git('diff', '--cached', '--quiet');
      return; // nothing new to publish
    } catch {
      // exit code 1: there are staged changes
    }
    git('commit', '-m', `Reading ${new Date().toISOString().slice(0, 16)}Z`, '-q');
    git('push', '-q');
    log('Published the readings to GitHub.');
  } catch (e) {
    log(`Publishing to GitHub failed: ${e instanceof Error ? e.message.split('\n')[0] : e}`);
  }
}

/**
 * Only one agent may run at a time. Two copies write the same files and the
 * same ledger and fight over the basket version, so a second copy refuses to
 * start. The lock holds the process id; a lock left by a dead process is taken over.
 */
const LOCK = '.agent.lock';

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (e) {
    return (e as NodeJS.ErrnoException).code === 'EPERM';
  }
}

function takeLock(): void {
  if (existsSync(LOCK)) {
    const pid = Number(readFileSync(LOCK, 'utf8').trim());
    if (pid && pid !== process.pid && alive(pid)) {
      log(`Another SismoBit agent is already running (process ${pid}). Close it first; this copy will not start.`);
      process.exit(1);
    }
  }
  writeFileSync(LOCK, String(process.pid));
  const release = () => {
    try {
      if (readFileSync(LOCK, 'utf8').trim() === String(process.pid)) unlinkSync(LOCK);
    } catch {
      // already gone
    }
  };
  process.on('exit', release);
  for (const sig of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const) process.on(sig, () => process.exit(0));
}

function stillOwnLock(): boolean {
  try {
    return readFileSync(LOCK, 'utf8').trim() === String(process.pid);
  } catch {
    return false;
  }
}

async function main(): Promise<void> {
  requireCoingeckoKey();
  takeLock();
  log(`SismoBit agent started. Plan: CoinGecko ${env.coingeckoPlan}. Every ${env.intervalMinutes} min.`);
  for (;;) {
    if (!stillOwnLock()) {
      log('Another agent took over the lock. Stopping this copy.');
      process.exit(1);
    }
    try {
      await cycle();
      publish();
    } catch (e) {
      log(`Cycle failed: ${e instanceof Error ? e.message : e}`);
      if (once) process.exit(1);
    }
    if (once) return;
    log(`Next reading in ${env.intervalMinutes} minutes.`);
    await new Promise((r) => setTimeout(r, env.intervalMinutes * 60e3));
  }
}

main();
