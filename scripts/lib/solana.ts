// Minimal Solana client: keypair, Memo transaction, JSON-RPC.
// Written against the wire format directly so the agent has no SDK
// dependency: a legacy transaction with one Memo instruction.

import { createPrivateKey, createPublicKey, generateKeyPairSync, sign, type KeyObject } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

export const MEMO_PROGRAM = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr';
export const KEY_PATH = '.keys/agent.json';

const ALPHABET = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

export function base58Encode(bytes: Uint8Array): string {
  let n = 0n;
  for (const b of bytes) n = n * 256n + BigInt(b);
  let out = '';
  while (n > 0n) {
    out = ALPHABET[Number(n % 58n)] + out;
    n /= 58n;
  }
  for (const b of bytes) {
    if (b !== 0) break;
    out = '1' + out;
  }
  return out;
}

export function base58Decode(s: string): Uint8Array {
  let n = 0n;
  for (const c of s) {
    const v = ALPHABET.indexOf(c);
    if (v < 0) throw new Error(`Invalid base58 character ${c}`);
    n = n * 58n + BigInt(v);
  }
  const bytes: number[] = [];
  while (n > 0n) {
    bytes.unshift(Number(n % 256n));
    n /= 256n;
  }
  for (const c of s) {
    if (c !== '1') break;
    bytes.unshift(0);
  }
  return Uint8Array.from(bytes);
}

function compactU16(n: number): number[] {
  const out: number[] = [];
  let v = n;
  for (;;) {
    let byte = v & 0x7f;
    v >>= 7;
    if (v === 0) {
      out.push(byte);
      return out;
    }
    byte |= 0x80;
    out.push(byte);
  }
}

export interface Keypair {
  publicKey: Uint8Array;
  address: string;
  privateKey: KeyObject;
}

const PKCS8_ED25519_PREFIX = Buffer.from('302e020100300506032b657004220420', 'hex');

function fromSeed(seed: Uint8Array): Keypair {
  const privateKey = createPrivateKey({
    key: Buffer.concat([PKCS8_ED25519_PREFIX, Buffer.from(seed)]),
    format: 'der',
    type: 'pkcs8',
  });
  const jwk = createPublicKey(privateKey).export({ format: 'jwk' });
  const publicKey = new Uint8Array(Buffer.from(jwk.x as string, 'base64url'));
  return { publicKey, address: base58Encode(publicKey), privateKey };
}

/** Loads the agent key (Solana CLI format: 64 numbers, seed then public key). */
export function loadKeypair(): Keypair | null {
  if (!existsSync(KEY_PATH)) return null;
  const arr = JSON.parse(readFileSync(KEY_PATH, 'utf8')) as number[];
  return fromSeed(Uint8Array.from(arr.slice(0, 32)));
}

export function createKeypair(): Keypair {
  const { privateKey } = generateKeyPairSync('ed25519');
  const jwk = privateKey.export({ format: 'jwk' });
  const seed = new Uint8Array(Buffer.from(jwk.d as string, 'base64url'));
  const kp = fromSeed(seed);
  mkdirSync(dirname(KEY_PATH), { recursive: true });
  writeFileSync(KEY_PATH, JSON.stringify([...seed, ...kp.publicKey]));
  return kp;
}

export async function rpc<T>(url: string, method: string, params: unknown[] = []): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  const body = (await res.json()) as { result?: T; error?: { message: string } };
  if (body.error) throw new Error(`${method}: ${body.error.message}`);
  return body.result as T;
}

export async function getBalance(url: string, address: string): Promise<number> {
  const r = await rpc<{ value: number }>(url, 'getBalance', [address, { commitment: 'confirmed' }]);
  return r.value;
}

/** Builds, signs and sends a transaction carrying one Memo instruction. */
export async function sendMemo(url: string, kp: Keypair, text: string): Promise<string> {
  const data = new TextEncoder().encode(text);
  if (data.length > 500) throw new Error('Memo too long');
  const { value } = await rpc<{ value: { blockhash: string } }>(url, 'getLatestBlockhash', [{ commitment: 'confirmed' }]);
  const blockhash = base58Decode(value.blockhash);
  const program = base58Decode(MEMO_PROGRAM);

  const message = Uint8Array.from([
    // Header: 1 signer, 0 read-only signers, 1 read-only unsigned (the program).
    1, 0, 1,
    ...compactU16(2),
    ...kp.publicKey,
    ...program,
    ...blockhash,
    ...compactU16(1),
    1, // program id index
    ...compactU16(1),
    0, // the signer, so the memo is attributed to the agent
    ...compactU16(data.length),
    ...data,
  ]);
  const signature = new Uint8Array(sign(null, message, kp.privateKey));
  const tx = Uint8Array.from([...compactU16(1), ...signature, ...message]);

  const sig = await rpc<string>(url, 'sendTransaction', [
    Buffer.from(tx).toString('base64'),
    { encoding: 'base64', preflightCommitment: 'confirmed' },
  ]);

  for (let i = 0; i < 30; i++) {
    await new Promise((r) => setTimeout(r, 1000));
    const st = await rpc<{ value: ({ confirmationStatus?: string; err: unknown } | null)[] }>(
      url,
      'getSignatureStatuses',
      [[sig]],
    );
    const s = st.value[0];
    if (s?.err) throw new Error(`Memo failed: ${JSON.stringify(s.err)}`);
    if (s && (s.confirmationStatus === 'confirmed' || s.confirmationStatus === 'finalized')) return sig;
  }
  return sig;
}

export function explorerTx(sig: string): string {
  return `https://explorer.solana.com/tx/${sig}?cluster=devnet`;
}
