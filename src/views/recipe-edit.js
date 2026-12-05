import { catalog as catalogApi, message, recipes as api } from '../lib/api.js';
import { drafts } from '../lib/drafts.js';
import { esc, notice, on, toast, uuid } from '../lib/dom.js';
import { parseNumber, priceEuros } from '../lib/format.js';
import { icon } from '../lib/icons.js';
import { normalizeName } from '../lib/text.js';
import { RECIPE_UNITS, unitLabel } from '../lib/units.js';
import { packLabel } from './catalog.js';
import { saveDraft } from './recipes.js';

export async function renderRecipeEdit(root, [id]) {
  root.innerHTML = '<main class="screen no-tabs"><p class="muted">Chargement…</p></main>';
  const [server, items] = await Promise.all([api.get(id), catalogApi.list()]);
  const itemsById = new Map(items.map((i) => [i.id, i]));
  let draft = drafts.get(id);
  let conflict = false;

  if (!server.recipe && !draft) {
    root.innerHTML = `<main class="screen no-tabs"><a href="#/recettes" class="btn">Recettes</a>${notice('alert', 'Cette fiche n’existe pas.')}</main>`;
    return;
  }
  if (!draft) {
    draft = { id, attemptId: uuid(), baseVersion: server.recipe.version, stage: 'edit', recipe: { ...server.recipe }, ingredients: server.ingredients.map((i) => ({ name: i.name, qty: i.qty, unit: i.unit, catalog_item_id: i.catalog_item_id })) };
  } else if (server.recipe && draft.baseVersion !== null && draft.baseVersion < server.recipe.version) {
    conflict = true;
  }
  let searchRow = null;
  let searchText = '';
  let msg = '';

  const persist = () => { draft = drafts.put(draft); };

  const draw = () => {
    const r = draft.recipe;
    root.innerHTML = `
      <div style="position:sticky;top:var(--safe-top);z-index:10;background:var(--paper);border-bottom:1px solid var(--line)">
        <div class="row" style="max-width:640px;margin:0 auto;padding:12px 20px">
          <a href="#/recettes/${id}" class="icon-btn on-cream" aria-label="Fermer l’édition (le brouillon est gardé)">${icon('close', 20, 2.2)}</a>
          <span class="grow">${drafts.get(id) ? '<span class="pill pill-warn">Brouillon</span>' : '<span class="pill pill-ok">À jour</span>'}</span>
          <button type="button" class="btn btn-primary btn-sm" data-action="save">Enregistrer la fiche</button>
        </div>
      </div>
      <main class="screen no-tabs">
        ${conflict ? `<div class="card" style="background:var(--alert-bg)">
          ${notice('alert', `Cette fiche a été modifiée ailleurs (version ${server.recipe.version}) après le début de vos modifications (version ${draft.baseVersion}).`)}
          <div class="grid-2"><button type="button" class="btn btn-sm" data-action="discard">Reprendre la version serveur</button><button type="button" class="btn btn-sm btn-primary" data-action="keep">Garder mes modifications</button></div></div>` : ''}
        <div id="msg">${msg}</div>
        <div class="grid-2" style="grid-template-columns:2fr 1fr">
          <label class="field">Titre<input class="input" data-field="title" value="${esc(r.title ?? '')}"></label>
          <label class="field">Parts<input class="input" data-field="yield_parts" inputmode="decimal" value="${esc(r.yield_parts == null ? '' : String(r.yield_parts).replace('.', ','))}" placeholder="?"></label>
        </div>

        <section class="stack">
          <h2 class="heading">Ingrédients · base ×1</h2>
          ${draft.ingredients.map((ing, i) => {
            const it = itemsById.get(ing.catalog_item_id);
            const searching = searchRow === i;
            const q = normalizeName(searchText);
            const results = searching && q ? items.filter((x) => normalizeName(`${x.ingredient_name} ${x.supplier ?? ''}`).includes(q)).slice(0, 6) : [];
            return `<div class="card" ${searching ? 'style="box-shadow:0 0 0 2px var(--forest)"' : ''}>
              <div class="ing-row">
                <input class="input ing-name" aria-label="Ingrédient ${i + 1}" data-ing="${i}" data-k="name" value="${esc(ing.name)}">
                <input class="input ${ing.qty == null ? 'warn' : ''}" aria-label="Quantité" data-ing="${i}" data-k="qty" inputmode="decimal" placeholder="?" value="${esc(ing.qty == null ? '' : String(ing.qty).replace('.', ','))}" style="text-align:right">
                <select class="select" aria-label="Unité" data-ing="${i}" data-k="unit"><option value="">—</option>${RECIPE_UNITS.map((u) => `<option value="${u}" ${ing.unit === u ? 'selected' : ''}>${esc(unitLabel(u))}</option>`).join('')}</select>
                <button type="button" class="icon-btn on-cream danger" data-remove="${i}" aria-label="Retirer ${esc(ing.name)}">${icon('trash', 18)}</button>
              </div>
              ${ing.qty == null ? '<span class="caption strong" style="color:var(--sun-ink)">Quantité à préciser</span>' : ''}
              ${it && !searching ? `<div class="linked"><span class="row" style="gap:8px;min-width:0"><span style="color:var(--berry-ink);display:flex">${icon('prices', 18)}</span>${esc(`${it.ingredient_name} · ${it.supplier ?? 'Fournisseur ?'} · ${packLabel(it)}${it.price_ht_cents == null ? ' · prix à renseigner' : ` · ${priceEuros(it.price_ht_cents)}`}`)}</span>
                <span class="linked-actions"><button type="button" class="btn btn-sm" data-search="${i}">Changer</button><button type="button" class="btn btn-sm" data-unlink="${i}">Dissocier</button></span></div>`
                : `<label class="search" style="${searching ? 'border:2px solid var(--forest);color:var(--forest)' : 'border-style:dashed'}">${icon('search', 18)}<input data-search-input="${i}" placeholder="Lier à une référence (nom ou fournisseur)" value="${searching ? esc(searchText) : ''}" aria-label="Rechercher une référence du catalogue"></label>`}
              ${results.length ? `<div class="results" role="listbox" aria-label="Références trouvées">${results.map((x) => `
                <button type="button" role="option" data-pick="${i}:${x.id}"><span><strong>${esc(x.ingredient_name)}</strong> · ${esc(x.supplier ?? '—')} · ${esc(packLabel(x))}</span>${x.price_ht_cents == null ? '<span class="pill pill-warn">À renseigner</span>' : `<strong>${esc(priceEuros(x.price_ht_cents))}</strong>`}</button>`).join('')}</div>`
                : searching && q ? '<p class="caption" style="margin:0">Aucune référence trouvée.</p>' : ''}
            </div>`;
          }).join('')}
          <button type="button" class="btn btn-dashed" data-action="add">${icon('plus', 18, 2.4)}Ajouter un ingrédient</button>
        </section>

        <section class="stack">
          <h2 class="heading">Étapes</h2>
          ${(r.steps ?? []).map((s, i) => `<div class="card" style="gap:8px">
            <div class="row-between"><label class="label" for="step-${i}">Étape ${i + 1}</label><button type="button" class="icon-btn on-cream danger" data-rmstep="${i}" aria-label="Retirer l’étape ${i + 1}">${icon('trash', 18)}</button></div>
            <textarea class="textarea" id="step-${i}" data-step="${i}" rows="2" style="min-height:76px">${esc(s)}</textarea></div>`).join('')}
          <button type="button" class="btn btn-dashed" data-action="addstep">${icon('plus', 18, 2.4)}Ajouter une étape</button>
        </section>
      </main>`;
    if (searchRow !== null) {
      const input = root.querySelector(`[data-search-input="${searchRow}"]`);
      if (input) { input.focus(); input.setSelectionRange(input.value.length, input.value.length); }
    }
  };

  const save = async (btn) => {
    if (conflict) { msg = notice('alert', 'Choisissez d’abord quelle version garder.'); draw(); return; }
    const r = draft.recipe;
    if (!r.title?.trim()) { msg = notice('alert', 'Le titre est obligatoire.'); draw(); return; }
    persist();
    btn.disabled = true;
    try {
      await saveDraft(draft);
      toast('Fiche enregistrée');
      location.hash = `#/recettes/${id}`;
    } catch (err) {
      btn.disabled = false;
      if (err.code === 'conflict') {
        const fresh = await api.get(id);
        server.recipe = fresh.recipe; conflict = true;
      }
      msg = notice('alert', `${message(err)} Vos modifications restent en brouillon sur cet appareil.`);
      draw();
    }
  };

  const offs = [
    on(root, 'input', '[data-field]', (e, el) => {
      const k = el.dataset.field;
      if (k === 'yield_parts') { const n = parseNumber(el.value); draft.recipe.yield_parts = n && n > 0 ? n : null; } else draft.recipe[k] = el.value;
      persist();
    }),
    on(root, 'input', '[data-ing]', (e, el) => {
      const i = Number(el.dataset.ing), k = el.dataset.k;
      if (k === 'qty') {
        const n = parseNumber(el.value);
        draft.ingredients[i].qty = n === null || Number.isNaN(n) || n < 0 ? null : n;
        el.classList.toggle('warn', draft.ingredients[i].qty === null);
      }
      else if (k === 'name') draft.ingredients[i].name = el.value;
      persist();
    }),
    on(root, 'change', '[data-ing]', (e, el) => {
      if (el.dataset.k === 'unit') { draft.ingredients[Number(el.dataset.ing)].unit = el.value || null; persist(); }
    }),
    on(root, 'input', '[data-search-input]', (e, el) => { searchRow = Number(el.dataset.searchInput); searchText = el.value; draw(); }),
    on(root, 'click', '[data-search]', (e, b) => { searchRow = Number(b.dataset.search); searchText = draft.ingredients[searchRow].name; draw(); }),
    on(root, 'click', '[data-pick]', (e, b) => { const [i, itemId] = b.dataset.pick.split(':'); draft.ingredients[Number(i)].catalog_item_id = itemId; searchRow = null; searchText = ''; persist(); draw(); }),
    on(root, 'click', '[data-unlink]', (e, b) => { draft.ingredients[Number(b.dataset.unlink)].catalog_item_id = null; persist(); draw(); }),
    on(root, 'click', '[data-remove]', (e, b) => { draft.ingredients.splice(Number(b.dataset.remove), 1); persist(); draw(); }),
    on(root, 'click', '[data-action=add]', () => { draft.ingredients.push({ name: '', qty: null, unit: 'g', catalog_item_id: null }); persist(); draw(); root.querySelector(`[data-ing="${draft.ingredients.length - 1}"][data-k=name]`)?.focus(); }),
    on(root, 'input', '[data-step]', (e, el) => { draft.recipe.steps[Number(el.dataset.step)] = el.value; persist(); }),
    on(root, 'click', '[data-rmstep]', (e, b) => { draft.recipe.steps.splice(Number(b.dataset.rmstep), 1); persist(); draw(); }),
    on(root, 'click', '[data-action=addstep]', () => { draft.recipe.steps = [...(draft.recipe.steps ?? []), '']; persist(); draw(); }),
    on(root, 'click', '[data-action=save]', (e, b) => save(b)),
    on(root, 'click', '[data-action=keep]', () => { draft.baseVersion = server.recipe.version; draft.attemptId = uuid(); conflict = false; msg = notice('warn', 'Vos modifications remplaceront la version serveur à l’enregistrement.'); persist(); draw(); }),
    on(root, 'click', '[data-action=discard]', () => { drafts.remove(id); location.hash = `#/recettes/${id}`; }),
  ];
  draw();
  return () => offs.forEach((f) => f());
}
