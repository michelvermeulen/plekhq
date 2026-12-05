// Multiplication des quantités : toujours depuis la base ×1.
import { normalizeName } from './text.js';

export function scaleQty(qty, m) {
  if (qty === null || qty === undefined) return null;
  return Math.round(Number(qty) * m * 1000) / 1000;
}

const UNIT_WORDS = {
  g: ['g', 'gr', 'gramme', 'grammes'], kg: ['kg'], ml: ['ml'], cl: ['cl'], l: ['l', 'litre', 'litres'],
};

/**
 * Recalcule les nombres d'une étape quand le lien avec un ingrédient est explicite :
 * « 80 g de sucre » ou « 2 œufs » (nombre, unité éventuelle, puis le nom de l'ingrédient tout proche).
 * Les durées, températures et mentions vagues ne sont jamais modifiées.
 */
export function scaleStep(text, ingredients, m) {
  if (m === 1 || !text) return text;
  const tokens = text.split(/(\s+)/);
  const words = (from, count) => {
    const out = [];
    for (let j = from; j < tokens.length && out.length < count; j++) {
      if (!/^\s+$/.test(tokens[j])) out.push(normalizeName(tokens[j]));
    }
    return out;
  };
  for (let i = 0; i < tokens.length; i++) {
    const t = tokens[i];
    if (!/^\d+(?:[.,]\d+)?$/.test(t)) continue;
    const value = Number(t.replace(',', '.'));
    const next = words(i + 1, 4);
    for (const ing of ingredients) {
      if (ing.qty === null || ing.qty === undefined || Number(ing.qty) !== value) continue;
      const stem = normalizeName(ing.name).split(' ')[0]?.slice(0, 4);
      if (!stem || stem.length < 3) continue;
      const unitWords = UNIT_WORDS[ing.unit];
      let linked;
      if (unitWords) linked = unitWords.includes(next[0]) && next.slice(1).some((w) => w.startsWith(stem));
      else if (ing.unit === 'piece' || !ing.unit) linked = next.slice(0, 3).some((w) => w.startsWith(stem));
      else linked = false;
      if (linked) { tokens[i] = formatNumber(value * m); break; }
    }
  }
  return tokens.join('');
}

export function formatNumber(n) {
  const r = Math.round(n * 100) / 100;
  return r.toLocaleString('fr-FR', { maximumFractionDigits: 2, useGrouping: false });
}
