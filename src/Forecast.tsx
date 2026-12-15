import { useEffect, useState } from 'react';
import type { ForecastData, SectorOutput, SismoData } from '../shared/types.ts';
import { base58Decode, base58Encode, joinParts, memoMessageParts, unsignedTransaction } from '../shared/wire.ts';
import { devnetRpc, explorerTx, fmtDate, fmtScore } from './lib.ts';
import { phantom, walletError } from './phantom.ts';

async function loadForecasts(): Promise<ForecastData | null> {
  try {
    const res = await fetch(`/data/forecasts.json?t=${Date.now()}`);
    return res.ok ? ((await res.json()) as ForecastData) : null;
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

/**
 * Visitors sign a yes-or-no forecast on Solana with their own wallet. The
 * agent finds it on-chain, judges it with CoinGecko data after the window
 * closes, and scores the crowd against SismoBit's own call.
 */
export function ForecastPanel({ data, sector, refresh }: Props) {
  const [fc, setFc] = useState<ForecastData | null>(null);
  const [status, setStatus] = useState('');
  const [sig, setSig] = useState<string | null>(null);
  const [picked, setPicked] = useState<'yes' | 'no' | null>(null);
  const [busy, setBusy] = useState(false);
  const [store, setStore] = useState<{ href: string; label: string } | null>(null);

  useEffect(() => {
    loadForecasts().then(setFc);
  }, [refresh]);

  const q = fc?.questions.find((x) => x.sector === sector?.id);
  const drop = q ? Math.round(q.drop * 100) : Math.round((sector?.crashDrop ?? 0.25) * 40);
  const days = q?.days ?? 7;
  const tense = q?.tenseScore ?? 70;
  const score = sector?.live.score ?? null;
  const sismoCall = score === null ? null : score >= tense ? 'yes' : 'no';

  const send = async (call: 'yes' | 'no') => {
    setSig(null);
    const provider = phantom();
    const agent = data?.agent.address;
    if (!sector || !agent) {
      setStatus('The agent has no wallet yet, so forecasts cannot be recorded.');
      return;
    }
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
        const page = encodeURIComponent(`${location.origin}${location.pathname}#forecast`);
        const ref = encodeURIComponent(location.origin);
        setStatus('Opening this page in the Phantom app. If it does not open, install Phantom first, then tap your answer again.');
        window.location.href = `https://phantom.app/ul/browse/${page}?ref=${ref}`;
      } else {
        setStatus('Phantom was not found in this browser. Install the extension, reload this page and sign again.');
      }
      return;
    }
    setStore(null);
    setPicked(null);
    setBusy(true);
    try {
      setStatus('Connecting to your wallet...');
      const me = (await provider.connect()).publicKey.toString();
      // Phantom only says "reverted during simulation", so check the usual cause first.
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
      const memo = `sismobit:forecast|v1|${sector.id}|${call}`;
      const message = joinParts(memoMessageParts(base58Decode(me), base58Decode(blockhash), memo, [base58Decode(agent)]));
      setStatus('Approve it in Phantom. It shows a transfer of 0 SOL to the agent: that only links your forecast to the agent\'s address, nothing is moved. SismoBit sends it to Solana Devnet itself.');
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
      setPicked(call);
      setStatus(
        `Your call, ${call === 'yes' ? 'it tears' : 'it holds'}, is recorded on Solana Devnet from ${short(me)}. The agent will pick it up on its next reading and judge it on ${fmtDate(
          new Date(Date.now() + (days - 1) * 864e5).toISOString(),
        )}.`,
      );
    } catch (e) {
      setStatus(walletError(e));
    } finally {
      setBusy(false);
    }
  };

  const pct = (t: { right: number; total: number } | undefined) =>
    t && t.total ? `${Math.round((t.right / t.total) * 100)}%` : '—';
  const list = (fc?.forecasts ?? []).slice(0, 8);

  return (
    <div className="fc">
      <div className="fc-ask reveal d2">
        <div className="fact-label">{sector?.name ?? 'Basket'}, the question</div>
        <p className="fc-q">
          Will the basket fall <b>{drop}% or more</b> below today's level at any point in the next <b>{days} days</b>?
        </p>
        <div className="fc-buttons">
          <button className={`btn${(picked ?? 'yes') === 'yes' ? ' solid' : ''}`} disabled={busy} aria-pressed={picked === 'yes'} onClick={() => send('yes')}>
            <span hidden={picked !== 'yes'}>✓ </span>
            <span>Yes, it tears</span>
          </button>
          <button className={`btn${picked === 'no' ? ' solid' : ''}`} disabled={busy} aria-pressed={picked === 'no'} onClick={() => send('no')}>
            <span hidden={picked !== 'no'}>✓ </span>
            <span>No, it holds</span>
          </button>
        </div>
        {status && <p className="plab-note">{status}</p>}
        {sig && (
          <a className="plab-link" href={explorerTx(sig)} target="_blank" rel="noreferrer">
            Your forecast on Solana Explorer
          </a>
        )}
        {store && (
          <a className="btn lime fc-store" href={store.href} target="_blank" rel="noreferrer">
            {store.label}
          </a>
        )}
        <p className="fine">
          SismoBit answers with a rule fixed before launch: yes when the shape score is {tense} or more. It reads{' '}
          {fmtScore(score)} right now, so its answer is <b>{sismoCall === null ? 'not ready' : sismoCall}</b>. Both answers
          are judged on the same CoinGecko closes. This is an instability rule, not a calibrated price forecast. Your
          answer is a Memo signed by your wallet on Solana Devnet with test SOL; it costs nothing real. One forecast
          per wallet, per basket, per day.
        </p>
      </div>

      <div className="fc-board reveal d3">
        <div className="fc-tally">
          <div>
            <div className="fact-label">Visitors right</div>
            <div className="big-number" style={{ fontSize: 'clamp(48px, 5vw, 84px)' }}>
              {pct(fc?.crowd)}
            </div>
            <div className="plab-note">
              {fc?.crowd.right ?? 0} of {fc?.crowd.total ?? 0} judged
            </div>
          </div>
          <div>
            <div className="fact-label">SismoBit right</div>
            <div className="big-number" style={{ fontSize: 'clamp(48px, 5vw, 84px)' }}>
              {pct(fc?.sismobit)}
            </div>
            <div className="plab-note">
              {fc?.sismobit.right ?? 0} of {fc?.sismobit.total ?? 0} judged, same days
            </div>
          </div>
        </div>
        <div className="ledger" style={{ marginTop: 28 }}>
          {list.length === 0 && <p className="plab-note">No forecast yet. Be the first.</p>}
          {list.map((f) => (
            <div className="ledger-row fc-row" key={f.signature}>
              <span className="mono">{short(f.wallet)}</span>
              <span>{fc?.questions.find((x) => x.sector === f.sector)?.name ?? f.sector}</span>
              <span>{f.call === 'yes' ? 'Tears' : 'Holds'}</span>
              <span className="mono">
                {f.outcome === null ? `judged ${fmtDate(f.resolvesOn)}` : `${(f.worst ?? 0) * 100 > 0 ? '+' : ''}${((f.worst ?? 0) * 100).toFixed(1)}% low`}
              </span>
              <a
                className={`badge ${f.outcome === null ? '' : f.call === f.outcome ? 'ok' : 'bad'}`}
                href={explorerTx(f.signature)}
                target="_blank"
                rel="noreferrer"
              >
                {f.outcome === null ? 'Open' : f.call === f.outcome ? 'Right' : 'Wrong'}
              </a>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
