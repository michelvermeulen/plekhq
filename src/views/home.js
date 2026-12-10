import { board as boardApi, compta as comptaApi, message, temps as tempsApi, tasks as tasksApi, recipes as recipesApi, catalog as catalogApi, shopping as shoppingApi } from '../lib/api.js';
import { exerciseFor, frenchHolidays, monthsBetween, periodIndicators, sameWeekdayLastYear, todayParis, weekday } from '../lib/calendar.js';
import { drafts } from '../lib/drafts.js';
import { esc, toast } from '../lib/dom.js';
import { feteDuJour } from '../lib/namedays.js';
import { momentRank } from '../lib/recurrence.js';
import { daySummary } from '../lib/temps.js';
import { confirmSheet } from '../lib/sheet.js';
import { euros, longToday, monthName, pct, signedEuros } from '../lib/format.js';
import { icon } from '../lib/icons.js';
import { wordmark } from '../lib/brand.js';
import { loadMonth } from '../lib/month.js';

export async function renderHome(root) {
  const today = todayParis();
  const [y, m] = today.split('-').map(Number);
  const fete = feteDuJour(today);
  root.innerHTML = `
    <main class="screen">
      <header class="brand-head">
        <div class="row-between">
          <h1 style="margin:0">${wordmark(40)}</h1>
          <a href="#/reglages" class="icon-btn on-dark" aria-label="Réglages">${icon('settings', 22)}</a>
        </div>
        <span style="font-size:15px;color:#F6ECE4">${esc(longToday(today))}</span>
      </header>
      ${feteHtml(fete)}
      <div class="stack" id="tiles"><p class="muted">Chargement…</p></div>
      <section class="board" id="board" aria-labelledby="board-title"></section>
    </main>`;
  loadBoard(root.querySelector('#board'), fete);

  const lastYearDay = sameWeekdayLastYear(today);
  const [month, taskList, recipeList, items, cart, year, fridges, todayReadings, ago] = await Promise.all([
    loadMonth(y, m), tasksApi.list(), recipesApi.list(), catalogApi.list(), shoppingApi.open(), loadExercise(today), tempsApi.fridges(), tempsApi.between(today, today),
    comptaApi.days([lastYearDay, today]).catch(() => null),
  ]);
  const toBuy = cart.filter((i) => !i.checked_at).length;
  const open = taskList.filter((t) => !t.done_at);
  const late = open.filter((t) => t.due_date && t.due_date < today);
  // Accueil : seulement les tâches prévues aujourd'hui, dans l'ordre de la journée.
  const todayTasks = open.filter((t) => t.due_date === today)
    .sort((a, b) => momentRank(a.moment) - momentRank(b.moment) || a.created_at.localeCompare(b.created_at));
  const MOMENT = { matin: 'Matin', midi: 'Midi', soir: 'Soir' };
  const missingPrices = items.filter((i) => i.price_ht_cents === null).length;
  const draftCount = drafts.all().length;
  const { ind } = month;
  const progress = ind.hasTarget && month.targetCents > 0 ? Math.min(100, (ind.revenueCents / month.targetCents) * 100) : 0;
  const marker = ind.forecastCents !== null && month.targetCents > 0 ? Math.min(100, (ind.forecastCents / month.targetCents) * 100) : null;

  root.querySelector('#tiles').innerHTML = `
    <a href="#/compta" class="tile m-compta">
      <div class="row">
        <span class="tile-icon">${icon('compta')}</span>
        <span class="grow label" style="color:inherit">CA HT saisi · ${esc(monthName(m))}</span>
        <span class="label" style="color:inherit">${ind.elapsedOpen} / ${ind.totalOpen} jours</span>
      </div>
      <div class="row-between" style="align-items:baseline">
        <span class="number" style="color:var(--ink)">${esc(euros(ind.revenueCents, 0))}</span>
        ${ind.gapCents === null ? '<span class="pill pill-warn">Objectif à définir</span>'
          : `<span class="pill ${ind.gapCents < 0 ? 'pill-alert' : 'pill-ok'}">${esc(signedEuros(ind.gapCents))} vs prévu</span>`}
      </div>
      <div class="bar" aria-hidden="true"><i style="width:${progress}%"></i>${marker === null ? '' : `<b style="left:${marker}%"></b>`}</div>
      <span class="caption" style="color:inherit">${ind.hasTarget ? `${esc(pct(ind.pctOfTarget))} de l’objectif de ${esc(euros(month.targetCents, 0))} · trait = prévisionnel à date` : 'Aucun objectif pour ce mois'}</span>
    </a>

    ${yearTile(year)}

    ${agoTile(ago, lastYearDay, today)}

    <a href="#/taches" class="tile m-tasks">
      <div class="row">
        <span class="tile-icon">${icon('tasks')}</span>
        <span class="grow label" style="color:inherit">${todayTasks.length ? `${todayTasks.length} tâche${todayTasks.length > 1 ? 's' : ''} aujourd’hui` : 'Tâches du jour'}</span>
        ${late.length ? `<span class="pill pill-alert">${late.length} en retard</span>` : ''}
      </div>
      ${todayTasks.length ? `<div class="list" style="padding:4px 12px;border-radius:var(--r-md)">${todayTasks.slice(0, 6).map((t) => `
        <span class="row" style="min-height:40px;gap:8px;font-size:15px"><span style="width:8px;height:8px;border-radius:4px;flex:none;background:var(--sun-ink)"></span><span class="grow">${esc(t.title)}</span>${t.moment ? `<span class="caption" style="margin:0">${MOMENT[t.moment]}</span>` : ''}</span>`).join('')}
        ${todayTasks.length > 6 ? `<span class="caption" style="display:block;margin:0;padding:8px 0">+ ${todayTasks.length - 6} autre${todayTasks.length - 6 > 1 ? 's' : ''}</span>` : ''}</div>`
        : '<span style="font-size:15px">Rien de prévu aujourd’hui.</span>'}
    </a>

    ${tempsTile(daySummary(fridges, todayReadings, today))}

    <a href="#/courses" class="tile m-tasks" style="flex-direction:row;align-items:center;gap:12px">
      <span class="tile-icon">${icon('cart')}</span>
      <span class="grow label" style="color:inherit">${toBuy ? `${toBuy} article${toBuy > 1 ? 's' : ''} à acheter` : 'Liste de courses vide'}</span>
      ${icon('next', 20)}
    </a>

    <div class="grid-2" style="gap:12px">
      <a href="#/recettes" class="tile m-recipes">
        <span class="tile-icon">${icon('recipes')}</span>
        <span class="stack-8" style="gap:4px"><span class="number" style="color:var(--ink)">${recipeList.length}</span>
        <span class="label" style="color:inherit">Recettes${draftCount ? ` · ${draftCount} brouillon${draftCount > 1 ? 's' : ''}` : ''}</span></span>
      </a>
      <a href="#/prix" class="tile m-prices">
        <span class="tile-icon">${icon('prices')}</span>
        <span class="stack-8" style="gap:4px"><span class="number" style="color:var(--ink)">${items.length}</span>
        <span class="label" style="color:inherit">Prix${missingPrices ? ` · ${missingPrices} à renseigner` : ''}</span></span>
      </a>
    </div>`;
}

// ——— Fête du jour ———
function feteHtml({ names, feasts }) {
  if (!names.length && !feasts.length) return '';
  return `<div class="fete">
    <span class="fete-icon" aria-hidden="true">${icon('calendar', 20)}</span>
    <span class="stack-8 grow" style="gap:2px">
      ${names.length ? `<span class="strong">Bonne fête aux ${esc(names.join(' et aux '))}</span>` : ''}
      ${feasts.length ? `<span class="${names.length ? 'caption' : 'strong'}" style="margin:0">${esc(feasts.join(' · '))}</span>` : ''}
    </span>
  </div>`;
}

// ——— Panneau de comptoir : trois idées par jour ———
const KIND_LABELS = { mood: 'Bonne humeur', fun: 'Pour sourire', phrase: 'Phrase du jour', savais: 'Le saviez-vous ?' };

async function loadBoard(el, fete, regenerate = false) {
  const headHtml = (busy) => `
    <div class="row-between" style="gap:8px">
      <h2 id="board-title" class="board-title">Panneau du jour</h2>
      <button type="button" class="board-btn" data-board-new ${busy ? 'disabled' : ''}>${icon('ai', 16)}Autres</button>
    </div>`;
  el.innerHTML = `${headHtml(true)}<p class="board-note" style="margin:0">${regenerate ? 'Nouvelles idées en cours…' : 'Préparation des idées du jour…'}</p>`;
  let data;
  try {
    data = await boardApi.today({ names: fete.names, feasts: fete.feasts }, regenerate);
  } catch (err) {
    el.innerHTML = `${headHtml(false)}<p class="board-note" style="margin:0">${esc(message(err))}</p>`;
    bind(el, fete);
    return;
  }
  el.innerHTML = `${headHtml(false)}
    <ul class="board-list">${data.ideas.map((i, n) => `
      <li>
        <span class="board-kind">${esc(KIND_LABELS[i.kind] ?? '')}</span>
        <span class="board-text">${esc(i.text)}</span>
        <button type="button" class="board-copy" data-board-copy="${n}" aria-label="Copier : ${esc(KIND_LABELS[i.kind] ?? '')}">${icon('copy', 16)}</button>
      </li>`).join('')}
    </ul>
    <p class="board-note" style="margin:0">Trois phrases chaque matin, les mêmes pour toute l’équipe. « Autres » en propose de nouvelles.</p>`;
  bind(el, fete, data.ideas);
}

function bind(el, fete, ideas = []) {
  el.querySelector('[data-board-new]')?.addEventListener('click', async () => {
    if (!(await confirmSheet({ title: 'Remplacer les idées du jour ?', message: 'Une nouvelle série remplace celle-ci pour toute l’équipe.', confirmLabel: 'Nouvelles idées' }))) return;
    loadBoard(el, fete, true);
  });
  el.querySelectorAll('[data-board-copy]').forEach((b) => b.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(ideas[Number(b.dataset.boardCopy)].text); toast('Copié'); } catch { toast('Copie impossible sur cet appareil'); }
  }));
}

// ——— Cumul sur l'exercice ———
async function loadExercise(today) {
  const ex = exerciseFor(today);
  const { revenue, targets, exceptions } = await comptaApi.period(ex.start, ex.end);
  const ind = periodIndicators({
    months: monthsBetween(ex.start, ex.end),
    revenueByDate: new Map(revenue.map((r) => [r.day, r.amount_cents])),
    exMap: new Map(exceptions.map((e) => [e.day, e.is_open])),
    targetsByMonth: new Map(targets.map((t) => [t.month, t.target_cents ?? t.imported_target_cents])),
    today,
  });
  return { ...ex, ind };
}

function yearTile({ label, ind }) {
  const has = ind.targetCents > 0;
  const progress = has ? Math.min(100, (ind.revenueCents / ind.targetCents) * 100) : 0;
  const marker = has ? Math.min(100, (ind.forecastCents / ind.targetCents) * 100) : null;
  return `
    <a href="#/compta" class="tile m-compta">
      <div class="row">
        <span class="tile-icon">${icon('compta')}</span>
        <span class="grow label" style="color:inherit">CA HT cumulé · ${esc(label)}</span>
      </div>
      <div class="row-between" style="align-items:baseline">
        <span class="number" style="color:var(--ink)">${esc(euros(ind.revenueCents, 0))}</span>
        ${has ? `<span class="pill ${ind.gapCents < 0 ? 'pill-alert' : 'pill-ok'}">${esc(signedEuros(ind.gapCents))} vs prévu</span>` : '<span class="pill pill-warn">Objectifs à définir</span>'}
      </div>
      <div class="bar" aria-hidden="true"><i style="width:${progress}%"></i>${marker === null ? '' : `<b style="left:${marker}%"></b>`}</div>
      <span class="caption" style="color:inherit">${has ? `${esc(pct(ind.pctOfTarget))} de l’objectif annuel de ${esc(euros(ind.targetCents, 0))} · trait = prévisionnel à date` : 'Aucun objectif mensuel saisi pour cet exercice'}${ind.missingTargets.length && has ? ` · ${ind.missingTargets.length} mois sans objectif` : ''}</span>
    </a>`;
}

// ——— Il y a un an : même jour de la semaine, 52 semaines plus tôt ———
const dayFr = (d) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(`${d}T12:00:00Z`));

function agoTile(ago, day, today) {
  if (!ago) return '';
  const byDay = new Map(ago.revenue.map((r) => [r.day, r.amount_cents]));
  const then = byDay.get(day);
  const now = byDay.get(today);
  let figure;
  let caption;
  if (!ago.firstDay || day < ago.firstDay) {
    figure = '<span style="font-size:17px;font-weight:700">Le café n’était pas encore ouvert</span>';
    caption = ago.firstDay ? `Premier jour saisi le ${esc(dayFr(ago.firstDay))} : la comparaison commence le ${esc(dayFr(addWeeks(ago.firstDay, 52)))}.` : 'Aucun CA saisi pour l’instant.';
  } else if (then === undefined) {
    const holiday = frenchHolidays(Number(day.slice(0, 4))).get(day);
    const wd = weekday(day);
    figure = `<span style="font-size:17px;font-weight:700">${holiday ? `Fermé : ${esc(holiday)}` : wd === 0 || wd === 1 ? 'Fermé ce jour-là' : 'Aucun CA saisi ce jour-là'}</span>`;
    caption = now === undefined ? '' : `Aujourd’hui : ${esc(euros(now, 0))}`;
  } else {
    figure = `<span class="number" style="color:var(--ink)">${esc(euros(then, 0))}</span>`;
    if (now === undefined) caption = 'Le CA d’aujourd’hui n’est pas encore saisi.';
    else {
      const diff = now - then;
      caption = `Aujourd’hui : ${esc(euros(now, 0))}${then > 0 ? ` · ${esc(signedEuros(diff))} (${diff >= 0 ? '+' : '−'}${esc(pct(Math.abs(diff) / then * 100, 0))})` : ''}`;
    }
  }
  return `
    <a href="#/compta" class="tile m-compta">
      <div class="row">
        <span class="tile-icon">${icon('calendar')}</span>
        <span class="grow stack-8" style="gap:2px">
          <span class="label" style="color:inherit">Il y a un an</span>
          <span class="caption" style="margin:0;color:inherit">${esc(dayFr(day))}</span>
        </span>
      </div>
      <div class="row-between" style="align-items:baseline;gap:8px">${figure}</div>
      ${caption ? `<span class="caption" style="color:inherit;margin:0">${caption}</span>` : ''}
    </a>`;
}

const addWeeks = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 7 * 864e5).toISOString().slice(0, 10);

// ——— Relevés de températures du jour ———
function tempsTile(sum) {
  if (!sum.matin.total) return '';
  const hour = Number(new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: 'numeric', hour12: false }).format(new Date()));
  const out = sum.matin.out + sum.soir.out;
  const late = hour >= 11 && sum.matin.done < sum.matin.total ? 'Relevé du matin à faire' : hour >= 17 && sum.soir.done < sum.soir.total ? 'Relevé du soir à faire' : '';
  const part = (l, x) => `${l} ${x.done}/${x.total}`;
  return `
    <a href="#/releves" class="tile m-temps" style="flex-direction:row;align-items:center;gap:12px">
      <span class="tile-icon">${icon('thermo')}</span>
      <span class="grow stack-8" style="gap:2px">
        <span class="label" style="color:inherit">Relevés de température</span>
        <span style="font-size:15px;font-weight:600;color:var(--ink)">${part('Matin', sum.matin)} · ${part('Soir', sum.soir)}</span>
      </span>
      ${out ? `<span class="pill pill-alert">${out} hors plage</span>` : late ? `<span class="pill pill-warn">${late}</span>` : ''}
    </a>`;
}
