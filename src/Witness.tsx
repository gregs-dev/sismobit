import { useEffect, useState } from 'react';
import type { LedgerEntry, SectorOutput, SismoData, WitnessData } from '../shared/types.ts';
import { base58Decode, base58Encode, joinParts, memoMessageParts, unsignedTransaction } from '../shared/wire.ts';
import { chainMemos, devnetRpc, explorerTx, fmtDate, fmtScore, fmtTime, loadLedger, sha256Hex } from './lib.ts';
import { phantom, walletError } from './phantom.ts';

async function loadWitnesses(): Promise<WitnessData | null> {
  try {
    const res = await fetch(`/data/witnesses.json?t=${Date.now()}`);
    return res.ok ? ((await res.json()) as WitnessData) : null;
  } catch {
    return null;
  }
}

async function latestBlockhash(url: string): Promise<string> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getLatestBlockhash', params: [{ commitment: 'confirmed' }] }),
  });
  const body = (await res.json()) as { result?: { value: { blockhash: string } }; error?: { message: string } };
  if (!body.result) throw new Error(body.error?.message ?? 'Solana RPC did not answer');
  return body.result.value.blockhash;
}

async function devnet<T>(url: string, method: string, params: unknown[]): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  const body = (await res.json()) as { result?: T; error?: { message: string } };
  if (body.error) throw new Error(body.error.message);
  return body.result as T;
}

const toBase64 = (b: Uint8Array) => btoa(Array.from(b, (x) => String.fromCharCode(x)).join(''));

/**
 * Sends a signed transaction to Devnet. A wallet can sign with a blockhash a moment newer than the
 * public node has seen, which the node answers with "Blockhash not found": wait and retry briefly.
 */
async function sendToDevnet(url: string, signed: Uint8Array, trace: string[]): Promise<string> {
  for (let attempt = 1; ; attempt++) {
    try {
      return await devnet<string>(url, 'sendTransaction', [toBase64(signed), { encoding: 'base64', preflightCommitment: 'confirmed' }]);
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      trace.push(`send ${attempt}: ${msg.slice(0, 90)}`);
      // The public Devnet node also limits connections per IP (the agent may be using it at the same moment).
      if (!/blockhash not found|rate limit|too many requests|429/i.test(msg) || attempt >= 6) throw e;
      await new Promise((r) => setTimeout(r, 1000 + attempt * 1000));
    }
  }
}

/** Waits until Devnet itself reports the transaction, so the page never claims a record that is not there. */
async function confirmedOnDevnet(url: string, signature: string, seconds = 60): Promise<boolean> {
  for (let i = 0; i < seconds / 3; i++) {
    const st = await devnet<{ value: ({ err: unknown; confirmationStatus?: string } | null)[] }>(url, 'getSignatureStatuses', [
      [signature],
      { searchTransactionHistory: true },
    ]).catch(() => null);
    const v = st?.value[0];
    if (v && v.err) throw new Error('Devnet rejected the transaction.');
    if (v && (v.confirmationStatus === 'confirmed' || v.confirmationStatus === 'finalized')) return true;
    await new Promise((r) => setTimeout(r, 3000));
  }
  return false;
}

/** Turns bytes in any shape a wallet may hand back (base58 text, byte array, Buffer JSON) into a Uint8Array. */
function asBytes(v: unknown): Uint8Array | null {
  if (typeof v === 'string') {
    try {
      return base58Decode(v);
    } catch {
      return null;
    }
  }
  if (v instanceof Uint8Array) return v;
  if (Array.isArray(v) && v.every((x) => typeof x === 'number')) return Uint8Array.from(v);
  if (v && typeof v === 'object') {
    const o = v as { type?: string; data?: unknown; serialize?: () => Uint8Array };
    if (o.type === 'Buffer' && Array.isArray(o.data)) return Uint8Array.from(o.data as number[]);
    if (typeof o.serialize === 'function') return o.serialize();
  }
  return null;
}

/** Short, key-free description of a wallet answer, shown when something goes wrong. */
function describe(v: unknown): string {
  if (v === null || v === undefined) return String(v);
  if (typeof v === 'string') return `text(${v.length})`;
  if (v instanceof Uint8Array) return `bytes(${v.length})`;
  if (Array.isArray(v)) return `array(${v.length})`;
  if (typeof v === 'object')
    return `{${Object.entries(v as Record<string, unknown>)
      .map(([k, x]) => `${k}: ${x instanceof Uint8Array ? `bytes(${x.length})` : Array.isArray(x) ? `array(${x.length})` : typeof x === 'string' ? `text(${x.length})` : typeof x}`)
      .join(', ')}}`;
  return typeof v;
}

/**
 * Phantom's signTransaction answer has changed shape across versions: a 64-byte signature,
 * or the whole signed transaction, as text or bytes, at the top level or under a field.
 * Accept all of them, and say exactly what came back if none fits.
 */
function signedBytes(res: unknown, message: Uint8Array): Uint8Array {
  const fields = ['transaction', 'signedTransaction', 'serializedTransaction', 'signature', 'result'];
  const candidates: unknown[] = [res];
  if (res && typeof res === 'object') for (const f of fields) candidates.push((res as Record<string, unknown>)[f]);
  for (const c of candidates) {
    const b = asBytes(c);
    if (!b) continue;
    if (b.length === 64) return Uint8Array.from([1, ...b, ...message]);
    // Phantom may return the whole transaction, sometimes with a fresher blockhash of its own; that is fine.
    if (b.length > 64 && b[0] === 1) return b;
  }
  const shape =
    res && typeof res === 'object'
      ? Object.entries(res as Record<string, unknown>)
          .map(([k, v]) => `${k}: ${Array.isArray(v) ? `array(${v.length})` : v instanceof Uint8Array ? `bytes(${v.length})` : typeof v}`)
          .join(', ')
      : typeof res;
  throw new Error(`Phantom answered in an unexpected form (${shape}).`);
}

const short = (a: string) => `${a.slice(0, 4)}...${a.slice(-4)}`;

interface Props {
  data: SismoData | null;
  sector: SectorOutput | null;
  refresh: number;
}

type Check = 'checking' | 'verified' | 'mismatch' | 'busy' | 'none';

/**
 * A visitor checks the latest signed reading against its memo on Solana, in their
 * own browser, and signs a Memo saying they did. The agent finds these signatures
 * on-chain and publishes how many independent wallets vouched for each reading.
 */
export function WitnessPanel({ data, sector, refresh }: Props) {
  const [wd, setWd] = useState<WitnessData | null>(null);
  const [reading, setReading] = useState<LedgerEntry | null>(null);
  const [check, setCheck] = useState<Check>('checking');
  const [status, setStatus] = useState('');
  const [sig, setSig] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [store, setStore] = useState<{ href: string; label: string } | null>(null);

  useEffect(() => {
    loadWitnesses().then(setWd);
  }, [refresh]);

  // The reading to witness: the newest signed one of this basket, checked here and now.
  useEffect(() => {
    let alive = true;
    setCheck('checking');
    (async () => {
      if (!sector || !data?.agent.address) return;
      const ledger = await loadLedger();
      const signed = ledger.filter((e) => e.sector === sector.id && e.signature);
      if (!signed.length) {
        if (alive) {
          setReading(null);
          setCheck('none');
        }
        return;
      }
      try {
        const memos = await chainMemos(data.agent.rpc, data.agent.address, 1000);
        const bySig = new Map(memos.map((m) => [m.signature, m.memo]));
        // The newest signed reading the chain already shows (a reading signed a few seconds ago may not be listed yet).
        const last = [...signed].reverse().find((e) => bySig.has(e.signature!)) ?? signed[signed.length - 1];
        if (!alive) return;
        setReading(last);
        const memo = bySig.get(last.signature!) ?? '';
        if (!memo) {
          setCheck('busy');
          return;
        }
        const hash = await sha256Hex(await fetch(`/${last.file}`).then((r) => r.arrayBuffer()));
        if (alive) setCheck(hash === last.hash && memo.includes(`sha256=${hash}`) ? 'verified' : 'mismatch');
      } catch {
        if (alive) setCheck('busy');
      }
    })();
    return () => {
      alive = false;
    };
  }, [sector, data, refresh]);

  const send = async () => {
    setSig(null);
    const provider = phantom();
    const agent = data?.agent.address;
    if (!sector || !agent || !reading || check !== 'verified') return;
    if (!provider) {
      const ua = navigator.userAgent;
      const ios = /iPhone|iPad|iPod/i.test(ua);
      const android = /Android/i.test(ua);
      setStore(
        ios
          ? { href: 'https://apps.apple.com/app/phantom-crypto-wallet/id1598432977', label: 'Get Phantom on the App Store' }
          : android
            ? { href: 'https://play.google.com/store/apps/details?id=app.phantom', label: 'Get Phantom on Google Play' }
            : { href: 'https://phantom.com/download', label: 'Get Phantom for your browser' },
      );
      if (ios || android) {
        // Open this page inside Phantom's in-app browser, where the wallet is available.
        const page = encodeURIComponent(`${location.origin}${location.pathname}#witness`);
        const ref = encodeURIComponent(location.origin);
        setStatus('Opening this page in the Phantom app. If it does not open, install Phantom first, then tap the button again.');
        window.location.href = `https://phantom.app/ul/browse/${page}?ref=${ref}`;
      } else {
        setStatus('Phantom was not found in this browser. Install the extension, reload this page and sign again.');
      }
      return;
    }
    setStore(null);
    setBusy(true);
    try {
      setStatus('Connecting to your wallet...');
      const me = (await provider.connect()).publicKey.toString();
      const bal = await fetch(devnetRpc(data.agent.rpc), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'getBalance', params: [me, { commitment: 'confirmed' }] }),
      }).then((r) => r.json() as Promise<{ result?: { value: number } }>);
      if ((bal.result?.value ?? 0) < 10000) {
        setStatus(
          `Your wallet ${short(me)} has no SOL on Devnet. Get free test SOL at faucet.solana.com (choose Devnet, paste your address), then try again.`,
        );
        return;
      }
      const blockhash = await latestBlockhash(devnetRpc(data.agent.rpc));
      const memo = `sismobit:witness|v1|${sector.id}|${reading.hash}`;
      const message = joinParts(memoMessageParts(base58Decode(me), base58Decode(blockhash), memo, [base58Decode(agent)]));
      setStatus('Approve it in Phantom. It shows a transfer of 0 SOL to the agent: that only links your signature to the agent\'s address, nothing is moved. SismoBit sends it to Solana Devnet itself.');
      const unsigned = unsignedTransaction(message);
      let signature: string;
      const trace: string[] = [];
      // Fallback: Phantom sends through its own Devnet connection; the page still checks where it landed.
      const phantomSends = async (why: string): Promise<string> => {
        setStatus(why);
        const sent: unknown = await provider.request({ method: 'signAndSendTransaction', params: { message: base58Encode(unsigned) } });
        trace.push(`signAndSendTransaction gave ${describe(sent)}`);
        const raw = (sent as { signature?: unknown } | null)?.signature ?? sent;
        const bytes = asBytes(raw);
        return typeof raw === 'string' ? raw : bytes ? base58Encode(bytes) : '';
      };
      try {
        // Phantom only signs; the page sends to Devnet, so a wallet left on Mainnet cannot misroute it.
        const res: unknown = await provider.request({ method: 'signTransaction', params: { message: base58Encode(unsigned) } });
        trace.push(`signTransaction gave ${describe(res)}`);
        const signed = signedBytes(res, message);
        setStatus('Signed. Sending to Solana Devnet...');
        try {
          signature = await sendToDevnet(devnetRpc(data.agent.rpc), signed, trace);
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          if (!/rate limit|too many requests|429/i.test(msg)) throw e;
          signature = await phantomSends("Solana's public Devnet server is busy. Approve once more in Phantom and it will send the transaction itself.");
        }
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        const code = (e as { code?: unknown })?.code;
        trace.push(`error${code !== undefined ? ` ${String(code)}` : ''}: ${msg.slice(0, 120)}`);
        if (!/method|not supported|unsupported|unexpected form/i.test(msg)) throw new Error(`${msg} [${trace.join('; ')}]`);
        // Phantom builds without a usable signTransaction: let the wallet send, then check where it landed.
        signature = await phantomSends('Approve once more in Phantom: this version sends the transaction itself.');
      }
      setStatus('Waiting for Solana Devnet to confirm...');
      if (!(await confirmedOnDevnet(devnetRpc(data.agent.rpc), signature))) {
        setStatus(
          `Phantom signed, but the transaction never reached Solana Devnet, so nothing was recorded. In Phantom: Settings, Developer Settings, Testnet Mode, Solana Devnet. Then try again. [${trace.join('; ')}]`,
        );
        return;
      }
      setSig(signature);
      setDone(reading.hash);
      setStatus(
        `You are now a witness to the ${sector.name} reading of ${fmtDate(reading.at)}, ${fmtTime(reading.at)}, signed on Solana Devnet from ${short(me)}. The agent will count it on its next reading.`,
      );
    } catch (e) {
      setStatus(walletError(e));
    } finally {
      setBusy(false);
    }
  };

  const count = reading ? (wd?.byHash[reading.hash] ?? 0) : 0;
  const list = (wd?.witnesses ?? []).slice(0, 8);
  const checkText: Record<Check, string> = {
    checking: 'Checking it against Solana in your browser...',
    verified: 'Your browser recomputed its SHA-256 and found the same hash in the agent\'s memo on Solana.',
    mismatch: 'The file does not match its memo on Solana. Nothing to witness here.',
    busy: 'Solana could not be read right now, or this reading is not listed on chain yet; reload in a minute to check it.',
    none: 'No signed reading for this basket yet.',
  };

  return (
    <div className="fc">
      <div className="fc-ask reveal d2">
        <div className="fact-label">{sector?.name ?? 'Basket'}, latest signed reading</div>
        <p className="fc-q">
          {reading ? (
            <>
              <span>{`${fmtDate(reading.at)}, ${fmtTime(reading.at)}. Shape score `}</span>
              <b>{fmtScore(reading.score)}</b>
              <span>{'. '}</span>
              <span className={`badge ${check === 'verified' ? 'ok' : check === 'mismatch' ? 'bad' : ''}`}>
                {check === 'verified' ? 'Verified' : check === 'mismatch' ? 'Mismatch' : 'Checking'}
              </span>
            </>
          ) : (
            <span>{check === 'none' ? "Waiting for the agent's first signed reading." : 'Loading the latest signed reading...'}</span>
          )}
        </p>
        {reading && (
          <p className="fc-hash">
            <a className="mono" href={explorerTx(reading.signature!)} target="_blank" rel="noreferrer" title={reading.hash}>
              {`sha256 ${reading.hash.slice(0, 8)}…${reading.hash.slice(-8)}`}
            </a>
            <span>{' is the fingerprint of this reading, also written in the agent\'s memo on Solana (open it to compare). Change one digit of the file and the whole fingerprint changes: '}</span>
            <a href="#prooflab">try it</a>
            <span>.</span>
          </p>
        )}
        <p className="plab-note">{checkText[check]}</p>
        <div className="fc-buttons">
          <button className="btn solid" disabled={busy || check !== 'verified' || done === reading?.hash} onClick={send}>
            <span hidden={done !== reading?.hash || !reading}>✓ </span>
            <span>{done && done === reading?.hash ? 'You witnessed this reading' : 'I checked it. Sign as a witness'}</span>
          </button>
        </div>
        {status && <p className="plab-note">{status}</p>}
        {sig && (
          <a className="plab-link" href={explorerTx(sig)} target="_blank" rel="noreferrer">
            Your signature on Solana Explorer
          </a>
        )}
        {store && (
          <a className="btn lime fc-store" href={store.href} target="_blank" rel="noreferrer">
            {store.label}
          </a>
        )}
        <p className="fine">
          A witness is a Memo signed by your own wallet on Solana Devnet, naming the reading's basket and SHA-256.
          It says you checked this file against the chain yourself. It costs only test SOL. One witness per wallet per
          reading; the agent ignores anything that does not name a signed reading.
        </p>
      </div>

      <div className="fc-board reveal d3">
        <div className="fc-tally">
          <div>
            <div className="fact-label">Witnesses of this reading</div>
            <div className="big-number" style={{ fontSize: 'clamp(48px, 5vw, 84px)' }}>
              {String(count)}
            </div>
            <div className="plab-note">independent wallets</div>
          </div>
          <div>
            <div className="fact-label">All witnesses</div>
            <div className="big-number" style={{ fontSize: 'clamp(48px, 5vw, 84px)' }}>
              {String(wd?.witnesses.length ?? 0)}
            </div>
            <div className="plab-note">
              {(() => {
                const n = wd?.wallets ?? 0;
                const r = Object.keys(wd?.byHash ?? {}).length;
                return `from ${n} wallet${n === 1 ? '' : 's'}, across ${r} reading${r === 1 ? '' : 's'}`;
              })()}
            </div>
          </div>
        </div>
        <div className="ledger" style={{ marginTop: 28 }}>
          {list.length === 0 && <p className="plab-note">No witness yet. Be the first.</p>}
          {list.map((w) => (
            <div className="ledger-row fc-row" key={w.signature}>
              <span className="mono">{short(w.wallet)}</span>
              <span>{data?.sectors.find((s) => s.id === w.sector)?.name ?? w.sector}</span>
              <span>{`reading of ${fmtDate(w.readingAt)}, ${fmtTime(w.readingAt)}`}</span>
              <a className="badge ok" href={explorerTx(w.signature)} target="_blank" rel="noreferrer">
                Signed
              </a>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
