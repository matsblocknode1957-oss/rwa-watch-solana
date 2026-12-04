// Feed IDs are 32-byte hex from Pyth Hermes (verified in SCOPING.md).
// pythAccount: best (most recent) on-chain PriceUpdateV2 account for each asset.
//   Discovered via getProgramAccounts + memcmp on 2026-12-04; use getAccountInfo directly now.
//   Note: Pyth stopped publishing free equity feeds to Solana on-chain accounts ~Sep 2026
//   (all accounts are now stale — the live feed requires a Pyth Pro key). We read them
//   anyway so the collector can display the last-known oracle price and its actual age.
//
// QQQ feed ID is null here and resolved at startup from the free Hermes metadata endpoint.
// QQQ has zero on-chain PriceUpdateV2 accounts — Pyth never published it to Solana mainnet.
export const ASSETS = [
  {
    symbol: 'NVDAx',
    underlying: 'NVDA',
    mint: 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh',
    pythFeedId: 'b1073854ed24cbc755dc527418f52b7d271f6cc967bbf8d8129112b18860a593',
    pythAccount: '5VETJ8h3p4JrESYrzhjTDAWPEjDjfcnduqe9CjxgqBNd', // last updated 2026-09-28
    kaminoNames: ['Checked NVDAx/USD', 'MostRecent NVDAx/USD', 'Chainlink NVDAx/USD Open'],
  },
  {
    symbol: 'SPYx',
    underlying: 'SPY',
    mint: 'XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W',
    pythFeedId: '19e09bb805456ada3979a7d1cbb4b6d63babc3a0f8e8a9509f68afa5c4c11cd5',
    pythAccount: 'CRDaGwcVnKdRNRtx6fjHtvrBgKM5U55AhbqBWhtPMDA', // last updated 2026-09-28
    kaminoNames: ['Checked SPYx/USD', 'MostRecent SPYx/USD', 'Chainlink SPYx/USD Open'],
  },
  {
    symbol: 'TSLAx',
    underlying: 'TSLA',
    mint: 'XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB',
    pythFeedId: '16dad506d7db8da01c87581c87ca897a012a153557d4d578c3b9c9e1bc0632f1',
    pythAccount: '56Yc37akq4d6KjzueTGzstbuHg1txCDU9b63QsS3PSyu', // last updated 2026-11-10
    kaminoNames: ['Checked TSLAx/USD', 'MostRecent TSLAx/USD', 'Chainlink TSLAx/USD Open'],
  },
  {
    symbol: 'QQQx',
    underlying: 'QQQ',
    mint: 'Xs8S1uUs1zvS2p7iwtsG3b6fkhpvmwz4GYU3gWAmWHZ',
    pythFeedId: null, // resolved from Hermes metadata at startup
    pythAccount: null, // no on-chain PriceUpdateV2 accounts exist for QQQ on Solana mainnet
    kaminoNames: ['Checked QQQx/USD', 'MostRecent QQQx/USD', 'Chainlink QQQx/USD Open'],
  },
];

export const MIN_POOL_LIQUIDITY_USD = 50_000;

// Pyth Push Oracle on Solana (rec5...) — owner confirmed via RPC in SCOPING.md
export const PYTH_PUSH_ORACLE_PROGRAM_ID = 'rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ';

// Kamino Scope klend feed — holds xStocks collateral oracle prices
export const SCOPE_KLEND_ORACLE_PRICES    = '3t4JZcueEzTbVP6kLxXrL3VpWx45jDer4eqysweBchNH';
export const SCOPE_KLEND_ORACLE_MAPPINGS  = '4zh6bmb77qX2CL7t5AJYCqa6YqFafbz3QJNeFvZjLowg';
export const SCOPE_KLEND_CONFIGURATION   = '6cMwdbrJ95D7v5655Zsoe7oXmjQJMnagWK8EcdG6qmGM';
