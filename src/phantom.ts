// The slice of Phantom's injected provider that SismoBit uses.

export interface PhantomProvider {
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

export function phantom(): PhantomProvider | undefined {
  if (typeof window === 'undefined') return undefined;
  const p = window.phantom?.solana ?? window.solana;
  return p?.isPhantom ? p : undefined;
}

export function walletError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  if (/reject|denied|cancel/i.test(msg) || (e as { code?: number })?.code === 4001)
    return 'Phantom closed the request, so nothing was sent. If it showed an error, check it is on Devnet (Settings, Developer Settings, Testnet Mode) and try again.';
  if (/blockhash/i.test(msg))
    return `Solana Devnet did not accept the transaction's blockhash: it expired or came from another network. Try again and approve within a minute; Phantom must be on Solana Devnet. ${(msg.match(/\[.*\]$/) ?? [''])[0]}`.trim();
  if (/insufficient|0x1|debit|no record of a prior credit/i.test(msg))
    return 'Your Devnet wallet needs test SOL. Get some free at faucet.solana.com, then try again.';
  return `Not sent: ${msg}`;
}
