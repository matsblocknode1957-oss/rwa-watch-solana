import { Connection, PublicKey } from '@solana/web3.js';
import {
  Configuration,
  TokenMetadatas,
  OraclePrices,
  Scope,
} from '@kamino-finance/scope-sdk';
import { PROGRAM_ID } from '@kamino-finance/scope-sdk/dist/programId.js';
import {
  SCOPE_KLEND_ORACLE_PRICES,
  SCOPE_KLEND_CONFIGURATION,
} from './config.js';

const CONFIG_PK  = new PublicKey(SCOPE_KLEND_CONFIGURATION);
const PRICES_PK  = new PublicKey(SCOPE_KLEND_ORACLE_PRICES);

// Lazily built once per process
let _nameToIndex = null;

async function buildNameIndex(connection) {
  if (_nameToIndex) return _nameToIndex;

  const config = await Configuration.fetch(connection, CONFIG_PK, PROGRAM_ID);
  if (!config) throw new Error('Scope klend Configuration account not found');

  const metaAccount = await TokenMetadatas.fetch(
    connection, config.tokensMetadata, PROGRAM_ID
  );
  if (!metaAccount) throw new Error('Scope klend TokenMetadatas account not found');

  _nameToIndex = {};
  for (let i = 0; i < metaAccount.metadatasArray.length; i++) {
    const raw = metaAccount.metadatasArray[i].name;
    // name is a u8[32] padded with null bytes
    const name = Buffer.from(raw).toString('utf8').replace(/\0/g, '').trim();
    if (name) _nameToIndex[name] = i;
  }
  return _nameToIndex;
}

export async function fetchScopePrice(rpcUrl, candidateNames) {
  const connection = new Connection(rpcUrl, 'confirmed');
  const nameToIndex = await buildNameIndex(connection);

  // Try candidate names; last-resort: prefix match
  let slotIndex = null;
  let foundName = null;
  for (const name of candidateNames) {
    if (nameToIndex[name] !== undefined) {
      slotIndex = nameToIndex[name];
      foundName = name;
      break;
    }
  }

  if (slotIndex === null) {
    const prefix = candidateNames[0].slice(0, 4).toLowerCase();
    const key = Object.keys(nameToIndex).find(k => k.toLowerCase().includes(prefix));
    if (key !== undefined) {
      slotIndex = nameToIndex[key];
      foundName = key;
    }
  }

  if (slotIndex === null) {
    const sample = Object.keys(nameToIndex).slice(0, 12).join(', ');
    throw new Error(
      `${candidateNames[0]} not in Scope klend config. Sample names: ${sample}…`
    );
  }

  const pricesAccount = await OraclePrices.fetch(connection, PRICES_PK, PROGRAM_ID);
  if (!pricesAccount) throw new Error('Scope klend OraclePrices account not found');

  const datedPrice = pricesAccount.prices[slotIndex];
  if (!datedPrice) throw new Error(`Scope prices[${slotIndex}] is empty for ${foundName}`);

  // Scope.priceToDecimal: value * 10^(-exp)
  const price = Scope.priceToDecimal(datedPrice.price).toNumber();
  if (!isFinite(price) || price <= 0) {
    throw new Error(`Bad Scope price at slot ${slotIndex}: ${price}`);
  }

  const timestamp = datedPrice.unixTimestamp.toNumber();
  const ageMin = (Date.now() / 1000 - timestamp) / 60;

  return { price, timestamp, ageMin, scopeName: foundName, slotIndex };
}
