// Tâches automatiques « Relevé des températures » : déduites des frigos et des relevés du jour, jamais enregistrées.
import { temps as tempsApi } from './api.js';
import { SLOTS } from './temps.js';
import { openDayChecker } from './task-done.js';

/**
 * Une tâche par créneau (matin, soir) les jours d'ouverture, s'il y a au moins un frigo actif.
 * Elle est terminée quand tous les frigos actifs ont leur relevé ; done_at = heure du dernier relevé.
 */
export function tempTasks(fridges, readings, day, isOpen = () => true) {
  const active = fridges.filter((f) => f.active);
  if (!active.length || !isOpen(day)) return [];
  return SLOTS.map(([slot, label]) => {
    const rs = readings.filter((r) => r.day === day && r.slot === slot && active.some((f) => f.id === r.fridge_id));
    const complete = rs.length >= active.length;
    const out = rs.filter((r) => r.out_of_range).length;
    return {
      id: `temps-${slot}`,
      auto: true,
      href: `#/releves/${slot}`,
      title: `Relevé des températures du ${label.toLowerCase()}`,
      notes: `${rs.length} frigo${rs.length > 1 ? 's' : ''} relevé${rs.length > 1 ? 's' : ''} sur ${active.length}${out ? ` · ${out} hors plage` : ''}`,
      out,
      moment: slot,
      due_date: day,
      done_at: complete ? rs.map((r) => r.recorded_at).sort().at(-1) : null,
      created_at: '',
      recurrence: null,
    };
  });
}

/** Charge ce qu'il faut pour tempTasks ; renvoie [] si les relevés sont injoignables. */
export async function loadTempTasks(day) {
  try {
    const [fridges, readings, isOpen] = await Promise.all([tempsApi.fridges(), tempsApi.between(day, day), openDayChecker(day).catch(() => () => true)]);
    return tempTasks(fridges, readings, day, isOpen);
  } catch {
    return [];
  }
}
