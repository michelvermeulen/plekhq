// Coûts et prix de vente d'une recette. Montants en centimes (flottants), arrondis à l'affichage.
import { convert } from './units.js';

/**
 * Coût d'une ligne. item = référence du catalogue (pack_qty, pack_unit, price_ht_cents).
 * Renvoie { cents } ou { missing: raison }.
 */
export function lineCost(ing, item) {
  if (!item) return { missing: 'reference' };
  if (item.price_ht_cents === null || item.price_ht_cents === undefined) return { missing: 'price' };
  if (ing.qty === null || ing.qty === undefined) return { missing: 'qty' };
  if (!item.pack_qty || !item.pack_unit) return { missing: 'pack' };
  const qtyInPackUnit = convert(Number(ing.qty), ing.unit, item.pack_unit);
  if (qtyInPackUnit === null) return { missing: 'unit' };
  return { cents: (qtyInPackUnit / Number(item.pack_qty)) * item.price_ht_cents };
}

/**
 * Calcule tous les indicateurs de coût. Les charges sont exprimées par part.
 * recipe : { yield_parts, vat_rate, price_base, coefficient, packaging_cents, labor_cents, other_cents, price_ttc_cents }
 */
export function recipeCosts(recipe, ingredients, itemsById) {
  const missing = [];
  let materialLot = 0;
  for (const ing of ingredients) {
    const r = lineCost(ing, itemsById.get(ing.catalog_item_id));
    if (r.missing) missing.push({ name: ing.name, reason: r.missing });
    else materialLot += r.cents;
  }
  const parts = recipe.yield_parts ? Number(recipe.yield_parts) : null;
  if (!parts) missing.push({ name: 'Rendement', reason: 'yield' });
  const vat = recipe.vat_rate === null || recipe.vat_rate === undefined ? null : Number(recipe.vat_rate);
  if (vat === null) missing.push({ name: 'TVA', reason: 'vat' });

  const materialPart = parts ? materialLot / parts : null;
  const charges = (recipe.packaging_cents ?? 0) + (recipe.labor_cents ?? 0) + (recipe.other_cents ?? 0);
  const costPart = materialPart === null ? null : materialPart + charges;
  const coef = Number(recipe.coefficient ?? 3);
  const base = recipe.price_base === 'material' ? materialPart : costPart;
  const suggestedTTC = base === null || vat === null ? null : base * coef * (1 + vat);

  const priceTTC = recipe.price_ttc_cents ?? null;
  const priceHT = priceTTC === null || vat === null ? null : priceTTC / (1 + vat);
  const marginHT = priceHT === null || costPart === null ? null : priceHT - costPart;
  const marginRate = marginHT === null || !priceHT ? null : (marginHT / priceHT) * 100;
  const gapTTC = priceTTC === null || suggestedTTC === null ? null : priceTTC - suggestedTTC;
  const coefReached = priceHT === null || !base ? null : priceHT / base >= coef - 1e-9;

  return {
    complete: missing.length === 0,
    missing, materialLot, materialPart, charges, costPart,
    suggestedTTC, priceHT, marginHT, marginRate, gapTTC, coefReached,
  };
}
