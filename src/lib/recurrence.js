// Répétition des tâches : calcul de la prochaine échéance.
import { daysInMonth, iso } from './calendar.js';

export const RECURRENCES = [
  ['', 'Ne se répète pas'],
  ['daily', 'Tous les jours'],
  ['open_days', 'Les jours d’ouverture'],
  ['weekly', 'Toutes les semaines'],
  ['monthly', 'Tous les mois'],
  ['yearly', 'Tous les ans'],
];
export const MOMENTS = [['', 'Dans la journée'], ['matin', 'Matin'], ['midi', 'Midi'], ['soir', 'Soir']];
const MOMENT_ORDER = { matin: 0, midi: 1, soir: 2 };
export const momentRank = (m) => MOMENT_ORDER[m] ?? 3;

function parse(d) { const [y, m, day] = d.split('-').map(Number); return { y, m, day }; }
function addDays(d, n) {
  const { y, m, day } = parse(d);
  const t = new Date(Date.UTC(y, m - 1, day + n));
  return iso(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}
/** Ajoute n mois en gardant le jour d'origine (anchorDay), ramené au dernier jour du mois si besoin. */
function addMonths(d, n, anchorDay) {
  const { y, m } = parse(d);
  const total = (m - 1) + n;
  const ny = y + Math.floor(total / 12), nm = (total % 12) + 1;
  return iso(ny, nm, Math.min(anchorDay, daysInMonth(ny, nm)));
}

function step(rule, interval, d, anchorDay) {
  switch (rule) {
    case 'daily': return addDays(d, interval);
    case 'open_days': return addDays(d, 1);
    case 'weekly': return addDays(d, 7 * interval);
    case 'monthly': return addMonths(d, interval, anchorDay);
    case 'yearly': return addMonths(d, 12 * interval, anchorDay);
    default: return null;
  }
}

/**
 * Prochaine échéance après `due` : la première date de la règle qui tombe après `due` ET au plus tôt aujourd'hui
 * (les occurrences manquées ne s'empilent pas). `isOpen(date)` sert pour les jours d'ouverture.
 */
export function nextDue({ rule, interval = 1, due, today, isOpen = () => true }) {
  if (!rule || !due) return null;
  const anchorDay = parse(due).day;
  let d = due;
  for (let guard = 0; guard < 5000; guard++) {
    d = step(rule, Math.max(1, interval), d, anchorDay);
    if (d === null) return null;
    if (d < today) continue;
    if (rule === 'open_days' && !isOpen(d)) continue;
    return d;
  }
  return null;
}

export function recurrenceLabel(task) {
  if (!task.recurrence) return '';
  const n = task.recurrence_interval ?? 1;
  const base = {
    daily: n > 1 ? `Tous les ${n} jours` : 'Tous les jours',
    open_days: 'Jours d’ouverture',
    weekly: n > 1 ? `Toutes les ${n} semaines` : 'Chaque semaine',
    monthly: n > 1 ? `Tous les ${n} mois` : 'Chaque mois',
    yearly: n > 1 ? `Tous les ${n} ans` : 'Chaque année',
  }[task.recurrence];
  return base;
}
