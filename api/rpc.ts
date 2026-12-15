// Solana Devnet relay for the website, run by Vercel as an Edge Function at /api/rpc.
//
// Why: the public Devnet RPC limits requests per IP. Visitors who share a busy IP (mobile
// carriers, offices) got "Connection rate limits exceeded" when checking the ledger or
// sending a forecast. The site now talks to Devnet through this relay instead.
//
// DEVNET_RPC_URL (Vercel project settings, never in the code) may hold a private Devnet RPC
// with an API key; without it the relay uses the public endpoint from Vercel's network.
// Only the read and send methods the site uses are relayed, only for SismoBit's own pages.

export const config = { runtime: 'edge' };

const ALLOWED = new Set([
  'getSignaturesForAddress',
  'getSignatureStatuses',
  'getLatestBlockhash',
  'getBalance',
  'getTransaction',
  'sendTransaction',
]);

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export default async function handler(req: Request): Promise<Response> {
  if (req.method !== 'POST') return json({ error: 'POST a JSON-RPC request' }, 405);
  const origin = req.headers.get('origin') ?? '';
  if (origin && !/^https:\/\/sismobit[\w-]*\.vercel\.app$/.test(origin) && !/^http:\/\/localhost(:\d+)?$/.test(origin))
    return json({ error: 'origin not allowed' }, 403);

  const text = await req.text();
  if (text.length > 8000) return json({ error: 'request too large' }, 413);
  let call: { method?: unknown };
  try {
    call = JSON.parse(text);
  } catch {
    return json({ error: 'invalid JSON' }, 400);
  }
  if (typeof call.method !== 'string' || !ALLOWED.has(call.method))
    return json({ jsonrpc: '2.0', id: null, error: { code: -32601, message: 'method not relayed' } }, 400);

  const upstream = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env?.DEVNET_RPC_URL || 'https://api.devnet.solana.com';
  const res = await fetch(upstream, { method: 'POST', headers: { 'content-type': 'application/json' }, body: text });
  return new Response(await res.text(), { status: res.status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } });
}
