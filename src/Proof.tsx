import { useEffect, useState, type ReactNode } from 'react';
import type { LedgerEntry, SismoData } from '../shared/types.ts';
import { chainMemos, explorerAddr, memosViaRelay, explorerTx, fmtDate, fmtScore, fmtTime, loadLedger, sha256Hex } from './lib.ts';

type Status = 'checking' | 'verified' | 'mismatch' | 'incident' | 'unsigned' | 'not-found';

interface Incident {
  date: string;
  title: string;
  signaturePrefixes: string[];
  note: string;
}

interface Row extends LedgerEntry {
  status: Status;
}

const LABEL: Record<Status, string> = {
  checking: 'Checking',
  verified: 'Verified',
  mismatch: 'Mismatch',
  incident: 'Known incident',
  unsigned: 'Not signed',
  'not-found': 'Not on chain yet',
};

/**
 * Re-checks the latest readings in the browser: hashes each reading file and
 * compares it with the memo the agent wrote on Solana. Nothing is trusted
 * from our own server except the file itself.
 */
async function loadIncidents(): Promise<Incident[]> {
  try {
    const res = await fetch(`/data/incidents.json?t=${Date.now()}`);
    return res.ok ? ((await res.json()) as Incident[]) : [];
  } catch {
    return [];
  }
}

export function Proof({ data, refresh }: { data: SismoData | null; refresh: number }) {
  const [rows, setRows] = useState<Row[]>([]);
  const [ledgerLoaded, setLedgerLoaded] = useState(false);
  const [audit, setAudit] = useState<Row[] | null>(null);
  const [incidents, setIncidents] = useState<Incident[]>([]);
  const [chainError, setChainError] = useState(false);
  const [retry, setRetry] = useState(0);
  const [viaRelay, setViaRelay] = useState(false);

  useEffect(() => {
    let alive = true;
    (async () => {
      const [all, known] = await Promise.all([loadLedger(), loadIncidents()]);
      if (alive) setIncidents(known);
      const isIncident = (sig: string | null) =>
        !!sig && known.some((k) => k.signaturePrefixes.some((p) => sig.startsWith(p)));
      const base: Row[] = all.map((e) => ({ ...e, status: e.signature ? 'checking' : 'unsigned' }));
      if (alive) {
        setRows(base.slice(-8).reverse());
        setLedgerLoaded(true);
      }
      if (!data?.agent.address) return;

      let memos: Awaited<ReturnType<typeof chainMemos>> = [];
      try {
        memos = await chainMemos(data.agent.rpc, data.agent.address, 1000);
        if (alive) {
          setChainError(false);
          setViaRelay(memosViaRelay);
        }
      } catch {
        if (alive) {
          setChainError(true);
          // The public Devnet RPC limits requests per IP; try again in half a minute.
          setTimeout(() => alive && setRetry((n) => n + 1), 30_000);
        }
        return;
      }
      const bySig = new Map(memos.map((m) => [m.signature, m.memo]));

      // Every record in the ledger is checked, not only the ones on screen.
      const checked = await Promise.all(
        base.map(async (r): Promise<Row> => {
          if (!r.signature) return r;
          const memo = bySig.get(r.signature);
          if (!memo) return { ...r, status: 'not-found' };
          let bytes: ArrayBuffer;
          try {
            bytes = await (await fetch(`/${r.file}`)).arrayBuffer();
          } catch {
            // A dropped connection says nothing about the file: leave it unchecked rather than call it a mismatch.
            return r;
          }
          const hash = await sha256Hex(bytes);
          const ok = hash === r.hash && memo.includes(`sha256=${hash}`);
          if (ok) return { ...r, status: 'verified' };
          return { ...r, status: isIncident(r.signature) ? 'incident' : 'mismatch' };
        }),
      );
      if (alive) {
        setRows(checked.slice(-8).reverse());
        setAudit(checked);
      }
    })();
    return () => {
      alive = false;
    };
  }, [data, refresh, retry]);

  const count = (st: Status) => audit?.filter((r) => r.status === st).length ?? 0;
  const knownRows = audit?.filter((r) => r.status === 'incident') ?? [];

  const sectorName = (id: string) => data?.sectors.find((s) => s.id === id)?.name ?? id;

  return (
    <>
      {!ledgerLoaded ? (
        <p className="lede">Loading the ledger...</p>
      ) : rows.length === 0 ? (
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
              <span
                className={`badge ${r.status === 'verified' ? 'ok' : r.status === 'mismatch' ? 'bad' : r.status === 'incident' ? 'warn' : ''}`}
              >
                {LABEL[r.status]}
              </span>
            </div>
          ))}
        </div>
      )}
      {audit && (
        <div className="audit">
          <p className="audit-sum">
            Whole ledger checked in your browser: <b>{count('verified')}</b> of {audit.length} records verified
            {count('incident') > 0 && (
              <>
                , <b>{count('incident')}</b> known incident{count('incident') > 1 ? 's' : ''} explained below
              </>
            )}
            , <b className={count('mismatch') ? 'bad' : ''}>{count('mismatch')}</b> unexplained mismatch
            {count('mismatch') === 1 ? '' : 'es'}
            {count('unsigned') + count('not-found') > 0 && (
              <>, {count('unsigned') + count('not-found')} not signed or not on chain yet</>
            )}
            .
          </p>
          {viaRelay && (
            <p className="plab-note">
              The public Solana RPC was busy, so these memos were read through SismoBit's relay. To check without
              trusting this site, open any record on Solana Explorer.
            </p>
          )}
          {knownRows.length > 0 &&
            incidents.map((k) => (
              <div className="incident" key={k.date}>
                <span className="badge warn">Known incident</span>
                <div>
                  <b>
                    {fmtDate(k.date)}, {k.title}.
                  </b>{' '}
                  {k.note}{' '}
                  {knownRows
                    .filter((r) => k.signaturePrefixes.some((p) => r.signature?.startsWith(p)))
                    .map((r) => (
                      <a key={r.signature} href={explorerTx(r.signature!)} target="_blank" rel="noreferrer">
                        {r.signature!.slice(0, 10)}
                      </a>
                    ))
                    .reduce<ReactNode[]>((acc, el, i) => (i ? [...acc, ', ', el] : [el]), [])}
                </div>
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
          {chainError && ' (the public Solana Devnet RPC is busy right now; checking again in 30 seconds)'}
        </p>
      )}
    </>
  );
}
