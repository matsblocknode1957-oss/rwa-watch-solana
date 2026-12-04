import { Connection, PublicKey } from '@solana/web3.js';
// Use the Pyth Solana receiver SDK's /address subpath for the canonical program ID.
// The full SDK entry-point (index.mjs) cannot be loaded because a transitive
// dependency (jito-ts) omits .js extensions in its ESM imports, causing Node.js 24
// to fail resolution; the lightweight /address subpath is unaffected.
import { DEFAULT_RECEIVER_PROGRAM_ID } from '@pythnetwork/pyth-solana-receiver/address';
// IDL imported for reference — the updatePriceFeed instruction args confirm
// PDA seeds: shardId (u16) and feedId ([u8;32]).
import { IDL as PUSH_ORACLE_IDL } from '@pythnetwork/pyth-solana-receiver/idl/pyth_push_oracle'; // eslint-disable-line no-unused-vars

// Hermes metadata endpoint (free, no key) — used only to look up missing feed IDs.
const HERMES_FEEDS = 'https://hermes.pyth.network/v2/price_feeds';

export async function resolveFeedId(ticker) {
  const url = `${HERMES_FEEDS}?query=${encodeURIComponent(ticker)}&asset_type=equity`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Hermes metadata ${res.status}`);
  const feeds = await res.json();
  // Prefer the standard Equity.US.TICKER/USD over the 24/7 Index feed
  const standard = feeds.find(f =>
    f.attributes?.symbol === `Equity.US.${ticker}/USD`
  );
  if (!standard) throw new Error(`No Equity.US.${ticker}/USD feed found`);
  return standard.id;
}

// Pyth receiver program owns the on-chain PriceUpdateV2 accounts.
// Program ID sourced from @pythnetwork/pyth-solana-receiver/address.
const PROGRAM_ID = DEFAULT_RECEIVER_PROGRAM_ID;

// PriceUpdateV2 borsh layout (Anchor account, 134 bytes for Full verification):
//   8  discriminator
//  32  write_authority (Pubkey)
//   1  verification_level (1=Full; 0=Partial adds 1 extra byte for num_signatures)
//  32  feed_id ([u8; 32])
//   8  price  (i64 LE)
//   8  conf   (u64 LE)
//   4  exponent (i32 LE)
//   8  publish_time (i64 LE)
//   8  prev_publish_time (i64 LE)
//   8  ema_price (i64 LE)
//   8  ema_conf  (u64 LE)
//   8  posted_slot (u64 LE)
//   1  trailing padding
function decodeAccount(data) {
  let offset = 8 + 32; // skip discriminator + write_authority
  const verLevel = data[offset];
  offset += 1;
  if (verLevel === 0) offset += 1; // Partial variant has an extra num_signatures byte

  const feedId = data.slice(offset, offset + 32).toString('hex');
  offset += 32;
  const priceRaw = data.readBigInt64LE(offset); offset += 8;
  data.readBigUInt64LE(offset); offset += 8; // conf (unused here)
  const exponent = data.readInt32LE(offset); offset += 4;
  const publishTime = data.readBigInt64LE(offset);

  const price = Number(priceRaw) * Math.pow(10, exponent);
  return { feedId, price, exponent, publishTime: Number(publishTime) };
}

// Fetch a PriceUpdateV2 account by its known on-chain address (getAccountInfo — cheap,
// no rate-limit issues). The address is pre-discovered per feed via getProgramAccounts
// + memcmp and hardcoded in config.js.
//
// Note: Pyth stopped publishing free equity feed updates to on-chain Solana accounts
// after ~September 2026. All stored prices are stale (67–24 days old). The live feed
// requires a Pyth Pro API key (Hermes returns 401). We read and report whatever is
// available, including the real age, so the caller can display it honestly.
export async function fetchPythPrice(rpcUrl, accountPubkey) {
  if (!accountPubkey) {
    throw new Error('No on-chain Pyth account known for this feed (not published on Solana mainnet)');
  }

  const connection = new Connection(rpcUrl, 'confirmed');
  const info = await connection.getAccountInfo(new PublicKey(accountPubkey));

  if (!info?.data?.length) {
    throw new Error(`Pyth account ${accountPubkey.slice(0, 8)}… not found or empty`);
  }
  if (!info.owner.equals(PROGRAM_ID)) {
    throw new Error(`Unexpected owner ${info.owner.toBase58()} (expected ${PROGRAM_ID.toBase58()})`);
  }

  const decoded = decodeAccount(Buffer.from(info.data));
  const ageMin = (Date.now() / 1000 - decoded.publishTime) / 60;
  return { ...decoded, ageMin, pubkey: accountPubkey };
}
