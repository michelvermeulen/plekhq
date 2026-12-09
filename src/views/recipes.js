import { callFunction, message, recipes as api } from '../lib/api.js';
import { drafts } from '../lib/drafts.js';
import { esc, notice, on, toast, uuid } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { confirmSheet } from '../lib/sheet.js';
import { normalizeName } from '../lib/text.js';

/** Envoie un brouillon au serveur. Même attemptId à chaque reprise : jamais de doublon. */
export async function saveDraft(draft) {
  const ingredients = draft.ingredients.map((i) => ({ name: i.name, qty: i.qty, unit: i.unit, catalog_item_id: i.catalog_item_id ?? null }));
  const result = await api.save({ id: draft.id, attemptId: draft.attemptId, baseVersion: draft.baseVersion, recipe: draft.recipe, ingredients });
  drafts.remove(draft.id);
  return result;
}

export async function renderRecipes(root) {
  let list = [];
  let query = '';
  let filter = 'all';
  root.innerHTML = `
    <main class="screen">
      <header class="screen-head">
        <div class="row"><span class="badge-icon m-recipes">${icon('recipes')}</span><h1 class="title">Recettes</h1></div>
        <a href="#/reglages" class="icon-btn" aria-label="Réglages">${icon('settings', 22)}</a>
      </header>
      <section class="card">
        <label for="raw" class="row heading" style="gap:8px"><span style="color:var(--tomato-ink);display:flex">${icon('ai', 20)}</span>Nouvelle fiche</label>
        <textarea id="raw" class="textarea" rows="7" placeholder="Collez la recette telle quelle : ingrédients, quantités et étapes, même en un seul paragraphe."></textarea>
        <button type="button" class="btn btn-primary" data-action="create">Créer la fiche</button>
        <div id="create-status"></div>
      </section>
      <section class="stack-8">
        <div class="row-between"><h2 class="label" id="count">Recettes enregistrées</h2><span class="caption">Confirmées par le serveur</span></div>
        <div id="drafts" class="stack"></div>
        <label class="search">${icon('search', 18)}<input type="search" id="q" placeholder="Nom de recette ou ingrédient" aria-label="Rechercher une recette"></label>
        <div class="chips" role="group" aria-label="Filtre">
          ${[['all', 'Toutes'], ['online', 'En ligne'], ['offline', 'Hors registre']].map(([k, l]) => `<button type="button" class="chip" data-filter="${k}" aria-pressed="${k === 'all'}">${l}</button>`).join('')}
        </div>
        <div id="list"></div>
      </section>
    </main>`;

  const pending = drafts.all().find((d) => d.stage === 'create' && d.rawText);
  if (pending && !pending.recipe) root.querySelector('#raw').value = pending.rawText;

  const draw = () => {
    root.querySelector('#count').textContent = `Recettes enregistrées · ${list.length}`;
    const ds = drafts.all();
    root.querySelector('#drafts').innerHTML = ds.map((d) => `
      <div class="card" style="background:var(--warn-bg);flex-direction:row;align-items:center;justify-content:space-between;padding:12px 12px 12px 16px">
        <div class="stack-8 grow" style="gap:4px">
          <span class="strong">${esc(d.recipe?.title ?? 'Recette sans titre')}</span>
          <span class="label" style="color:var(--sun-ink)">Brouillon non enregistré${d.recipe ? ' · analyse réussie' : ''}${d.baseVersion ? ' · modifications' : ''}</span>
        </div>
        <div class="row" style="gap:4px">
          <button type="button" class="icon-btn danger" style="background:transparent" data-drop="${d.id}" aria-label="Abandonner le brouillon">${icon('trash', 18)}</button>
          <button type="button" class="btn btn-sm" style="background:var(--sun-ink);color:#fff;border:0" data-resume="${d.id}">Reprendre</button>
        </div>
      </div>`).join('');
    const q = normalizeName(query);
    const shown = list.filter((r) => (filter === 'all' || (filter === 'online') === Boolean(r.online))
      && (!q || normalizeName(r.title).includes(q) || (r.recipe_ingredients ?? []).some((i) => normalizeName(i.name).includes(q))));
    const hit = (r) => (q && !normalizeName(r.title).includes(q) ? (r.recipe_ingredients ?? []).find((i) => normalizeName(i.name).includes(q))?.name : null);
    root.querySelector('#list').innerHTML = !list.length ? '<p class="card empty">Aucune recette enregistrée pour l’instant.</p>'
      : !shown.length ? '<p class="card empty">Aucune recette ne correspond.</p>'
      : `<div class="list">${shown.map((r) => `
      <a class="list-row" href="#/recettes/${r.id}">
        <span class="stack-8" style="gap:4px"><span class="strong" style="font-size:16px">${esc(r.title)}</span>
        <span class="caption" style="font-size:13px">${r.online ? 'En ligne' : 'Hors registre'} · ${r.yield_parts ? `${String(r.yield_parts).replace('.', ',')} parts` : 'rendement à préciser'}${hit(r) ? ` · contient ${esc(hit(r))}` : ''}</span></span>
        <span style="color:var(--ink-soft);display:flex">${icon('next', 20)}</span>
      </a>`).join('')}</div>`;
  };

  const status = (html) => { root.querySelector('#create-status').innerHTML = html; };
  const steps = (stage) => {
    const s = (label, state) => `<li class="row" style="gap:4px;${state === 'now' ? 'font-weight:700;color:var(--ink)' : ''}">${state === 'done' ? `<span style="color:var(--sage-ink);display:flex">${icon('check', 18)}</span>` : `<span style="width:14px;height:14px;border-radius:999px;border:2px solid ${state === 'now' ? 'var(--forest)' : 'var(--control)'}"></span>`}${label}</li>`;
    const order = ['parse', 'save', 'done'];
    const at = order.indexOf(stage);
    return `<ol aria-label="Étapes de création" style="list-style:none;margin:0;padding:0;display:flex;justify-content:space-between;font-size:12px;font-weight:600;color:var(--ink-soft)">
      ${s('Analyse IA', at > 0 ? 'done' : 'now')}${s('Catalogue', at > 0 ? 'done' : 'todo')}${s('Enregistrement', at > 1 ? 'done' : at === 1 ? 'now' : 'todo')}</ol>`;
  };

  const persist = async (draft) => {
    status(steps('save'));
    try {
      await saveDraft(draft);
      status(steps('done'));
      location.hash = `#/recettes/${draft.id}`;
    } catch (err) {
      drafts.put(draft);
      draw();
      status(notice('alert', `${message(err)} La fiche reste en brouillon : touchez « Reprendre » pour réessayer.`));
    }
  };

  const create = async (btn) => {
    const text = root.querySelector('#raw').value.trim();
    if (!text) { status(notice('alert', 'Collez d’abord une recette.')); return; }
    const id = uuid();
    let draft = drafts.put({ id, attemptId: uuid(), baseVersion: null, rawText: text, recipe: null, ingredients: [], stage: 'create' });
    btn.disabled = true;
    status(steps('parse'));
    try {
      const { recipe } = await callFunction('parse-recipe', { action: 'parse', text });
      draft = drafts.put({
        ...draft,
        recipe: { title: recipe.title, yield_parts: recipe.yield_parts, steps: recipe.steps, raw_text: text, online: false, coefficient: 3, price_base: 'cost' },
        ingredients: recipe.ingredients,
      });
      root.querySelector('#raw').value = '';
      await persist(draft);
    } catch (err) {
      status(notice('alert', `${message(err)} Votre texte est conservé.`));
    } finally { btn.disabled = false; }
  };

  const offs = [
    on(root, 'click', '[data-action=create]', (e, b) => create(b)),
    on(root, 'input', '#q', (e, el) => { query = el.value; draw(); }),
    on(root, 'click', '[data-filter]', (e, b) => { filter = b.dataset.filter; root.querySelectorAll('[data-filter]').forEach((x) => x.setAttribute('aria-pressed', String(x === b))); draw(); }),
    on(root, 'click', '[data-resume]', async (e, b) => {
      const d = drafts.get(b.dataset.resume);
      if (!d) return;
      if (!d.recipe) { root.querySelector('#raw').value = d.rawText ?? ''; drafts.remove(d.id); draw(); status(notice('warn', 'Texte restauré : touchez « Créer la fiche ».')); return; }
      if (d.baseVersion) { location.hash = `#/recettes/${d.id}/modifier`; return; }
      await persist(d);
    }),
    on(root, 'click', '[data-drop]', async (e, b) => {
      if (!(await confirmSheet({ title: 'Abandonner le brouillon ?', message: 'Les modifications non enregistrées seront perdues.', confirmLabel: 'Abandonner', danger: true }))) return;
      drafts.remove(b.dataset.drop); draw(); toast('Brouillon abandonné');
    }),
  ];
  list = await api.list();
  draw();
  return () => offs.forEach((f) => f());
}
