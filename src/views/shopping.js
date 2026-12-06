import { catalog as catalogApi, message, shopping as api, suppliers as suppliersApi } from '../lib/api.js';
import { esc, notice, on, toast } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { groupBySupplier, itemSuggestions, resolveSupplier, supplierOf, supplierSuggestions } from '../lib/shopping.js';
import { confirmSheet, openSheet } from '../lib/sheet.js';
import { normalizeName, supplierKey } from '../lib/text.js';

export const tasksSwitch = (active) => `
  <nav class="list-switch" aria-label="Listes">
    <a href="#/taches" ${active === 'tasks' ? 'aria-current="page"' : ''}>${icon('tasks', 18)}Tâches</a>
    <a href="#/courses" ${active === 'shopping' ? 'aria-current="page"' : ''}>${icon('cart', 18)}Courses</a>
  </nav>`;

/** Champ avec suggestions sous la saisie. `suggest(texte)` renvoie [{ html, value }]. */
function combo(input, box, suggest, onPick) {
  let open = false;
  let options = [];
  const draw = () => {
    options = open ? suggest(input.value) : [];
    input.setAttribute('aria-expanded', String(options.length > 0));
    box.innerHTML = options.length
      ? `<div class="results" role="listbox">${options.map((o, i) => `<button type="button" role="option" data-opt="${i}">${o.html}</button>`).join('')}</div>`
      : '';
  };
  input.addEventListener('focus', () => { open = true; draw(); });
  input.addEventListener('input', () => { open = true; draw(); });
  input.addEventListener('keydown', (e) => { if (e.key === 'Escape' && open) { e.stopPropagation(); open = false; draw(); } });
  input.addEventListener('blur', () => setTimeout(() => { if (!box.contains(document.activeElement)) { open = false; draw(); } }, 150));
  box.addEventListener('mousedown', (e) => e.preventDefault()); // garde le focus dans le champ
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-opt]');
    if (!b) return;
    const o = options[Number(b.dataset.opt)];
    open = false; draw();
    onPick(o);
  });
  return { close: () => { open = false; draw(); } };
}

const supLine = (label, registered) => label
  ? `<span class="caption" style="margin:0;white-space:nowrap">${esc(label)}${registered ? '' : ' · non enregistré'}</span>`
  : '';

export async function renderShopping(root) {
  let items = [];
  let suppliers = [];
  let catalog = [];
  let history = [];
  let suppliersById = new Map();
  let pickedCatalogId = null;

  root.innerHTML = `
    <main class="screen">
      <header class="screen-head">
        <div class="row">
          <span class="badge-icon m-tasks">${icon('cart')}</span>
          <div class="stack-8" style="gap:4px"><h1 class="title">Courses</h1><span class="label" id="count"></span></div>
        </div>
      </header>
      ${tasksSwitch('shopping')}
      <form id="add-form" class="card stack" novalidate autocomplete="off">
        <div class="stack-8">
          <label class="field" for="item-input">Article</label>
          <input class="input" id="item-input" name="name" role="combobox" aria-autocomplete="list" aria-expanded="false" placeholder="Ex. lait entier, citrons…" enterkeyhint="next">
          <div id="item-list"></div>
        </div>
        <div class="grid-2">
          <label class="field">Quantité<input class="input" name="quantity" placeholder="Ex. 6 L, 2 cartons" enterkeyhint="next"></label>
          <div class="stack-8">
            <label class="field" for="sup-input">Fournisseur</label>
            <input class="input" id="sup-input" name="supplier" role="combobox" aria-autocomplete="list" aria-expanded="false" placeholder="Facultatif" enterkeyhint="done">
          </div>
        </div>
        <div id="sup-list"></div>
        <div id="add-msg"></div>
        <button type="submit" class="btn btn-primary">${icon('plus', 20, 2.4)}Ajouter à la liste</button>
      </form>
      <div id="groups" class="stack" style="gap:24px"><p class="muted">Chargement…</p></div>
    </main>`;

  const form = root.querySelector('#add-form');
  const itemInput = form.querySelector('#item-input');
  const supInput = form.querySelector('#sup-input');

  const draw = () => {
    const left = items.filter((i) => !i.checked_at).length;
    const checked = items.length - left;
    root.querySelector('#count').textContent = `${left} à acheter${checked ? ` · ${checked} dans le panier` : ''}`;
    const groups = groupBySupplier(items, suppliersById);
    root.querySelector('#groups').innerHTML = !items.length
      ? '<p class="empty card">La liste est vide. Ajoutez un article ci-dessus.</p>'
      : groups.map((g) => `
        <section class="stack-8">
          <h2 class="row-between label" style="gap:8px">
            <span>${esc(g.label)}${g.key && !g.registered ? ' <span class="pill" style="background:var(--cream);color:var(--ink-soft);text-transform:none;letter-spacing:0">non enregistré</span>' : ''}</span>
            <span>${g.left ? `${g.left} à acheter` : 'Tout est pris'}</span>
          </h2>
          <div class="list card" style="padding:0 16px">${g.items.map((it) => `
            <div class="row" style="padding:12px 0">
              <input type="checkbox" data-toggle="${it.id}" ${it.checked_at ? 'checked' : ''} aria-label="${it.checked_at ? 'Remettre' : 'Mettre dans le panier'} : ${esc(it.name)}" style="width:24px;height:24px;margin:0;accent-color:var(--forest);flex:none">
              <button type="button" data-edit="${it.id}" style="all:unset;flex:1;cursor:pointer;display:flex;align-items:center;justify-content:space-between;gap:8px;min-width:0;min-height:32px">
                <span style="font-size:16px;line-height:22px;font-weight:600;${it.checked_at ? 'text-decoration:line-through;color:var(--ink-soft)' : ''}">${esc(it.name)}</span>
                ${it.quantity ? `<span class="pill" style="background:var(--sun);color:var(--sun-ink);flex:none">${esc(it.quantity)}</span>` : ''}
              </button>
            </div>`).join('')}
          </div>
        </section>`).join('')
        + (items.some((i) => i.checked_at) ? `<button type="button" class="btn btn-secondary" data-action="clear">${icon('check', 20)}Vider le panier (${items.filter((i) => i.checked_at).length})</button>` : '');
  };

  const load = async () => {
    [items, suppliers, catalog, history] = await Promise.all([api.open(), suppliersApi.list(), catalogApi.list(), api.history()]);
    suppliersById = new Map(suppliers.map((s) => [s.id, s]));
    draw();
  };

  // Autocomplétion de l'article : choisir une suggestion reprend aussi son fournisseur (et sa dernière quantité).
  combo(itemInput, form.querySelector('#item-list'),
    (typed) => itemSuggestions(typed, { catalog, history, suppliersById }).map((s) => ({
      ...s, html: `<span>${esc(s.name)}${s.source === 'catalog' ? ' <span class="caption" style="margin:0">· catalogue</span>' : ''}</span>${supLine(s.supplierLabel, Boolean(s.supplier_id))}`,
    })),
    (s) => {
      itemInput.value = s.name;
      pickedCatalogId = s.catalog_item_id;
      if (s.supplierLabel) supInput.value = s.supplierLabel;
      if (s.quantity && !form.quantity.value) form.quantity.value = s.quantity;
      form.quantity.focus();
    });
  itemInput.addEventListener('input', () => { pickedCatalogId = null; });
  combo(supInput, form.querySelector('#sup-list'),
    (typed) => supplierSuggestions(typed, { suppliers, history }).map((s) => ({
      ...s, html: `<span>${esc(s.name)}</span>${s.registered ? '' : '<span class="caption" style="margin:0">non enregistré</span>'}`,
    })),
    (s) => { supInput.value = s.name; });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = form.querySelector('#add-msg');
    msg.innerHTML = '';
    const name = itemInput.value.trim();
    if (!name) { msg.innerHTML = notice('alert', 'Indiquez l’article à acheter.'); itemInput.focus(); return; }
    const sup = resolveSupplier(supInput.value, suppliers);
    const supLabel = supInput.value.trim();
    const dup = items.find((i) => !i.checked_at && normalizeName(i.name) === normalizeName(name)
      && supplierKey(supplierOf(i, suppliersById)) === supplierKey(supLabel));
    if (dup) { msg.innerHTML = notice('warn', `« ${dup.name} » est déjà dans la liste${dup.quantity ? ` (${dup.quantity})` : ''}. Touchez-le pour changer la quantité.`); return; }
    const catalogId = pickedCatalogId ?? catalog.find((c) => normalizeName(c.ingredient_name) === normalizeName(name)
      && (!sup.supplier_id || c.supplier_id === sup.supplier_id))?.id ?? null;
    try {
      const created = await api.add({ name, quantity: form.quantity.value.trim() || null, catalog_item_id: catalogId, ...sup });
      items.push(created);
      history.unshift(created);
      draw();
      // On garde le fournisseur pour enchaîner plusieurs articles chez le même.
      itemInput.value = ''; form.quantity.value = ''; pickedCatalogId = null;
      itemInput.focus();
      toast(`${name} ajouté${sup.supplier_id || sup.supplier_name ? ` · ${supLabel}` : ''}`);
    } catch (err) { msg.innerHTML = notice('alert', message(err)); }
  });

  const toggle = async (it, box) => {
    const previous = it.checked_at;
    it.checked_at = box.checked ? new Date().toISOString() : null;
    draw();
    try { await api.update(it.id, { checked_at: it.checked_at }); } catch (err) { it.checked_at = previous; draw(); toast(message(err)); }
  };

  const edit = (it) => {
    const s = openSheet({
      title: 'Modifier l’article',
      labelledIcon: `<span class="badge-icon m-tasks" style="width:40px;height:40px">${icon('cart', 20)}</span>`,
      body: `
        <form id="edit-form" class="stack" novalidate autocomplete="off">
          <label class="field">Article *<input class="input" name="name" value="${esc(it.name)}"></label>
          <label class="field">Quantité<input class="input" name="quantity" value="${esc(it.quantity ?? '')}"></label>
          <div class="stack-8">
            <label class="field" for="edit-sup">Fournisseur</label>
            <input class="input" id="edit-sup" role="combobox" aria-autocomplete="list" aria-expanded="false" value="${esc(supplierOf(it, suppliersById))}" placeholder="Aucun">
            <div id="edit-sup-list"></div>
          </div>
          <div id="edit-msg"></div>
        </form>`,
      foot: `<button type="button" class="btn btn-danger" data-delete>${icon('trash', 18)}Retirer</button><button type="submit" form="edit-form" class="btn btn-primary">Enregistrer</button>`,
    });
    const f = s.el.querySelector('form');
    const supEl = s.el.querySelector('#edit-sup');
    combo(supEl, s.el.querySelector('#edit-sup-list'),
      (typed) => supplierSuggestions(typed, { suppliers, history }).map((x) => ({ ...x, html: `<span>${esc(x.name)}</span>${x.registered ? '' : '<span class="caption" style="margin:0">non enregistré</span>'}` })),
      (x) => { supEl.value = x.name; });
    f.addEventListener('submit', async (e) => {
      e.preventDefault();
      const name = f.name.value.trim();
      if (!name) { s.el.querySelector('#edit-msg').innerHTML = notice('alert', 'Indiquez l’article.'); return; }
      try {
        const updated = await api.update(it.id, { name, quantity: f.quantity.value.trim() || null, ...resolveSupplier(supEl.value, suppliers) });
        Object.assign(it, updated); s.close(); draw();
      } catch (err) { s.el.querySelector('#edit-msg').innerHTML = notice('alert', message(err)); }
    });
    s.el.querySelector('[data-delete]').addEventListener('click', async () => {
      try { await api.remove(it.id); items = items.filter((x) => x.id !== it.id); s.close(); draw(); toast('Article retiré'); } catch (err) { toast(message(err)); }
    });
  };

  const clear = async () => {
    const n = items.filter((i) => i.checked_at).length;
    if (!(await confirmSheet({ title: 'Vider le panier ?', message: `${n} article${n > 1 ? 's' : ''} coché${n > 1 ? 's' : ''} ${n > 1 ? 'seront retirés' : 'sera retiré'} de la liste. Ils restent proposés en suggestion.`, confirmLabel: 'Vider' }))) return;
    try { await api.clearChecked(); items = items.filter((i) => !i.checked_at); draw(); toast('Panier vidé'); } catch (err) { toast(message(err)); }
  };

  // Les autres téléphones de l'équipe voient les changements en direct.
  let reloadTimer = null;
  const unsubscribe = api.subscribe(() => {
    clearTimeout(reloadTimer);
    reloadTimer = setTimeout(async () => { items = await api.open().catch(() => items); draw(); }, 300);
  });

  const offs = [
    on(root, 'change', '[data-toggle]', (e, box) => toggle(items.find((x) => x.id === box.dataset.toggle), box)),
    on(root, 'click', '[data-edit]', (e, b) => edit(items.find((x) => x.id === b.dataset.edit))),
    on(root, 'click', '[data-action=clear]', () => clear()),
  ];
  await load();
  return () => { offs.forEach((f) => f()); unsubscribe(); clearTimeout(reloadTimer); };
}
