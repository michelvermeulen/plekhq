// Import d'une facture fournisseur : l'IA lit le document, l'équipe valide ligne par ligne.
import { callFunction, catalog as api, message, suppliers as suppliersApi } from '../lib/api.js';
import { esc, notice, toast } from '../lib/dom.js';
import { pct, priceEuros } from '../lib/format.js';
import { icon } from '../lib/icons.js';
import { baseLabel, buildProposals, resolveInvoiceSupplier, toCatalogFields } from '../lib/invoice.js';
import { openSheet } from '../lib/sheet.js';
import { unitLabel } from '../lib/units.js';
import { packLabel } from './catalog.js';

const ACCEPT = 'application/pdf,image/jpeg,image/png,image/webp';
const MAX = 8 * 1024 * 1024;

function toBase64(file) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(',')[1] ?? '');
    r.onerror = () => reject(r.error);
    r.readAsDataURL(file);
  });
}

const pack = (q, u) => (q && u ? `${String(q).replace('.', ',')} ${unitLabel(u, Number(q))}` : 'conditionnement ?');
const frDate = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : 'date illisible');

export function openInvoiceImport(items, suppliers, onDone) {
  let invoice = null;
  let supplier = null;
  let proposals = [];

  const s = openSheet({
    title: 'Importer une facture',
    labelledIcon: `<span class="badge-icon m-prices" style="width:40px;height:40px">${icon('upload', 20)}</span>`,
    body: `
      <p class="muted" style="margin:0;font-size:14px">PDF ou photo d’une facture. L’IA lit les lignes et propose les mises à jour : rien n’est enregistré avant votre validation.</p>
      <label class="field">Facture<input class="input" type="file" accept="${ACCEPT}" id="inv-file"></label>
      <div id="inv-msg"></div>
      <div id="inv-review" class="stack"></div>`,
    foot: '<button type="button" class="btn" data-close>Annuler</button><button type="button" class="btn btn-primary" data-apply disabled>Appliquer</button>',
  });
  const msg = s.el.querySelector('#inv-msg');
  const review = s.el.querySelector('#inv-review');
  const applyBtn = s.el.querySelector('[data-apply]');

  const recompute = () => {
    proposals = buildProposals(invoice, items, supplier).map((p) => ({ ...p, name: p.line.clean_name }));
    draw();
  };

  const row = (p) => {
    const l = p.line;
    const warn = p.warnings.map((w) => `<span class="pill pill-warn">${esc(w)}</span>`).join('');
    if (p.action === 'update') {
      const t = p.target;
      const up = p.change !== null && p.change > 0;
      const variation = p.change === null ? '' : `<span class="pill ${Math.abs(p.change) < 0.5 ? '' : up ? 'pill-alert' : 'pill-ok'}">${p.change > 0 ? '+' : ''}${esc(pct(p.change))}</span>`;
      const prices = p.oldBase !== null && p.newBase !== null
        ? `${esc(priceEuros(p.oldBase))} → <strong>${esc(priceEuros(p.newBase))}</strong> ${esc(baseLabel(l.pack_unit))}`
        : `${esc(priceEuros(t.price_ht_cents))} → <strong>${esc(priceEuros(p.newPriceCents))}</strong>`;
      const packChange = (Number(t.pack_qty) !== l.pack_qty || t.pack_unit !== l.pack_unit) && l.pack_qty
        ? `<span class="caption" style="margin:0">Conditionnement : ${esc(packLabel(t))} → ${esc(pack(l.pack_qty, l.pack_unit))}</span>` : '';
      return `<label class="check" style="align-items:flex-start;padding:12px 0;border-top:1px solid var(--divider)">
        <input type="checkbox" data-pick="${p.index}" ${p.checked ? 'checked' : ''}>
        <span class="stack-8 grow" style="gap:4px;min-width:0">
          <span class="row-between" style="gap:8px;align-items:flex-start"><span>${esc(t.ingredient_name)}</span>${variation}</span>
          <span style="font-weight:400;font-size:14px">${prices}</span>
          ${packChange}
          <span class="caption" style="margin:0">Sur la facture : ${esc(l.label)}</span>
          ${warn ? `<span class="chips" style="gap:6px">${warn}</span>` : ''}
        </span></label>`;
    }
    return `<div class="check" style="align-items:flex-start;padding:12px 0;border-top:1px solid var(--divider)">
        <input type="checkbox" data-pick="${p.index}" ${p.checked ? 'checked' : ''} aria-label="Ajouter ${esc(p.name)}">
        <span class="stack-8 grow" style="gap:6px;min-width:0">
          <input class="input" data-name="${p.index}" value="${esc(p.name)}" aria-label="Nom de la nouvelle référence">
          <span style="font-weight:400;font-size:14px"><strong>${esc(priceEuros(p.newPriceCents))}</strong> HT · ${esc(pack(l.pack_qty, l.pack_unit))}${p.newBase !== null ? ` · ${esc(priceEuros(p.newBase))} ${esc(baseLabel(l.pack_unit))}` : ''}</span>
          <span class="caption" style="margin:0">Sur la facture : ${esc(l.label)}${l.brand ? ` · marque ${esc(l.brand)}` : ''}</span>
          ${p.otherSupplier ? `<span class="caption" style="margin:0">Existe aussi chez ${esc(p.otherSupplier.supplier ?? 'un autre fournisseur')} : une référence distincte sera créée pour ${esc(supplier.name || 'ce fournisseur')}.</span>` : ''}
          ${warn ? `<span class="chips" style="gap:6px">${warn}</span>` : ''}
        </span></div>`;
  };

  const draw = () => {
    const updates = proposals.filter((p) => p.action === 'update');
    const creates = proposals.filter((p) => p.action === 'create');
    const ignored = proposals.filter((p) => p.action === 'ignore');
    const reason = (p) => (!p.line.is_ingredient ? 'hors ingrédients' : p.unchanged ? 'prix inchangé' : 'prix illisible');
    review.innerHTML = `
      <div class="stat">
        <label class="field" style="color:var(--ink)">Fournisseur
          <input class="input" id="inv-supplier" value="${esc(supplier.name)}" placeholder="Nom du fournisseur"></label>
        <span class="caption" style="margin:0">${supplier.isNew ? 'Nouveau fournisseur : il sera ajouté à la liste.' : supplier.id ? 'Fournisseur déjà enregistré.' : 'Indiquez le fournisseur pour rapprocher les lignes.'} Facture ${esc(invoice.invoice_number ? `n° ${invoice.invoice_number} ` : '')}du ${esc(frDate(invoice.invoice_date))}.</span>
      </div>
      ${updates.length ? `<section class="stack-8"><h3 class="label">Prix à mettre à jour · ${updates.length}</h3><div>${updates.map(row).join('')}</div></section>` : ''}
      ${creates.length ? `<section class="stack-8"><h3 class="label">Nouvelles références · ${creates.length}</h3><div>${creates.map(row).join('')}</div>
        <p class="caption" style="margin:0">Leurs allergènes seront à renseigner : elles apparaîtront dans « Allergènes à vérifier ».</p></section>` : ''}
      ${!updates.length && !creates.length ? notice('ok', 'Rien à mettre à jour : les prix de cette facture sont déjà à jour.') : ''}
      ${ignored.length ? `<details><summary class="label" style="min-height:44px;display:flex;align-items:center;cursor:pointer">Lignes non reprises · ${ignored.length}</summary>
        <ul class="caption" style="margin:0;padding-left:18px">${ignored.map((p) => `<li>${esc(p.line.label)} — ${reason(p)}</li>`).join('')}</ul></details>` : ''}`;
    review.querySelector('#inv-supplier').addEventListener('change', (e) => {
      supplier = resolveInvoiceSupplier(e.target.value, suppliers);
      recompute();
    });
    syncButton();
  };

  const syncButton = () => {
    const n = proposals.filter((p) => p.checked && p.action !== 'ignore').length;
    applyBtn.disabled = n === 0;
    applyBtn.textContent = n ? `Appliquer (${n})` : 'Appliquer';
  };

  review.addEventListener('change', (e) => {
    const pick = e.target.closest('[data-pick]');
    if (pick) { proposals[Number(pick.dataset.pick)].checked = pick.checked; syncButton(); }
  });
  review.addEventListener('input', (e) => {
    const n = e.target.closest('[data-name]');
    if (n) proposals[Number(n.dataset.name)].name = n.value;
  });

  s.el.querySelector('#inv-file').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    review.innerHTML = '';
    if (!file) return;
    if (file.size > MAX) { msg.innerHTML = notice('alert', message({ code: 'file_too_large' })); return; }
    msg.innerHTML = `<p class="notice" style="background:var(--cream);margin:0">${icon('clock', 18)}<span>Lecture de la facture… (jusqu’à une minute)</span></p>`;
    try {
      const data = await toBase64(file);
      ({ invoice } = await callFunction('parse-invoice', { file: data, type: file.type || 'application/pdf', name: file.name }));
      supplier = resolveInvoiceSupplier(invoice.supplier_name ?? '', suppliers);
      msg.innerHTML = '';
      recompute();
    } catch (err) {
      msg.innerHTML = notice('alert', message(err));
    }
  });

  applyBtn.addEventListener('click', async () => {
    const chosen = proposals.filter((p) => p.checked && p.action !== 'ignore');
    if (chosen.some((p) => p.action === 'create' && !p.name.trim())) { msg.innerHTML = notice('alert', 'Donnez un nom à chaque nouvelle référence.'); return; }
    if (chosen.some((p) => p.action === 'create') && !supplier.name.trim()) { msg.innerHTML = notice('alert', 'Indiquez le fournisseur.'); return; }
    applyBtn.disabled = true;
    let updated = 0, created = 0;
    try {
      const supplierId = supplier.id ?? (supplier.name.trim() ? (await suppliersApi.ensure(supplier.name)).id : null);
      for (const p of chosen) {
        await api.save(toCatalogFields({ ...p, name: p.name.trim() }, supplierId, invoice.invoice_date));
        if (p.action === 'update') updated++; else created++;
        p.checked = false; p.action = 'done'; // jamais enregistrée deux fois, même après une erreur

      }
      s.close();
      await onDone();
      toast([updated && `${updated} prix mis à jour`, created && `${created} référence${created > 1 ? 's' : ''} ajoutée${created > 1 ? 's' : ''}`].filter(Boolean).join(' · '));
    } catch (err) {
      msg.innerHTML = notice('alert', `${updated + created} ligne(s) enregistrée(s) avant l’erreur : ${message(err)}`);
      await onDone();
      draw();
    }
  });
}
