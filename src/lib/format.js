// Formats français : euros, pourcentages, dates.

const eur0 = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
const eur2 = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 });

export function euros(cents, decimals = 2) {
  if (cents === null || cents === undefined || Number.isNaN(cents)) return '—';
  return (decimals ? eur2 : eur0).format(cents / 100);
}

export function signedEuros(cents, decimals = 0) {
  if (cents === null || cents === undefined) return '—';
  const abs = euros(Math.abs(cents), decimals);
  return (Math.round(cents / (decimals ? 1 : 100)) < 0 ? '−' : '+') + abs;
}

export function pct(v, digits = 1) {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return v.toLocaleString('fr-FR', { minimumFractionDigits: digits, maximumFractionDigits: digits }) + ' %';
}

/** « 612,40 » → 61240 centimes ; null si illisible. */
export function parseEuros(input) {
  const s = String(input ?? '').replace(/[\s  €]/g, '').replace(',', '.');
  if (!/^\d+(\.\d{0,2})?$/.test(s)) return null;
  return Math.round(Number(s) * 100);
}

/** Prix d'achat : jusqu'à 4 décimales (« 0,285 » → 28,5 centimes). null si illisible. */
export function parsePrice(input) {
  const s = String(input ?? '').replace(/[\s\u00a0\u202f€]/g, '').replace(',', '.');
  if (!/^\d+(\.\d{0,4})?$/.test(s)) return null;
  return Math.round(Number(s) * 1000000) / 10000;
}

export function priceToInput(cents) {
  if (cents === null || cents === undefined) return '';
  return (Number(cents) / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 4, useGrouping: false });
}

const eur3 = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 3 });
/** Prix d'achat affiché avec jusqu'à 3 décimales (0,285 €). */
export function priceEuros(cents) {
  if (cents === null || cents === undefined || Number.isNaN(Number(cents))) return '—';
  return eur3.format(Number(cents) / 100);
}

export function parseNumber(input) {
  const s = String(input ?? '').replace(/[\s  ]/g, '').replace(',', '.');
  if (s === '') return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : NaN;
}

export function centsToInput(cents) {
  if (cents === null || cents === undefined) return '';
  return (cents / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2, useGrouping: false });
}

const MONTHS = ['janvier', 'février', 'mars', 'avril', 'mai', 'juin', 'juillet', 'août', 'septembre', 'octobre', 'novembre', 'décembre'];
const DAYS_SHORT = ['Dim.', 'Lun.', 'Mar.', 'Mer.', 'Jeu.', 'Ven.', 'Sam.'];
const DAYS_LONG = ['Dimanche', 'Lundi', 'Mardi', 'Mercredi', 'Jeudi', 'Vendredi', 'Samedi'];

export function monthName(m) { return MONTHS[m - 1]; }
export function monthLabel(y, m) { const n = MONTHS[m - 1]; return n[0].toUpperCase() + n.slice(1) + ' ' + y; }

export function shortDate(isoDate) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${DAYS_SHORT[wd]} ${d === 1 ? '1er' : d} ${MONTHS[m - 1].slice(0, 4).replace(/\.$/, '')}${MONTHS[m - 1].length > 4 ? '.' : ''}`;
}

export function longToday(isoDate) {
  const [y, m, d] = isoDate.split('-').map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return `${DAYS_LONG[wd]} ${d === 1 ? '1er' : d} ${MONTHS[m - 1]}`;
}

export function dateTimeFr(ts) {
  if (!ts) return '';
  return new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(ts));
}

export function dayMonthFr(ts) {
  if (!ts) return '';
  return new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(ts));
}
