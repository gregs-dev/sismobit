import { existsSync } from 'node:fs';
import { resolve } from 'node:path';

const envPath = resolve(process.cwd(), '.env');
if (existsSync(envPath)) {
  // Node 22+ ships a native .env loader.
  process.loadEnvFile(envPath);
}

export const env = {
  coingeckoKey: (process.env.COINGECKO_API_KEY ?? '').trim(),
  coingeckoPlan: (process.env.COINGECKO_PLAN ?? 'demo').trim().toLowerCase() === 'pro' ? 'pro' : 'demo',
  solanaRpc: (process.env.SOLANA_RPC_URL ?? 'https://api.devnet.solana.com').trim(),
  // What the website uses to check the chain. Published in sismobit.json, so it must never carry a key:
  // SOLANA_RPC_URL may point at a private Devnet RPC with an API key, this one stays public.
  publicRpc: (process.env.PUBLIC_SOLANA_RPC_URL ?? 'https://api.devnet.solana.com').trim(),
  intervalMinutes: Math.max(5, Number(process.env.AGENT_INTERVAL_MINUTES ?? 60) || 60),
  telegramToken: (process.env.TELEGRAM_BOT_TOKEN ?? '').trim(),
  telegramChat: (process.env.TELEGRAM_CHAT_ID ?? '').trim(),
  publishToGit: /^(1|true|yes)$/i.test((process.env.PUBLISH_TO_GIT ?? '').trim()),
} as const;

export function requireCoingeckoKey(): void {
  if (!env.coingeckoKey) {
    console.error(
      '\nMissing COINGECKO_API_KEY. Copy .env.example to .env and paste your key.\n' +
        'A free Demo key works: https://www.coingecko.com/en/api/pricing\n',
    );
    process.exit(1);
  }
}
