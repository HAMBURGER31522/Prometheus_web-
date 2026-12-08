// Reading zoom: 80%–160% in 10% quick steps, or 50%–200% via direct custom percentage input.

export const ZOOM_MIN = 0.8;
export const ZOOM_MAX = 1.6;
export const CUSTOM_ZOOM_MIN = 50;
export const CUSTOM_ZOOM_MAX = 200;

/** Tenths are kept exact so repeated steps never drift (1.1 + 0.1 = 1.2000000000000002). */
export function stepZoom(zoom: number, direction: -1 | 0 | 1): number {
  if (direction === 0) return 1;
  const tenths = Math.round(zoom * 10) + direction;
  return Math.min(ZOOM_MAX * 10, Math.max(ZOOM_MIN * 10, tenths)) / 10;
}

/** Parse user-entered percentage (e.g. "125" or "125%") and clamp cleanly to 50%–200%. */
export function parseCustomZoom(raw: string, fallback: number): number {
  const cleaned = raw.replace(/%/g, "").trim();
  if (!cleaned) return fallback;
  const parsed = Number(cleaned);
  if (!Number.isFinite(parsed)) return fallback;
  const clampedPct = Math.min(CUSTOM_ZOOM_MAX, Math.max(CUSTOM_ZOOM_MIN, Math.round(parsed)));
  return Number((clampedPct / 100).toFixed(2));
}
