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

/**
 * Fusionne les produits lus par l'IA (bon ou étiquettes) dans la liste de la fiche.
 * Un produit déjà présent (même référence du catalogue, ou même nom) sans lot reçoit le lot et la date lus ;
 * un lot différent du même produit devient une ligne de plus. Rien de ce qui a été saisi n'est écrasé.
 * Retourne { lots, added, completed } : lignes ajoutées et lignes complétées.
 */
export function mergeReadLots(current, read) {
  const lots = current.filter((l) => String(l.product ?? '').trim()).map((l) => ({ ...l }));
  const same = (a, b) => (a.catalog_item_id && b.catalog_item_id ? a.catalog_item_id === b.catalog_item_id : normalizeName(a.product) === normalizeName(b.product));
  const lotKey = (v) => normalizeName(v ?? '').replace(/\s+/g, '');
  let added = 0;
  let completed = 0;
  for (const r of read) {
    if (!String(r.product ?? '').trim()) continue;
    const pick = { lot: r.lot ?? null, date: r.date ?? null, date_type: r.date_type ?? null };
    const matches = lots.filter((l) => same(l, r));
    if (matches.some((l) => (l.lot && r.lot ? lotKey(l.lot) === lotKey(r.lot) : !r.lot && !r.date))) {
      // Même lot déjà noté, ou rien de neuf : on complète seulement ce qui manque.
      const l = matches.find((x) => (x.lot && r.lot ? lotKey(x.lot) === lotKey(r.lot) : true));
      if (l && !l.date && pick.date) { l.date = pick.date; l.date_type = l.date_type || pick.date_type; completed++; }
      continue;
    }
    const empty = matches.find((l) => !l.lot && !l.date);
    if (empty && (pick.lot || pick.date)) {
      Object.assign(empty, pick, { catalog_item_id: empty.catalog_item_id ?? r.catalog_item_id ?? null });
      completed++;
      continue;
    }
    if (matches.length && !pick.lot && !pick.date) continue;
    lots.push({ product: r.product, catalog_item_id: r.catalog_item_id ?? null, ...pick });
    added++;
  }
  return { lots, added, completed };
}
