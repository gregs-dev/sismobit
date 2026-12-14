// Creates the agent's Solana Devnet wallet (once) and asks for test SOL.
//
//   npm run wallet

import { env } from './lib/env.ts';
import { createKeypair, getBalance, loadKeypair, rpc, KEY_PATH } from './lib/solana.ts';

async function main(): Promise<void> {
  let kp = loadKeypair();
  if (kp) {
    console.log(`Agent wallet already exists (${KEY_PATH}).`);
  } else {
    kp = createKeypair();
    console.log(`Created the agent wallet in ${KEY_PATH}. Keep this file private; it is git-ignored.`);
  }
  console.log(`\nAddress  ${kp.address}`);
  console.log(`Network  Solana Devnet (${env.solanaRpc})`);

  let balance = await getBalance(env.solanaRpc, kp.address);
  if (balance >= 0.01e9) {
    console.log(`Balance  ${(balance / 1e9).toFixed(4)} SOL. Ready to sign readings.\n`);
    return;
  }

  console.log('\nAsking the Devnet faucet for 1 SOL...');
  try {
    await rpc<string>(env.solanaRpc, 'requestAirdrop', [kp.address, 1e9]);
    for (let i = 0; i < 20 && balance < 0.01e9; i++) {
      await new Promise((r) => setTimeout(r, 1500));
      balance = await getBalance(env.solanaRpc, kp.address);
    }
  } catch (e) {
    console.log(`The faucet said no (${e instanceof Error ? e.message : e}).`);
  }

  if (balance >= 0.01e9) {
    console.log(`Balance  ${(balance / 1e9).toFixed(4)} SOL. Ready to sign readings.\n`);
  } else {
    console.log(
      '\nThe public faucet is often rate limited. Open https://faucet.solana.com,\n' +
        `choose Devnet, paste ${kp.address} and request 1 SOL.\n` +
        'One SOL pays for about 200,000 readings.\n',
    );
  }
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
