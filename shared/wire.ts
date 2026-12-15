// Solana wire-format helpers with no Node or browser dependency, shared by
// the agent (which signs with its own key) and the site's lab (which asks a
// wallet to sign).

export const MEMO_PROGRAM = 'MemoSq4gqABAXKb96qnH8TysNcWxMyWCqXgDLGmfcHr';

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

export function compactU16(n: number): number[] {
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

export interface MessagePart {
  name: string;
  bytes: Uint8Array;
}

/**
 * A legacy transaction message with one Memo instruction, split into its
 * labelled parts so a page can show what each byte is for.
 *
 * `watchers` are accounts the transaction must stay attached to, so it shows up
 * when anyone queries those addresses: that is how the agent finds visitors'
 * witness signatures. Each watcher gets a System transfer of 0 lamports from the payer.
 * Merely listing an account is not enough: wallets such as Phantom rebuild the
 * transaction when they sign (adding compute-budget instructions) and drop any
 * account no instruction uses. A 0-lamport transfer uses it and moves nothing.
 */
export function memoMessageParts(
  payer: Uint8Array,
  blockhash: Uint8Array,
  text: string,
  watchers: Uint8Array[] = [],
): MessagePart[] {
  const data = new TextEncoder().encode(text);
  const memo = base58Decode(MEMO_PROGRAM);
  const W = watchers.length;
  const keys: number[] = [];
  for (const w of watchers) keys.push(...w);
  // Account order: payer (signer, writable), watchers (writable), then read-only programs.
  const programs = W ? [...SYSTEM_PROGRAM_BYTES, ...memo] : [...memo];
  const memoIndex = W ? W + 2 : 1;
  const transfers: number[] = [];
  for (let k = 0; k < W; k++) {
    transfers.push(
      W + 1, // System Program
      ...compactU16(2),
      0, // from: the payer
      k + 1, // to: the watcher
      ...compactU16(12),
      2, 0, 0, 0, // Transfer
      0, 0, 0, 0, 0, 0, 0, 0, // 0 lamports
    );
  }
  return [
    // 1 signer, 0 read-only signers, then the read-only unsigned accounts (the programs).
    { name: 'Header', bytes: Uint8Array.from([1, 0, W ? 2 : 1]) },
    {
      name: 'Accounts',
      bytes: Uint8Array.from([...compactU16(1 + W + (W ? 2 : 1)), ...payer, ...keys, ...programs]),
    },
    { name: 'Recent blockhash', bytes: blockhash },
    {
      name: 'Instruction',
      bytes: Uint8Array.from([
        ...compactU16(W + 1),
        ...transfers,
        memoIndex, // program id index
        ...compactU16(1),
        0, // the signer
        ...compactU16(data.length),
      ]),
    },
    { name: 'Memo data', bytes: data },
  ];
}

/** The System Program's address, 11111111111111111111111111111111, is 32 zero bytes. */
const SYSTEM_PROGRAM_BYTES = new Array<number>(32).fill(0);

export function joinParts(parts: MessagePart[]): Uint8Array {
  const total = parts.reduce((t, p) => t + p.bytes.length, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) {
    out.set(p.bytes, o);
    o += p.bytes.length;
  }
  return out;
}

/**
 * A full legacy transaction with empty signature slots, the form wallets
 * expect when they are asked to sign and send it.
 */
export function unsignedTransaction(message: Uint8Array, signers = 1): Uint8Array {
  return Uint8Array.from([...compactU16(signers), ...new Uint8Array(64 * signers), ...message]);
}
