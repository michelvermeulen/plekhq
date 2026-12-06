import { tasks as tasksApi, recipes as recipesApi, catalog as catalogApi, shopping as shoppingApi } from '../lib/api.js';
import { todayParis } from '../lib/calendar.js';
import { drafts } from '../lib/drafts.js';
import { esc } from '../lib/dom.js';
import { euros, longToday, monthName, pct, signedEuros } from '../lib/format.js';
import { icon } from '../lib/icons.js';
import { loadMonth } from '../lib/month.js';

export async function renderHome(root) {
  const today = todayParis();
  const [y, m] = today.split('-').map(Number);
  root.innerHTML = `
    <main class="screen">
      <header class="screen-head">
        <div class="stack-8" style="gap:4px">
          <span class="muted" style="font-size:14px">${esc(longToday(today))}</span>
          <h1 class="display">Plek HQ</h1>
        </div>
        <a href="#/reglages" class="icon-btn" aria-label="Réglages">${icon('settings', 22)}</a>
      </header>
      <div class="stack" id="tiles"><p class="muted">Chargement…</p></div>
    </main>`;

  const [month, taskList, recipeList, items, cart] = await Promise.all([
    loadMonth(y, m), tasksApi.list(), recipesApi.list(), catalogApi.list(), shoppingApi.open(),
  ]);
  const toBuy = cart.filter((i) => !i.checked_at).length;
  const open = taskList.filter((t) => !t.done_at);
  const late = open.filter((t) => t.due_date && t.due_date < today);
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

    <a href="#/taches" class="tile m-tasks">
      <div class="row">
        <span class="tile-icon">${icon('tasks')}</span>
        <span class="grow label" style="color:inherit">${open.length} tâche${open.length > 1 ? 's' : ''} à faire</span>
        ${late.length ? `<span class="pill pill-alert">${late.length} en retard</span>` : ''}
      </div>
      ${open.length ? `<div class="list" style="padding:4px 12px;border-radius:var(--r-md)">${open.slice(0, 3).map((t) => `
        <span class="row" style="min-height:40px;gap:8px;font-size:15px"><span style="width:8px;height:8px;border-radius:4px;flex:none;background:${t.due_date && t.due_date < today ? 'var(--alert-ink)' : 'var(--sun-ink)'}"></span>${esc(t.title)}</span>`).join('')}</div>`
        : '<span style="font-size:15px">Rien à faire pour l’instant.</span>'}
    </a>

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
