// Import d'une facture fournisseur : l'IA lit le document et préremplit des fiches que l'équipe corrige avant d'enregistrer.
import { callFunction, catalog as api, message, suppliers as suppliersApi } from '../lib/api.js';
import { combo } from '../lib/combo.js';
import { esc, notice, toast } from '../lib/dom.js';
import { parseNumber, parsePrice, pct, priceEuros, priceToInput } from '../lib/format.js';
import { icon } from '../lib/icons.js';
import { basePriceCents, baseLabel, buildProposals, resolveInvoiceSupplier } from '../lib/invoice.js';
import { supplierSuggestions } from '../lib/shopping.js';
import { openSheet } from '../lib/sheet.js';
import { normalizeName, supplierKey } from '../lib/text.js';
import { PACK_UNITS, unitLabel } from '../lib/units.js';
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
const qtyInput = (q) => (q ? String(q).replace('.', ',') : '');
const frDate = (d) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }) : null);

/** Valeurs saisies d'une fiche → nombres (null si vide, NaN si invalide). */
function readForm(f) {
  return { name: f.name.trim(), pack_qty: parseNumber(f.pack_qty), pack_unit: f.pack_unit || null, price: f.price.trim() === '' ? null : parsePrice(f.price), notes: f.notes.trim() };
}
function problems(c) {
  const v = readForm(c.form);
  const out = [];
  if (c.kind === 'create' && !v.name) out.push('name');
  if (!(v.pack_qty > 0)) out.push('pack_qty');
  if (!v.pack_unit) out.push('pack_unit');
  if (v.price === null || Number.isNaN(v.price)) out.push('price');
  return out;
}

export function openInvoiceImport(items, suppliers, onDone) {
  let invoice = null;
  let supplier = null;
  let cards = [];

  const s = openSheet({
    title: 'Importer une facture',
    labelledIcon: `<span class="badge-icon m-prices" style="width:40px;height:40px">${icon('upload', 20)}</span>`,
    body: `
      <p class="muted" style="margin:0;font-size:14px">PDF ou photo d’une facture. L’IA préremplit les fiches : vous les corrigez si besoin, rien n’est enregistré avant de valider.</p>
      <label class="field">Facture<input class="input" type="file" accept="${ACCEPT}" id="inv-file"></label>
      <div id="inv-msg"></div>
      <div id="inv-head" class="stack"></div>
      <div id="inv-review" class="stack" style="gap:24px"></div>`,
    foot: '<button type="button" class="btn" data-close>Annuler</button><button type="button" class="btn btn-primary" data-apply disabled>Enregistrer</button>',
  });
  const msg = s.el.querySelector('#inv-msg');
  const head = s.el.querySelector('#inv-head');
  const review = s.el.querySelector('#inv-review');
  const applyBtn = s.el.querySelector('[data-apply]');

  // ——— Fournisseur, avec autocomplétion ———
  const drawHead = () => {
    const date = frDate(invoice.invoice_date);
    head.innerHTML = `
      <div class="stack-8">
        <label class="field" for="inv-supplier">Fournisseur</label>
        <input class="input" id="inv-supplier" role="combobox" aria-autocomplete="list" aria-expanded="false" autocomplete="off" value="${esc(supplier.name)}" placeholder="Nom du fournisseur">
        <div id="inv-sup-list"></div>
        <span class="caption" id="inv-sup-hint" style="margin:0"></span>
      </div>`;
    const input = head.querySelector('#inv-supplier');
    const hint = () => {
      head.querySelector('#inv-sup-hint').textContent = `${supplier.isNew ? 'Nouveau fournisseur : il sera ajouté à la liste.' : supplier.id ? 'Fournisseur enregistré.' : 'Indiquez le fournisseur.'}${date ? ` Facture ${invoice.invoice_number ? `n° ${invoice.invoice_number} ` : ''}du ${date}.` : ''}`;
    };
    const choose = (name) => {
      const next = resolveInvoiceSupplier(name, suppliers);
      const changed = next.id !== supplier.id || next.name !== supplier.name;
      supplier = next;
      input.value = supplier.name || name;
      hint();
      if (changed) build(); // les correspondances dépendent du fournisseur
    };
    combo(input, head.querySelector('#inv-sup-list'),
      (typed) => supplierSuggestions(typed, { suppliers, history: [] }).map((x) => ({ ...x, html: `<span>${esc(x.name)}</span>` })),
      (x) => choose(x.name));
    input.addEventListener('change', () => choose(input.value));
    hint();
  };

  // ——— Fiches préremplies ———
  const build = () => {
    cards = buildProposals(invoice, items, supplier).map((p) => {
      const l = p.line;
      const kind = p.target ? 'update' : 'create';
      const reason = !l.is_ingredient ? 'hors ingrédients' : p.unchanged ? 'prix inchangé' : p.newPriceCents === null ? 'prix illisible' : '';
      return {
        ...p, kind, reason, kept: p.action !== 'ignore',
        form: {
          name: kind === 'update' ? p.target.ingredient_name : l.clean_name,
          pack_qty: qtyInput(l.pack_qty ?? (p.target?.pack_qty ?? null)),
          pack_unit: l.pack_unit ?? p.target?.pack_unit ?? '',
          price: priceToInput(p.newPriceCents),
          notes: [l.brand, invoice.invoice_date ? `Facture du ${frDate(invoice.invoice_date)}` : ''].filter(Boolean).join(' · '),
        },
      };
    });
    draw();
  };

  const compareHtml = (c) => {
    const v = readForm(c.form);
    const nb = basePriceCents(Number.isNaN(v.price) ? null : v.price, v.pack_qty, v.pack_unit);
    if (c.kind === 'create') return nb === null ? '' : `≈ <strong>${esc(priceEuros(nb))}</strong> HT ${esc(baseLabel(v.pack_unit))}`;
    const t = c.target;
    const ob = basePriceCents(t.price_ht_cents, Number(t.pack_qty), t.pack_unit);
    const now = `Actuellement : ${esc(packLabel(t))} à ${esc(priceEuros(t.price_ht_cents))}${ob !== null ? ` (${esc(priceEuros(ob))} ${esc(baseLabel(t.pack_unit))})` : ''}`;
    if (nb === null || ob === null || baseLabel(v.pack_unit) !== baseLabel(t.pack_unit)) return now;
    const ch = ob > 0 ? ((nb - ob) / ob) * 100 : null;
    const cls = ch === null || Math.abs(ch) < 0.5 ? '' : ch > 0 ? 'pill-alert' : 'pill-ok';
    return `${now}<br>Facture : <strong>${esc(priceEuros(nb))}</strong> ${esc(baseLabel(v.pack_unit))} ${ch === null ? '' : `<span class="pill ${cls}">${ch > 0 ? '+' : ''}${esc(pct(ch))}</span>`}`;
  };

  const card = (c, i) => {
    const l = c.line;
    const bad = c.showErrors ? problems(c) : [];
    const w = (k) => (bad.includes(k) ? 'warn' : '');
    const warn = c.warnings.map((x) => `<span class="pill pill-warn">${esc(x)}</span>`).join('');
    return `
      <article class="stack" data-card="${i}" style="background:var(--cream);border-radius:var(--r-md);padding:16px;gap:12px">
        <div class="row-between" style="align-items:flex-start;gap:8px">
          <div class="stack-8" style="gap:2px;min-width:0">
            <strong style="font-size:16px">${c.kind === 'update' ? esc(c.target.ingredient_name) : 'Nouvelle référence'}</strong>
            <span class="caption" style="margin:0">Sur la facture : ${esc(l.label)}${l.sold_qty ? ` · ${esc(qtyInput(l.sold_qty))} facturé${l.sold_qty > 1 ? 's' : ''}` : ''}</span>
          </div>
          <button type="button" class="icon-btn danger" style="background:var(--paper)" data-drop="${i}" aria-label="Ne pas reprendre « ${esc(l.label)} »">${icon('trash', 18)}</button>
        </div>
        ${warn ? `<div class="chips" style="gap:6px">${warn}</div>` : ''}
        <div class="stack-8">
          <label class="field" for="ref-${i}">${c.kind === 'update' ? 'Référence du catalogue mise à jour' : 'Associer à une référence existante (facultatif)'}</label>
          <input class="input" id="ref-${i}" data-ref="${i}" role="combobox" aria-autocomplete="list" aria-expanded="false" autocomplete="off"
            value="${c.kind === 'update' ? esc(c.target.ingredient_name) : ''}" placeholder="Rechercher une référence…">
          <div data-ref-list="${i}"></div>
          ${c.kind === 'update'
            ? `<span class="caption" style="margin:0">${esc(c.target.supplier ?? 'Fournisseur ?')} · actuellement ${esc(packLabel(c.target))} · <button type="button" class="link-btn" data-new="${i}">Créer une nouvelle référence à la place</button></span>`
            : '<span class="caption" style="margin:0">Sinon, une nouvelle référence est créée avec les champs ci-dessous.</span>'}
        </div>
        ${c.kind === 'create' ? `<label class="field">Ingrédient<input class="input ${w('name')}" data-f="name" value="${esc(c.form.name)}"></label>` : ''}
        <div class="grid-2">
          <label class="field">Conditionnement<input class="input ${w('pack_qty')}" data-f="pack_qty" inputmode="decimal" value="${esc(c.form.pack_qty)}" placeholder="Ex. 6"></label>
          <label class="field">Unité<select class="select ${w('pack_unit')}" data-f="pack_unit"><option value="">—</option>${PACK_UNITS.map((u) => `<option value="${u}" ${c.form.pack_unit === u ? 'selected' : ''}>${esc(unitLabel(u))}</option>`).join('')}</select></label>
        </div>
        <label class="field">Prix HT (€)<input class="input ${w('price')}" data-f="price" inputmode="decimal" value="${esc(c.form.price)}" placeholder="À renseigner"></label>
        ${c.kind === 'create' ? `<label class="field">Notes d’achat<input class="input" data-f="notes" value="${esc(c.form.notes)}" placeholder="Marque, référence fournisseur…"></label>` : ''}
        ${c.otherSupplier && c.kind === 'create' ? `<p class="caption" style="margin:0">Existe aussi chez ${esc(c.otherSupplier.supplier ?? 'un autre fournisseur')} : cette fiche crée la référence chez ${esc(supplier.name || 'ce fournisseur')}.</p>` : ''}
        <p class="caption" data-cmp style="margin:0;line-height:20px">${compareHtml(c)}</p>
      </article>`;
  };

  const refSuggestions = (typed) => {
    const q = normalizeName(typed);
    const sk = supplierKey(supplier?.name ?? '');
    const same = (it) => (supplier?.id ? it.supplier_id === supplier.id : sk && supplierKey(it.supplier) === sk);
    return items
      .filter((it) => !q || normalizeName(it.ingredient_name).includes(q) || normalizeName(it.purchase_notes ?? '').includes(q))
      .sort((a, b) => Number(same(b)) - Number(same(a)) || a.ingredient_name.localeCompare(b.ingredient_name, 'fr'))
      .slice(0, 8)
      .map((it) => ({ it, html: `<span>${esc(it.ingredient_name)}</span><span class="caption" style="margin:0">${esc(it.supplier ?? '—')} · ${esc(packLabel(it))}${it.price_ht_cents !== null && it.price_ht_cents !== undefined ? ` · ${esc(priceEuros(it.price_ht_cents))}` : ''}</span>` }));
  };
  /** Associe une ligne de facture à une autre référence : le conditionnement et le prix de la facture restent proposés. */
  const linkTo = (c, it) => {
    c.target = it;
    c.kind = 'update';
    c.otherSupplier = null;
    c.warnings = c.warnings.filter((w) => w !== 'Unité différente de la référence');
    c.form.name = it.ingredient_name;
    if (!c.form.pack_unit) c.form.pack_unit = it.pack_unit ?? '';
    if (!c.form.pack_qty && it.pack_qty) c.form.pack_qty = qtyInput(it.pack_qty);
  };
  const bindRefs = () => {
    review.querySelectorAll('[data-ref]').forEach((input) => {
      const c = cards[Number(input.dataset.ref)];
      combo(input, review.querySelector(`[data-ref-list="${input.dataset.ref}"]`), refSuggestions, (x) => { linkTo(c, x.it); draw(); });
    });
  };

  const draw = () => {
    const kept = cards.map((c, i) => [c, i]).filter(([c]) => c.kept);
    const updates = kept.filter(([c]) => c.kind === 'update');
    const creates = kept.filter(([c]) => c.kind === 'create');
    const dropped = cards.map((c, i) => [c, i]).filter(([c]) => !c.kept && !c.saved);
    review.innerHTML = `
      ${updates.length ? `<section class="stack"><h3 class="label">À mettre à jour · ${updates.length}</h3>${updates.map(([c, i]) => card(c, i)).join('')}</section>` : ''}
      ${creates.length ? `<section class="stack"><h3 class="label">Nouvelles références · ${creates.length}</h3>${creates.map(([c, i]) => card(c, i)).join('')}
        <p class="caption" style="margin:0">Leurs allergènes seront à renseigner ensuite : elles apparaîtront dans « Allergènes à vérifier ».</p></section>` : ''}
      ${!kept.length ? notice('ok', 'Rien à enregistrer pour cette facture.') : ''}
      ${dropped.length ? `<details ${kept.length ? '' : 'open'}><summary class="label" style="min-height:44px;display:flex;align-items:center;cursor:pointer">Lignes non reprises · ${dropped.length}</summary>
        <div class="list" style="padding:0">${dropped.map(([c, i]) => `
          <div class="row-between" style="padding:8px 0;gap:8px"><span class="stack-8" style="gap:2px;min-width:0"><span style="font-size:14px">${esc(c.line.label)}</span>${c.reason ? `<span class="caption" style="margin:0">${esc(c.reason)}</span>` : ''}</span>
          <button type="button" class="chip" data-keep="${i}">Reprendre</button></div>`).join('')}</div></details>` : ''}`;
    bindRefs();
    syncButton();
  };

  const syncButton = () => {
    const n = cards.filter((c) => c.kept).length;
    applyBtn.disabled = n === 0;
    applyBtn.textContent = n ? `Enregistrer (${n})` : 'Enregistrer';
  };

  const onField = (e) => {
    const f = e.target.closest('[data-f]');
    if (!f) return;
    const el = f.closest('[data-card]');
    const c = cards[Number(el.dataset.card)];
    c.form[f.dataset.f] = f.value;
    f.classList.remove('warn');
    el.querySelector('[data-cmp]').innerHTML = compareHtml(c);
  };
  review.addEventListener('input', onField);
  review.addEventListener('change', onField);
  review.addEventListener('click', (e) => {
    const nw = e.target.closest('[data-new]');
    if (nw) {
      const c = cards[Number(nw.dataset.new)];
      c.target = null; c.kind = 'create'; c.form.name = c.line.clean_name;
      draw();
      review.querySelector(`[data-card="${nw.dataset.new}"] [data-f="name"]`)?.focus();
      return;
    }
    const drop = e.target.closest('[data-drop]');
    if (drop) { cards[Number(drop.dataset.drop)].kept = false; draw(); return; }
    const keep = e.target.closest('[data-keep]');
    if (keep) { cards[Number(keep.dataset.keep)].kept = true; draw(); s.el.querySelector(`[data-card="${keep.dataset.keep}"]`)?.scrollIntoView({ block: 'center' }); }
  });

  s.el.querySelector('#inv-file').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    head.innerHTML = ''; review.innerHTML = ''; cards = []; syncButton();
    if (!file) return;
    if (file.size > MAX) { msg.innerHTML = notice('alert', message({ code: 'file_too_large' })); return; }
    msg.innerHTML = `<p class="notice" style="background:var(--cream);margin:0">${icon('clock', 18)}<span>Lecture de la facture… (jusqu’à une minute)</span></p>`;
    try {
      const data = await toBase64(file);
      ({ invoice } = await callFunction('parse-invoice', { file: data, type: file.type || 'application/pdf', name: file.name }));
      supplier = resolveInvoiceSupplier(invoice.supplier_name ?? '', suppliers);
      msg.innerHTML = '';
      drawHead();
      build();
    } catch (err) {
      msg.innerHTML = notice('alert', message(err));
    }
  });

  applyBtn.addEventListener('click', async () => {
    const chosen = cards.filter((c) => c.kept);
    chosen.forEach((c) => { c.showErrors = true; });
    const incomplete = chosen.filter((c) => problems(c).length);
    if (incomplete.length) {
      draw();
      msg.innerHTML = notice('alert', `${incomplete.length} fiche${incomplete.length > 1 ? 's' : ''} incomplète${incomplete.length > 1 ? 's' : ''} : complétez les champs en jaune, ou retirez la ligne avec la poubelle.`);
      s.el.querySelector('[data-card] .warn')?.scrollIntoView({ block: 'center' });
      return;
    }
    if (chosen.some((c) => c.kind === 'create') && !supplier.name.trim()) { msg.innerHTML = notice('alert', 'Indiquez le fournisseur.'); return; }
    msg.innerHTML = '';
    applyBtn.disabled = true;
    let updated = 0, created = 0;
    try {
      const supplierId = supplier.id ?? (supplier.name.trim() ? (await suppliersApi.ensure(supplier.name)).id : null);
      for (const c of chosen) {
        const v = readForm(c.form);
        const fields = { price_ht_cents: v.price, pack_qty: v.pack_qty, pack_unit: v.pack_unit };
        if (c.kind === 'update') await api.save({ id: c.target.id, ...fields });
        else await api.save({ ingredient_name: v.name, supplier_id: supplierId, purchase_notes: v.notes || null, ...fields });
        if (c.kind === 'update') updated++; else created++;
        c.kept = false; c.saved = true; // jamais enregistrée deux fois, même après une erreur
      }
      s.close();
      await onDone();
      toast([updated && `${updated} prix mis à jour`, created && `${created} référence${created > 1 ? 's' : ''} ajoutée${created > 1 ? 's' : ''}`].filter(Boolean).join(' · '));
    } catch (err) {
      msg.innerHTML = notice('alert', `${updated + created} fiche(s) enregistrée(s) avant l’erreur : ${message(err)}`);
      await onDone();
      draw();
    }
  });
}
