// Sends Devnet test SOL from the agent wallet to another address, for when
// the public faucet is rate limited. Devnet SOL has no value.
//
//   npm run fund -- <address> [amount in SOL, default 0.2]

import { sign } from 'node:crypto';
import { env } from './lib/env.ts';
import { base58Decode, getBalance, loadKeypair, rpc } from './lib/solana.ts';
import { compactU16 } from '../shared/wire.ts';

const SYSTEM_PROGRAM = '11111111111111111111111111111111';

async function main(): Promise<void> {
  const [to, amountArg] = process.argv.slice(2);
  if (!to) throw new Error('Usage: npm run fund -- <address> [amount in SOL]');
  if (!/devnet|localhost|127\.0\.0\.1/.test(env.solanaRpc)) throw new Error('This only runs on Devnet.');
  const sol = Math.min(1, Number(amountArg ?? 0.2) || 0.2);
  const lamports = BigInt(Math.round(sol * 1e9));
  const kp = loadKeypair();
  if (!kp) throw new Error('No agent wallet. Run `npm run wallet` first.');

  const dest = base58Decode(to);
  if (dest.length !== 32) throw new Error('That is not a Solana address.');
  const { value } = await rpc<{ value: { blockhash: string } }>(env.solanaRpc, 'getLatestBlockhash', [{ commitment: 'confirmed' }]);

  // System Program transfer: instruction 2, then the amount as u64 little-endian.
  const data = new Uint8Array(12);
  const view = new DataView(data.buffer);
  view.setUint32(0, 2, true);
  view.setBigUint64(4, lamports, true);
  const message = Uint8Array.from([
    1, 0, 1, // one signer; the system program is the only read-only account
    ...compactU16(3),
    ...kp.publicKey,
    ...dest,
    ...base58Decode(SYSTEM_PROGRAM),
    ...base58Decode(value.blockhash),
    ...compactU16(1),
    2, // program id index
    ...compactU16(2),
    0,
    1,
    ...compactU16(data.length),
    ...data,
  ]);
  const signature = new Uint8Array(sign(null, message, kp.privateKey));
  const tx = Uint8Array.from([...compactU16(1), ...signature, ...message]);
  const sig = await rpc<string>(env.solanaRpc, 'sendTransaction', [
    Buffer.from(tx).toString('base64'),
    { encoding: 'base64', preflightCommitment: 'confirmed' },
  ]);
  await new Promise((r) => setTimeout(r, 4000));
  console.log(`Sent ${sol} Devnet SOL to ${to}.`);
  console.log(`https://explorer.solana.com/tx/${sig}?cluster=devnet`);
  console.log(`Agent balance left: ${((await getBalance(env.solanaRpc, kp.address)) / 1e9).toFixed(3)} SOL`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
