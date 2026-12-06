import { catalog as api, message, suppliers as suppliersApi } from '../lib/api.js';
import { esc, notice, on, toast } from '../lib/dom.js';
import { parseNumber, parsePrice, priceEuros, priceToInput } from '../lib/format.js';
import { icon } from '../lib/icons.js';
import { confirmSheet, openSheet } from '../lib/sheet.js';
import { openInvoiceImport } from './invoice-import.js';
import { normalizeName, supplierKey } from '../lib/text.js';
import { convert, PACK_UNITS, unitLabel } from '../lib/units.js';

export function packLabel(item) {
  if (!item?.pack_qty || !item?.pack_unit) return 'Conditionnement ?';
  return `${String(item.pack_qty).replace('.', ',')} ${unitLabel(item.pack_unit, Number(item.pack_qty))}`;
}

export async function renderCatalog(root) {
  let items = [];
  let types = [];
  let suppliers = [];
  let query = '';
  let filter = 'all'; // all | price | allergens

  root.innerHTML = `
    <main class="screen">
      <header class="screen-head">
        <div class="row">
          <span class="badge-icon m-prices">${icon('prices')}</span>
          <div class="stack-8" style="gap:4px"><h1 class="title">Prix matières</h1><span class="label" id="count"></span></div>
        </div>
        <button type="button" class="icon-btn btn-primary" style="border-radius:var(--r-md);background:var(--forest);color:#fff;box-shadow:0 3px 0 var(--forest-deep)" data-action="new" aria-label="Ajouter une référence">${icon('plus', 22, 2.4)}</button>
      </header>
      <div class="stack">
        <button type="button" class="btn btn-dashed" data-action="invoice">${icon('upload', 20)}Importer une facture (PDF ou photo)</button>
        <label class="search">${icon('search', 18)}<input type="search" id="q" placeholder="Nom, fournisseur ou référence" aria-label="Rechercher dans le catalogue"></label>
        <div class="chips">
          <button type="button" class="chip" data-filter="all" aria-pressed="true">Toutes</button>
          <button type="button" class="chip" data-filter="price" aria-pressed="false" id="missing-chip">Prix à renseigner</button>
          <button type="button" class="chip" data-filter="allergens" aria-pressed="false" id="verify-chip">Allergènes à vérifier</button>
          <button type="button" class="chip" data-action="import">${icon('upload', 16)} Importer CSV</button>
        </div>
      </div>
      <div id="rows"></div>
    </main>`;

  const allergenSummary = (i) => {
    const list = (i.catalog_allergens ?? []).slice().sort((a, b) => (types.find((t) => t.code === a.allergen)?.position ?? 99) - (types.find((t) => t.code === b.allergen)?.position ?? 99));
    if (!list.length) return 'Aucun allergène déclaré';
    return list.map((a) => `${types.find((t) => t.code === a.allergen)?.label ?? a.allergen}${a.detail ? ` (${a.detail})` : ''}${a.status === 'traces' ? ' — traces' : ''}`).join(' · ');
  };

  const draw = () => {
    const q = normalizeName(query);
    const missing = items.filter((i) => i.price_ht_cents === null).length;
    const toVerify = items.filter((i) => !i.allergens_verified).length;
    root.querySelector('#count').textContent = `${items.length} référence${items.length > 1 ? 's' : ''}${missing ? ` · ${missing} prix à renseigner` : ''}`;
    root.querySelector('#missing-chip').textContent = `Prix à renseigner${missing ? ` · ${missing}` : ''}`;
    root.querySelector('#verify-chip').textContent = `Allergènes à vérifier${toVerify ? ` · ${toVerify}` : ''}`;
    root.querySelectorAll('[data-filter]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.filter === filter)));
    const shown = items.filter((i) => (filter !== 'price' || i.price_ht_cents === null)
      && (filter !== 'allergens' || !i.allergens_verified)
      && (!q || normalizeName(`${i.ingredient_name} ${i.supplier ?? ''}`).includes(q)));

    if (filter === 'allergens') {
      root.querySelector('#rows').innerHTML = shown.length ? `
        <p class="caption" style="margin:0 0 12px">Comparez avec l’étiquette ou la fiche fournisseur. Si c’est juste, touchez « Vérifié » ; sinon, ouvrez la référence pour corriger. Les recettes en ligne qui l’utilisent mettent alors le registre public à jour.</p>
        <div class="list">${shown.map((i) => {
          const fromAi = (i.catalog_allergens ?? []).some((a) => a.source === 'ai');
          return `<div class="row" style="padding:12px 0;align-items:center">
            <button type="button" data-item="${i.id}" style="all:unset;flex:1;cursor:pointer;display:flex;flex-direction:column;gap:4px;min-width:0">
              <span class="strong" style="font-size:16px">${esc(i.ingredient_name)}</span>
              <span class="caption" style="font-size:13px">${esc(i.supplier ?? 'Fournisseur ?')}${i.purchase_notes?.startsWith('Produit') ? ` · ${esc(i.purchase_notes.replace(/^Produit : /, '').split(' · ')[0])}` : ''}</span>
              <span style="font-size:14px;line-height:20px;font-weight:600">${esc(allergenSummary(i))}</span>
              ${fromAi ? '<span class="caption" style="color:var(--sun-ink);font-weight:600">Proposé par l’IA</span>' : ''}
            </button>
            <button type="button" class="btn btn-sm" style="flex:none;border-color:var(--sage-ink);color:var(--sage-ink)" data-verify="${i.id}" aria-label="Marquer ${esc(i.ingredient_name)} comme vérifié">${icon('tick', 18, 2.4)}Vérifié</button>
          </div>`;
        }).join('')}</div>`
        : `<p class="card empty">${toVerify ? 'Aucune référence ne correspond.' : 'Toutes les références sont vérifiées.'}</p>`;
      return;
    }

    root.querySelector('#rows').innerHTML = shown.length ? `<div class="list">${shown.map((i) => `
      <button type="button" class="list-row" data-item="${i.id}" style="flex-direction:column;align-items:stretch;gap:4px">
        <span class="row-between"><span class="strong" style="font-size:16px">${esc(i.ingredient_name)}</span>
          ${i.price_ht_cents === null ? '<span class="pill pill-warn">À renseigner</span>' : `<span class="strong" style="font-size:15px">${esc(priceEuros(i.price_ht_cents))} HT</span>`}</span>
        <span class="row-between caption" style="font-size:13px"><span>${esc(i.supplier ?? 'Fournisseur ?')}</span><span>${esc(packLabel(i))}</span></span>
      </button>`).join('')}</div>`
      : `<p class="card empty">${items.length ? 'Aucune référence ne correspond.' : 'Le catalogue est vide. Ajoutez une référence ou importez un fichier CSV.'}</p>`;
  };

  const load = async () => {
    [items, types, suppliers] = await Promise.all([api.list(), types.length ? types : api.allergenTypes(), suppliersApi.list()]);
    draw();
  };

  const openItem = (item = null) => openReferenceSheet({ item, types, suppliers, onSaved: load });

  const offs = [
    on(root, 'click', '[data-action=new]', () => openItem()),
    on(root, 'click', '[data-item]', (e, b) => openItem(items.find((i) => i.id === b.dataset.item))),
    on(root, 'click', '[data-filter]', (e, b) => { filter = b.dataset.filter; draw(); }),
    on(root, 'click', '[data-verify]', async (e, b) => {
      const item = items.find((i) => i.id === b.dataset.verify);
      b.disabled = true;
      try {
        // Valider confirme la liste telle qu'affichée : elle devient une déclaration de l'équipe.
        await api.saveAllergens(item.id, (item.catalog_allergens ?? []).map((a) => ({ allergen: a.allergen, status: a.status, detail: a.detail ?? null, source: 'manual' })), true);
        item.allergens_verified = true;
        item.catalog_allergens = (item.catalog_allergens ?? []).map((a) => ({ ...a, source: 'manual' }));
        draw();
        toast(`${item.ingredient_name} : allergènes vérifiés`);
      } catch (err) { b.disabled = false; toast(message(err)); }
    }),
    on(root, 'input', '#q', (e, input) => { query = input.value; draw(); }),
    on(root, 'click', '[data-action=import]', () => openImport(items, suppliers, load)),
    on(root, 'click', '[data-action=invoice]', () => openInvoiceImport(items, suppliers, load)),
  ];
  await load();
  return () => offs.forEach((f) => f());
}

/** Fenêtre d'une référence : champs, allergènes, vérification. */
export function openReferenceSheet({ item, types, suppliers = [], onSaved }) {
  let allergens = (item?.catalog_allergens ?? []).map((a) => ({ allergen: a.allergen, status: a.status, detail: a.detail ?? '', source: a.source }));
  const s = openSheet({
    title: item ? item.ingredient_name : 'Nouvelle référence',
    labelledIcon: `<span class="badge-icon m-prices" style="width:44px;height:44px">${icon('prices', 22)}</span>`,
    body: `
      <form id="ref-form" class="stack" style="gap:16px" novalidate>
        <label class="field">Ingrédient *<input class="input" name="ingredient_name" required value="${esc(item?.ingredient_name ?? '')}"></label>
        <div class="stack-8">
          <label class="field" for="sup-input">Fournisseur</label>
          <input class="input" id="sup-input" name="supplier" autocomplete="off" role="combobox" aria-autocomplete="list" aria-controls="sup-list" aria-expanded="false" value="${esc(item?.supplier ?? '')}" placeholder="Choisir ou ajouter un fournisseur">
          <div id="sup-list"></div>
        </div>
        <div class="grid-2">
          <label class="field">Conditionnement<input class="input" name="pack_qty" inputmode="decimal" value="${esc(item?.pack_qty ? String(item.pack_qty).replace('.', ',') : '')}"></label>
          <label class="field">Unité<select class="select" name="pack_unit"><option value="">—</option>${PACK_UNITS.map((u) => `<option value="${u}" ${item?.pack_unit === u ? 'selected' : ''}>${esc(unitLabel(u))}</option>`).join('')}</select></label>
        </div>
        <label class="field">Prix HT (€)<input class="input ${item?.price_ht_cents == null ? 'warn' : ''}" name="price" inputmode="decimal" placeholder="À renseigner" value="${esc(priceToInput(item?.price_ht_cents))}">
          <span class="caption" style="font-weight:500">Sans prix, les recettes qui l’utilisent affichent un calcul incomplet. 0 est un prix valide.</span></label>
        <details open style="background:var(--cream);border-radius:var(--r-md)">
          <summary class="row" style="min-height:48px;padding:0 16px;font-weight:700;cursor:pointer;gap:8px"><span style="color:var(--sage-ink);display:flex">${icon('leaf', 18)}</span>Allergènes de cette référence</summary>
          <div class="stack" style="padding:0 16px 16px">
            <div id="allergens" class="stack-8"></div>
            <label class="field">Ajouter un allergène<select class="select" id="add-allergen"><option value="">Choisir…</option>${types.map((t) => `<option value="${t.code}">${esc(t.label)}</option>`).join('')}</select></label>
            <label class="check"><input type="checkbox" name="verified" ${item?.allergens_verified ? 'checked' : ''}>Vérifié sur l’étiquette ou la fiche fournisseur</label>
            <span class="caption">Une référence sans allergène se vérifie aussi : cochez la case. Les recettes en ligne qui l’utilisent mettent le registre public à jour.</span>
          </div>
        </details>
        <details style="background:var(--cream);border-radius:var(--r-md)">
          <summary class="row" style="min-height:48px;padding:0 16px;font-weight:700;cursor:pointer">Notes d’achat</summary>
          <div style="padding:0 16px 16px"><textarea class="textarea" name="purchase_notes" rows="3" aria-label="Notes d’achat" placeholder="Minimum de commande, délai…">${esc(item?.purchase_notes ?? '')}</textarea></div>
        </details>
        <div id="ref-msg"></div>
      </form>`,
    foot: `${item ? `<button type="button" class="btn btn-danger" data-delete style="flex:0 0 auto">${icon('trash', 18)}</button>` : ''}<button type="submit" form="ref-form" class="btn btn-primary">Enregistrer</button>`,
  });
  const box = s.el.querySelector('#allergens');
  const drawAllergens = () => {
    box.innerHTML = allergens.length ? allergens.map((a, i) => {
      const t = types.find((x) => x.code === a.allergen);
      return `<div class="card" style="padding:12px;gap:8px">
        <div class="row-between"><span class="stack-8" style="gap:2px"><span class="strong">${esc(t?.label ?? a.allergen)}</span>${a.source === 'ai' ? '<span class="caption" style="color:var(--sun-ink)">Proposé par l’IA</span>' : ''}</span>
          <span class="row" style="gap:4px">
            <button type="button" class="chip" style="min-height:36px" data-status="${i}:present" aria-pressed="${a.status === 'present'}">Présent</button>
            <button type="button" class="chip" style="min-height:36px" data-status="${i}:traces" aria-pressed="${a.status === 'traces'}">Traces</button>
            <button type="button" class="icon-btn on-cream danger" data-rm="${i}" aria-label="Retirer ${esc(t?.label ?? a.allergen)}">${icon('close', 18)}</button>
          </span></div>
        ${['gluten', 'fruits_a_coque'].includes(a.allergen) ? `<input class="input" data-detail="${i}" placeholder="${a.allergen === 'gluten' ? 'Céréale (ex. blé)' : 'Fruit (ex. noisette)'}" value="${esc(a.detail)}" aria-label="Précision">` : ''}
      </div>`;
    }).join('') : '<p class="caption" style="margin:0">Aucun allergène déclaré.</p>';
  };
  drawAllergens();

  // Autocomplétion des fournisseurs : propose les existants, signale un nouveau nom avant de le créer.
  const supInput = s.el.querySelector('#sup-input');
  const supList = s.el.querySelector('#sup-list');
  let supOpen = false;
  const exactSupplier = () => {
    const k = supplierKey(supInput.value);
    return k ? suppliers.find((x) => x.name_key === k) ?? null : null;
  };
  const drawSuppliers = () => {
    const typed = supInput.value.trim();
    const k = supplierKey(typed);
    const exact = exactSupplier();
    const matches = !supOpen ? [] : suppliers
      .filter((x) => !k || x.name_key.includes(k))
      .filter((x) => !exact || x.id !== exact.id || x.name !== typed)
      .slice(0, 6);
    supInput.setAttribute('aria-expanded', String(matches.length > 0));
    let hint = '';
    if (typed && exact && exact.name !== typed) hint = `<p class="caption strong" style="margin:0;color:var(--sage-ink)">Fournisseur existant : ${esc(exact.name)}</p>`;
    else if (typed && !exact && matches.length) hint = `<p class="caption" style="margin:0">Touchez un fournisseur ci-dessus, ou gardez « ${esc(typed)} » pour en créer un nouveau.</p>`;
    else if (typed && !exact) hint = `<p class="notice notice-warn" style="margin:0">Nouveau fournisseur : « ${esc(typed)} » sera ajouté à la liste.</p>`;
    supList.innerHTML = (matches.length ? `<div class="results" role="listbox" id="sup-options" aria-label="Fournisseurs">${matches.map((x) =>
      `<button type="button" role="option" data-sup="${x.id}"><span>${esc(x.name)}</span></button>`).join('')}</div>` : '') + hint;
    supList.style.display = supList.innerHTML ? 'flex' : 'none';
    supList.style.flexDirection = 'column';
    supList.style.gap = '8px';
  };
  supInput.addEventListener('focus', () => { supOpen = true; drawSuppliers(); });
  supInput.addEventListener('input', () => { supOpen = true; drawSuppliers(); });
  supInput.addEventListener('keydown', (e) => { if (e.key === 'Escape' && supOpen) { e.stopPropagation(); supOpen = false; drawSuppliers(); } });
  supList.addEventListener('click', (e) => {
    const b = e.target.closest('[data-sup]');
    if (!b) return;
    supInput.value = suppliers.find((x) => x.id === b.dataset.sup)?.name ?? '';
    supOpen = false; drawSuppliers();
  });
  s.el.addEventListener('focusin', (e) => { if (!e.target.closest('#sup-input, #sup-list')) { supOpen = false; drawSuppliers(); } });
  drawSuppliers();

  s.el.addEventListener('click', (e) => {
    const st = e.target.closest('[data-status]');
    if (st) { const [i, v] = st.dataset.status.split(':'); allergens[i].status = v; allergens[i].source = 'manual'; drawAllergens(); }
    const rm = e.target.closest('[data-rm]');
    if (rm) { allergens.splice(Number(rm.dataset.rm), 1); drawAllergens(); }
  });
  s.el.addEventListener('input', (e) => { const d = e.target.closest('[data-detail]'); if (d) allergens[d.dataset.detail].detail = d.value; });
  s.el.querySelector('#add-allergen').addEventListener('change', (e) => {
    const code = e.target.value; e.target.value = '';
    if (code && !allergens.some((a) => a.allergen === code)) { allergens.push({ allergen: code, status: 'present', detail: '', source: 'manual' }); drawAllergens(); }
  });

  const form = s.el.querySelector('form');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = form.querySelector('#ref-msg');
    const name = form.ingredient_name.value.trim();
    if (!name) { msg.innerHTML = notice('alert', 'Le nom de l’ingrédient est obligatoire.'); return; }
    const packQty = parseNumber(form.pack_qty.value);
    if (Number.isNaN(packQty) || (packQty !== null && packQty <= 0)) { msg.innerHTML = notice('alert', 'Conditionnement invalide.'); return; }
    const priceRaw = form.price.value.trim();
    const price = priceRaw === '' ? null : parsePrice(priceRaw);
    if (priceRaw !== '' && price === null) { msg.innerHTML = notice('alert', 'Prix invalide (ex. 23,75).'); return; }
    try {
      const supName = supInput.value.trim();
      const supplier_id = !supName ? null : (exactSupplier() ?? await suppliersApi.ensure(supName)).id;
      const saved = await api.save({ id: item?.id, ingredient_name: name, supplier_id, pack_qty: packQty, pack_unit: form.pack_unit.value || null, price_ht_cents: price, purchase_notes: form.purchase_notes.value.trim() || null });
      const verified = form.verified.checked;
      await api.saveAllergens(saved.id, allergens.map((a) => ({ allergen: a.allergen, status: a.status, detail: a.detail || null, source: verified ? 'manual' : (a.source ?? 'manual') })), verified);
      s.close(); await onSaved?.(saved); toast('Référence enregistrée');
    } catch (err) { msg.innerHTML = notice('alert', message(err)); }
  });
  s.el.querySelector('[data-delete]')?.addEventListener('click', async () => {
    if (!(await confirmSheet({ title: 'Supprimer la référence ?', message: `« ${item.ingredient_name} » sera supprimée. Les recettes qui l’utilisent perdront ce lien.`, confirmLabel: 'Supprimer', danger: true }))) return;
    try { await api.remove(item.id); s.close(); await onSaved?.(); toast('Référence supprimée'); } catch (err) { toast(message(err)); }
  });
  return s;
}

// ——— Import CSV : ajoute les références manquantes, préserve les prix déjà saisis, évite les doublons ———
const UNIT_ALIASES = { g: 'g', gr: 'g', gramme: 'g', grammes: 'g', kg: 'kg', kilo: 'kg', ml: 'ml', cl: 'cl', l: 'l', litre: 'l', litres: 'l', piece: 'piece', pieces: 'piece', pce: 'piece', u: 'piece', unite: 'piece', unites: 'piece' };

export function parseCsv(text) {
  const lines = text.replace(/\r/g, '').split('\n').filter((l) => l.trim());
  if (!lines.length) return [];
  const sep = (lines[0].match(/;/g) ?? []).length >= (lines[0].match(/,/g) ?? []).length ? ';' : ',';
  const split = (l) => { const out = []; let cur = '', q = false; for (const ch of l) { if (ch === '"') q = !q; else if (ch === sep && !q) { out.push(cur); cur = ''; } else cur += ch; } out.push(cur); return out.map((x) => x.trim()); };
  const head = split(lines[0]).map((h) => normalizeName(h));
  const col = (...names) => head.findIndex((h) => names.some((n) => h.startsWith(n)));
  const ci = { name: col('ingredient', 'produit', 'nom', 'article'), supplier: col('fournisseur'), qty: col('quantite', 'conditionnement', 'qte'), unit: col('unite'), price: col('prix') };
  if (ci.name < 0) throw new Error('Colonne « ingrédient » introuvable.');
  return lines.slice(1).map((l, idx) => {
    const c = split(l);
    const unitKey = normalizeName(c[ci.unit] ?? '').replace(/ /g, '');
    const priceRaw = (c[ci.price] ?? '').trim();
    return {
      ingredient_name: c[ci.name], supplier: ci.supplier >= 0 ? c[ci.supplier] || null : null,
      pack_qty: ci.qty >= 0 ? parseNumber(c[ci.qty]) || null : null, pack_unit: UNIT_ALIASES[unitKey] ?? null,
      price_ht_cents: priceRaw ? parsePrice(priceRaw) : null, source_line: idx + 2,
    };
  }).filter((r) => r.ingredient_name);
}

function sameReference(a, b) {
  if (normalizeName(a.ingredient_name) !== normalizeName(b.ingredient_name)) return false;
  if (supplierKey(a.supplier) !== supplierKey(b.supplier)) return false;
  if (!a.pack_unit || !b.pack_unit) return a.pack_unit === b.pack_unit && Number(a.pack_qty ?? 0) === Number(b.pack_qty ?? 0);
  const conv = convert(Number(a.pack_qty), a.pack_unit, b.pack_unit);
  return conv !== null && Math.abs(conv - Number(b.pack_qty)) < 1e-9;
}

function openImport(existing, suppliers, onDone) {
  const s = openSheet({
    title: 'Importer un fichier CSV',
    body: `<p style="margin:0">Colonnes attendues : ingrédient, fournisseur, quantité, unité, prix HT. Les références déjà présentes sont gardées telles quelles, y compris les prix que vous avez modifiés.</p>
      <label class="field">Fichier<input class="input" type="file" accept=".csv,text/csv" id="csv"></label><div id="imp-msg"></div>`,
    foot: '<button type="button" class="btn btn-primary" data-run disabled>Importer</button>',
  });
  let rows = [];
  const msg = s.el.querySelector('#imp-msg');
  s.el.querySelector('#csv').addEventListener('change', async (e) => {
    try {
      rows = parseCsv(await e.target.files[0].text());
      const fresh = rows.filter((r) => !existing.some((x) => sameReference(r, x)));
      rows = fresh;
      msg.innerHTML = notice('ok', `${fresh.length} nouvelle${fresh.length > 1 ? 's' : ''} référence${fresh.length > 1 ? 's' : ''} à ajouter, ${fresh.filter((r) => r.price_ht_cents === null).length} sans prix.`);
      s.el.querySelector('[data-run]').disabled = fresh.length === 0;
    } catch (err) { msg.innerHTML = notice('alert', err.message); }
  });
  s.el.querySelector('[data-run]').addEventListener('click', async (e) => {
    e.currentTarget.disabled = true;
    let done = 0;
    try {
      const byKey = new Map(suppliers.map((x) => [x.name_key, x.id]));
      for (const r of rows) {
        const { supplier, ...fields } = r;
        let supplier_id = null;
        if (supplier) {
          const k = supplierKey(supplier);
          if (!byKey.has(k)) byKey.set(k, (await suppliersApi.ensure(supplier)).id);
          supplier_id = byKey.get(k);
        }
        await api.save({ ...fields, supplier_id });
        done++;
      }
      s.close(); await onDone(); toast(`${done} référence${done > 1 ? 's' : ''} importée${done > 1 ? 's' : ''}`);
    } catch (err) { msg.innerHTML = notice('alert', `${done} importée(s) avant l’erreur : ${message(err)} Relancez l’import pour reprendre, sans doublon.`); await onDone(); }
  });
}
