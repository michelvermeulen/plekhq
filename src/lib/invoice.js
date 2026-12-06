// Facture fournisseur → propositions de mise à jour du catalogue (rien n'est appliqué sans validation).
import { normalizeName, supplierKey } from './text.js';
import { convert, family } from './units.js';

const BASE = { mass: 'kg', volume: 'l', count: 'piece' };

/** Prix HT en centimes pour une unité de base (kg, L ou pièce). null si incalculable. */
export function basePriceCents(priceCents, packQty, packUnit) {
  const fam = family(packUnit);
  if (priceCents === null || priceCents === undefined || !packQty || !fam) return null;
  const inBase = convert(packQty, packUnit, BASE[fam]);
  return inBase ? priceCents / inBase : null;
}
export const baseLabel = (unit) => ({ mass: '/kg', volume: '/L', count: '/pièce' }[family(unit)] ?? '');

/** Fournisseur de la facture : enregistré si le nom correspond, sinon à créer. */
export function resolveInvoiceSupplier(name, suppliers) {
  const k = supplierKey(name);
  if (!k) return { id: null, name: '', isNew: false };
  const hit = suppliers.find((s) => s.name_key === k) ?? suppliers.find((s) => s.name_key.length >= 4 && k.length >= 4 && (s.name_key.includes(k) || k.includes(s.name_key)));
  return hit ? { id: hit.id, name: hit.name, isNew: false } : { id: null, name: name.trim(), isNew: true };
}

/**
 * Pour chaque ligne : action proposée et comparaison de prix.
 * - update : la référence trouvée est chez ce fournisseur → nouveau prix et conditionnement de la facture ;
 * - create : rien de correspondant chez ce fournisseur → nouvelle référence ;
 * - ignore : frais, consigne… ou ligne sans prix exploitable.
 */
export function buildProposals(invoice, catalog, supplier) {
  const byId = new Map(catalog.map((c) => [c.id, c]));
  const sameSupplier = (c) => (supplier.id ? c.supplier_id === supplier.id : supplierKey(c.supplier) === supplierKey(supplier.name));
  return invoice.lines.map((l, i) => {
    const newPriceCents = l.unit_price_ht === null ? null : Math.round(l.unit_price_ht * 1000000) / 10000;
    const usable = l.is_ingredient && newPriceCents !== null;
    let target = l.catalog_item_id ? byId.get(l.catalog_item_id) ?? null : null;
    // Repli : même nom générique chez le même fournisseur.
    if (!target) target = catalog.find((c) => sameSupplier(c) && normalizeName(c.ingredient_name) === normalizeName(l.clean_name)) ?? null;
    const otherSupplier = target && !sameSupplier(target) ? target : null;
    if (otherSupplier) target = null;
    const newBase = basePriceCents(newPriceCents, l.pack_qty, l.pack_unit);
    const oldBase = target ? basePriceCents(target.price_ht_cents, Number(target.pack_qty), target.pack_unit) : null;
    const comparable = target && oldBase !== null && newBase !== null && family(target.pack_unit) === family(l.pack_unit);
    const warnings = [];
    if (l.is_ingredient && newPriceCents === null) warnings.push('Prix illisible');
    if (l.is_ingredient && (!l.pack_qty || !l.pack_unit)) warnings.push('Conditionnement à préciser');
    if (target && l.pack_unit && target.pack_unit && family(target.pack_unit) !== family(l.pack_unit)) warnings.push('Unité différente de la référence');
    if (l.unit_price_ht !== null && l.sold_qty && l.line_total_ht !== null && Math.abs(l.unit_price_ht * l.sold_qty - l.line_total_ht) > 0.05 + l.line_total_ht * 0.02) warnings.push('Total de ligne incohérent');
    const change = comparable && oldBase > 0 ? ((newBase - oldBase) / oldBase) * 100 : null;
    const unchanged = comparable && Math.abs(newBase - oldBase) < 0.5 && Number(target.pack_qty) === l.pack_qty && target.pack_unit === l.pack_unit;
    let action = 'ignore';
    if (usable) action = target ? (unchanged ? 'ignore' : 'update') : 'create';
    // Une ligne douteuse n'est jamais cochée d'office.
    const checked = action !== 'ignore' && warnings.length === 0;
    return { index: i, line: l, target, otherSupplier, newPriceCents, newBase, oldBase, change, unchanged, warnings, action, checked };
  });
}

/** Champs à enregistrer pour une proposition validée. */
export function toCatalogFields(p, supplierId, invoiceDate) {
  const l = p.line;
  const note = `Facture du ${invoiceDate ?? 'jour'}${l.brand ? ` · ${l.brand}` : ''}`;
  if (p.action === 'update') {
    return { id: p.target.id, price_ht_cents: p.newPriceCents, pack_qty: l.pack_qty ?? p.target.pack_qty, pack_unit: l.pack_unit ?? p.target.pack_unit };
  }
  return { ingredient_name: p.name ?? l.clean_name, supplier_id: supplierId, price_ht_cents: p.newPriceCents, pack_qty: l.pack_qty, pack_unit: l.pack_unit, purchase_notes: note };
}
