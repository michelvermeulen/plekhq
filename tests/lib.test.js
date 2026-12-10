import { describe, expect, it } from 'vitest';
import { frenchHolidays, monthDays, monthIndicators, easter } from '../src/lib/calendar.js';
import { convert } from '../src/lib/units.js';
import { recipeCosts, lineCost, averageMaterialRatio } from '../src/lib/costs.js';
import { scaleQty, scaleStep } from '../src/lib/scale.js';
import { parseEuros, parsePrice, priceToInput } from '../src/lib/format.js';
import { supplierKey } from '../src/lib/text.js';

describe('calendrier', () => {
  it('Pâques et fériés mobiles 2026', () => {
    expect(easter(2026)).toEqual({ month: 4, day: 5 });
    const h = frenchHolidays(2026);
    expect(h.get('2026-04-06')).toBe('Lundi de Pâques');
    expect(h.get('2026-05-14')).toBe('Ascension');
    expect(h.get('2026-05-25')).toBe('Lundi de Pentecôte');
  });
  it('décembre 2026 : 22 jours ouverts mardi–samedi hors Noël', () => {
    const days = monthDays(2026, 12);
    expect(days.filter((d) => d.open).length).toBe(22);
    expect(days.find((d) => d.date === '2026-12-25').open).toBe(false);
  });
  it('une exception manuelle a priorité', () => {
    const ex = new Map([['2026-12-25', true], ['2026-12-01', false]]);
    const days = monthDays(2026, 12, ex);
    expect(days.find((d) => d.date === '2026-12-25')).toMatchObject({ open: true, exception: true });
    expect(days.filter((d) => d.open).length).toBe(22);
  });
  it('prévisionnel à date, aujourd’hui inclus s’il est ouvert', () => {
    const days = monthDays(2026, 12);
    const rev = new Map([['2026-12-01', 61240], ['2026-12-02', 54800], ['2026-12-03', 70190], ['2026-12-07', 5000]]);
    const r = monthIndicators({ y: 2026, m: 12, days, revenueByDate: rev, targetCents: 1350000, today: '2026-12-04' });
    expect(r.elapsedOpen).toBe(4);
    expect(r.revenueCents).toBe(186230);
    expect(Math.round(r.forecastCents)).toBe(245455);
    expect(Math.round(r.gapCents)).toBe(-59225);
  });
  it('mois futur : zéro jour écoulé ; mois passé : tous', () => {
    const d = monthDays(2027, 1);
    expect(monthIndicators({ y: 2027, m: 1, days: d, revenueByDate: new Map(), targetCents: 100, today: '2026-12-04' }).elapsedOpen).toBe(0);
    const n = monthDays(2026, 11);
    const r = monthIndicators({ y: 2026, m: 11, days: n, revenueByDate: new Map(), targetCents: 100, today: '2026-12-04' });
    expect(r.elapsedOpen).toBe(r.totalOpen);
  });
  it('objectif manquant : pas de prévisionnel', () => {
    const r = monthIndicators({ y: 2026, m: 12, days: monthDays(2026, 12), revenueByDate: new Map(), targetCents: null, today: '2026-12-04' });
    expect(r.forecastCents).toBeNull();
    expect(r.pctOfTarget).toBeNull();
  });
});

describe('unités et coûts', () => {
  it('conversions dans une même famille seulement', () => {
    expect(convert(250, 'g', 'kg')).toBe(0.25);
    expect(convert(5, 'cl', 'ml')).toBe(50);
    expect(convert(100, 'g', 'ml')).toBeNull();
  });
  it('prix manquant = incomplet, prix zéro = valide', () => {
    expect(lineCost({ qty: 100, unit: 'g' }, { pack_qty: 1, pack_unit: 'kg', price_ht_cents: null })).toEqual({ missing: 'price' });
    expect(lineCost({ qty: 100, unit: 'g' }, { pack_qty: 1, pack_unit: 'kg', price_ht_cents: 0 })).toEqual({ cents: 0 });
  });
  it('coût de revient, prix conseillé, marge', () => {
    const items = new Map([
      ['f', { pack_qty: 25, pack_unit: 'kg', price_ht_cents: 2375 }],
      ['b', { pack_qty: 1, pack_unit: 'kg', price_ht_cents: 980 }],
    ]);
    const recipe = { yield_parts: 4, vat_rate: 0.1, price_base: 'cost', coefficient: 3, packaging_cents: 15, labor_cents: 60, other_cents: 10, price_ttc_cents: 450 };
    const r = recipeCosts(recipe, [{ name: 'Farine', qty: 100, unit: 'g', catalog_item_id: 'f' }, { name: 'Beurre', qty: 70, unit: 'g', catalog_item_id: 'b' }], items);
    expect(r.complete).toBe(true);
    expect(r.materialLot).toBeCloseTo(9.5 + 68.6, 5);
    expect(r.costPart).toBeCloseTo((9.5 + 68.6) / 4 + 85, 5);
    expect(r.suggestedTTC).toBeCloseTo(r.costPart * 3 * 1.1, 5);
    expect(r.marginHT).toBeCloseTo(450 / 1.1 - r.costPart, 5);
  });
  it('rendement ou TVA manquants : incomplet', () => {
    const r = recipeCosts({ yield_parts: null, vat_rate: null }, [], new Map());
    expect(r.complete).toBe(false);
    expect(r.suggestedTTC).toBeNull();
  });
});

describe('proportions', () => {
  const ings = [
    { name: 'Farine de blé T65', qty: 100, unit: 'g' },
    { name: 'Œufs', qty: 2, unit: 'piece' },
    { name: 'Sucre', qty: 80, unit: 'g' },
    { name: 'Sel', qty: null, unit: 'pincee' },
  ];
  it('×3 depuis la base', () => {
    expect(scaleQty(100, 3)).toBe(300);
    expect(scaleQty(2, 3)).toBe(6);
    expect(scaleQty(null, 3)).toBeNull();
    expect(scaleQty(100, 1.5)).toBe(150);
  });
  it('les étapes liées sont recalculées, pas les réglages', () => {
    expect(scaleStep('Mélanger les 2 œufs et 80 g de sucre.', ings, 3)).toBe('Mélanger les 6 œufs et 240 g de sucre.');
    expect(scaleStep('Ajouter 100 g de farine.', ings, 3)).toBe('Ajouter 300 g de farine.');
    expect(scaleStep('Cuire 20 min à 180 °C.', ings, 3)).toBe('Cuire 20 min à 180 °C.');
    expect(scaleStep('Laisser reposer 2 heures.', ings, 3)).toBe('Laisser reposer 2 heures.');
  });
});

describe('saisie des montants', () => {
  it('accepte les décimales françaises', () => {
    expect(parseEuros('612,40')).toBe(61240);
    expect(parseEuros('1 862,3 €')).toBe(186230);
    expect(parseEuros('0')).toBe(0);
    expect(parseEuros('abc')).toBeNull();
  });
  it('prix d’achat jusqu’au millième', () => {
    expect(parsePrice('0,285')).toBe(28.5);
    expect(parsePrice('9,9167')).toBe(991.67);
    expect(priceToInput(28.5)).toBe('0,285');
    expect(priceToInput(237)).toBe('2,37');
  });
});

describe('fournisseurs', () => {
  it('clé insensible à la casse, aux accents, aux espaces et à la ponctuation', () => {
    expect(supplierKey('Epi saveurs')).toBe(supplierKey('Episaveurs'));
    expect(supplierKey('metro')).toBe('metro');
    expect(supplierKey('Fromagerie d’Eecke')).toBe('fromageriedeecke');
    expect(supplierKey('Œuf de Cassel')).toBe('oeufdecassel');
  });
});

describe('ratio matière moyen', () => {
  it('moyenne des recettes complètes, les autres sont listées à part', () => {
    const items = new Map([['b', { pack_qty: 1, pack_unit: 'kg', price_ht_cents: 1000 }], ['x', { pack_qty: 1, pack_unit: 'kg', price_ht_cents: null }]]);
    const recipes = [
      { id: '1', title: 'A', yield_parts: 4, vat_rate: 0.1, price_ttc_cents: 440, recipe_ingredients: [{ name: 'b', qty: 400, unit: 'g', catalog_item_id: 'b' }] },
      { id: '2', title: 'B', yield_parts: 2, vat_rate: 0.1, price_ttc_cents: 220, recipe_ingredients: [{ name: 'b', qty: 100, unit: 'g', catalog_item_id: 'b' }] },
      { id: '3', title: 'C', yield_parts: 2, vat_rate: 0.1, price_ttc_cents: 220, recipe_ingredients: [{ name: 'x', qty: 100, unit: 'g', catalog_item_id: 'x' }] },
      { id: '4', title: 'D', yield_parts: 2, vat_rate: 0.1, price_ttc_cents: null, recipe_ingredients: [{ name: 'b', qty: 100, unit: 'g', catalog_item_id: 'b' }] },
    ];
    const r = averageMaterialRatio(recipes, items);
    // A : 100 c/part ÷ 400 c HT = 25 % ; B : 50 ÷ 200 = 25 %
    expect(r.included.length).toBe(2);
    expect(r.avgRatio).toBeCloseTo(0.25, 6);
    expect(r.equivalentCoef).toBeCloseTo(4, 6);
    expect(r.excluded.map((x) => x.reason)).toEqual(['Coût matière incomplet', 'Prix de vente à saisir']);
  });
});

import { nextDue } from '../src/lib/recurrence.js';
import { monthDays as md } from '../src/lib/calendar.js';
describe('tâches récurrentes', () => {
  it('quotidienne, hebdomadaire, mensuelle, annuelle', () => {
    expect(nextDue({ rule: 'daily', due: '2026-12-05', today: '2026-12-05' })).toBe('2026-12-06');
    expect(nextDue({ rule: 'weekly', due: '2026-12-05', today: '2026-12-05' })).toBe('2026-12-12');
    expect(nextDue({ rule: 'weekly', interval: 2, due: '2026-12-05', today: '2026-12-05' })).toBe('2026-12-19');
    expect(nextDue({ rule: 'monthly', due: '2026-01-31', today: '2026-01-31' })).toBe('2026-02-28');
    expect(nextDue({ rule: 'yearly', due: '2026-12-05', today: '2026-12-05' })).toBe('2027-12-05');
  });
  it('les occurrences manquées ne s’empilent pas', () => {
    expect(nextDue({ rule: 'daily', due: '2026-11-20', today: '2026-12-05' })).toBe('2026-12-05');
    expect(nextDue({ rule: 'weekly', due: '2026-11-07', today: '2026-12-05' })).toBe('2026-12-05');
  });
  it('jours d’ouverture : saute dimanche, lundi et les fériés', () => {
    const open = (d) => { const [y, m] = d.split('-').map(Number); return md(y, m).find((x) => x.date === d)?.open; };
    expect(nextDue({ rule: 'open_days', due: '2026-12-05', today: '2026-12-05', isOpen: open })).toBe('2026-12-08');
    expect(nextDue({ rule: 'open_days', due: '2026-12-24', today: '2026-12-24', isOpen: open })).toBe('2026-12-26');
  });
});

import { groupBySupplier, itemSuggestions, resolveSupplier, supplierSuggestions } from '../src/lib/shopping.js';
describe('liste de courses', () => {
  const suppliers = [{ id: 's1', name: 'Metro', name_key: 'metro' }, { id: 's2', name: 'Le Fournil', name_key: 'lefournil' }];
  const byId = new Map(suppliers.map((s) => [s.id, s]));
  it('fournisseur enregistré reconnu malgré la casse, sinon texte libre', () => {
    expect(resolveSupplier(' METRO ', suppliers)).toEqual({ supplier_id: 's1', supplier_name: null });
    expect(resolveSupplier('Marché du jeudi', suppliers)).toEqual({ supplier_id: null, supplier_name: 'Marché du jeudi' });
    expect(resolveSupplier('', suppliers)).toEqual({ supplier_id: null, supplier_name: null });
  });
  it('suggestions d’articles : catalogue puis historique, sans doublon', () => {
    const catalog = [{ id: 'c1', ingredient_name: 'Lait entier', supplier_id: 's1' }];
    const history = [{ name: 'lait entier', supplier_id: 's1', quantity: '6 L' }, { name: 'Lait d’avoine', supplier_name: 'Biocoop' }];
    const r = itemSuggestions('lait', { catalog, history, suppliersById: byId });
    expect(r.map((x) => [x.name, x.supplierLabel])).toEqual([['Lait entier', 'Metro'], ['Lait d’avoine', 'Biocoop']]);
  });
  it('suggestions de fournisseurs : enregistrés puis libres', () => {
    const r = supplierSuggestions('', { suppliers, history: [{ supplier_name: 'Biocoop' }, { supplier_name: 'metro' }] });
    expect(r.map((x) => [x.name, x.registered])).toEqual([['Metro', true], ['Le Fournil', true], ['Biocoop', false]]);
  });
  it('regroupe par fournisseur, « Sans fournisseur » en dernier', () => {
    const at = '2026-12-06T08:00:00Z';
    const g = groupBySupplier([
      { name: 'Citrons', created_at: at }, { name: 'Lait', supplier_id: 's1', created_at: at },
      { name: 'Œufs', supplier_name: 'Ferme Dubois', created_at: at }, { name: 'Beurre', supplier_id: 's1', created_at: at, checked_at: at },
    ], byId);
    expect(g.map((x) => [x.label, x.items.length, x.left])).toEqual([['Ferme Dubois', 1, 1], ['Metro', 2, 1], ['Sans fournisseur', 1, 1]]);
  });
});

import { basePriceCents, buildProposals, resolveInvoiceSupplier } from '../src/lib/invoice.js';
describe('import de facture', () => {
  const suppliers = [{ id: 's1', name: 'Metro', name_key: 'metro' }];
  const catalog = [
    { id: 'c1', ingredient_name: 'Beurre doux', supplier_id: 's1', supplier: 'Metro', pack_qty: 1, pack_unit: 'kg', price_ht_cents: 900 },
    { id: 'c2', ingredient_name: 'Lait entier', supplier_id: 's2', supplier: 'Ferme', pack_qty: 1, pack_unit: 'l', price_ht_cents: 110 },
  ];
  const line = (o) => ({ label: 'x', clean_name: 'x', brand: null, is_ingredient: true, catalog_item_id: null, sold_qty: 1, pack_qty: 1, pack_unit: 'kg', unit_price_ht: 1, line_total_ht: 1, ...o });
  it('prix par unité de base', () => {
    expect(basePriceCents(1800, 2, 'kg')).toBe(900);
    expect(basePriceCents(660, 6, 'l')).toBe(110);
    expect(basePriceCents(500, 500, 'g')).toBe(1000);
  });
  it('fournisseur reconnu même écrit autrement', () => {
    expect(resolveInvoiceSupplier('METRO France', suppliers)).toEqual({ id: 's1', name: 'Metro', isNew: false });
    expect(resolveInvoiceSupplier('Biocoop', suppliers).isNew).toBe(true);
  });
  it('met à jour chez le même fournisseur, crée sinon, compare au kilo', () => {
    const inv = { lines: [
      line({ clean_name: 'Beurre doux', catalog_item_id: 'c1', pack_qty: 2, unit_price_ht: 19.8, line_total_ht: 19.8 }),
      line({ clean_name: 'Lait entier', catalog_item_id: 'c2', pack_qty: 6, pack_unit: 'l', unit_price_ht: 7.2, line_total_ht: 7.2 }),
      line({ clean_name: 'Transport', is_ingredient: false, unit_price_ht: 15, line_total_ht: 15 }),
    ] };
    const [b, lait, port] = buildProposals(inv, catalog, { id: 's1', name: 'Metro' });
    expect([b.action, Math.round(b.change)]).toEqual(['update', 10]);
    expect([lait.action, lait.otherSupplier?.id]).toEqual(['create', 'c2']);
    expect(port.action).toBe('ignore');
  });
  it('ligne douteuse proposée mais pas cochée', () => {
    const [p] = buildProposals({ lines: [line({ clean_name: 'Sucre', pack_qty: null, pack_unit: null, unit_price_ht: 30, line_total_ht: 30 })] }, catalog, { id: 's1', name: 'Metro' });
    expect([p.action, p.checked, p.warnings]).toEqual(['create', false, ['Conditionnement à préciser']]);
  });
});

import { CALENDAR, feteDuJour } from '../src/lib/namedays.js';
describe('fêtes du jour', () => {
  it('un jour par date, 29 février compris', () => {
    expect(CALENDAR.map((m) => m.length)).toEqual([31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]);
  });
  it('prénoms et fêtes, sans doublon avec les fériés', () => {
    expect(feteDuJour('2026-12-06')).toEqual({ names: ['Nicolas'], feasts: [] });
    expect(feteDuJour('2026-12-25')).toEqual({ names: ['Emmanuel'], feasts: ['Noël'] });
    expect(feteDuJour('2026-01-01')).toEqual({ names: [], feasts: ["Jour de l'An"] });
    expect(feteDuJour('2027-05-17').feasts).toEqual(['Lundi de Pentecôte']);
  });
});

import { exerciseFor, monthsBetween, periodIndicators } from '../src/lib/calendar.js';
describe('cumul sur l’exercice', () => {
  it('premier exercice depuis l’ouverture, puis année civile', () => {
    expect(exerciseFor('2026-12-07').start).toBe('2025-12-01');
    expect(exerciseFor('2027-03-02')).toMatchObject({ start: '2027-01-01', end: '2027-12-31' });
    expect(monthsBetween('2025-12-01', '2026-02-28').map((x) => `${x.y}-${x.m}`)).toEqual(['2025-12', '2026-1', '2026-2']);
  });
  it('mois passés en entier, mois en cours au prorata', () => {
    const months = monthsBetween('2026-11-01', '2026-12-31');
    const targetsByMonth = new Map([['2026-11-01', 100000], ['2026-12-01', 220000]]);
    const revenueByDate = new Map([['2026-11-10', 90000], ['2026-12-01', 10000]]);
    const r = periodIndicators({ months, revenueByDate, exMap: new Map(), targetsByMonth, today: '2026-12-01' });
    // décembre 2026 : 22 jours ouverts (mar.–sam., hors Noël), 1 écoulé → 10 000 prévus.
    expect(r).toMatchObject({ revenueCents: 100000, targetCents: 320000, forecastCents: 110000, gapCents: -10000 });
  });
});

import { checkEntry, daySummary, defaultSlot, parseTemp } from '../src/lib/temps.js';
describe('relevés de températures', () => {
  const f = { id: 'f1', min_c: 0, max_c: 4, active: true };
  it('lit les saisies françaises', () => {
    expect([parseTemp('3,5'), parseTemp(' -18 '), parseTemp('−2'), parseTemp('4°C'), parseTemp(''), parseTemp('abc')]).toEqual([3.5, -18, -2, 4, null, NaN]);
  });
  it('hors plage = action corrective obligatoire', () => {
    expect(checkEntry(f, '3', '')).toEqual({ value: 3, out: false });
    expect(checkEntry(f, '6,5', '').error).toBe('action');
    expect(checkEntry(f, '6,5', 'Porte refermée')).toEqual({ value: 6.5, out: true });
    expect(checkEntry(f, '', '')).toEqual({ skip: true });
  });
  it('créneau et avancement du jour', () => {
    expect([defaultSlot(8), defaultSlot(15)]).toEqual(['matin', 'soir']);
    const s = daySummary([f, { id: 'f2', active: true }, { id: 'f3', active: false }], [
      { fridge_id: 'f1', day: '2026-12-08', slot: 'matin', out_of_range: false },
      { fridge_id: 'f2', day: '2026-12-08', slot: 'matin', out_of_range: true },
    ], '2026-12-08');
    expect(s).toEqual({ matin: { done: 2, total: 2, out: 1 }, soir: { done: 0, total: 2, out: 0 } });
  });
});

import { addAction } from '../src/lib/temps.js';
describe('relevés : NA et actions rapides', () => {
  it('frigo éteint', () => { expect(checkEntry({ min_c: 0, max_c: 4 }, '', '', true)).toEqual({ off: true }); });
  it('actions ajoutées sans doublon', () => {
    expect(addAction('', 'Thermostat réglé')).toBe('Thermostat réglé');
    expect(addAction('Porte mal fermée : refermée.', 'Nouveau relevé dans 1 h')).toBe('Porte mal fermée : refermée. Nouveau relevé dans 1 h');
    expect(addAction('Thermostat réglé', 'thermostat réglé')).toBe('Thermostat réglé');
  });
});

import { keepUntil, matchDelivery, mergeReadLots } from '../src/lib/deliveries.js';
describe('livraisons : conservation et recherche', () => {
  it('même calcul que la base', () => {
    expect(keepUntil('2026-12-09', 'frais')).toBe('2027-06-09');
    expect(keepUntil('2026-12-09', null)).toBe('2031-12-09');
    expect(keepUntil('2026-12-09', null, [{ product: 'Crème', category: 'frais', date: '2026-12-20' }])).toBe('2027-06-20');
    expect(keepUntil('2026-12-09', null, [{ product: 'Crème', category: 'frais', date: '2026-12-20' }, { product: 'Sucre', category: 'longue', date: '2028-06-01' }])).toBe('2031-12-09');
    expect(keepUntil('2026-12-09', null, [{ product: 'Conserve', category: 'longue', date: '2033-01-01' }])).toBe('2033-07-01');
    expect(keepUntil('2025-12-16', 'frais')).toBe('2026-06-16');
    expect(keepUntil('2026-08-31', 'frais')).toBe('2027-02-28');
  });
  it('recherche par lot, produit ou fournisseur', () => {
    const d = { lots: [{ product: 'Crème liquide', lot: 'L2345B' }] };
    expect([matchDelivery(d, 'l2345', 'Metro'), matchDelivery(d, 'creme', 'Metro'), matchDelivery(d, 'métro', 'Metro'), matchDelivery(d, 'beurre', 'Metro')]).toEqual([true, true, true, false]);
  });
});

describe('mergeReadLots', () => {
  const bl = [{ product: 'Beurre doux', catalog_item_id: 'b1' }, { product: 'Crème liquide', catalog_item_id: null }];
  it('complète un produit du bon avec le lot et la date de son étiquette', () => {
    const r = mergeReadLots(bl, [{ product: 'Beurre doux', catalog_item_id: 'b1', lot: '24-4471', date: '2026-12-18', date_type: 'dlc' }]);
    expect(r.completed).toBe(1);
    expect(r.added).toBe(0);
    expect(r.lots[0]).toMatchObject({ product: 'Beurre doux', lot: '24-4471', date: '2026-12-18', date_type: 'dlc' });
  });
  it('rapproche par le nom sans accents ni majuscules', () => {
    const r = mergeReadLots(bl, [{ product: 'creme liquide', lot: 'L88', date: null, date_type: null }]);
    expect(r.lots[1].lot).toBe('L88');
    expect(r.lots).toHaveLength(2);
  });
  it('ajoute une ligne pour un second lot du même produit', () => {
    const once = mergeReadLots(bl, [{ product: 'Beurre doux', catalog_item_id: 'b1', lot: 'A1', date: '2026-12-18', date_type: 'dlc' }]).lots;
    const r = mergeReadLots(once, [{ product: 'Beurre doux', catalog_item_id: 'b1', lot: 'A2', date: '2026-12-20', date_type: 'dlc' }]);
    expect(r.added).toBe(1);
    expect(r.lots.filter((l) => l.product === 'Beurre doux').map((l) => l.lot)).toEqual(['A1', 'A2']);
  });
  it('ne double pas une étiquette relue et n’écrase rien', () => {
    const once = mergeReadLots(bl, [{ product: 'Beurre doux', catalog_item_id: 'b1', lot: 'A1', date: '2026-12-18', date_type: 'dlc' }]).lots;
    once[0].date = '2026-12-19'; // corrigée à la main
    const r = mergeReadLots(once, [{ product: 'Beurre doux', catalog_item_id: 'b1', lot: 'a 1', date: '2026-12-18', date_type: 'dlc' }]);
    expect(r.added + r.completed).toBe(0);
    expect(r.lots[0].date).toBe('2026-12-19');
  });
  it('ajoute un produit absent du bon et ignore une ligne sans rien de neuf', () => {
    const r = mergeReadLots(bl, [{ product: 'Lait entier', lot: 'X9', date: '2026-12-15', date_type: 'dlc' }, { product: 'Beurre doux', catalog_item_id: 'b1', lot: null, date: null }]);
    expect(r.added).toBe(1);
    expect(r.lots).toHaveLength(3);
  });
});

import { sameWeekdayLastYear, weekday as wday } from '../src/lib/calendar.js';
describe('sameWeekdayLastYear', () => {
  it('donne le même jour de la semaine, un an plus tôt', () => {
    expect(sameWeekdayLastYear('2026-12-10')).toBe('2025-12-11');
    expect(sameWeekdayLastYear('2026-12-16')).toBe('2025-12-17');
    for (const d of ['2026-03-01', '2028-02-29', '2027-01-01', '2026-12-31']) {
      const r = sameWeekdayLastYear(d);
      expect(wday(r)).toBe(wday(d));
      const gap = Math.abs((Date.parse(d) - Date.parse(r)) / 864e5 - 365);
      expect(gap).toBeLessThanOrEqual(2);
    }
  });
});
