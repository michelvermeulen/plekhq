// Terminer ou rouvrir une tâche, partagé par l'écran Tâches et l'accueil.
import { compta as comptaApi, tasks as api } from './api.js';
import { monthDays, todayParis } from './calendar.js';
import { nextDue } from './recurrence.js';

/** Jours ouverts (calendrier mardi–samedi, fériés et exceptions) pour les ~4 mois à venir. */
export async function openDayChecker(from) {
  const [y, m] = from.split('-').map(Number);
  const end = new Date(Date.UTC(y, m + 3, 0)).toISOString().slice(0, 10);
  const ex = new Map((await comptaApi.exceptionsBetween(from, end)).map((e) => [e.day, e.is_open]));
  const open = new Map();
  for (let i = 0; i < 4; i++) {
    const d = new Date(Date.UTC(y, m - 1 + i, 1));
    for (const day of monthDays(d.getUTCFullYear(), d.getUTCMonth() + 1, ex)) open.set(day.date, day.open);
  }
  return (date) => open.get(date) ?? true;
}

/**
 * Enregistre t.done_at (déjà mis à jour par l'appelant). Pour une tâche récurrente terminée, crée l'occurrence suivante.
 * Renvoie la date de la prochaine occurrence, ou null.
 */
export async function saveDone(t) {
  await api.update(t.id, { done_at: t.done_at });
  if (!t.done_at || !t.recurrence) return null;
  const today = todayParis();
  const isOpen = t.recurrence === 'open_days' ? await openDayChecker(today) : undefined;
  const due = nextDue({ rule: t.recurrence, interval: t.recurrence_interval, due: t.due_date ?? today, today, isOpen });
  if (!due) return null;
  await api.createNext(t, due);
  return due;
}
