// Liste de courses : suggestions d'articles et de fournisseurs, regroupement par fournisseur.
import { normalizeName, supplierKey } from './text.js';

/** Nom affiché du fournisseur d'un article (enregistré ou texte libre). */
export function supplierOf(item, suppliersById) {
  if (item.supplier_id) return suppliersById.get(item.supplier_id)?.name ?? 'Fournisseur supprimé';
  return item.supplier_name?.trim() || '';
}

/**
 * Suggestions d'articles : références du catalogue (avec leur fournisseur) puis articles déjà achetés.
 * Une seule suggestion par couple article + fournisseur.
 */
export function itemSuggestions(typed, { catalog, history, suppliersById }, limit = 6) {
  const q = normalizeName(typed);
  if (!q) return [];
  const seen = new Set();
  const out = [];
  const push = (s) => {
    const key = `${normalizeName(s.name)}|${supplierKey(s.supplierLabel)}`;
    if (seen.has(key)) return;
    seen.add(key);
    out.push(s);
  };
  const score = (name) => { const n = normalizeName(name); return n.startsWith(q) ? 0 : n.includes(q) ? 1 : 2; };
  const fromCatalog = catalog
    .filter((c) => score(c.ingredient_name) < 2)
    .map((c) => ({
      name: c.ingredient_name, catalog_item_id: c.id, supplier_id: c.supplier_id ?? null, supplier_name: null,
      supplierLabel: c.supplier_id ? suppliersById.get(c.supplier_id)?.name ?? '' : '', quantity: '', source: 'catalog',
    }));
  const fromHistory = history
    .filter((h) => score(h.name) < 2)
    .map((h) => ({
      name: h.name, catalog_item_id: h.catalog_item_id ?? null, supplier_id: h.supplier_id ?? null, supplier_name: h.supplier_name ?? null,
      supplierLabel: supplierOf(h, suppliersById), quantity: h.quantity ?? '', source: 'history',
    }));
  [...fromCatalog, ...fromHistory]
    .sort((a, b) => score(a.name) - score(b.name))
    .forEach(push);
  return out.slice(0, limit);
}

/** Suggestions de fournisseurs : les enregistrés, puis les noms libres déjà utilisés. */
export function supplierSuggestions(typed, { suppliers, history }, limit = 6) {
  const k = supplierKey(typed);
  const registered = suppliers.filter((s) => !k || s.name_key.includes(k)).map((s) => ({ id: s.id, name: s.name, registered: true }));
  const keys = new Set(suppliers.map((s) => s.name_key));
  const free = [];
  for (const h of history) {
    const name = h.supplier_name?.trim();
    const hk = supplierKey(name);
    if (!name || keys.has(hk) || (k && !hk.includes(k))) continue;
    keys.add(hk);
    free.push({ id: null, name, registered: false });
  }
  return [...registered, ...free].slice(0, limit);
}

/** Transforme le texte saisi en fournisseur enregistré (si le nom correspond) ou en texte libre. */
export function resolveSupplier(typed, suppliers) {
  const name = String(typed ?? '').trim();
  if (!name) return { supplier_id: null, supplier_name: null };
  const match = suppliers.find((s) => s.name_key === supplierKey(name));
  return match ? { supplier_id: match.id, supplier_name: null } : { supplier_id: null, supplier_name: name };
}

/** Regroupe par fournisseur : enregistrés et libres par ordre alphabétique, « Sans fournisseur » à la fin. */
export function groupBySupplier(items, suppliersById) {
  const groups = new Map();
  for (const it of items) {
    const label = supplierOf(it, suppliersById);
    const key = label ? supplierKey(label) : '';
    if (!groups.has(key)) groups.set(key, { key, label: label || 'Sans fournisseur', registered: Boolean(it.supplier_id), items: [] });
    const g = groups.get(key);
    if (it.supplier_id) g.registered = true;
    g.items.push(it);
  }
  for (const g of groups.values()) {
    g.items.sort((a, b) => (a.checked_at ? 1 : 0) - (b.checked_at ? 1 : 0) || a.created_at.localeCompare(b.created_at));
    g.left = g.items.filter((i) => !i.checked_at).length;
  }
  return [...groups.values()].sort((a, b) => (a.key === '' ? 1 : 0) - (b.key === '' ? 1 : 0) || (a.left === 0 ? 1 : 0) - (b.left === 0 ? 1 : 0) || a.label.localeCompare(b.label, 'fr'));
}
