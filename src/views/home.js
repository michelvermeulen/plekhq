import { board as boardApi, compta as comptaApi, deliveries as deliveriesApi, message, temps as tempsApi, tasks as tasksApi, recipes as recipesApi, catalog as catalogApi, shopping as shoppingApi } from '../lib/api.js';
import { openDayChecker, saveDone } from '../lib/task-done.js';
import { tempTasks } from '../lib/temp-tasks.js';
import { exerciseFor, frenchHolidays, monthsBetween, periodIndicators, sameWeekdayLastYear, todayParis, weekday } from '../lib/calendar.js';
import { drafts } from '../lib/drafts.js';
import { esc, toast } from '../lib/dom.js';
import { feteDuJour } from '../lib/namedays.js';
import { momentRank } from '../lib/recurrence.js';
import { daySummary } from '../lib/temps.js';
import { confirmSheet } from '../lib/sheet.js';
import { euros, longToday, monthName, pct, shortDate, signedEuros } from '../lib/format.js';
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
          <h1 style="margin:0">${wordmark(36)}</h1>
          <span class="row" style="gap:8px">
            <button type="button" class="icon-btn on-dark" data-refresh aria-label="Actualiser">${icon('refresh', 22)}</button>
            <a href="#/reglages" class="icon-btn on-dark" aria-label="Réglages">${icon('settings', 22)}</a>
          </span>
        </div>
        <div class="stack-8" style="gap:6px">
          <span style="font-size:15px;color:#F6ECE4">${esc(cap(longToday(today)))}</span>
          <p class="display" id="home-title" style="margin:0">&nbsp;</p>
        </div>
        <a href="#/compta" class="brand-card" id="home-ca"><span class="muted">Chargement…</span></a>
      </header>
      <div class="stack" id="tiles" style="gap:16px"></div>
      <section class="board" id="board" aria-labelledby="board-title"></section>
      <div class="stack" id="tiles-after" style="gap:16px"></div>
    </main>`;
  loadBoard(root.querySelector('#board'), fete);
  // Actualiser : recharge la page, ce qui récupère aussi une nouvelle version de l'app si elle est prête.
  root.querySelector('[data-refresh]').addEventListener('click', (e) => {
    e.currentTarget.classList.add('spinning');
    e.currentTarget.disabled = true;
    location.reload();
  });

  const lastYearDay = sameWeekdayLastYear(today);
  const [month, taskList, recipeList, items, cart, year, fridges, todayReadings, ago, lastDelivery, isOpen] = await Promise.all([
    loadMonth(y, m), tasksApi.list(), recipesApi.list(), catalogApi.list(), shoppingApi.open(), loadExercise(today), tempsApi.fridges(), tempsApi.between(today, today),
    comptaApi.days([lastYearDay, today]).catch(() => null), deliveriesApi.latest().catch(() => null), openDayChecker(today).catch(() => () => true),
  ]);
  const toBuy = cart.filter((i) => !i.checked_at).length;
  const missingPrices = items.filter((i) => i.price_ht_cents === null).length;
  const draftCount = drafts.all().length;

  // ——— En-tête : phrase du jour et CA du mois ———
  const { ind } = month;
  const progress = ind.hasTarget && month.targetCents > 0 ? Math.min(100, (ind.revenueCents / month.targetCents) * 100) : 0;
  const marker = ind.forecastCents !== null && month.targetCents > 0 ? Math.min(100, (ind.forecastCents / month.targetCents) * 100) : null;
  root.querySelector('#home-ca').innerHTML = `
    <span class="row-between" style="align-items:baseline">
      <span class="label">CA HT de ${esc(monthName(m))}</span>
      <span class="caption" style="margin:0">${ind.elapsedOpen} / ${ind.totalOpen} jours ouverts</span>
    </span>
    <span class="row-between" style="align-items:baseline;gap:8px">
      <span class="number" style="font-size:34px;line-height:1">${esc(euros(ind.revenueCents, 0))}</span>
      ${ind.gapCents === null ? '<span class="pill pill-warn">Objectif à définir</span>'
        : `<span class="pill ${ind.gapCents < 0 ? 'pill-alert' : 'pill-blush'}">${ind.hasTarget ? `${esc(pct(ind.pctOfTarget, 0))} de l’objectif` : esc(signedEuros(ind.gapCents))}</span>`}
    </span>
    <span class="bar" aria-hidden="true"><i style="width:${progress}%"></i>${marker === null ? '' : `<b style="left:${marker}%"></b>`}</span>`;

  let tasks = taskList;
  const autoTasks = tempTasks(fridges, todayReadings, today, isOpen);
  const drawTasks = () => {
    const all = [...autoTasks, ...tasks];
    const open = all.filter((t) => !t.done_at);
    const late = open.filter((t) => t.due_date && t.due_date < today);
    // Tâches du jour (faites ou non), dans l'ordre de la journée ; les retards en tête.
    const dayTasks = all.filter((t) => t.due_date === today)
      .sort((a, b) => (a.done_at ? 1 : 0) - (b.done_at ? 1 : 0) || momentRank(a.moment) - momentRank(b.moment) || (b.auto ? 1 : 0) - (a.auto ? 1 : 0) || a.created_at.localeCompare(b.created_at));
    const shown = [...late.slice(0, 3), ...dayTasks].slice(0, 8);
    const left = open.filter((t) => t.due_date && t.due_date <= today).length;
    root.querySelector('#home-title').innerHTML = left
      ? `Plus que <span class="hl">${left} tâche${left > 1 ? 's' : ''}</span> ${hourParis() < 17 ? 'avant ce soir' : 'pour finir la journée'}`
      : dayTasks.length ? 'Tout est fait, <span class="hl">bravo</span>' : 'Rien de prévu, <span class="hl">bonne journée</span>';
    const MOMENT = { matin: 'matin', midi: 'midi', soir: 'soir' };
    root.querySelector('#today-tasks').innerHTML = `
      <div class="row-between">
        <h2 class="heading">Aujourd’hui</h2>
        <a href="#/taches" class="strong" style="font-size:14px">Toutes les tâches</a>
      </div>
      ${shown.length ? `<div class="task-lines">${shown.map((t) => {
        const isLate = !t.done_at && t.due_date < today;
        if (t.auto) return `<a class="task-line" href="${t.href}" style="color:inherit;text-decoration:none">
          <span class="auto-check ${t.done_at ? 'is-done' : ''}" aria-hidden="true">${t.done_at ? icon('tick', 14, 3) : icon('thermo', 14)}</span>
          <span class="grow" ${t.done_at ? 'style="text-decoration:line-through;color:var(--ink-3)"' : ''}>${esc(t.title)}</span>
          ${t.out ? '<span class="pill pill-alert">hors plage</span>' : `<span class="caption" style="margin:0">${MOMENT[t.moment]}</span>`}
        </a>`;
        return `<label class="task-line">
          <input type="checkbox" data-home-task="${t.id}" ${t.done_at ? 'checked' : ''}>
          <span class="grow" ${t.done_at ? 'style="text-decoration:line-through;color:var(--ink-3)"' : ''}>${esc(t.title)}</span>
          ${isLate ? '<span class="pill pill-alert">en retard</span>' : t.moment ? `<span class="caption" style="margin:0">${MOMENT[t.moment]}</span>` : ''}
        </label>`;
      }).join('')}</div>` : '<p class="muted" style="margin:0">Rien de prévu aujourd’hui.</p>'}`;
  };

  root.querySelector('#tiles').innerHTML = `
    <section class="card" id="today-tasks" style="padding:18px"></section>
    <div class="grid-2" style="gap:12px">
      ${tempsTile(daySummary(fridges, todayReadings, today))}
      ${deliveryTile(lastDelivery, today)}
    </div>
    <div class="grid-2" style="gap:12px">
      <a href="#/courses" class="tile tile-sq">
        <span class="tile-ico">${icon('cart', 26)}</span>
        <span class="heading" style="font-size:17px">Courses</span>
        <span class="tile-text">${toBuy ? `${toBuy} article${toBuy > 1 ? 's' : ''} à acheter` : 'Liste vide'}</span>
      </a>
      <a href="#/recettes" class="tile tile-sq">
        <span class="tile-ico">${icon('recipes', 26)}</span>
        <span class="heading" style="font-size:17px">Recettes</span>
        <span class="tile-text">${recipeList.length} fiche${recipeList.length > 1 ? 's' : ''}${draftCount ? ` · ${draftCount} brouillon${draftCount > 1 ? 's' : ''}` : ''}</span>
      </a>
    </div>
    <a href="#/prix" class="tile" style="flex-direction:row;align-items:center;gap:12px">
      <span class="tile-ico">${icon('prices', 26)}</span>
      <span class="grow stack-8" style="gap:2px"><span class="heading" style="font-size:17px">Prix matières</span>
      <span class="tile-text">${items.length} ingrédient${items.length > 1 ? 's' : ''}${missingPrices ? ` · ${missingPrices} prix à renseigner` : ''}</span></span>
      ${icon('next', 20)}
    </a>`;
  root.querySelector('#tiles-after').innerHTML = `${agoTile(ago, lastYearDay, today)}${yearTile(year)}`;
  drawTasks();

  root.querySelector('#today-tasks').addEventListener('change', async (e) => {
    const box = e.target.closest('[data-home-task]');
    if (!box) return;
    const t = tasks.find((x) => x.id === box.dataset.homeTask);
    const previous = t.done_at;
    t.done_at = box.checked ? new Date().toISOString() : null;
    drawTasks();
    try {
      const due = await saveDone(t);
      if (due) { tasks = await tasksApi.list(); drawTasks(); toast(`Prochaine fois : ${shortDate(due)}`); }
    } catch (err) { t.done_at = previous; drawTasks(); toast(message(err)); }
  });
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const hourParis = () => Number(new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: 'numeric', hour12: false }).format(new Date()));

// ——— Dernière livraison ———
function deliveryTile(d, today) {
  const when = d ? (d.received_on === today ? 'reçue aujourd’hui' : `reçue le ${shortDate(d.received_on)}`) : '';
  const lots = d?.lots?.[0]?.count ?? 0;
  return `
    <a href="#/livraisons" class="tile tile-sq">
      <span class="tile-ico">${icon('box', 26)}</span>
      <span class="heading" style="font-size:17px">Livraisons</span>
      <span class="tile-text">${d ? `${esc(d.supplier?.name ?? 'Livraison')} ${esc(when)}${lots ? `, ${lots} produit${lots > 1 ? 's' : ''}` : ''}` : 'Scannez le bon et les étiquettes'}</span>
    </a>`;
}

// ——— Panneau de comptoir : trois idées par jour ———
const KIND_LABELS = { mood: 'Bonne humeur', fun: 'Pour sourire', phrase: 'Phrase du jour', savais: 'Le saviez-vous ?' };

async function loadBoard(el, fete, regenerate = false) {
  const headHtml = (busy) => `
    <div class="row-between" style="gap:8px">
      <h2 id="board-title" class="board-title">L’ardoise du comptoir</h2>
      <button type="button" class="board-btn" data-board-new ${busy ? 'disabled' : ''}>Autres idées</button>
    </div>`;
  const feteLine = [fete.names.length ? `Fête du jour : ${fete.names.join(', ')}` : '', ...fete.feasts].filter(Boolean).join(' · ');
  const foot = feteLine ? `<span class="board-fete">${esc(feteLine)}</span>` : '';
  el.innerHTML = `${headHtml(true)}<p class="board-note" style="margin:0">${regenerate ? 'Nouvelles idées en cours…' : 'Préparation des idées du jour…'}</p>${foot}`;
  let data;
  try {
    data = await boardApi.today({ names: fete.names, feasts: fete.feasts }, regenerate);
  } catch (err) {
    el.innerHTML = `${headHtml(false)}<p class="board-note" style="margin:0">${esc(message(err))}</p>${foot}`;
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
    ${foot}`;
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
    <a href="#/compta" class="tile">
      <span class="label">CA HT cumulé · ${esc(label)}</span>
      <div class="row-between" style="align-items:baseline">
        <span class="number" style="font-size:28px">${esc(euros(ind.revenueCents, 0))}</span>
        ${has ? `<span class="pill ${ind.gapCents < 0 ? 'pill-alert' : 'pill-ok'}">${esc(signedEuros(ind.gapCents))} vs prévu</span>` : '<span class="pill pill-warn">Objectifs à définir</span>'}
      </div>
      <div class="bar" aria-hidden="true"><i style="width:${progress}%"></i>${marker === null ? '' : `<b style="left:${marker}%"></b>`}</div>
      <span class="caption" style="color:inherit">${has ? `${esc(pct(ind.pctOfTarget, 0))} de l’objectif annuel de ${esc(euros(ind.targetCents, 0))} · trait = prévisionnel à date` : 'Aucun objectif mensuel saisi pour cet exercice'}${ind.missingTargets.length && has ? ` · ${ind.missingTargets.length} mois sans objectif` : ''}</span>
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
  let badge = '';
  if (!ago.firstDay || day < ago.firstDay) {
    figure = '<span style="font-size:17px;font-weight:700">Le café n’était pas encore ouvert</span>';
    caption = ago.firstDay ? `Premier jour saisi le ${esc(dayFr(ago.firstDay))} : la comparaison commence le ${esc(dayFr(addWeeks(ago.firstDay, 52)))}.` : 'Aucun CA saisi pour l’instant.';
  } else if (then === undefined) {
    const holiday = frenchHolidays(Number(day.slice(0, 4))).get(day);
    const wd = weekday(day);
    figure = `<span style="font-size:17px;font-weight:700">${holiday ? `Fermé : ${esc(holiday)}` : wd === 0 || wd === 1 ? 'Fermé ce jour-là' : 'Aucun CA saisi ce jour-là'}</span>`;
    caption = now === undefined ? '' : `Aujourd’hui : ${esc(euros(now, 0))}`;
  } else {
    figure = `<span class="number" style="font-size:28px">${esc(euros(then, 0))}</span>`;
    if (now === undefined) caption = 'Le CA d’aujourd’hui n’est pas encore saisi.';
    else {
      const diff = now - then;
      caption = `Aujourd’hui : ${esc(euros(now, 0))} HT, soit ${esc(signedEuros(diff))}`;
      if (then > 0) badge = `<span class="number" style="font-size:15px;color:var(--bordeaux-deep)"><span class="hl">${diff >= 0 ? '+' : '−'}${esc(pct(Math.abs(diff) / then * 100, 0))}</span> aujourd’hui</span>`;
    }
  }
  return `
    <a href="#/compta" class="tile">
      <span class="label">Il y a un an · ${esc(dayFr(day))}</span>
      <div class="row-between" style="align-items:baseline;gap:8px">${figure}${badge}</div>
      ${caption ? `<span class="caption" style="margin:0">${caption}</span>` : ''}
    </a>`;
}

const addWeeks = (d, n) => new Date(Date.parse(`${d}T12:00:00Z`) + n * 7 * 864e5).toISOString().slice(0, 10);

// ——— Relevés de températures du jour ———
function tempsTile(sum) {
  const hour = hourParis();
  const out = sum.matin.out + sum.soir.out;
  const late = hour >= 11 && sum.matin.done < sum.matin.total ? 'Relevé du matin à faire' : hour >= 17 && sum.soir.done < sum.soir.total ? 'Relevé du soir à faire' : '';
  const text = !sum.matin.total ? 'Aucun frigo configuré'
    : out ? `${out} relevé${out > 1 ? 's' : ''} hors plage aujourd’hui`
    : late || `Matin ${sum.matin.done}/${sum.matin.total} · soir ${sum.soir.done}/${sum.soir.total}`;
  return `
    <a href="#/releves" class="tile tile-sq tile-blush">
      <span class="tile-ico">${icon('thermo', 26)}</span>
      <span class="heading" style="font-size:17px">Relevés</span>
      <span class="tile-text" ${out ? 'style="color:var(--alert-ink);font-weight:600"' : ''}>${esc(text)}</span>
    </a>`;
}
