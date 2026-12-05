export const VALID_SYMBOLS = ['NVDAx', 'SPYx', 'TSLAx', 'QQQx'];

// Accept NVDA/NVDAx/nvda/nvdax (any case) → canonical form e.g. 'NVDAx'.
// Returns null if the input does not map to a known symbol.
export function normalizeAsset(raw) {
  if (!raw) return null;
  const up = raw.trim().toUpperCase();
  const base = up.endsWith('X') ? up.slice(0, -1) : up;
  const candidate = base + 'x';
  return VALID_SYMBOLS.includes(candidate) ? candidate : null;
}
