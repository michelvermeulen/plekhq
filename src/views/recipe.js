import { callFunction, catalog as catalogApi, message, recipes as api } from '../lib/api.js';
import { lineCost, recipeCosts } from '../lib/costs.js';
import { drafts } from '../lib/drafts.js';
import { esc, notice, on, toast, uuid } from '../lib/dom.js';
import { centsToInput, dayMonthFr, euros, parseEuros, parseNumber, pct } from '../lib/format.js';
import { icon } from '../lib/icons.js';
import { formatNumber, scaleQty, scaleStep } from '../lib/scale.js';
import { confirmSheet, openSheet } from '../lib/sheet.js';
import { unitLabel } from '../lib/units.js';
import { packLabel } from './catalog.js';
import { saveDraft } from './recipes.js';

const VAT = [[null, 'À choisir'], [0.055, '5,5 %'], [0.1, '10 %'], [0.2, '20 %']];
const PRICE_FIELDS = ['vat_rate', 'price_base', 'coefficient', 'packaging_cents', 'labor_cents', 'other_cents', 'price_ttc_cents', 'public_name'];

export function qtyLabel(qty, unit) {
  if (qty === null || qty === undefined) return null;
  const n = formatNumber(qty);
  if (!unit) return n;
  return `${n} ${unitLabel(unit, qty)}`;
}

/** Fusionne une proposition IA en gardant les références choisies à la main si l'ingrédient reste compatible. */
export function mergeProposal(current, proposed) {
  return proposed.map((p) => {
    const same = current.find((c) => c.name.trim().toLowerCase() === p.name.trim().toLowerCase());
    return { ...p, catalog_item_id: same?.catalog_item_id ?? p.catalog_item_id ?? null };
  });
}

export async function renderRecipe(root, [id]) {
  let data, items, itemsById, m = 1, pricing, dirty = false, attemptId = uuid();

  root.innerHTML = '<main class="screen no-tabs"><p class="muted">Chargement…</p></main>';

  const load = async () => {
    const [d, list] = await Promise.all([api.get(id), catalogApi.list()]);
    data = d; items = list; itemsById = new Map(items.map((i) => [i.id, i]));
    dirty = false;
    if (data.recipe) {
      const dft = drafts.get(id);
      const src = dft && dft.baseVersion === data.recipe.version ? { ...data.recipe, ...dft.recipe } : data.recipe;
      pricing = Object.fromEntries(PRICE_FIELDS.map((k) => [k, src[k]]));
      if (dft && dft.baseVersion === data.recipe.version) { dirty = true; attemptId = dft.attemptId; }
    }
  };

  const draw = () => {
    const r = data.recipe;
    if (!r) {
      root.innerHTML = `<main class="screen no-tabs"><a href="#/recettes" class="btn">${icon('back', 18)}Recettes</a>${notice('alert', 'Cette fiche n’existe pas ou a été supprimée.')}</main>`;
      return;
    }
    const ings = data.ingredients;
    const draft = drafts.get(id);
    const view = { ...r, ...pricing };
    const costs = recipeCosts(view, ings, itemsById);
    const parts = r.yield_parts ? scaleQty(r.yield_parts, m) : null;

    // Allergènes déduits des ingrédients
    const contains = new Map(), traces = new Map(), unknown = [];
    for (const ing of ings) {
      const it = itemsById.get(ing.catalog_item_id);
      if (!it) { unknown.push({ ing, why: 'Aucune référence liée' }); continue; }
      if (!it.allergens_verified) unknown.push({ ing, why: 'Allergènes de la référence à vérifier', item: it });
      for (const a of it.catalog_allergens ?? []) {
        const target = a.status === 'present' ? contains : traces;
        if (!target.has(a.allergen)) target.set(a.allergen, { detail: new Set(), from: new Set() });
        if (a.detail) target.get(a.allergen).detail.add(a.detail);
        target.get(a.allergen).from.add(it.ingredient_name);
      }
    }
    for (const k of contains.keys()) traces.delete(k);
    const labelOf = (code) => ({ gluten: 'Gluten', crustaces: 'Crustacés', oeufs: 'Œufs', poissons: 'Poissons', arachides: 'Arachides', soja: 'Soja', lait: 'Lait', fruits_a_coque: 'Fruits à coque', celeri: 'Céleri', moutarde: 'Moutarde', sesame: 'Sésame', sulfites: 'Sulfites', lupin: 'Lupin', mollusques: 'Mollusques' }[code] ?? code);
    const allergenRows = (map, pillCls, pillText) => [...map.entries()].map(([code, v]) => `
      <div class="row-between" style="padding:8px 0"><span class="stack-8" style="gap:2px"><span class="strong">${esc(labelOf(code))}${v.detail.size ? ` (${esc([...v.detail].join(', '))})` : ''}</span>
      <span class="caption">${esc([...v.from].join(', '))}</span></span><span class="pill ${pillCls}">${pillText}</span></div>`).join('');

    const missingText = { reference: 'pas de référence', price: 'prix à renseigner', qty: 'quantité à préciser', pack: 'conditionnement à préciser', unit: 'unités incompatibles', yield: 'à préciser', vat: 'à choisir' };

    root.innerHTML = `
      <header class="page-head sticky-head">
        <a href="#/recettes" class="icon-btn" aria-label="Retour aux recettes">${icon('back', 22, 2.2)}</a>
        ${dirty || draft ? '<button type="button" class="btn btn-primary btn-sm" data-action="save">Enregistrer la fiche</button>'
          : `<span class="pill pill-blush">${r.online ? 'En ligne' : 'Enregistrée'} · version ${r.version}</span>`}
      </header>

      <main class="screen no-tabs" style="padding-top:8px">
        <div class="stack-8">
          <h1 class="display" style="font-size:32px;margin:0">${esc(r.title)}</h1>
          <span style="font-size:15px;color:var(--ink-soft)">${parts === null ? 'Rendement à préciser' : `${esc(formatNumber(parts))} part${parts > 1 ? 's' : ''}`}${r.yield_parts && m !== 1 ? ` (base ${esc(formatNumber(r.yield_parts))})` : ''}${pricing.price_ttc_cents ? ` · vendu ${esc(euros(pricing.price_ttc_cents))} TTC` : ''}</span>
        </div>

        <section class="cost-card" aria-label="Coût par part">
          <div class="stack-8" style="gap:6px">
            <span style="font-size:14px;color:#F6ECE4">Coût matière par part</span>
            <span class="display number" style="font-size:52px;line-height:1">${costs.materialPart === null ? '—' : esc(euros(Math.round(costs.materialPart)))}</span>
            ${costs.complete ? '' : '<span style="font-size:13px;color:var(--blush)">Calcul incomplet, voir plus bas</span>'}
          </div>
          <div class="cost-stats">
            <div><span>Coût matière</span><b class="number">${costs.materialPart !== null && costs.priceHT ? esc(pct(costs.materialPart / costs.priceHT * 100, 0)) : '—'}</b></div>
            <div><span>Marge brute</span><b class="number">${costs.marginHT === null ? '—' : esc(euros(Math.round(costs.marginHT)))}</b></div>
            <div class="on"><span>Coefficient</span><b class="number">${costs.materialPart && costs.priceHT ? `× ${esc(formatNumber(Math.round(costs.priceHT / costs.materialPart * 10) / 10))}` : '—'}</b></div>
          </div>
        </section>
        ${draft && !(dirty && draft.baseVersion === r.version) ? (draft.baseVersion !== null && draft.baseVersion < r.version
          ? notice('alert', `Vos modifications non enregistrées partent de la version ${draft.baseVersion}, mais la fiche est passée en version ${r.version} entre-temps. Ouvrez l’édition pour choisir quoi garder.`)
          : notice('warn', 'Des modifications de cette fiche ne sont pas encore enregistrées sur le serveur.'))
          + `<a class="btn" href="#/recettes/${id}/modifier">Reprendre les modifications</a>` : ''}
        ${dirty ? notice('warn', 'Modifications non enregistrées (gardées sur cet appareil) : touchez « Enregistrer la fiche ».') : ''}

        <section class="stack-8" aria-label="Multiplicateur de production">
          <h2 class="label">Produire</h2>
          <div class="row" style="gap:8px">
            ${[1, 2, 3].map((v) => `<button type="button" class="seg" data-mult="${v}" aria-pressed="${m === v}">×${v}</button>`).join('')}
            <label class="search grow" style="border-radius:999px;min-width:0;padding:0 12px"><span class="strong">×</span><input id="mult" inputmode="decimal" placeholder="libre" aria-label="Multiplicateur libre" value="${[1, 2, 3].includes(m) ? '' : esc(formatNumber(m))}"></label>
          </div>
        </section>

        <section class="stack">
          ${ings.length ? `<div class="card ing-card">
            <div class="row-between" style="align-items:baseline"><h2 class="heading">Ingrédients</h2>
              <span class="tnum" style="font-size:14px;color:var(--ink-soft)">${esc(euros(Math.round(costs.materialLot * m)))} la fournée</span></div>
            <div class="ing-row ing-head"><span>Ingrédient</span><span>Quantité</span><span>Coût HT</span></div>
            ${ings.map((i) => {
            const it = itemsById.get(i.catalog_item_id);
            const q = qtyLabel(scaleQty(i.qty, m), i.unit);
            const c = lineCost({ ...i, qty: scaleQty(i.qty, m) }, it); // coût HT de la ligne, pour la quantité produite
            return `<div class="ing-row">
              <span class="stack-8" style="gap:2px;min-width:0"><span>${esc(i.name)}</span>
              <span class="caption" style="margin:0">${it ? esc(`${it.supplier ?? 'Fournisseur ?'} · ${packLabel(it)}`) : 'Aucune référence liée'}</span></span>
              <span class="tnum">${q === null ? `<span class="pill pill-warn">${i.unit === 'pincee' ? 'Pincée' : 'À préciser'}</span>` : esc(q)}</span>
              <span class="tnum">${c.cents === undefined ? '—' : c.cents > 0 && c.cents < 0.5 ? '< 0,01 €' : esc(euros(Math.round(c.cents)))}</span>
            </div>`;
          }).join('')}</div>` : '<h2 class="heading">Ingrédients</h2><p class="card empty">Aucun ingrédient.</p>'}
          <div class="stack-8">
            <button type="button" class="btn btn-primary" data-action="ai">${icon('ai', 18)}Modifier avec l’IA</button>
            <a class="btn" href="#/recettes/${id}/modifier">${icon('edit', 18)}Modifier les ingrédients et quantités</a>
          </div>
        </section>

        <section class="stack">
          <h2 class="heading">Préparation</h2>
          <div class="card">
            ${(r.steps ?? []).length ? `<ol style="list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:12px;font-size:16px;line-height:22px">
              ${r.steps.map((s, n) => `<li class="row" style="align-items:flex-start"><span class="step-num">${n + 1}</span><span style="padding-top:3px">${esc(scaleStep(s, ings, m))}</span></li>`).join('')}</ol>`
              : '<p class="muted" style="margin:0">Aucune étape.</p>'}
            <p class="caption" style="margin:0">Les quantités chiffrées d’une étape sont recalculées quand elles désignent clairement un ingrédient. Durées et températures ne changent pas.</p>
          </div>
        </section>

        <section class="stack">
          <div class="row-between"><h2 class="heading">Coûts et prix</h2>${costs.complete ? '<span class="pill pill-ok">Complet</span>' : '<span class="pill pill-warn">Incomplet</span>'}</div>
          <div class="card" style="gap:16px">
            ${costs.missing.length ? notice('warn', 'Calcul incomplet : ' + costs.missing.map((x) => `${x.name} (${missingText[x.reason]})`).join(', ') + '.') : ''}
            <div class="grid-2">
              <div class="stat"><span class="caption strong">Matière HT / lot</span><span class="number-sm">${esc(euros(Math.round(costs.materialLot)))}</span></div>
              <div class="stat"><span class="caption strong">Revient HT / part</span><span class="number-sm">${costs.costPart === null ? '—' : esc(euros(Math.round(costs.costPart)))}</span></div>
            </div>
            <div class="stack-8">
              <span class="label">Charges par part (HT)</span>
              <div class="grid-2" style="grid-template-columns:repeat(3,minmax(0,1fr))">
                ${[['packaging_cents', 'Emballage'], ['labor_cents', 'Main-d’œuvre'], ['other_cents', 'Autres']].map(([k, l]) =>
                  `<label class="field">${l}<input class="input" inputmode="decimal" data-price="${k}" value="${esc(centsToInput(pricing[k]))}" placeholder="0,00"></label>`).join('')}
              </div>
            </div>
            <div class="grid-2">
              <label class="field">TVA<select class="select" data-price="vat_rate">${VAT.map(([v, l]) => `<option value="${v ?? ''}" ${String(pricing.vat_rate ?? '') === String(v ?? '') || (v !== null && Number(pricing.vat_rate) === v) ? 'selected' : ''}>${l}</option>`).join('')}</select></label>
              <label class="field">Base du prix<select class="select" data-price="price_base"><option value="cost" ${pricing.price_base !== 'material' ? 'selected' : ''}>Coût de revient</option><option value="material" ${pricing.price_base === 'material' ? 'selected' : ''}>Matière</option></select></label>
            </div>
            <div class="stack-8">
              <span class="label">Coefficient de prix</span>
              <div class="row" style="gap:8px">
                ${[3, 4].map((v) => `<button type="button" class="seg" data-coef="${v}" aria-pressed="${Number(pricing.coefficient) === v}">×${v}</button>`).join('')}
                <label class="search grow" style="border-radius:999px;padding:0 12px"><span class="strong">×</span><input data-price="coefficient" inputmode="decimal" aria-label="Coefficient libre" placeholder="libre" value="${[3, 4].includes(Number(pricing.coefficient)) ? '' : esc(formatNumber(Number(pricing.coefficient)))}"></label>
              </div>
            </div>
            <div class="grid-2">
              <div class="stat" style="background:var(--sage)"><span class="caption strong" style="color:var(--sage-ink)">Prix conseillé TTC</span><span class="number-sm">${costs.suggestedTTC === null ? '—' : esc(euros(Math.round(costs.suggestedTTC)))}</span></div>
              <label class="stat" style="background:var(--paper);border:1.5px solid var(--control)"><span class="caption strong">Prix pratiqué TTC (€)</span><input data-price="price_ttc_cents" inputmode="decimal" value="${esc(centsToInput(pricing.price_ttc_cents))}" placeholder="—" style="border:0;padding:0;font:800 22px/28px var(--display);width:100%;outline:none;background:transparent"></label>
            </div>
            <dl class="kv" style="margin:0">
              <dt>Marge HT / part</dt><dd>${costs.marginHT === null ? '—' : esc(euros(Math.round(costs.marginHT)))}</dd>
              <dt>Taux de marge (sur prix de vente HT)</dt><dd>${costs.marginRate === null ? '—' : esc(pct(costs.marginRate))}</dd>
              <dt>Écart au prix conseillé</dt><dd>${costs.gapTTC === null ? '—' : esc((costs.gapTTC < 0 ? '−' : '+') + euros(Math.abs(Math.round(costs.gapTTC))))}</dd>
            </dl>
            ${costs.coefReached === null ? '' : notice(costs.coefReached ? 'ok' : 'alert', `Coefficient ×${formatNumber(Number(pricing.coefficient))} ${costs.coefReached ? 'atteint' : 'non atteint'} au prix pratiqué.`)}
          </div>
        </section>

        <section class="stack">
          <div class="row-between"><h2 class="heading">Allergènes</h2><span class="caption strong">Déduits des ingrédients</span></div>
          <div class="card" style="gap:16px">
            <div class="row-between">
              <div class="stack-8" style="gap:4px"><span class="strong" style="font-size:16px">Recette en ligne</span>
                <span class="caption" style="font-size:13px">${r.online ? (data.published ? `Dans le registre public, mis à jour le ${esc(dayMonthFr(data.published.updated_at))}.` : 'En attente : le registre se mettra à jour quand tous les ingrédients seront vérifiés.') : 'Absente du registre public.'}</span></div>
              <button type="button" class="switch" role="switch" aria-checked="${r.online}" aria-label="Recette en ligne" data-action="online"><span></span></button>
            </div>
            ${r.online && unknown.length ? notice('warn', `${unknown.length} ingrédient${unknown.length > 1 ? 's' : ''} sans allergènes vérifiés. ${data.published ? 'Le registre garde sa dernière version complète' : 'La recette n’apparaîtra pas dans le registre'} tant que ce n’est pas réglé.`) : ''}
            <div class="stack-8"><span class="caption strong">Contient</span>${contains.size ? `<div>${allergenRows(contains, 'pill-ink', 'Présent')}</div>` : '<span class="muted">Aucun allergène déclaré.</span>'}</div>
            ${traces.size ? `<div class="stack-8"><span class="caption strong">Traces possibles</span><div>${allergenRows(traces, 'pill-warn', 'Traces')}</div></div>` : ''}
            ${unknown.length ? `<div class="stack-8"><span class="caption strong">À vérifier</span>${unknown.map((u) => `
              <a class="row-between" href="#/prix" style="padding:8px 0;text-decoration:none;color:var(--ink)"><span class="stack-8" style="gap:2px"><span class="strong">${esc(u.ing.name)}</span><span class="caption">${esc(u.why)}</span></span><span class="pill pill-warn">Inconnus</span></a>`).join('')}</div>` : ''}
            <label class="field">Nom public dans le registre<input class="input" data-price="public_name" value="${esc(pricing.public_name ?? '')}" placeholder="${esc(r.title)}"></label>
            <p class="caption" style="margin:0">Les allergènes se déclarent sur chaque référence de Prix matières. Une recette en ligne met le registre public à jour à chaque enregistrement.</p>
            <a class="btn btn-sm" href="${import.meta.env.BASE_URL}registre/" target="_blank" rel="noopener">Voir le registre public</a>
          </div>
        </section>

        <button type="button" class="btn btn-danger" data-action="delete">${icon('trash', 18)}Supprimer la fiche</button>
      </main>`;
  };

  const savePricing = async (btn) => {
    const existing = drafts.get(id);
    if (!dirty && !existing) return;
    if (existing && existing.baseVersion !== data.recipe.version) { location.hash = `#/recettes/${id}/modifier`; return; }
    const r = data.recipe;
    btn.disabled = true;
    const draft = existing ?? {
      id, attemptId, baseVersion: r.version,
      recipe: { title: r.title, yield_parts: r.yield_parts, steps: r.steps, online: r.online, ...pricing },
      ingredients: data.ingredients,
    };
    try {
      await saveDraft(draft);
      attemptId = uuid();
      await load(); draw(); toast('Fiche enregistrée');
    } catch (err) {
      btn.disabled = false;
      toast(message(err));
      if (err.code === 'conflict') { location.hash = `#/recettes/${id}/modifier`; }
    }
  };

  const setPrice = (key, raw) => {
    let v = raw;
    if (key.endsWith('_cents')) { v = raw.trim() === '' ? null : parseEuros(raw); if (v === null && raw.trim() !== '') return; }
    if (key === 'vat_rate') v = raw === '' ? null : Number(raw);
    if (key === 'coefficient') { const n = parseNumber(raw); if (!n || n <= 0) return; v = n; }
    if (key === 'public_name') v = raw.trim() || null;
    pricing[key] = v; dirty = true; keepDraft();
  };

  // Les réglages non envoyés restent sur l'appareil.
  const keepDraft = () => {
    const r = data.recipe;
    const existing = drafts.get(id);
    drafts.put({
      id, attemptId, baseVersion: r.version, stage: 'edit',
      recipe: { ...(existing?.baseVersion === r.version ? existing.recipe : { title: r.title, yield_parts: r.yield_parts, steps: r.steps, online: r.online }), ...pricing },
      ingredients: existing?.baseVersion === r.version ? existing.ingredients : data.ingredients,
    });
  };

  const openAi = () => {
    const r = data.recipe;
    const s = openSheet({
      title: 'Modifier avec l’IA',
      labelledIcon: `<span class="badge-icon m-recipes" style="width:40px;height:40px">${icon('ai', 20)}</span>`,
      body: `<label class="field">Consigne<textarea class="textarea" id="instr" rows="4" placeholder="Ex. : remplacer le beurre par de l’huile d’olive, ajouter une étape de repos de 30 min"></textarea></label><div id="ai-out"></div>`,
      foot: '<button type="button" class="btn btn-primary" data-run>Proposer</button>',
    });
    let proposal = null;
    s.el.querySelector('[data-run]').addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      const out = s.el.querySelector('#ai-out');
      if (proposal) {
        const merged = mergeProposal(data.ingredients, proposal.ingredients);
        drafts.put({ id, attemptId: uuid(), baseVersion: r.version, recipe: { ...r, title: proposal.title, yield_parts: proposal.yield_parts, steps: proposal.steps }, ingredients: merged, stage: 'edit' });
        s.close(); location.hash = `#/recettes/${id}/modifier`; return;
      }
      const instruction = s.el.querySelector('#instr').value.trim();
      if (!instruction) { out.innerHTML = notice('alert', 'Écrivez une consigne.'); return; }
      btn.disabled = true; out.innerHTML = '<p class="muted">Analyse en cours…</p>';
      try {
        const res = await callFunction('parse-recipe', { action: 'edit', instruction, recipe: { title: r.title, yield_parts: r.yield_parts, ingredients: data.ingredients.map((i) => ({ name: i.name, qty: i.qty, unit: i.unit })), steps: r.steps } });
        proposal = res.recipe;
        out.innerHTML = `<div class="card" style="background:var(--cream)"><span class="strong">${esc(proposal.title)}</span>
          <ul style="margin:0;padding-left:20px">${proposal.ingredients.map((i) => `<li>${esc(i.name)} — ${esc(qtyLabel(i.qty, i.unit) ?? 'à préciser')}</li>`).join('')}</ul>
          <ol style="margin:0;padding-left:20px">${proposal.steps.map((x) => `<li>${esc(x)}</li>`).join('')}</ol></div>
          <p class="caption" style="margin:0">Vérifiez la proposition : elle s’ouvre dans l’édition, où vous l’enregistrez sur cette fiche.</p>`;
        btn.textContent = 'Ouvrir dans l’édition';
      } catch (err) { out.innerHTML = notice('alert', message(err)); }
      btn.disabled = false;
    });
  };

  const offs = [
    on(root, 'click', '[data-mult]', (e, b) => { m = Number(b.dataset.mult); draw(); }),
    on(root, 'change', '#mult', (e, input) => { const n = parseNumber(input.value); if (n && n > 0) { m = n; draw(); } }),
    on(root, 'change', '[data-price]', (e, el) => { setPrice(el.dataset.price, el.value); draw(); }),
    on(root, 'click', '[data-coef]', (e, b) => { pricing.coefficient = Number(b.dataset.coef); dirty = true; keepDraft(); draw(); }),
    on(root, 'click', '[data-action=save]', (e, b) => savePricing(b)),
    on(root, 'click', '[data-action=ai]', openAi),
    on(root, 'click', '[data-action=online]', async (e, b) => {
      const next = b.getAttribute('aria-checked') !== 'true';
      b.disabled = true;
      try {
        await api.setOnline(id, next);
        const d = drafts.get(id);
        if (d) drafts.put({ ...d, recipe: { ...d.recipe, online: next } });
        await load(); draw(); toast(next ? 'Recette en ligne' : 'Recette retirée du registre'); }
      catch (err) { b.disabled = false; toast(message(err)); }
    }),
    on(root, 'click', '[data-action=delete]', async () => {
      if (!(await confirmSheet({ title: 'Supprimer la fiche ?', message: `« ${data.recipe.title} » sera supprimée, ainsi que sa ligne du registre public.`, confirmLabel: 'Supprimer', danger: true }))) return;
      try { await api.remove(id); drafts.remove(id); toast('Fiche supprimée'); location.hash = '#/recettes'; } catch (err) { toast(message(err)); }
    }),
  ];
  const beforeUnload = (e) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } };
  window.addEventListener('beforeunload', beforeUnload);

  await load();
  draw();
  return () => { offs.forEach((f) => f()); window.removeEventListener('beforeunload', beforeUnload); };
}
