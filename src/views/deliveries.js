// Réception des livraisons : photos des bons et des étiquettes, contrôles, lots et DLC/DDM, conservation, recherche par lot.
import { deliveries as api, catalog as catalogApi, message, suppliers as suppliersApi } from '../lib/api.js';
import { todayParis } from '../lib/calendar.js';
import { combo } from '../lib/combo.js';
import { CATEGORIES, keepUntil, matchDelivery, mergeReadLots, STATUS } from '../lib/deliveries.js';
import { esc, notice, on, toast } from '../lib/dom.js';
import { blobToBase64, compressImage, formatBytes } from '../lib/images.js';
import { icon } from '../lib/icons.js';
import { openViewer } from '../lib/viewer.js';
import { resolveInvoiceSupplier } from '../lib/invoice.js';
import { supplierSuggestions } from '../lib/shopping.js';
import { confirmSheet } from '../lib/sheet.js';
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
  let from = '';
  let to = '';
  let blUrls = new Map(); // chemin → lien signé (1 h)
  const today = todayParis();
  const blPhotos = (d) => d.photos.filter((p) => p.kind === 'bl').sort((a, b) => a.created_at.localeCompare(b.created_at));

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
        <div class="grid-2">
          <label class="field">Du<input class="input" type="date" id="from" max="${today}"></label>
          <label class="field">Au<input class="input" type="date" id="to" max="${today}"></label>
        </div>
        <div class="chips" role="group" aria-label="Période">
          ${[['7', '7 jours'], ['30', '30 jours'], ['90', '3 mois'], ['', 'Tout']].map(([n, l]) => `<button type="button" class="chip" data-period="${n}" aria-pressed="${n === ''}">${l}</button>`).join('')}
        </div>
      </div>
      <div id="list" class="stack" style="gap:24px"><p class="muted">Chargement…</p></div>
      <section class="card stack" id="storage"></section>
    </main>`;

  const nameOf = (d) => byId.get(d.supplier_id)?.name ?? 'Fournisseur non indiqué';

  const draw = () => {
    const shown = list.filter((d) => (!supplierFilter || d.supplier_id === supplierFilter)
      && (!from || d.received_on >= from) && (!to || d.received_on <= to) && matchDelivery(d, query, nameOf(d)));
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
            const bl = blPhotos(d);
            const thumb = bl.length && blUrls.get(bl[0].path);
            return `<div class="row" style="padding:14px 0;gap:12px;align-items:flex-start">
              ${bl.length ? `<button type="button" class="bl-thumb" data-view="${d.id}" aria-label="Voir le bon de livraison${bl.length > 1 ? ` (${bl.length} pages)` : ''}">
                ${thumb ? `<img src="${esc(thumb)}" alt="" loading="lazy">` : icon('box', 22)}${bl.length > 1 ? `<span class="bl-pages">${bl.length}</span>` : ''}</button>` : ''}
              <a href="#/livraisons/${d.id}" class="stack-8 grow" style="gap:4px;min-width:0;text-decoration:none;color:inherit">
                <span class="row-between" style="gap:8px;align-items:flex-start"><strong style="font-size:16px">${esc(nameOf(d))}</strong>${d.status === 'accepted' ? '' : `<span class="pill ${cls}" style="flex:none">${label}</span>`}</span>
                <span class="caption" style="margin:0">${d.lots.length ? `${d.lots.length} produit${d.lots.length > 1 ? 's' : ''} · ` : ''}à garder jusqu’au ${esc(dateFr(d.keep_until, { day: 'numeric', month: 'short', year: 'numeric' }))}</span>
                ${hits.length ? `<span class="caption" style="margin:0;color:var(--ink)">${hits.slice(0, 3).map((l) => `${esc(l.product)}${l.lot ? ` · lot ${esc(l.lot)}` : ''}`).join(' — ')}</span>` : ''}
              </a>
            </div>`;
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
    blUrls = await api.signedUrls(list.flatMap((d) => blPhotos(d).map((p) => p.path))).catch(() => new Map());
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
    on(root, 'change', '#from, #to', () => {
      from = root.querySelector('#from').value; to = root.querySelector('#to').value;
      root.querySelectorAll('[data-period]').forEach((b) => b.setAttribute('aria-pressed', String(!from && !to && b.dataset.period === '')));
      draw();
    }),
    on(root, 'click', '[data-period]', (e, b) => {
      const n = b.dataset.period;
      from = n ? new Date(Date.parse(`${today}T12:00:00Z`) - (Number(n) - 1) * 864e5).toISOString().slice(0, 10) : '';
      to = '';
      root.querySelector('#from').value = from; root.querySelector('#to').value = '';
      root.querySelectorAll('[data-period]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      draw();
    }),
    on(root, 'click', '[data-view]', (e, b) => {
      const d = list.find((x) => x.id === b.dataset.view);
      openViewer(blPhotos(d).map((p) => blUrls.get(p.path)).filter(Boolean), { title: `${nameOf(d)} · ${dateFr(d.received_on, { day: 'numeric', month: 'long' })}` });
    }),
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
      <header class="row-between sticky-head">
        <a href="#/livraisons" class="icon-btn" aria-label="Retour aux livraisons">${icon('back', 22, 2.2)}</a>
        ${canDelete ? `<button type="button" class="icon-btn danger" data-action="delete" aria-label="Supprimer la livraison">${icon('trash', 20)}</button>` : ''}
      </header>
      <h1 class="title">${id ? 'Livraison' : 'Nouvelle livraison'}</h1>
      <form id="dform" class="stack" style="gap:24px" novalidate autocomplete="off">
        <section class="card stack">
          <div id="bl-photos"></div>
          <div id="ai-msg"></div>
          <div id="label-photos"></div>
          <div id="ai-msg-labels"></div>
          <div class="stack-8">
            <label class="field" for="sup-input">Fournisseur *</label>
            <input class="input" id="sup-input" role="combobox" aria-autocomplete="list" aria-expanded="false" value="${esc(state.supplier.name)}" placeholder="Lu sur le bon, ou à saisir">
            <div id="sup-list"></div>
            <span class="caption" id="sup-hint" style="margin:0"></span>
          </div>
          <div class="field">Date de réception
            <div class="row" style="gap:8px">
              <input class="input grow" type="date" name="received_on" value="${esc(state.received_on)}" max="${today}" aria-label="Date de réception">
              <button type="button" class="chip" data-action="today" style="min-height:var(--field-h)">Aujourd’hui</button>
            </div>
          </div>
        </section>

        <section class="card stack">
          <div id="kind" class="field"></div>
          <div class="stack-8">
            <div class="row-between"><span class="field" style="margin:0">Produits (facultatif)</span><button type="button" class="chip" data-action="add-lot">${icon('plus', 16, 2.4)}Ajouter</button></div>
            <div id="lots" class="stack-8"></div>
          </div>
          <p class="notice" style="background:var(--cream);margin:0" id="keep"></p>
        </section>

        <details class="card" style="padding-top:8px;padding-bottom:8px">
          <summary class="disclosure">Initiales et notes</summary>
          <div class="stack" style="padding-top:8px">
            <label class="field">Reçu par<input class="input" name="initials" maxlength="12" value="${esc(state.initials)}" placeholder="Vos initiales"></label>
            <label class="field">Notes<textarea class="textarea" name="notes" rows="2" style="min-height:72px" placeholder="Ex. livraison incomplète, avoir demandé">${esc(state.notes)}</textarea></label>
          </div>
        </details>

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
          ${all.map((p, n) => `<div class="thumb">${p.src ? `<button type="button" class="thumb-open" data-open="${kind}:${n}" aria-label="Voir la photo en grand"><img src="${esc(p.src)}" alt=""></button>` : ''}<button type="button" class="thumb-x" data-photo-x="${p.key}" aria-label="Retirer la photo">${icon('close', 14, 2.6)}</button></div>`).join('')}
          <label class="thumb thumb-add">${icon('camera', 22)}<span>Ajouter</span>
            <input type="file" accept="image/*" capture="environment" multiple data-add="${kind}" class="sr-only"></label>
        </div>
        <span class="caption" style="margin:0">${hint}</span>
      </div>`;
  };
  const drawPhotos = () => {
    const bl = state.photos.some((p) => p.kind === 'bl') || state.pending.some((p) => p.kind === 'bl');
    root.querySelector('#bl-photos').innerHTML = bl
      ? photoGroup('bl', 'Bon de livraison', 'Une photo par page. Ajoutez les pages suivantes au besoin.')
      : `<label class="scan-btn">${icon('camera', 28)}<span><strong>Scanner le bon de livraison</strong><span class="caption" style="margin:0;display:block">L’IA lit le fournisseur, la date et les produits</span></span>
          <input type="file" accept="image/*" capture="environment" multiple data-add="bl" class="sr-only"></label>`;
    root.querySelector('#label-photos').innerHTML = hasLabels()
      ? photoGroup('label', 'Étiquettes produits', 'N° de lot et date limite lisibles ; pensez aux couvercles (conserves, surgelés, sous-vide).')
      : `<label class="scan-btn scan-btn-alt">${icon('camera', 24)}<span><strong>Scanner les étiquettes</strong><span class="caption" style="margin:0;display:block">Facultatif. L’IA relève les n° de lot et les DLC ou DDM</span></span>
          <input type="file" accept="image/*" capture="environment" multiple data-add="label" class="sr-only"></label>`;
  };
  const hasLabels = () => state.photos.some((p) => p.kind === 'label') || state.pending.some((p) => p.kind === 'label');

  // ——— Lots ———
  const dateLabel = (l) => (l.date_type === 'ddm' ? 'DDM' : l.date_type === 'dlc' ? 'DLC' : 'Date limite');
  const lotRow = (l, i) => {
    const detail = hasLabels() || l.lot || l.date;
    return `
    <div class="stack-8" data-lot="${i}" ${detail ? 'style="padding-bottom:8px;border-bottom:1px solid var(--line)"' : ''}>
      <div class="row" style="gap:8px">
        <input class="input grow" data-l="product" value="${esc(l.product ?? '')}" placeholder="Ex. Beurre doux" aria-label="Produit ${i + 1}">
        <button type="button" class="icon-btn danger" style="flex:none" data-del-lot="${i}" aria-label="Retirer ${esc(l.product || 'ce produit')}">${icon('trash', 18)}</button>
      </div>
      ${detail ? `<div class="grid-2">
        <label class="field">N° de lot<input class="input" data-l="lot" value="${esc(l.lot ?? '')}" placeholder="Facultatif"></label>
        <label class="field">${dateLabel(l)}<input class="input" type="date" data-l="date" value="${esc(l.date ?? '')}"></label>
      </div>` : ''}
    </div>`;
  };
  const drawLots = () => {
    root.querySelector('#lots').innerHTML = state.lots.length ? state.lots.map(lotRow).join('') : '<p class="muted" style="margin:0;font-size:14px">Lus sur le bon, ou à ajouter si vous le souhaitez.</p>';
    root.querySelector('#kind').innerHTML = `Type de produits livrés *
      <div class="chips" role="group" aria-label="Type de produits">${[['frais', 'Frais / périssables'], ['longue', 'Longue conservation'], ['mixte', 'Les deux']].map(([k, l]) => `<button type="button" class="chip" data-kind="${k}" aria-pressed="${state.kind === k}">${l}</button>`).join('')}</div>`;
    drawKeep();
  };
  // La durée suit le type déclaré : frais = 6 mois ; longue conservation ou les deux = 5 ans.
  // Un lot déjà saisi avec sa date (anciennes fiches) garde sa date.
  const lotsForSave = () => state.lots.filter((l) => (l.product ?? '').trim()).map((l) => ({
    product: l.product.trim(), catalog_item_id: l.catalog_item_id ?? null, lot: (l.lot ?? '').trim() || null,
    date_type: l.date ? (l.date_type || (state.kind === 'frais' ? 'dlc' : 'ddm')) : null, date: l.date || null, category: state.kind === 'frais' ? 'frais' : state.kind ? 'longue' : (l.category || 'longue'),
  }));
  const drawKeep = () => {
    const k = keepUntil(state.received_on, state.kind || null, lotsForSave());
    root.querySelector('#keep').innerHTML = `${icon('calendar', 18)}<span>Bon à conserver jusqu’au <strong>${esc(dateFr(k))}</strong>${state.kind ? '' : ' (5 ans tant que le type n’est pas précisé)'}.</span>`;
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
      if (kind === 'label') drawLots(); // affiche les champs lot et date
      if (files.length) readWithAi(kind); // lecture automatique du bon ou des étiquettes
    }),
    on(root, 'click', '[data-open]', (e, b) => {
      const [kind, n] = b.dataset.open.split(':');
      const srcs = [...state.photos.filter((p) => p.kind === kind).map((p) => urls.get(p.path)), ...state.pending.filter((p) => p.kind === kind).map((p) => p.url)].filter(Boolean);
      openViewer(srcs, { start: Number(n), title: kind === 'bl' ? 'Bon de livraison' : 'Étiquette' });
    }),
    on(root, 'click', '[data-photo-x]', (e, b) => {
      const [t, key] = b.dataset.photoX.split(':');
      if (t === 'p') state.pending = state.pending.filter((p) => p.key !== key);
      else { const p = state.photos.find((x) => x.id === key); state.photos = state.photos.filter((x) => x.id !== key); if (p) state.removed.push(p); }
      drawPhotos();
      drawLots();
    }),
    on(root, 'click', '[data-kind]', (e, b) => { state.kind = b.dataset.kind; drawLots(); }),
    on(root, 'click', '[data-action=add-lot]', () => { state.lots.push({ product: '' }); drawLots(); root.querySelector(`[data-lot="${state.lots.length - 1}"] [data-l="product"]`)?.focus(); }),
    on(root, 'click', '[data-del-lot]', (e, b) => { state.lots.splice(Number(b.dataset.delLot), 1); drawLots(); }),
    on(root, 'input', '[data-l]', (e, el) => { state.lots[Number(el.closest('[data-lot]').dataset.lot)][el.dataset.l] = el.value; el.classList.remove('warn'); if (el.dataset.l !== 'product' && el.dataset.l !== 'lot') drawKeep(); }),
    on(root, 'change', 'select[data-l], input[type=date][data-l]', (e, el) => { state.lots[Number(el.closest('[data-lot]').dataset.lot)][el.dataset.l] = el.value; drawKeep(); }),
    on(root, 'change', '[name=received_on]', (e, el) => { state.received_on = el.value || today; drawKeep(); }),
    on(root, 'click', '[data-action=today]', () => { state.received_on = today; form.received_on.value = today; drawKeep(); }),
    on(root, 'click', '[data-action=delete]', () => remove()),
  ];

  const readWithAi = async (kind) => {
    const msg = root.querySelector(kind === 'bl' ? '#ai-msg' : '#ai-msg-labels');
    const blobs = state.pending.filter((p) => p.kind === kind).map((p) => p.blob);
    try {
      for (const p of state.photos.filter((x) => x.kind === kind)) { const u = urls.get(p.path); if (u) blobs.push(await (await fetch(u)).blob()); }
    } catch { /* photos déjà enregistrées illisibles : on lit les nouvelles */ }
    if (!blobs.length) { msg.innerHTML = notice('warn', kind === 'bl' ? 'Scannez d’abord le bon de livraison.' : 'Ajoutez d’abord une photo d’étiquette.'); return; }
    msg.innerHTML = `<p class="notice" style="background:var(--cream);margin:0">${icon('clock', 18)}<span>Lecture ${kind === 'bl' ? 'du bon de livraison' : 'des étiquettes'}… (jusqu’à une minute)</span></p>`;
    try {
      const images = await Promise.all(blobs.slice(0, 8).map(async (b) => ({ data: await blobToBase64(b), type: 'image/jpeg' })));
      const r = await api.read(images);
      // Sur une étiquette, le nom imprimé est souvent le fabricant : fournisseur et date viennent du bon seulement.
      if (kind === 'bl' && r.supplier_name && !state.supplier.id) { supInput.value = r.supplier_name; chooseSupplier(r.supplier_name); }
      // Date lue retenue seulement si plausible (7 derniers jours) ; sinon on garde aujourd'hui.
      const weekAgo = new Date(Date.parse(`${today}T12:00:00Z`) - 7 * 864e5).toISOString().slice(0, 10);
      if (kind === 'bl' && r.delivery_date && r.delivery_date <= today && r.delivery_date >= weekAgo) { state.received_on = r.delivery_date; form.received_on.value = r.delivery_date; }
      const { lots, added, completed } = mergeReadLots(state.lots, r.lots);
      state.lots = lots;
      if (!state.kind && r.lots.length) {
        const cats = new Set(r.lots.map((l) => l.category));
        state.kind = cats.size > 1 ? 'mixte' : cats.has('frais') ? 'frais' : 'longue';
      }
      drawLots();
      const s = (n) => (n > 1 ? 's' : '');
      if (kind === 'label') {
        const found = r.lots.filter((l) => l.lot || l.date).length;
        msg.innerHTML = found
          ? notice('ok', `${found} étiquette${s(found)} lue${s(found)} : ${[completed && `${completed} produit${s(completed)} complété${s(completed)}`, added && `${added} ajouté${s(added)}`].filter(Boolean).join(', ') || 'déjà notées'}. Vérifiez les n° de lot et les dates.`)
          : notice('warn', 'Aucun n° de lot ni date lisible. Reprenez la photo de plus près, ou saisissez-les.');
      } else {
        const who = state.supplier.name ? `Fournisseur : ${state.supplier.name}. ` : 'Fournisseur non lu : saisissez-le. ';
        msg.innerHTML = notice(added || state.supplier.name ? 'ok' : 'warn', `${who}${added
          ? `${added} produit${s(added)} ajouté${s(added)}.`
          : 'Aucun produit lisible.'}`);
      }
    } catch (err) {
      msg.innerHTML = notice('alert', `Lecture impossible : ${message(err)} ${kind === 'bl' ? 'Saisissez le fournisseur à la main.' : 'Saisissez les lots à la main.'}`);
    }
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
    state.initials = form.initials.value.trim();
    state.notes = form.notes.value.trim();
    const problems = [];
    if (!supInput.value.trim()) { supInput.classList.add('warn'); problems.push('le fournisseur'); }
    if (!state.kind) problems.push('le type de produits livrés');
    if (!state.photos.length && !state.pending.length) problems.push('la photo du bon de livraison');
    if (problems.length) { msg.innerHTML = notice('alert', `À compléter : ${problems.join(', ')}.`); msg.scrollIntoView({ block: 'center' }); return; }

    const btn = form.querySelector('#save');
    btn.disabled = true;
    btn.textContent = 'Enregistrement…';
    keepInitials(state.initials);
    try {
      if (!state.supplier.id) state.supplier = { ...state.supplier, ...(await suppliersApi.ensure(supInput.value.trim())) };
      const row = await api.save(id, {
        supplier_id: state.supplier.id, received_on: state.received_on, kind: state.kind || null,
        initials: state.initials || null, notes: state.notes || null,
      }, lotsForSave());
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
