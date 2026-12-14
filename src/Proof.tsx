import { useEffect, useState } from 'react';
import type { LedgerEntry, SismoData } from '../shared/types.ts';
import { chainMemos, explorerAddr, explorerTx, fmtDate, fmtScore, fmtTime, loadLedger, sha256Hex } from './lib.ts';

type Status = 'checking' | 'verified' | 'mismatch' | 'unsigned' | 'not-found';

interface Row extends LedgerEntry {
  status: Status;
}

const LABEL: Record<Status, string> = {
  checking: 'Checking',
  verified: 'Verified',
  mismatch: 'Mismatch',
  unsigned: 'Not signed',
  'not-found': 'Not on chain yet',
};

/**
 * Re-checks the latest readings in the browser: hashes each reading file and
 * compares it with the memo the agent wrote on Solana. Nothing is trusted
 * from our own server except the file itself.
 */
export function Proof({ data, refresh }: { data: SismoData | null; refresh: number }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [chainError, setChainError] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      const ledger = (await loadLedger()).slice(-8).reverse();
      const base: Row[] = ledger.map((e) => ({ ...e, status: e.signature ? 'checking' : 'unsigned' }));
      if (alive) setRows(base);
      if (!data?.agent.address) return;

      let memos: Awaited<ReturnType<typeof chainMemos>> = [];
      try {
        memos = await chainMemos(data.agent.rpc, data.agent.address);
        if (alive) setChainError(false);
      } catch {
        if (alive) setChainError(true);
      }
      const bySig = new Map(memos.map((m) => [m.signature, m.memo]));

      const checked = await Promise.all(
        base.map(async (r): Promise<Row> => {
          if (!r.signature) return r;
          const memo = bySig.get(r.signature);
          if (!memo) return { ...r, status: 'not-found' };
          try {
            const res = await fetch(`/${r.file}`);
            const hash = await sha256Hex(await res.arrayBuffer());
            const ok = hash === r.hash && memo.includes(`sha256=${hash}`);
            return { ...r, status: ok ? 'verified' : 'mismatch' };
          } catch {
            return { ...r, status: 'mismatch' };
          }
        }),
      );
      if (alive) setRows(checked);
    })();
    return () => {
      alive = false;
    };
  }, [data, refresh]);

  const sectorName = (id: string) => data?.sectors.find((s) => s.id === id)?.name ?? id;

  return (
    <>
      {rows.length === 0 ? (
        <p className="lede">
          No signed readings yet. Create the agent wallet with <code>npm run wallet</code>, then start it with{' '}
          <code>npm run agent</code>.
        </p>
      ) : (
        <div className="ledger reveal d2">
          {rows.map((r) => (
            <div className="ledger-row" key={`${r.sector}-${r.at}`}>
              <span>
                {fmtDate(r.at)} <span className="mono">{fmtTime(r.at)}</span>
              </span>
              <span>{sectorName(r.sector)}</span>
              <span className="mono" style={{ color: 'inherit' }}>
                {fmtScore(r.score)} {r.state}
              </span>
              <span className="mono">
                {r.signature ? (
                  <a href={explorerTx(r.signature)} target="_blank" rel="noreferrer">
                    {r.signature}
                  </a>
                ) : (
                  `sha256 ${r.hash}`
                )}
              </span>
              <span className={`badge ${r.status === 'verified' ? 'ok' : r.status === 'mismatch' ? 'bad' : ''}`}>
                {LABEL[r.status]}
              </span>
            </div>
          ))}
        </div>
      )}
      {data?.agent.address && (
        <p className="addr reveal d3">
          Agent wallet on Solana Devnet{' '}
          <a href={explorerAddr(data.agent.address)} target="_blank" rel="noreferrer">
            {data.agent.address}
          </a>
          {chainError && ' (the Solana RPC did not answer; retrying on the next refresh)'}
        </p>
      )}
    </>
  );
}
