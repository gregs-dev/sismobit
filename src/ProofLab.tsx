import { useEffect, useMemo, useState } from 'react';
import type { LedgerEntry, SismoData } from '../shared/types.ts';
import { base58Decode, base58Encode, joinParts, memoMessageParts } from '../shared/wire.ts';
import { chainMemos, explorerTx, loadLedger, sha256Hex } from './lib.ts';

interface PhantomProvider {
  isPhantom?: boolean;
  connect: () => Promise<{ publicKey: { toString(): string } }>;
  request: (args: { method: string; params: unknown }) => Promise<{ signature: string }>;
}

declare global {
  interface Window {
    phantom?: { solana?: PhantomProvider };
    solana?: PhantomProvider;
  }
}

const PART_COLORS = ['#0a0a0a', '#1f3fae', '#7c8bb8', '#c8f53a', '#d9d7cf'];

async function textHash(t: string): Promise<string> {
  return sha256Hex(new TextEncoder().encode(t).buffer as ArrayBuffer);
}

async function rpc<T>(url: string, method: string, params: unknown[]): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  const body = (await res.json()) as { result?: T; error?: { message: string } };
  if (body.error) throw new Error(body.error.message);
  return body.result as T;
}

/**
 * Teaches the path from a number to a public proof: hashing, tamper
 * detection against a real memo on Solana, the bytes of a transaction, and
 * optionally sending one from the visitor's own wallet on Devnet.
 */
export function ProofLab({ data }: { data: SismoData | null }) {
  // Step 1 and 2: a real signed reading that the visitor can edit.
  const [entry, setEntry] = useState<LedgerEntry | null>(null);
  const [original, setOriginal] = useState('');
  const [text, setText] = useState('');
  const [hash, setHash] = useState('');
  const [chainHash, setChainHash] = useState<string | null>(null);
  const [firstHash, setFirstHash] = useState('');

  useEffect(() => {
    let alive = true;
    (async () => {
      const ledger = (await loadLedger()).filter((e) => e.signature);
      const last = ledger.at(-1) ?? null;
      if (!last || !alive) return;
      setEntry(last);
      try {
        const body = await (await fetch(`/${last.file}`)).text();
        if (!alive) return;
        setOriginal(body);
        setText(body);
        setFirstHash(await textHash(body));
      } catch {
        /* the reading file is not reachable */
      }
      if (data?.agent.address) {
        try {
          const memos = await chainMemos(data.agent.rpc, data.agent.address);
          const m = memos.find((x) => x.signature === last.signature);
          const h = m?.memo.match(/sha256=([0-9a-f]{64})/)?.[1] ?? null;
          if (alive) setChainHash(h);
        } catch {
          /* RPC unreachable */
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [data]);

  useEffect(() => {
    let alive = true;
    textHash(text).then((h) => alive && setHash(h));
    return () => {
      alive = false;
    };
  }, [text]);

  const changedChars = useMemo(() => {
    if (!firstHash || !hash) return 0;
    let c = 0;
    for (let i = 0; i < 64; i++) if (firstHash[i] !== hash[i]) c++;
    return c;
  }, [hash, firstHash]);
  const matches = chainHash !== null && hash === chainHash;

  // Step 3: the transaction bytes.
  const [blockhash, setBlockhash] = useState<string | null>(null);
  const [payer, setPayer] = useState<string | null>(null);
  const memoText = `sismobit:lab|sha256=${hash || '0'.repeat(64)}`;
  const parts = useMemo(() => {
    const p = payer ? base58Decode(payer) : new Uint8Array(32);
    const b = blockhash ? base58Decode(blockhash) : new Uint8Array(32);
    return memoMessageParts(p, b, memoText);
  }, [payer, blockhash, memoText]);
  const totalBytes = parts.reduce((t, p) => t + p.bytes.length, 0);

  const rpcUrl = data?.agent.rpc ?? 'https://api.devnet.solana.com';
  useEffect(() => {
    rpc<{ value: { blockhash: string } }>(rpcUrl, 'getLatestBlockhash', [{ commitment: 'confirmed' }])
      .then((r) => setBlockhash(r.value.blockhash))
      .catch(() => setBlockhash(null));
  }, [rpcUrl]);

  // Step 4: send it from your wallet.
  const [status, setStatus] = useState('');
  const [sig, setSig] = useState<string | null>(null);
  const provider = typeof window !== 'undefined' ? (window.phantom?.solana ?? window.solana) : undefined;

  const send = async () => {
    setSig(null);
    if (!provider?.isPhantom) {
      setStatus('Phantom was not found in this browser. Install it from phantom.com to try this step.');
      return;
    }
    try {
      setStatus('Connecting to your wallet...');
      const { publicKey } = await provider.connect();
      const me = publicKey.toString();
      setPayer(me);
      const { value } = await rpc<{ value: { blockhash: string } }>(rpcUrl, 'getLatestBlockhash', [
        { commitment: 'confirmed' },
      ]);
      setBlockhash(value.blockhash);
      const message = joinParts(memoMessageParts(base58Decode(me), base58Decode(value.blockhash), memoText));
      setStatus('Approve the transaction in Phantom. It must be set to Devnet.');
      const res = await provider.request({
        method: 'signAndSendTransaction',
        params: { message: base58Encode(message) },
      });
      setSig(res.signature);
      setStatus('Sent. Solana Devnet is confirming it.');
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      setStatus(
        /blockhash/i.test(msg)
          ? 'Your wallet is not on Devnet. In Phantom: Settings, Developer Settings, Testnet Mode, Solana Devnet. Then try again.'
          : /insufficient|0x1|debit/i.test(msg)
            ? 'Your Devnet wallet needs test SOL. Get some free at faucet.solana.com.'
            : `Not sent: ${msg}`,
      );
    }
  };

  return (
    <div className="plab">
      <div className="plab-step reveal d1">
        <div className="step-n">01 Hash</div>
        <div className="step-t">Edit the agent's last reading</div>
        <p className="step-d">
          This is the exact file the agent signed. Change any character, a single digit of the score, and watch the
          fingerprint change completely.
        </p>
        <textarea
          className="plab-text"
          value={text}
          spellCheck={false}
          onChange={(e) => setText(e.target.value)}
          placeholder="No signed reading yet."
        />
        <div className="plab-hash">
          <span className="fact-label">SHA-256</span>
          <code>
            {hash.split('').map((c, i) => (
              <span key={i} className={firstHash && c !== firstHash[i] ? 'diff' : ''}>
                {c}
              </span>
            ))}
          </code>
          {text !== original && (
            <span className="plab-note">
              {changedChars} of 64 characters changed.{' '}
              <button className="linkish" onClick={() => setText(original)}>
                Restore the original
              </button>
            </span>
          )}
        </div>
      </div>

      <div className="plab-step reveal d2">
        <div className="step-n">02 Verify</div>
        <div className="step-t">Compare with Solana</div>
        <p className="step-d">
          The same fingerprint was written on Solana by the agent's wallet. Nobody, including us, can change it now.
          Anyone can compare.
        </p>
        <div className={`verdict ${chainHash === null ? '' : matches ? 'ok' : 'bad'}`}>
          {chainHash === null
            ? 'Reading the memo from Solana...'
            : matches
              ? 'Matches the chain. This is the reading the agent published.'
              : 'Does not match the chain. Tampering detected.'}
        </div>
        {entry?.signature && (
          <a className="plab-link" href={explorerTx(entry.signature)} target="_blank" rel="noreferrer">
            Open the agent's transaction on Solana Explorer
          </a>
        )}
      </div>

      <div className="plab-step reveal d3">
        <div className="step-n">03 Transaction</div>
        <div className="step-t">What a transaction is made of</div>
        <p className="step-d">
          A Solana transaction is a short message, {totalBytes} bytes here, signed by its sender. The memo carries
          your fingerprint; the recent blockhash ties it to this minute of the chain.
        </p>
        <div className="bytes" aria-label="Transaction bytes">
          {parts.map((p, i) => (
            <i key={p.name} style={{ flexGrow: p.bytes.length, background: PART_COLORS[i] }} title={`${p.name}: ${p.bytes.length} bytes`} />
          ))}
        </div>
        <div className="bytes-legend">
          {parts.map((p, i) => (
            <span key={p.name}>
              <i style={{ background: PART_COLORS[i] }} />
              {p.name} <b>{p.bytes.length}</b>
            </span>
          ))}
        </div>
        <button className="btn solid" onClick={send} style={{ marginTop: 22 }}>
          Sign it with Phantom on Devnet
        </button>
        {status && <p className="plab-note" style={{ marginTop: 12 }}>{status}</p>}
        {sig && (
          <a className="plab-link" href={explorerTx(sig)} target="_blank" rel="noreferrer">
            Your transaction on Solana Explorer
          </a>
        )}
      </div>
    </div>
  );
}
