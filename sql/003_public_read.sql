-- RWA Watch Solana — public read policy
-- Run manually in Supabase SQL editor.
-- Grants the anon role SELECT-only access to rwa_snapshots.
-- INSERT / UPDATE / DELETE remain blocked for anon.

CREATE POLICY "anon_select"
  ON rwa_snapshots
  FOR SELECT
  TO anon
  USING (true);
