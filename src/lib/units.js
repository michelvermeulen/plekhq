// Unités : conversions dans une même famille uniquement. Jamais de masse ↔ volume implicite.

export const UNITS = {
  g: { family: 'mass', factor: 1, label: 'g' },
  kg: { family: 'mass', factor: 1000, label: 'kg' },
  ml: { family: 'volume', factor: 1, label: 'ml' },
  cl: { family: 'volume', factor: 10, label: 'cl' },
  l: { family: 'volume', factor: 1000, label: 'L' },
  piece: { family: 'count', factor: 1, label: 'pièce' },
  cac: { family: null, factor: null, label: 'c. à café' },
  cas: { family: null, factor: null, label: 'c. à soupe' },
  pincee: { family: null, factor: null, label: 'pincée' },
};

export const PACK_UNITS = ['g', 'kg', 'ml', 'cl', 'l', 'piece'];
export const RECIPE_UNITS = ['g', 'kg', 'ml', 'cl', 'l', 'piece', 'cac', 'cas', 'pincee'];

export function unitLabel(u, qty) {
  if (!u) return '';
  if (u === 'piece') return qty === 1 ? 'pièce' : 'pièces';
  return UNITS[u]?.label ?? u;
}

export function family(u) {
  return UNITS[u]?.family ?? null;
}

/** Convertit qty de `from` vers `to`. Renvoie null si impossible. */
export function convert(qty, from, to) {
  if (qty === null || qty === undefined) return null;
  const a = UNITS[from], b = UNITS[to];
  if (!a || !b || !a.family || a.family !== b.family) return null;
  return (qty * a.factor) / b.factor;
}

export function compatible(a, b) {
  const fa = family(a), fb = family(b);
  return !!fa && fa === fb;
}
