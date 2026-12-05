import { compta } from './api.js';
import { monthDays, monthIndicators, todayParis } from './calendar.js';

/** Charge un mois et calcule ses indicateurs. */
export async function loadMonth(y, m) {
  const { revenue, target, exceptions } = await compta.month(y, m);
  const exMap = new Map(exceptions.map((e) => [e.day, e.is_open]));
  const days = monthDays(y, m, exMap);
  const revenueByDate = new Map(revenue.map((r) => [r.day, r.amount_cents]));
  const targetCents = target?.target_cents ?? target?.imported_target_cents ?? null;
  const today = todayParis();
  const ind = monthIndicators({ y, m, days, revenueByDate, targetCents, today });
  return { y, m, days, revenueByDate, target, targetCents, today, ind, exMap };
}
