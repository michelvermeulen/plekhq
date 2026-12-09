// Réception des livraisons : photos des bons et des étiquettes, contrôles, lots et DLC/DDM, conservation, recherche par lot.
import { deliveries as api, catalog as catalogApi, message, suppliers as suppliersApi } from '../lib/api.js';
import { todayParis } from '../lib/calendar.js';
import { combo } from '../lib/combo.js';
import { CATEGORIES, keepUntil, matchDelivery, STATUS } from '../lib/deliveries.js';
import { esc, notice, on, toast } from '../lib/dom.js';
import { blobToBase64, compressImage, formatBytes } from '../lib/images.js';
import { icon } from '../lib/icons.js';
import { resolveInvoiceSupplier } from '../lib/invoice.js';
import { supplierSuggestions } from '../lib/shopping.js';
import { confirmSheet } from '../lib/sheet.js';
import { parseTemp } from '../lib/temps.js';
import { tasksSwitch } from './shopping.js';

const FREE_TIER_BYTES = 1024 ** 3; // stockage inclus dans l'offre gratuite de Supabase (1 Go)
const INITIALS_KEY = 'plekhq.initials';
const readInitials = () => { try { return localStorage.getItem(INITIALS_KEY) ?? ''; } catch { return ''; } };
const keepInitials = (v) => { try { localStorage.setItem(INITIALS_KEY, v); } catch { /* navigation privée */ } };
const dateFr = (d, opts = { day: 'numeric', month: 'long', year: 'numeric' }) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString('fr-FR', opts) : '');

/** Bascule Températures / Livraisons, sous la bascule Tâches · Courses · Hygiène. */
export const hygieneSwitch = (active) => `
  <div class="chips" role="group" aria-label="Hygiène">
    <a class="chip" href="#/releves" aria-pressed="${active === 'temps'}">${icon('thermo', 16)}Températures</a>
    <a class="chip" href="#/livraisons" aria-pressed="${active === 'deliveries'}">${icon('box', 16)}Livraisons</a>
  </div>`;

// ——— Liste ———
export async function renderDeliveries(root) {
  let list = [];
  let suppliers = [];
  let byId = new Map();
  let query = '';
  let supplierFilter = '';
  const today = todayParis();

  root.innerHTML = `
    <main class="screen">
      <header class="screen-head">
        <div class="row">
          <span class="badge-icon m-temps">${icon('box')}</span>
          <div class="stack-8" style="gap:4px"><h1 class="title">Livraisons</h1><span class="label" id="count"></span></div>
        </div>
        <a class="btn btn-primary btn-sm" href="#/livraisons/nouvelle">${icon('camera', 20)}Nouvelle</a>
      </header>
      ${tasksSwitch('temps')}
      ${hygieneSwitch('deliveries')}
      <div class="stack">
        <label class="search">${icon('search', 18)}<input type="search" id="q" placeholder="Produit, n° de lot ou fournisseur" aria-label="Rechercher une livraison"></label>
        <label class="field">Fournisseur<select class="select" id="sup"><option value="">Tous les fournisseurs</option></select></label>
      </div>
      <div id="list" class="stack" style="gap:24px"><p class="muted">Chargement…</p></div>
      <section class="card stack" id="storage"></section>
    </main>`;

  const nameOf = (d) => byId.get(d.supplier_id)?.name ?? 'Fournisseur non indiqué';

  const draw = () => {
    const shown = list.filter((d) => (!supplierFilter || d.supplier_id === supplierFilter) && matchDelivery(d, query, nameOf(d)));
    root.querySelector('#count').textContent = `${list.length} livraison${list.length > 1 ? 's' : ''} archivée${list.length > 1 ? 's' : ''}`;
    const groups = new Map();
    for (const d of shown) { if (!groups.has(d.received_on)) groups.set(d.received_on, []); groups.get(d.received_on).push(d); }
    const q = query.trim().toLowerCase();
    root.querySelector('#list').innerHTML = !shown.length
      ? `<p class="empty card">${list.length ? 'Aucune livraison ne correspond.' : 'Aucune livraison enregistrée. Touchez « Nouvelle » à la réception.'}</p>`
      : [...groups].map(([day, ds]) => `
        <section class="stack-8">
          <h2 class="label">${esc(dateFr(day, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))}</h2>
          <div class="list card" style="padding:0 16px">${ds.map((d) => {
            const [label, cls] = STATUS[d.status];
            const hits = q ? d.lots.filter((l) => `${l.product} ${l.lot ?? ''}`.toLowerCase().includes(q)) : [];
            return `<a href="#/livraisons/${d.id}" class="row" style="padding:14px 0;gap:12px;text-decoration:none;color:inherit;align-items:flex-start">
              <span class="stack-8 grow" style="gap:4px;min-width:0">
                <strong style="font-size:16px">${esc(nameOf(d))}</strong>
                <span class="caption" style="margin:0">${d.lots.length} produit${d.lots.length > 1 ? 's' : ''} · ${d.photos.length} photo${d.photos.length > 1 ? 's' : ''} · à garder jusqu’au ${esc(dateFr(d.keep_until, { day: 'numeric', month: 'short', year: 'numeric' }))}</span>
                ${hits.length ? `<span class="caption" style="margin:0;color:var(--ink)">${hits.slice(0, 3).map((l) => `${esc(l.product)}${l.lot ? ` · lot ${esc(l.lot)}` : ''}`).join(' — ')}</span>` : ''}
              </span>
              <span class="pill ${cls}" style="flex:none">${label}</span>
            </a>`;
          }).join('')}</div>
        </section>`).join('');
    drawStorage();
  };

  const drawStorage = () => {
    const used = list.reduce((s, d) => s + d.photos.reduce((t, p) => t + p.size_bytes, 0), 0);
    const expired = list.filter((d) => d.keep_until && d.keep_until < today);
    const pctUsed = Math.min(100, (used / FREE_TIER_BYTES) * 100);
    root.querySelector('#storage').innerHTML = `
      <h2 class="heading">Archivage</h2>
      <div class="stack-8">
        <span style="font-size:15px">${esc(formatBytes(used))} de photos sur 1 Go inclus dans Supabase</span>
        <div class="bar" aria-hidden="true"><i style="width:${pctUsed.toFixed(1)}%"></i></div>
      </div>
      <p class="caption" style="margin:0">Durées appliquées : produits frais et périssables 6 mois après la livraison (ou la DLC) ; autres denrées 5 ans, ou DDM + 6 mois si la DDM est plus lointaine.</p>
      ${expired.length
        ? `<button type="button" class="btn" data-action="purge">${icon('trash', 18)}Supprimer les échus (${expired.length})</button>`
        : '<p class="muted" style="margin:0;font-size:14px">Aucun document arrivé au terme de sa conservation.</p>'}`;
  };

  const load = async () => {
    [list, suppliers] = await Promise.all([api.list(), suppliersApi.list()]);
    byId = new Map(suppliers.map((s) => [s.id, s]));
    const used = new Set(list.map((d) => d.supplier_id).filter(Boolean));
    root.querySelector('#sup').innerHTML = '<option value="">Tous les fournisseurs</option>'
      + suppliers.filter((s) => used.has(s.id)).map((s) => `<option value="${s.id}" ${s.id === supplierFilter ? 'selected' : ''}>${esc(s.name)}</option>`).join('');
    draw();
  };

  const purge = async () => {
    const expired = list.filter((d) => d.keep_until && d.keep_until < today);
    const photos = expired.reduce((s, d) => s + d.photos.length, 0);
    const ok = await confirmSheet({
      title: 'Supprimer les documents échus ?',
      message: `${expired.length} livraison${expired.length > 1 ? 's' : ''} (la plus récente du ${dateFr(expired.map((d) => d.received_on).sort().at(-1))}), ${photos} photo${photos > 1 ? 's' : ''} et leurs lots seront supprimés définitivement. Leur durée de conservation est dépassée.`,
      confirmLabel: 'Supprimer définitivement', danger: true,
    });
    if (!ok) return;
    try {
      const n = await api.remove(expired);
      await load();
      toast(`${n} livraison${n > 1 ? 's' : ''} supprimée${n > 1 ? 's' : ''}`);
    } catch (err) { toast(message(err)); }
  };

  const offs = [
    on(root, 'input', '#q', (e, el) => { query = el.value; draw(); }),
    on(root, 'change', '#sup', (e, el) => { supplierFilter = el.value; draw(); }),
    on(root, 'click', '[data-action=purge]', () => purge()),
  ];
  await load();
  return () => offs.forEach((f) => f());
}

// ——— Fiche livraison ———
export async function renderDelivery(root, params = []) {
  let id = params[0] === 'nouvelle' ? null : params[0];
  const today = todayParis();
  const [suppliers, catalog, existing] = await Promise.all([suppliersApi.list(), catalogApi.list(), id ? api.get(id) : null]);
  const byId = new Map(suppliers.map((s) => [s.id, s]));

  const state = {
    supplier: existing?.supplier_id ? { id: existing.supplier_id, name: byId.get(existing.supplier_id)?.name ?? '', isNew: false } : { id: null, name: '', isNew: false },
    received_on: existing?.received_on ?? today,
    kind: existing?.kind ?? '',
    status: existing?.status ?? 'accepted',
    status_reason: existing?.status_reason ?? '',
    temp: existing?.product_temp_c ?? null,
    packaging_ok: existing?.packaging_ok ?? null,
    dates_ok: existing?.dates_ok ?? null,
    initials: existing?.initials ?? readInitials(),
    notes: existing?.notes ?? '',
    lots: (existing?.lots ?? []).map((l) => ({ ...l })),
    photos: (existing?.photos ?? []).map((p) => ({ ...p })), // déjà enregistrées
    pending: [], // nouvelles photos compressées : { key, blob, url, kind }
    removed: [], // photos enregistrées à supprimer
  };
  const urls = await api.signedUrls(state.photos.map((p) => p.path)).catch(() => new Map());
  const canDelete = existing && (existing.keep_until < today || existing.created_at.slice(0, 10) === today);

  root.innerHTML = `
    <main class="screen">
      <header class="row-between">
        <a href="#/livraisons" class="icon-btn" aria-label="Retour aux livraisons">${icon('back', 22, 2.2)}</a>
        ${canDelete ? `<button type="button" class="icon-btn danger" data-action="delete" aria-label="Supprimer la livraison">${icon('trash', 20)}</button>` : ''}
      </header>
      <h1 class="title">${id ? 'Livraison' : 'Nouvelle livraison'}</h1>
      <form id="dform" class="stack" style="gap:24px" novalidate autocomplete="off">
        <section class="card stack">
          <h2 class="heading">Photos</h2>
          <div id="photos" class="stack"></div>
          <button type="button" class="btn" data-action="ai">${icon('ai', 18)}Lire les photos avec l’IA</button>
          <p class="caption" style="margin:0">L’IA propose fournisseur, date, produits, lots et dates limites. Vérifiez avant d’enregistrer.</p>
          <div id="ai-msg"></div>
        </section>

        <section class="card stack">
          <h2 class="heading">Réception</h2>
          <div class="stack-8">
            <label class="field" for="sup-input">Fournisseur *</label>
            <input class="input" id="sup-input" role="combobox" aria-autocomplete="list" aria-expanded="false" value="${esc(state.supplier.name)}" placeholder="Nom du fournisseur">
            <div id="sup-list"></div>
            <span class="caption" id="sup-hint" style="margin:0"></span>
          </div>
          <label class="field">Date de réception<input class="input" type="date" name="received_on" value="${esc(state.received_on)}" max="${today}"></label>
          <label class="field">Température des produits frais (°C)<input class="input" name="temp" inputmode="decimal" value="${state.temp === null ? '' : esc(String(state.temp).replace('.', ','))}" placeholder="Facultatif"></label>
          ${yesNo('packaging_ok', 'Emballages intacts', state.packaging_ok)}
          ${yesNo('dates_ok', 'Dates limites suffisantes', state.dates_ok)}
          <div class="field">Décision
            <div class="chips" role="group" aria-label="Décision">${Object.entries(STATUS).map(([k, [l]]) => `<button type="button" class="chip" data-status="${k}" aria-pressed="${state.status === k}">${l}</button>`).join('')}</div>
          </div>
          <label class="field" id="reason" ${state.status === 'accepted' ? 'hidden' : ''}>Motif *<textarea class="textarea" name="status_reason" rows="2" style="min-height:72px" placeholder="Ex. 2 barquettes refusées : température à 9 °C">${esc(state.status_reason)}</textarea></label>
        </section>

        <section class="card stack">
          <div class="row-between"><h2 class="heading">Produits et lots</h2><button type="button" class="chip" data-action="add-lot">${icon('plus', 16, 2.4)}Ajouter</button></div>
          <div id="lots" class="stack"></div>
          <div id="kind" class="field"></div>
          <p class="notice" style="background:var(--cream);margin:0" id="keep"></p>
        </section>

        <section class="card stack">
          <label class="field">Relevé par<input class="input" name="initials" maxlength="12" value="${esc(state.initials)}" placeholder="Vos initiales"></label>
          <label class="field">Notes<textarea class="textarea" name="notes" rows="2" style="min-height:72px">${esc(state.notes)}</textarea></label>
        </section>

        <div id="form-msg"></div>
        <button type="submit" class="btn btn-primary" id="save">Enregistrer la livraison</button>
      </form>
    </main>`;

  const form = root.querySelector('#dform');

  // ——— Photos ———
  const photoGroup = (kind, title, hint) => {
    const saved = state.photos.filter((p) => p.kind === kind).map((p) => ({ src: urls.get(p.path), key: `s:${p.id}` }));
    const fresh = state.pending.filter((p) => p.kind === kind).map((p) => ({ src: p.url, key: `p:${p.key}` }));
    const all = [...saved, ...fresh];
    return `
      <div class="stack-8">
        <div class="row-between"><strong>${title}</strong><span class="caption" style="margin:0">${all.length} photo${all.length > 1 ? 's' : ''}</span></div>
        <div class="thumbs">
          ${all.map((p) => `<div class="thumb">${p.src ? `<img src="${esc(p.src)}" alt="">` : ''}<button type="button" class="thumb-x" data-photo-x="${p.key}" aria-label="Retirer la photo">${icon('close', 14, 2.6)}</button></div>`).join('')}
          <label class="thumb thumb-add">${icon('camera', 22)}<span>Ajouter</span>
            <input type="file" accept="image/*" capture="environment" multiple data-add="${kind}" class="sr-only"></label>
        </div>
        <span class="caption" style="margin:0">${hint}</span>
      </div>`;
  };
  const drawPhotos = () => {
    root.querySelector('#photos').innerHTML = photoGroup('bl', 'Bon de livraison', 'Une photo par page, à plat et bien éclairée.')
      + photoGroup('label', 'Étiquettes produits', 'Dénomination, n° de lot et date limite lisibles ; pensez aux couvercles (conserves, surgelés, sous-vide).');
  };

  // ——— Lots ———
  const lotRow = (l, i) => `
    <article class="stack" data-lot="${i}" style="background:var(--cream);border-radius:var(--r-md);padding:12px;gap:10px">
      <div class="row" style="gap:8px;align-items:flex-end">
        <label class="field grow">Produit<input class="input" data-l="product" value="${esc(l.product ?? '')}" placeholder="Ex. Crème liquide 35 %"></label>
        <button type="button" class="icon-btn danger" style="background:var(--paper);flex:none" data-del-lot="${i}" aria-label="Retirer ce produit">${icon('trash', 18)}</button>
      </div>
      <div class="grid-2">
        <label class="field">N° de lot<input class="input" data-l="lot" value="${esc(l.lot ?? '')}" placeholder="Facultatif"></label>
        <label class="field">Date limite<input class="input" type="date" data-l="date" value="${esc(l.date ?? '')}"></label>
      </div>
      <div class="grid-2">
        <label class="field">Type de date<select class="select" data-l="date_type"><option value="">—</option><option value="dlc" ${l.date_type === 'dlc' ? 'selected' : ''}>DLC</option><option value="ddm" ${l.date_type === 'ddm' ? 'selected' : ''}>DDM</option></select></label>
        <label class="field">Conservation<select class="select" data-l="category">${CATEGORIES.map(([k, t]) => `<option value="${k}" ${(l.category ?? 'frais') === k ? 'selected' : ''}>${k === 'frais' ? 'Frais' : 'Longue'}</option>`).join('')}</select></label>
      </div>
    </article>`;
  const drawLots = () => {
    root.querySelector('#lots').innerHTML = state.lots.length ? state.lots.map(lotRow).join('') : '<p class="muted" style="margin:0;font-size:14px">Aucun produit saisi. Ajoutez-les, ou lisez les photos avec l’IA.</p>';
    root.querySelector('#kind').innerHTML = state.lots.length ? '' : `Type de produits livrés *
      <div class="chips" role="group" aria-label="Type de produits">${[['frais', 'Frais / périssables'], ['longue', 'Longue conservation'], ['mixte', 'Les deux']].map(([k, l]) => `<button type="button" class="chip" data-kind="${k}" aria-pressed="${state.kind === k}">${l}</button>`).join('')}</div>`;
    drawKeep();
  };
  const drawKeep = () => {
    const k = keepUntil(state.received_on, state.kind || null, state.lots);
    root.querySelector('#keep').innerHTML = `${icon('calendar', 18)}<span>À conserver jusqu’au <strong>${esc(dateFr(k))}</strong>${!state.lots.length && !state.kind ? ' (5 ans par défaut tant que le type n’est pas précisé)' : ''}.</span>`;
  };

  // ——— Fournisseur ———
  const supInput = form.querySelector('#sup-input');
  const supHint = () => { form.querySelector('#sup-hint').textContent = state.supplier.isNew ? 'Nouveau fournisseur : il sera ajouté à la liste.' : ''; };
  const chooseSupplier = (name) => {
    state.supplier = resolveInvoiceSupplier(name, suppliers);
    if (state.supplier.id) supInput.value = state.supplier.name;
    supHint();
  };
  combo(supInput, form.querySelector('#sup-list'),
    (typed) => supplierSuggestions(typed, { suppliers, history: [] }).map((x) => ({ ...x, html: `<span>${esc(x.name)}</span>` })),
    (x) => chooseSupplier(x.name));
  supInput.addEventListener('change', () => chooseSupplier(supInput.value));

  drawPhotos();
  drawLots();
  supHint();

  // ——— Événements ———
  const offs = [
    on(root, 'change', '[data-add]', async (e, input) => {
      const files = [...(input.files ?? [])];
      const kind = input.dataset.add;
      input.value = '';
      for (const f of files) {
        try {
          const blob = await compressImage(f);
          state.pending.push({ key: crypto.randomUUID(), blob, url: URL.createObjectURL(blob), kind });
        } catch { toast('Photo illisible sur cet appareil'); }
      }
      drawPhotos();
    }),
    on(root, 'click', '[data-photo-x]', (e, b) => {
      const [t, key] = b.dataset.photoX.split(':');
      if (t === 'p') state.pending = state.pending.filter((p) => p.key !== key);
      else { const p = state.photos.find((x) => x.id === key); state.photos = state.photos.filter((x) => x.id !== key); if (p) state.removed.push(p); }
      drawPhotos();
    }),
    on(root, 'click', '[data-status]', (e, b) => {
      state.status = b.dataset.status;
      root.querySelectorAll('[data-status]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      root.querySelector('#reason').hidden = state.status === 'accepted';
    }),
    on(root, 'click', '[data-yn]', (e, b) => {
      const [k, v] = b.dataset.yn.split(':');
      state[k] = state[k] === (v === '1') ? null : v === '1';
      root.querySelectorAll(`[data-yn^="${k}:"]`).forEach((x) => x.setAttribute('aria-pressed', String(state[k] === (x.dataset.yn.endsWith(':1')))));
    }),
    on(root, 'click', '[data-kind]', (e, b) => { state.kind = b.dataset.kind; drawLots(); }),
    on(root, 'click', '[data-action=add-lot]', () => { state.lots.push({ product: '', category: 'frais' }); drawLots(); root.querySelector(`[data-lot="${state.lots.length - 1}"] [data-l="product"]`)?.focus(); }),
    on(root, 'click', '[data-del-lot]', (e, b) => { state.lots.splice(Number(b.dataset.delLot), 1); drawLots(); }),
    on(root, 'input', '[data-l]', (e, el) => { state.lots[Number(el.closest('[data-lot]').dataset.lot)][el.dataset.l] = el.value; el.classList.remove('warn'); if (el.dataset.l !== 'product' && el.dataset.l !== 'lot') drawKeep(); }),
    on(root, 'change', 'select[data-l], input[type=date][data-l]', (e, el) => { state.lots[Number(el.closest('[data-lot]').dataset.lot)][el.dataset.l] = el.value; drawKeep(); }),
    on(root, 'change', '[name=received_on]', (e, el) => { state.received_on = el.value || today; drawKeep(); }),
    on(root, 'click', '[data-action=ai]', () => readWithAi()),
    on(root, 'click', '[data-action=delete]', () => remove()),
  ];

  const readWithAi = async () => {
    const msg = root.querySelector('#ai-msg');
    const btn = root.querySelector('[data-action=ai]');
    const blobs = [...state.pending.map((p) => p.blob)];
    try {
      for (const p of state.photos) { const u = urls.get(p.path); if (u) blobs.push(await (await fetch(u)).blob()); }
    } catch { /* photos déjà enregistrées illisibles : on lit les nouvelles */ }
    if (!blobs.length) { msg.innerHTML = notice('warn', 'Ajoutez d’abord une photo du bon de livraison ou des étiquettes.'); return; }
    btn.disabled = true;
    msg.innerHTML = `<p class="notice" style="background:var(--cream);margin:0">${icon('clock', 18)}<span>Lecture des photos… (jusqu’à une minute)</span></p>`;
    try {
      const images = await Promise.all(blobs.slice(0, 8).map(async (b) => ({ data: await blobToBase64(b), type: 'image/jpeg' })));
      const r = await api.read(images);
      if (r.supplier_name && !state.supplier.id) { supInput.value = r.supplier_name; chooseSupplier(r.supplier_name); }
      if (r.delivery_date && r.delivery_date <= today) { state.received_on = r.delivery_date; form.received_on.value = r.delivery_date; }
      const known = new Set(state.lots.map((l) => `${(l.product ?? '').toLowerCase()}|${(l.lot ?? '').toLowerCase()}`));
      const added = r.lots.filter((l) => !known.has(`${l.product.toLowerCase()}|${(l.lot ?? '').toLowerCase()}`));
      state.lots = [...state.lots.filter((l) => (l.product ?? '').trim()), ...added];
      drawLots();
      msg.innerHTML = notice(added.length ? 'ok' : 'warn', added.length
        ? `${added.length} produit${added.length > 1 ? 's' : ''} ajouté${added.length > 1 ? 's' : ''}. Vérifiez lots et dates avant d’enregistrer.`
        : 'Aucun nouveau produit lisible sur ces photos.');
    } catch (err) {
      msg.innerHTML = notice('alert', message(err));
    } finally { btn.disabled = false; }
  };

  const remove = async () => {
    if (!(await confirmSheet({ title: 'Supprimer cette livraison ?', message: 'La fiche, ses photos et ses lots seront supprimés définitivement.', confirmLabel: 'Supprimer', danger: true }))) return;
    try {
      const n = await api.remove([existing]);
      if (!n) { toast('Suppression refusée : durée de conservation pas encore atteinte.'); return; }
      location.hash = '#/livraisons';
      toast('Livraison supprimée');
    } catch (err) { toast(message(err)); }
  };

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = form.querySelector('#form-msg');
    msg.innerHTML = '';
    state.status_reason = form.status_reason.value.trim();
    state.initials = form.initials.value.trim();
    state.notes = form.notes.value.trim();
    const temp = parseTemp(form.temp.value);
    const lots = state.lots.filter((l) => (l.product ?? '').trim() || (l.lot ?? '').trim());
    const problems = [];
    if (!supInput.value.trim()) { supInput.classList.add('warn'); problems.push('le fournisseur'); }
    if (Number.isNaN(temp)) { form.temp.classList.add('warn'); problems.push('la température'); }
    if (state.status !== 'accepted' && !state.status_reason) { form.status_reason.classList.add('warn'); problems.push('le motif'); }
    lots.forEach((l, i) => { if (!(l.product ?? '').trim()) { root.querySelector(`[data-lot="${state.lots.indexOf(l)}"] [data-l="product"]`)?.classList.add('warn'); if (!problems.includes('le nom des produits')) problems.push('le nom des produits'); } });
    if (!lots.length && !state.kind) problems.push('le type de produits (ou au moins un produit)');
    if (!state.photos.length && !state.pending.length) problems.push('au moins une photo');
    if (problems.length) { msg.innerHTML = notice('alert', `À compléter : ${problems.join(', ')}.`); msg.scrollIntoView({ block: 'center' }); return; }

    const btn = form.querySelector('#save');
    btn.disabled = true;
    btn.textContent = 'Enregistrement…';
    keepInitials(state.initials);
    try {
      if (!state.supplier.id) state.supplier = { ...state.supplier, ...(await suppliersApi.ensure(supInput.value.trim())) };
      const row = await api.save(id, {
        supplier_id: state.supplier.id, received_on: state.received_on, kind: state.kind || null,
        status: state.status, status_reason: state.status === 'accepted' ? null : state.status_reason,
        product_temp_c: temp, packaging_ok: state.packaging_ok, dates_ok: state.dates_ok,
        initials: state.initials || null, notes: state.notes || null,
      }, lots.map((l) => ({ product: l.product.trim(), catalog_item_id: l.catalog_item_id ?? null, lot: (l.lot ?? '').trim() || null, date_type: l.date_type || null, date: l.date || null, category: l.category || 'frais' })));
      id = row.id; // un nouvel essai met à jour cette fiche au lieu d'en créer une seconde
      const total = state.pending.length;
      let sent = 0;
      for (const p of [...state.pending]) {
        btn.textContent = `Envoi des photos… ${++sent}/${total}`;
        await api.addPhoto(row.id, p.blob, p.kind);
        state.pending = state.pending.filter((x) => x !== p);
      }
      await api.removePhotos(state.removed);
      location.hash = '#/livraisons';
      toast('Livraison enregistrée');
    } catch (err) {
      msg.innerHTML = notice('alert', message(err));
      btn.disabled = false;
      btn.textContent = 'Enregistrer la livraison';
    }
  });

  return () => { offs.forEach((f) => f()); state.pending.forEach((p) => URL.revokeObjectURL(p.url)); };
}

function yesNo(key, label, value) {
  return `<div class="field">${label}
    <div class="chips" role="group" aria-label="${label}">
      <button type="button" class="chip" data-yn="${key}:1" aria-pressed="${value === true}">Oui</button>
      <button type="button" class="chip" data-yn="${key}:0" aria-pressed="${value === false}">Non</button>
    </div></div>`;
}
