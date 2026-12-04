-- RWA Watch Solana — price snapshots
-- Run manually in your Supabase SQL editor; do not run via the collector.
-- RLS is enabled; no policies are defined here — add them separately.

CREATE TABLE IF NOT EXISTS rwa_snapshots (
    id              BIGSERIAL PRIMARY KEY,
    symbol          TEXT         NOT NULL,         -- e.g. 'NVDAx'
    token_price     NUMERIC(18,8),                 -- liquidity-weighted DEX price (USD)
    pyth_price      NUMERIC(18,8),                 -- Pyth Equity.US on-chain price (USD)
    pyth_age_min    NUMERIC(8,2),                  -- minutes since last Pyth publish_time
    kamino_price    NUMERIC(18,8),                 -- Kamino Scope oracle price (USD)
    kamino_age_min  NUMERIC(8,2),                  -- minutes since last Scope timestamp
    gap_vs_pyth_pct NUMERIC(10,4),                 -- (token_price - pyth_price) / pyth_price * 100
    gap_vs_kamino_pct NUMERIC(10,4),               -- (token_price - kamino_price) / kamino_price * 100
    market_open     BOOLEAN      NOT NULL,         -- true if NYSE regular session at observed_at
    observed_at     TIMESTAMPTZ  NOT NULL DEFAULT NOW()
);

ALTER TABLE rwa_snapshots ENABLE ROW LEVEL SECURITY;

-- Index to support time-series queries per symbol
CREATE INDEX IF NOT EXISTS idx_rwa_snapshots_symbol_time
    ON rwa_snapshots (symbol, observed_at DESC);
