// Calendrier métier : dates Europe/Paris, jours fériés français, jours ouverts et prévisionnel.

/** Date du jour à Paris, au format AAAA-MM-JJ. */
export function todayParis(now = new Date()) {
  const parts = new Intl.DateTimeFormat('fr-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  return parts; // fr-CA donne AAAA-MM-JJ
}

export function iso(y, m, d) {
  return `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

export function daysInMonth(y, m) {
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

/** 0 = dimanche … 6 = samedi */
export function weekday(isoDate) {
  const [y, m, d] = isoDate.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function addDays(y, m, d, n) {
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return iso(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
}

/**
 * Le même jour de la semaine il y a un an, au plus près de la date : 52 semaines (364 jours) plus tôt.
 * Ex. jeudi 10 décembre 2026 → jeudi 11 décembre 2025.
 */
export function sameWeekdayLastYear(isoDate) {
  const [y, m, d] = isoDate.split('-').map(Number);
  return addDays(y, m, d, -364);
}

/** Dimanche de Pâques (algorithme de Meeus/Jones/Butcher). */
export function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return { month, day };
}

/** Jours fériés nationaux français de l'année, en Map date → nom. */
export function frenchHolidays(y) {
  const e = easter(y);
  return new Map([
    [iso(y, 1, 1), 'Jour de l’an'],
    [addDays(y, e.month, e.day, 1), 'Lundi de Pâques'],
    [iso(y, 5, 1), 'Fête du Travail'],
    [iso(y, 5, 8), 'Victoire 1945'],
    [addDays(y, e.month, e.day, 39), 'Ascension'],
    [addDays(y, e.month, e.day, 50), 'Lundi de Pentecôte'],
    [iso(y, 7, 14), 'Fête nationale'],
    [iso(y, 8, 15), 'Assomption'],
    [iso(y, 11, 1), 'Toussaint'],
    [iso(y, 11, 11), 'Armistice'],
    [iso(y, 12, 25), 'Noël'],
  ]);
}

/**
 * Jours d'un mois avec leur statut. Ouverture théorique du mardi au samedi, hors fériés.
 * `exceptions` : Map date → booléen (ouverture forcée ou fermeture), prioritaire.
 */
export function monthDays(y, m, exceptions = new Map()) {
  const holidays = frenchHolidays(y);
  const out = [];
  for (let d = 1; d <= daysInMonth(y, m); d++) {
    const date = iso(y, m, d);
    const wd = weekday(date);
    const holiday = holidays.get(date) ?? null;
    const theoretical = wd >= 2 && wd <= 6 && !holiday;
    const hasException = exceptions.has(date) && exceptions.get(date) !== theoretical;
    const open = exceptions.has(date) ? exceptions.get(date) : theoretical;
    out.push({ date, day: d, weekday: wd, holiday, theoretical, open, exception: hasException });
  }
  return out;
}

/**
 * Indicateurs du mois.
 * targetCents peut être null. today au format AAAA-MM-JJ.
 * Le prorata est calculé sans arrondi ; l'arrondi se fait à l'affichage.
 */
export function monthIndicators({ y, m, days, revenueByDate, targetCents, today }) {
  const monthStart = iso(y, m, 1);
  const monthEnd = iso(y, m, daysInMonth(y, m));
  const openDays = days.filter((d) => d.open);
  const totalOpen = openDays.length;
  let elapsedOpen;
  if (today > monthEnd) elapsedOpen = totalOpen;
  else if (today < monthStart) elapsedOpen = 0;
  else elapsedOpen = openDays.filter((d) => d.date <= today).length;

  let revenueCents = 0;
  for (const d of days) {
    if (d.date <= today && revenueByDate.has(d.date)) revenueCents += revenueByDate.get(d.date);
  }

  const hasTarget = targetCents !== null && targetCents !== undefined;
  const forecastCents = hasTarget && totalOpen > 0 ? (targetCents * elapsedOpen) / totalOpen : null;
  const gapCents = forecastCents === null ? null : revenueCents - forecastCents;
  const pctOfForecast = forecastCents ? (revenueCents / forecastCents) * 100 : null;
  const pctOfTarget = hasTarget && targetCents > 0 ? (revenueCents / targetCents) * 100 : null;
  const perOpenDayCents = hasTarget && totalOpen > 0 ? targetCents / totalOpen : null;

  return { totalOpen, elapsedOpen, revenueCents, forecastCents, gapCents, pctOfForecast, pctOfTarget, perOpenDayCents, hasTarget };
}

/**
 * Exercice comptable affiché sur l'accueil. Le premier va de l'ouverture (décembre 2025) au 31 décembre 2026 ;
 * ensuite, année civile.
 */
export function exerciseFor(today) {
  const y = Number(today.slice(0, 4));
  if (today <= '2026-12-31') return { start: '2025-12-01', end: '2026-12-31', label: 'Exercice déc. 2025 – déc. 2026' };
  return { start: `${y}-01-01`, end: `${y}-12-31`, label: `Exercice ${y}` };
}

/** Mois (année, mois) couverts par une période « AAAA-MM-JJ ». */
export function monthsBetween(start, end) {
  const out = [];
  let [y, m] = start.split('-').map(Number);
  const [ey, em] = end.split('-').map(Number);
  while (y < ey || (y === ey && m <= em)) { out.push({ y, m }); m === 12 ? (y++, m = 1) : m++; }
  return out;
}

/**
 * Cumul sur plusieurs mois : CA à date, objectif total, prévisionnel à date (objectifs des mois passés
 * + part du mois en cours au prorata des jours ouverts), écart.
 */
export function periodIndicators({ months, revenueByDate, exMap, targetsByMonth, today }) {
  let revenueCents = 0, targetCents = 0, forecastCents = 0;
  const missingTargets = [];
  for (const { y, m } of months) {
    const key = iso(y, m, 1);
    const t = targetsByMonth.get(key);
    const days = monthDays(y, m, exMap);
    const ind = monthIndicators({ y, m, days, revenueByDate, targetCents: t ?? null, today });
    revenueCents += ind.revenueCents;
    if (t === null || t === undefined) { missingTargets.push(key); continue; }
    targetCents += t;
    forecastCents += ind.forecastCents ?? 0;
  }
  return {
    revenueCents, targetCents, forecastCents, missingTargets,
    gapCents: targetCents ? revenueCents - forecastCents : null,
    pctOfTarget: targetCents ? (revenueCents / targetCents) * 100 : null,
  };
}
