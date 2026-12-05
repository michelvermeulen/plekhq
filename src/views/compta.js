import { catalog as catalogApi, compta as api, message, recipes as recipesApi } from '../lib/api.js';
import { averageMaterialRatio } from '../lib/costs.js';
import { iso, todayParis } from '../lib/calendar.js';
import { esc, notice, on, toast } from '../lib/dom.js';
import { centsToInput, euros, monthLabel, parseEuros, pct, shortDate, signedEuros } from '../lib/format.js';
import { icon } from '../lib/icons.js';
import { loadMonth } from '../lib/month.js';
import { confirmSheet, openSheet } from '../lib/sheet.js';

export async function renderCompta(root, [py, pm]) {
  const today = todayParis();
  let y = py ? Number(py) : Number(today.slice(0, 4));
  let m = pm ? Number(pm) : Number(today.slice(5, 7));
  let month;
  let ratio = null;

  const shift = (delta) => { const d = new Date(Date.UTC(y, m - 1 + delta, 1)); return [d.getUTCFullYear(), d.getUTCMonth() + 1]; };
  const go = (yy, mm) => { location.hash = `#/compta/${yy}-${String(mm).padStart(2, '0')}`; };

  root.innerHTML = `<main class="screen" id="c"><p class="muted">Chargement…</p></main>`;

  const draw = () => {
    const { ind, days, revenueByDate, target, targetCents } = month;
    const [py2, pm2] = shift(-1), [ny, nm] = shift(1);
    const monthIso = iso(y, m, 1);
    const isFuture = monthIso > today;
    const planDays = target?.plan_days ?? null;
    const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
    const entries = [...revenueByDate.entries()].sort((a, b) => b[0].localeCompare(a[0]));
    const userTarget = target?.target_cents !== null && target?.target_cents !== undefined;

    root.querySelector('#c').innerHTML = `
      <header class="screen-head">
        <div class="row"><span class="badge-icon m-compta">${icon('compta')}</span><h1 class="title">Comptabilité</h1></div>
        <a href="#/reglages" class="icon-btn" aria-label="Réglages">${icon('settings', 22)}</a>
      </header>

      <div class="stack-8">
        <label class="field">Mois<input class="input" type="month" id="month" value="${y}-${String(m).padStart(2, '0')}" style="font-weight:700"></label>
        <div class="grid-2">
          <button class="btn btn-sm" type="button" data-go="${py2}-${pm2}">${icon('back', 18, 2.2)}${esc(monthLabel(py2, pm2).split(' ')[0])}</button>
          <button class="btn btn-sm" type="button" data-go="${ny}-${nm}">${esc(monthLabel(ny, nm).split(' ')[0])}${icon('next', 18, 2.2)}</button>
        </div>
      </div>

      <div class="stack">
        <section class="tile m-compta" aria-label="Indicateurs à date">
          <div class="grid-2" style="gap:12px">
            <div class="stack-8" style="gap:4px"><span class="label" style="color:inherit">CA saisi à date</span><span class="number" style="color:var(--ink)">${esc(euros(ind.revenueCents, 0))}</span></div>
            <div class="stack-8" style="gap:4px"><span class="label" style="color:inherit">Prévisionnel à date</span><span class="number" style="color:var(--ink)">${ind.forecastCents === null ? '—' : esc(euros(Math.round(ind.forecastCents), 0))}</span></div>
          </div>
          <div class="row-between" style="background:var(--paper);border-radius:var(--r-md);padding:12px 16px;color:var(--ink)">
            <span class="strong">Écart à date</span>
            <span class="number-sm" style="color:${ind.gapCents !== null && ind.gapCents < 0 ? 'var(--alert-ink)' : 'var(--sage-ink)'}">${ind.gapCents === null ? '—' : esc(signedEuros(Math.round(ind.gapCents)))}</span>
          </div>
          ${!ind.hasTarget ? '<p class="notice notice-warn" style="margin:0">Aucun objectif pour ce mois : définissez-le pour calculer le prévisionnel.</p>'
            : ind.totalOpen === 0 ? '<p class="notice notice-warn" style="margin:0">Aucun jour ouvert ce mois-ci : prévisionnel non calculable.</p>'
            : isFuture ? '<p class="caption" style="color:inherit;margin:0">Mois à venir : aucun jour écoulé.</p>' : ''}
          <div class="grid-2" style="gap:8px 12px;font-size:13px;line-height:16px;font-weight:600">
            <span>${ind.pctOfForecast === null ? '—' : esc(pct(ind.pctOfForecast))} du prévisionnel</span>
            <span>${ind.pctOfTarget === null ? '—' : esc(pct(ind.pctOfTarget))} de l’objectif</span>
            <span>Jours ouverts : ${ind.elapsedOpen} / ${ind.totalOpen}</span>
            <span>${ind.perOpenDayCents === null ? '—' : esc(euros(Math.round(ind.perOpenDayCents), 0))} / jour ouvert</span>
          </div>
        </section>

        <section class="card" style="flex-direction:row;align-items:center;justify-content:space-between">
          <div class="stack-8" style="gap:4px">
            <span class="label">Objectif mensuel HT</span>
            <span class="number-sm">${targetCents === null ? 'À définir' : esc(euros(targetCents, 0))}</span>
            <span class="caption">${userTarget ? 'Modifié par vous' : target?.imported_target_cents != null ? 'Valeur importée du tableau Plek' : 'Pas de valeur importée'}</span>
          </div>
          <button class="btn btn-sm" type="button" data-action="target">${icon('edit', 18)}Modifier</button>
        </section>
        ${ratioCard()}
      </div>

      <section class="card" aria-label="Calendrier d’ouverture">
        <div class="stack-8" style="gap:4px"><h2 class="heading">Calendrier</h2><span class="caption">Touchez un jour pour l’ouvrir, le fermer ou saisir son CA.</span></div>
        <div class="cal" aria-hidden="true">${['L', 'M', 'M', 'J', 'V', 'S', 'D'].map((d) => `<span class="cal-head">${d}</span>`).join('')}</div>
        <div class="cal">
          ${'<span></span>'.repeat(lead)}
          ${days.map((d) => `<button type="button" class="cal-day ${d.open ? 'open' : ''} ${d.date === today ? 'today' : ''} ${d.exception ? 'exception' : ''}" data-day="${d.date}"
              aria-label="${esc(`${d.day} ${monthLabel(y, m)} : ${d.open ? 'ouvert' : 'fermé'}${d.holiday ? ', férié (' + d.holiday + ')' : ''}${d.exception ? ', exception' : ''}${revenueByDate.has(d.date) ? ', CA saisi' : ''}`)}">
              ${d.day}${d.holiday ? '★' : ''}<span class="dot ${revenueByDate.has(d.date) ? 'on' : ''}"></span></button>`).join('')}
        </div>
        <div class="legend">
          <span><i class="sw" style="background:var(--sky)"></i>Ouvert</span>
          <span><i class="sw" style="border:1.5px solid var(--line)"></i>Fermé</span>
          <span><i class="sw" style="border:2px dashed var(--alert-ink)"></i>Exception</span>
          <span><i class="sw" style="width:6px;height:6px;border-radius:3px;background:var(--sky-ink)"></i>CA saisi</span>
          <span>★ Férié</span>
        </div>
        ${planDays !== null && planDays !== ind.totalOpen ? notice('warn', `Le tableau Plek prévoyait ${planDays} jours, le calendrier effectif en compte ${ind.totalOpen}.`) : ''}
      </section>

      <section class="card">
        <h2 class="heading">Saisir le CA HT</h2>
        <form id="rev-form" class="stack" novalidate>
          <div class="grid-2">
            <label class="field">Date<input class="input" type="date" name="day" max="${today}" value="${monthIso > today ? '' : (today.slice(0, 7) === monthIso.slice(0, 7) ? today : '')}"></label>
            <label class="field">Montant HT (€)<input class="input" name="amount" inputmode="decimal" placeholder="0,00" autocomplete="off"></label>
          </div>
          <div id="rev-msg"></div>
          <button class="btn btn-primary" type="submit">Enregistrer</button>
          <p class="caption" style="margin:0">Une saisie par jour : enregistrer une date déjà saisie remplace son montant.</p>
        </form>
      </section>

      <section class="stack-8">
        <h2 class="label">Historique de ${esc(monthLabel(y, m).toLowerCase())}</h2>
        ${entries.length ? `<div class="list">${entries.map(([day, cents]) => `
          <button type="button" class="list-row" data-day="${day}"><span>${esc(shortDate(day))}</span><strong>${esc(euros(cents))}</strong></button>`).join('')}</div>`
          : '<p class="card empty">Aucune saisie ce mois-ci.</p>'}
      </section>`;
  };

  const ratioCard = () => {
    if (!ratio) return '<section class="card"><span class="label">Ratio matière moyen</span><span class="muted">Calcul en cours…</span></section>';
    const { included, excluded, avgRatio, equivalentCoef } = ratio;
    const reasons = {};
    for (const x of excluded) reasons[x.reason] = (reasons[x.reason] ?? 0) + 1;
    return `<section class="card" aria-label="Ratio matière moyen des recettes">
      <div class="row-between" style="align-items:flex-start">
        <div class="stack-8" style="gap:4px">
          <span class="label">Ratio matière moyen des recettes</span>
          <span class="number-sm">${avgRatio === null ? '—' : esc(pct(avgRatio * 100))}</span>
          <span class="caption">${avgRatio === null ? 'Aucune recette complète pour l’instant.' : `Coût matière ÷ prix de vente HT · moyenne de ${included.length} recette${included.length > 1 ? 's' : ''} · coefficient équivalent ×${esc(equivalentCoef.toLocaleString('fr-FR', { maximumFractionDigits: 2 }))}`}</span>
        </div>
        <span class="badge-icon m-recipes" style="width:44px;height:44px">${icon('recipes', 22)}</span>
      </div>
      ${excluded.length ? `<p class="caption" style="margin:0">${excluded.length} recette${excluded.length > 1 ? 's' : ''} non comptée${excluded.length > 1 ? 's' : ''} : ${esc(Object.entries(reasons).map(([k, n]) => `${k.toLowerCase()} (${n})`).join(', '))}.</p>` : ''}
      ${included.length || excluded.length ? `<details><summary class="label" style="min-height:44px;display:flex;align-items:center;cursor:pointer">Détail par recette</summary>
        <div class="list" style="padding:0">${included.map((x) => `<a class="list-row" href="#/recettes/${x.id}" style="min-height:48px;padding:8px 0"><span>${esc(x.title)}</span><strong>${esc(pct(x.ratio * 100))}</strong></a>`).join('')}
        ${excluded.map((x) => `<a class="list-row" href="#/recettes/${x.id}" style="min-height:48px;padding:8px 0"><span>${esc(x.title)}</span><span class="pill pill-warn">${esc(x.reason)}</span></a>`).join('')}</div></details>` : ''}
    </section>`;
  };

  const loadRatio = async () => {
    try {
      const [list, items] = await Promise.all([recipesApi.forCosts(), catalogApi.list()]);
      ratio = averageMaterialRatio(list, new Map(items.map((i) => [i.id, i])));
    } catch { ratio = { included: [], excluded: [], avgRatio: null, equivalentCoef: null }; }
    if (month) draw();
  };

  const reload = async () => { month = await loadMonth(y, m); draw(); };

  const openDay = (date) => {
    const d = month.days.find((x) => x.date === date);
    const cents = month.revenueByDate.get(date);
    const canEnter = date <= today;
    const s = openSheet({
      title: shortDate(date),
      labelledIcon: `<span class="badge-icon m-compta" style="width:40px;height:40px">${icon('calendar', 20)}</span>`,
      body: `
        <div class="row-between"><div class="stack-8" style="gap:4px"><span class="strong">Ouvert ce jour-là</span>
          <span class="caption">${d.holiday ? `Férié : ${esc(d.holiday)}. ` : ''}${d.exception ? 'Exception manuelle.' : 'Selon le calendrier (mardi–samedi).'}</span></div>
          <button type="button" class="switch" role="switch" aria-checked="${d.open}" aria-label="Ouvert ce jour-là" data-open><span></span></button></div>
        ${d.exception ? '<button type="button" class="btn btn-sm" data-reset>Revenir au calendrier normal</button>' : ''}
        <form id="day-form" class="stack" novalidate>
          <label class="field">CA HT du jour (€)<input class="input" name="amount" inputmode="decimal" value="${esc(centsToInput(cents))}" ${canEnter ? '' : 'disabled'} placeholder="${canEnter ? '0,00' : 'Saisie possible à partir de ce jour'}"></label>
          <div id="day-msg"></div>
        </form>`,
      foot: `${cents !== undefined ? `<button type="button" class="btn btn-danger" data-remove>${icon('trash', 18)}Retirer</button>` : ''}<button type="submit" form="day-form" class="btn btn-primary" ${canEnter ? '' : 'disabled'}>Enregistrer</button>`,
    });
    s.el.querySelector('[data-open]').addEventListener('click', async (e) => {
      const next = e.currentTarget.getAttribute('aria-checked') !== 'true';
      try {
        if (next === d.theoretical) await api.clearException(date); else await api.setException(date, next);
        s.close(); await reload(); toast(next ? 'Jour ouvert' : 'Jour fermé');
      } catch (err) { toast(message(err)); }
    });
    s.el.querySelector('[data-reset]')?.addEventListener('click', async () => {
      try { await api.clearException(date); s.close(); await reload(); } catch (err) { toast(message(err)); }
    });
    s.el.querySelector('form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const v = parseEuros(e.target.amount.value);
      if (v === null) { s.el.querySelector('#day-msg').innerHTML = notice('alert', 'Montant invalide (ex. 612,40).'); return; }
      try { await api.setRevenue(date, v); s.close(); await reload(); toast('CA enregistré'); }
      catch (err) { s.el.querySelector('#day-msg').innerHTML = notice('alert', message(err)); }
    });
    s.el.querySelector('[data-remove]')?.addEventListener('click', async () => {
      if (!(await confirmSheet({ title: 'Retirer la saisie ?', message: `Le CA du ${shortDate(date)} (${euros(cents)}) sera supprimé.`, confirmLabel: 'Retirer', danger: true }))) return;
      try { await api.removeRevenue(date); s.close(); await reload(); toast('Saisie retirée'); } catch (err) { toast(message(err)); }
    });
  };

  const openTarget = () => {
    const t = month.target;
    const s = openSheet({
      title: `Objectif · ${monthLabel(y, m)}`,
      body: `<form id="t-form" class="stack" novalidate>
        <label class="field">Objectif HT (€)<input class="input" name="amount" inputmode="decimal" value="${esc(centsToInput(month.targetCents))}"></label>
        ${t?.imported_target_cents != null ? `<p class="caption" style="margin:0">Valeur importée : ${esc(euros(t.imported_target_cents, 0))}${t.plan_days ? ` sur ${t.plan_days} jours` : ''}.</p>` : ''}
        <div id="t-msg"></div></form>`,
      foot: `${t?.target_cents != null && t?.imported_target_cents != null ? '<button type="button" class="btn" data-restore>Valeur importée</button>' : ''}<button type="submit" form="t-form" class="btn btn-primary">Enregistrer</button>`,
    });
    s.el.querySelector('form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const v = parseEuros(e.target.amount.value);
      if (v === null) { s.el.querySelector('#t-msg').innerHTML = notice('alert', 'Montant invalide.'); return; }
      try { await api.setTarget(iso(y, m, 1), v); s.close(); await reload(); toast('Objectif enregistré'); }
      catch (err) { s.el.querySelector('#t-msg').innerHTML = notice('alert', message(err)); }
    });
    s.el.querySelector('[data-restore]')?.addEventListener('click', async () => {
      try { await api.setTarget(iso(y, m, 1), null); s.close(); await reload(); } catch (err) { toast(message(err)); }
    });
  };

  const offs = [
    on(root, 'click', '[data-go]', (e, b) => { const [yy, mm] = b.dataset.go.split('-').map(Number); go(yy, mm); }),
    on(root, 'change', '#month', (e, input) => { if (input.value) { const [yy, mm] = input.value.split('-').map(Number); go(yy, mm); } }),
    on(root, 'click', '[data-day]', (e, b) => openDay(b.dataset.day)),
    on(root, 'click', '[data-action=target]', openTarget),
    on(root, 'submit', '#rev-form', async (e, form) => {
      e.preventDefault();
      const msg = form.querySelector('#rev-msg');
      const day = form.day.value;
      const v = parseEuros(form.amount.value);
      if (!day) { msg.innerHTML = notice('alert', 'Choisissez une date.'); return; }
      if (day > today) { msg.innerHTML = notice('alert', 'La saisie du CA est possible jusqu’à aujourd’hui.'); return; }
      if (v === null) { msg.innerHTML = notice('alert', 'Montant invalide (ex. 612,40).'); return; }
      try {
        await api.setRevenue(day, v);
        if (day.slice(0, 7) !== `${y}-${String(m).padStart(2, '0')}`) { toast('CA enregistré'); const [yy, mm] = day.split('-').map(Number); go(yy, mm); return; }
        await reload(); toast('CA enregistré');
      } catch (err) { msg.innerHTML = notice('alert', message(err)); }
    }),
  ];
  loadRatio();
  await reload();
  return () => offs.forEach((f) => f());
}
