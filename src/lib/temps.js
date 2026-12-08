// Relevés de températures : saisie, contrôles et synthèses (sans accès réseau, testable).

export const SLOTS = [['matin', 'Matin'], ['soir', 'Soir']];

/** « 3,5 », « -18 », « −18 » → nombre ; vide → null ; illisible → NaN. */
export function parseTemp(s) {
  const t = String(s ?? '').trim().replace(/\s/g, '').replace(',', '.').replace(/[−–]/g, '-').replace(/°c?$/i, '');
  if (!t) return null;
  if (!/^-?\d{1,2}(\.\d)?$/.test(t)) return NaN;
  return Number(t);
}
export const isOut = (v, f) => v < Number(f.min_c) || v > Number(f.max_c);
export const fmtTemp = (v) => `${Number(v).toFixed(1).replace('.', ',')} °C`;
const short = (v) => String(Number(v)).replace('.', ',');
export const rangeLabel = (f) => `${short(f.min_c)} à ${short(f.max_c)} °C`;

/** Créneau proposé selon l'heure à Paris : matin jusqu'à 14 h. */
export const defaultSlot = (hour) => (hour < 14 ? 'matin' : 'soir');

/** Avancement d'une journée : relevés faits, attendus et hors plage, par créneau. */
export function daySummary(fridges, readings, day) {
  const active = fridges.filter((f) => f.active);
  const out = {};
  for (const [slot] of SLOTS) {
    const rs = readings.filter((r) => r.day === day && r.slot === slot && active.some((f) => f.id === r.fridge_id));
    out[slot] = { done: rs.length, total: active.length, out: rs.filter((r) => r.out_of_range).length };
  }
  return out;
}

/** Actions correctives les plus courantes, insérées en un geste. */
export const QUICK_ACTIONS = [
  'Porte mal fermée : refermée',
  'Porte ouverte longtemps (livraison, réassort)',
  'Dégivrage en cours',
  'Thermostat réglé',
  'Produits transférés dans un autre frigo',
  'Produits sensibles jetés',
  'Technicien appelé',
  'Nouveau relevé dans 1 h',
];
/** Ajoute une action rapide au texte existant, sans doublon. */
export function addAction(text, quick) {
  const t = String(text ?? '').trim();
  if (t.toLowerCase().includes(quick.toLowerCase())) return t;
  return t ? `${t.replace(/[.;,]$/, '')}. ${quick}` : quick;
}

/** Contrôle d'une saisie avant envoi : valeur lisible, action corrective si hors plage. Frigo éteint : NA. */
export function checkEntry(f, raw, action, off = false) {
  if (off) return { off: true };
  const v = parseTemp(raw);
  if (v === null) return { skip: true };
  if (Number.isNaN(v)) return { error: 'value' };
  if (isOut(v, f) && !String(action ?? '').trim()) return { error: 'action', value: v };
  return { value: v, out: isOut(v, f) };
}
