-- RWA Watch Solana — add verdict columns
-- Run manually in Supabase SQL editor before running the collector.

ALTER TABLE rwa_snapshots
  ADD COLUMN IF NOT EXISTS verdict       TEXT,
  ADD COLUMN IF NOT EXISTS oracle_frozen BOOLEAN,
  ADD COLUMN IF NOT EXISTS frozen_since  TIMESTAMPTZ;
