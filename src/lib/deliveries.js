// Livraisons : durée de conservation (même calcul que la base) et recherche.
import { normalizeName } from './text.js';

const addMonths = (d, n) => {
  const [y, m, day] = d.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1 + n, 1));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), Math.min(day, last))).toISOString().slice(0, 10);
};
const max = (a, b) => (a > b ? a : b);

/**
 * Date jusqu'à laquelle garder la livraison (bon, étiquettes, lots) :
 * périssables : 6 mois après la livraison ou la DLC ; autres : 5 ans, ou DDM + 6 mois si plus tard.
 * Sans lot : selon le type déclaré, 5 ans s'il est inconnu ou mixte.
 */
export function keepUntil(receivedOn, kind, lots = []) {
  const valid = lots.filter((l) => l && String(l.product ?? '').trim());
  if (valid.length) {
    return valid.map((l) => (l.category === 'longue'
      ? max(addMonths(receivedOn, 60), l.date ? addMonths(l.date, 6) : receivedOn)
      : addMonths(max(receivedOn, l.date || receivedOn), 6))).reduce(max);
  }
  return kind === 'frais' ? addMonths(receivedOn, 6) : addMonths(receivedOn, 60);
}

/** Recherche par produit, lot ou fournisseur (sans accents ni majuscules). */
export function matchDelivery(d, query, supplierName) {
  const q = normalizeName(query);
  if (!q) return true;
  const hay = [supplierName, d.notes, ...(d.lots ?? []).flatMap((l) => [l.product, l.lot])].map((x) => normalizeName(x ?? ''));
  return hay.some((h) => h.includes(q));
}

export const STATUS = { accepted: ['Acceptée', 'pill-ok'], reserve: ['Avec réserves', 'pill-warn'], refused: ['Refusée', 'pill-alert'] };
export const CATEGORIES = [['frais', 'Frais / périssable (6 mois)'], ['longue', 'Longue conservation (5 ans)']];
