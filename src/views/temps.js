// Relevés de températures des frigos : saisie matin et soir, historique et rapport mensuel imprimable.
import { compta as comptaApi, message, temps as api } from '../lib/api.js';
import { iso, monthDays, todayParis } from '../lib/calendar.js';
import { esc, notice, on, toast } from '../lib/dom.js';
import { icon } from '../lib/icons.js';
import { addAction, checkEntry, daySummary, defaultSlot, fmtTemp, isOut, parseTemp, QUICK_ACTIONS, rangeLabel, SLOTS } from '../lib/temps.js';
import { hygieneSwitch } from './deliveries.js';
import { tasksSwitch } from './shopping.js';

const INITIALS_KEY = 'plekhq.initials';
const readInitials = () => { try { return localStorage.getItem(INITIALS_KEY) ?? ''; } catch { return ''; } };
const keepInitials = (v) => { try { localStorage.setItem(INITIALS_KEY, v); } catch { /* navigation privée */ } };
const parisHour = () => Number(new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', hour: 'numeric', hour12: false }).format(new Date()));
const timeFr = (ts) => new Date(ts).toLocaleTimeString('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' });
const dayFr = (d, opts = { weekday: 'short', day: 'numeric', month: 'short' }) => new Date(`${d}T12:00:00`).toLocaleDateString('fr-FR', opts);
const addDays = (d, n) => { const t = new Date(`${d}T12:00:00Z`); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const tempInput = (v) => (v === null || v === undefined ? '' : String(Number(v)).replace('.', ','));

export async function renderTemps(root, [askedSlot] = []) {
  const today = todayParis();
  let slot = askedSlot || defaultSlot(parisHour());
  let fridges = [];
  let readings = [];
  const drafts = {}; // saisies en cours, par créneau puis appareil

  root.innerHTML = `
    <main class="screen">
      <header class="screen-head" style="flex-direction:column;align-items:stretch;gap:8px">
        <div class="row-between">
          <span style="font-size:15px;color:var(--ink-soft)">${esc(dayFr(today, { weekday: 'long', day: 'numeric', month: 'long' }))}</span>
          <a class="pill pill-blush" href="#/releves/rapport/${today.slice(0, 7)}" style="text-decoration:none">Rapport du mois</a>
        </div>
        <h1 class="title">Relevés</h1>
      </header>
      ${tasksSwitch('temps')}
      ${hygieneSwitch('temps')}
      <div class="seg-bar" role="group" aria-label="Créneau" id="slots"></div>
      <form id="temp-form" class="stack" novalidate autocomplete="off">
        <div id="rows" class="stack"><p class="muted">Chargement…</p></div>
        <label class="field">Relevé par<input class="input" name="initials" maxlength="12" placeholder="Vos initiales" value="${esc(readInitials())}"></label>
        <div id="form-msg"></div>
        <button type="submit" class="btn btn-primary" id="save"></button>
        <p class="caption" style="margin:0">Un relevé se corrige le jour même et ne se supprime pas : c’est votre registre de contrôle.</p>
      </form>
      <section class="stack-8">
        <div class="row-between"><h2 class="label">7 derniers jours</h2><a class="chip" href="#/releves/rapport/${today.slice(0, 7)}">${icon('calendar', 16)}Rapport du mois</a></div>
        <div id="history"></div>
      </section>
    </main>`;

  const form = root.querySelector('#temp-form');
  const initialDraft = (saved) => ({ value: tempInput(saved?.value_c), action: saved?.corrective_action ?? '', off: Boolean(saved?.switched_off) });
  const find = (fid, s = slot, d = today) => readings.find((r) => r.fridge_id === fid && r.slot === s && r.day === d);

  const drawSlots = () => {
    const sum = daySummary(fridges, readings, today);
    root.querySelector('#slots').innerHTML = SLOTS.map(([k, l]) => {
      const s = sum[k];
      return `<button type="button" class="seg-item" data-slot="${k}" aria-pressed="${k === slot}">${l} <span class="tnum">${s.done}/${s.total}</span>${s.out ? `<span class="seg-alert" aria-label="${s.out} hors plage">${s.out}</span>` : ''}</button>`;
    }).join('');
    root.querySelector('#save').textContent = `Enregistrer les relevés du ${slot}`;
  };

  const rowHtml = (f) => {
    const saved = find(f.id);
    const d = drafts[slot]?.[f.id] ?? initialDraft(saved);
    const v = parseTemp(d.value);
    const out = !d.off && typeof v === 'number' && !Number.isNaN(v) && isOut(v, f);
    return `
      <article class="temp-row ${out ? 'is-out' : ''} ${d.off ? 'is-off' : ''}" data-fridge="${f.id}">
        <div class="row" style="gap:12px;align-items:center">
          <div class="stack-8 grow" style="gap:2px;min-width:0">
            <strong style="font-size:16px">${esc(f.name)}</strong>
            <span class="caption" style="margin:0">Plage ${esc(rangeLabel(f))}</span>
          </div>
          <label class="temp-input"><span class="sr-only">Température ${esc(f.name)}</span>
            <input class="input" data-value inputmode="decimal" value="${d.off ? '' : esc(d.value)}" placeholder="${d.off ? 'NA' : '—'}" ${d.off ? 'disabled' : ''} aria-describedby="st-${f.id}"><span aria-hidden="true">°C</span></label>
          <button type="button" class="na-btn" data-off aria-pressed="${d.off}" aria-label="Frigo éteint ou non utilisé (non applicable)">NA</button>
        </div>
        <span class="caption" id="st-${f.id}" style="margin:0">${d.off && !saved?.switched_off ? 'Éteint ou non utilisé : sera noté NA' : saved
          ? `${saved.switched_off ? '<span class="pill">NA · éteint</span>' : ''} <span class="pill ${saved.out_of_range ? 'pill-alert' : 'pill-ok'}">${esc(timeFr(saved.recorded_at).replace(':', '\u202fh\u202f'))}${saved.initials ? ` · ${esc(saved.initials)}` : ''}</span>`
          : 'Pas encore relevé'}</span>
        ${out ? `<label class="field">Action corrective *<textarea class="textarea" data-action rows="2" style="min-height:72px" placeholder="Touchez une action ci-dessous ou écrivez la vôtre">${esc(d.action)}</textarea></label>
          <div class="chips quick-actions" role="group" aria-label="Actions courantes">${QUICK_ACTIONS.map((q, i) => `<button type="button" class="chip" data-quick="${i}">${icon('plus', 14, 2.4)} ${esc(q)}</button>`).join('')}</div>
          <span class="caption" style="margin:0;color:var(--alert-ink)">Hors plage : notez ce que vous avez fait (produits vérifiés, déplacés ou jetés, technicien appelé…).</span>` : ''}
      </article>`;
  };

  const drawRows = () => {
    const active = fridges.filter((f) => f.active);
    root.querySelector('#rows').innerHTML = active.length ? active.map(rowHtml).join('') : notice('warn', 'Aucun appareil. Ajoutez vos frigos dans Réglages.');
  };

  const drawHistory = () => {
    const active = fridges.filter((f) => f.active);
    const days = Array.from({ length: 7 }, (_, i) => addDays(today, -i));
    const cell = (fid, d) => SLOTS.map(([k, l]) => {
      const r = find(fid, k, d);
      if (r?.switched_off) return `<span class="t-miss" title="${l} : éteint">NA</span>`;
      return r ? `<span class="${r.out_of_range ? 't-out' : ''}" title="${l}">${esc(fmtTemp(r.value_c).replace(' °C', '°'))}</span>` : `<span class="t-miss" title="${l} : pas de relevé">–</span>`;
    }).join('<span aria-hidden="true"> / </span>');
    root.querySelector('#history').innerHTML = `
      <div class="table-scroll"><table class="t-table">
        <thead><tr><th scope="col">Jour <span class="caption">(matin / soir)</span></th>${active.map((f) => `<th scope="col">${esc(f.name)}</th>`).join('')}</tr></thead>
        <tbody>${days.map((d) => `<tr><th scope="row">${esc(dayFr(d))}</th>${active.map((f) => `<td>${cell(f.id, d)}</td>`).join('')}</tr>`).join('')}</tbody>
      </table></div>`;
  };

  const draw = () => { drawSlots(); drawRows(); drawHistory(); };

  const load = async () => {
    [fridges, readings] = await Promise.all([api.fridges(), api.between(addDays(today, -6), today)]);
    draw();
  };

  const draftOf = (fid) => {
    drafts[slot] ??= {};
    return (drafts[slot][fid] ??= initialDraft(find(fid)));
  };
  const redrawRow = (fid, focusSel) => {
    const f = fridges.find((x) => x.id === fid);
    root.querySelector(`[data-fridge="${fid}"]`).outerHTML = rowHtml(f);
    const el = focusSel && root.querySelector(`[data-fridge="${fid}"] ${focusSel}`);
    if (el) { el.focus(); if (el.setSelectionRange) el.setSelectionRange(el.value.length, el.value.length); }
  };

  const offs = [
    on(root, 'click', '[data-off]', (e, b) => {
      const fid = b.closest('[data-fridge]').dataset.fridge;
      const d = draftOf(fid);
      d.off = !d.off;
      if (d.off) { d.value = ''; d.action = ''; }
      redrawRow(fid, d.off ? '[data-off]' : '[data-value]');
    }),
    on(root, 'click', '[data-quick]', (e, b) => {
      const fid = b.closest('[data-fridge]').dataset.fridge;
      const d = draftOf(fid);
      d.action = addAction(d.action, QUICK_ACTIONS[Number(b.dataset.quick)]);
      const ta = root.querySelector(`[data-fridge="${fid}"] [data-action]`);
      ta.value = d.action;
      ta.classList.remove('warn');
    }),
    on(root, 'click', '[data-slot]', (e, b) => { slot = b.dataset.slot; form.querySelector('#form-msg').innerHTML = ''; drawSlots(); drawRows(); }),
    on(root, 'input', '[data-value], [data-action]', (e, el) => {
      const row = el.closest('[data-fridge]');
      const fid = row.dataset.fridge;
      const d = draftOf(fid);
      el.classList.remove('warn');
      if (el.matches('[data-value]')) {
        const before = row.classList.contains('is-out');
        d.value = el.value;
        const f = fridges.find((x) => x.id === fid);
        const v = parseTemp(d.value);
        const out = typeof v === 'number' && !Number.isNaN(v) && isOut(v, f);
        if (out !== before) redrawRow(fid, '[data-value]'); // afficher ou masquer l'action corrective sans perdre le focus
      } else d.action = el.value;
    }),
  ];

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = form.querySelector('#form-msg');
    const initials = form.initials.value.trim();
    keepInitials(initials);
    const rows = [];
    let firstBad = null;
    for (const f of fridges.filter((x) => x.active)) {
      const d = drafts[slot]?.[f.id];
      if (!d) continue; // rien de modifié
      const saved = find(f.id);
      const c = checkEntry(f, d.value, d.action, d.off);
      if (c.skip) continue;
      if (c.off) {
        if (saved?.switched_off) continue;
        rows.push({ fridge_id: f.id, day: today, slot, value_c: null, switched_off: true, corrective_action: null, initials: initials || null });
        continue;
      }
      const el = root.querySelector(`[data-fridge="${f.id}"]`);
      if (c.error) { el.querySelector(c.error === 'action' ? '[data-action]' : '[data-value]')?.classList.add('warn'); firstBad ??= el; continue; }
      if (saved && !saved.switched_off && Number(saved.value_c) === c.value && (saved.corrective_action ?? '') === (d.action ?? '').trim()) continue;
      rows.push({ fridge_id: f.id, day: today, slot, value_c: c.value, switched_off: false, corrective_action: c.out ? d.action.trim() : null, initials: initials || null });
    }
    if (firstBad) {
      msg.innerHTML = notice('alert', 'Vérifiez les champs en jaune : température illisible, ou action corrective manquante pour une valeur hors plage.');
      firstBad.scrollIntoView({ block: 'center' });
      return;
    }
    if (!rows.length) { msg.innerHTML = notice('warn', 'Aucune nouvelle température à enregistrer.'); return; }
    const btn = form.querySelector('#save');
    btn.disabled = true;
    try {
      const saved = await api.save(rows);
      for (const r of saved) {
        readings = readings.filter((x) => !(x.fridge_id === r.fridge_id && x.day === r.day && x.slot === r.slot));
        readings.push(r);
        delete drafts[slot][r.fridge_id];
      }
      msg.innerHTML = '';
      draw();
      const outs = saved.filter((r) => r.out_of_range).length;
      toast(`${saved.length} relevé${saved.length > 1 ? 's' : ''} enregistré${saved.length > 1 ? 's' : ''}${outs ? ` · ${outs} hors plage` : ''}`);
    } catch (err) {
      msg.innerHTML = notice('alert', message(err));
    } finally { btn.disabled = false; }
  });

  await load();
  return () => offs.forEach((f) => f());
}

// ——— Rapport mensuel imprimable ———
export async function renderTempsReport(root, params = []) {
  const y = Number(params[0]);
  const m = Number(params[1]);
  const start = iso(y, m, 1);
  const days = monthDays(y, m);
  const end = days[days.length - 1].date;
  const today = todayParis();
  const monthLabel = new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' });
  const prev = m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
  const next = m === 12 ? `${y + 1}-01` : `${y}-${String(m + 1).padStart(2, '0')}`;

  root.innerHTML = `<main class="screen no-tabs report"><p class="muted">Chargement…</p></main>`;
  const [fridges, readings, exceptions] = await Promise.all([api.fridges(), api.between(start, end), comptaApi.exceptionsBetween(start, end)]);
  const openByDay = new Map(monthDays(y, m, new Map(exceptions.map((e) => [e.day, e.is_open]))).map((d) => [d.date, d.open]));
  const shown = fridges.filter((f) => f.active || readings.some((r) => r.fridge_id === f.id));
  const get = (fid, d, s) => readings.find((r) => r.fridge_id === fid && r.day === d && r.slot === s);
  const outs = readings.filter((r) => r.out_of_range).sort((a, b) => a.day.localeCompare(b.day) || a.slot.localeCompare(b.slot));
  const name = (fid) => fridges.find((f) => f.id === fid)?.name ?? '';

  root.innerHTML = `
    <main class="screen no-tabs report">
      <header class="row-between no-print sticky-head">
        <a href="#/releves" class="icon-btn" aria-label="Retour aux relevés">${icon('back', 22, 2.2)}</a>
        <div class="row" style="gap:8px">
          <a class="icon-btn" href="#/releves/rapport/${prev}" aria-label="Mois précédent">${icon('back', 20)}</a>
          <a class="icon-btn" href="#/releves/rapport/${next}" aria-label="Mois suivant">${icon('next', 20)}</a>
          <button type="button" class="btn btn-primary btn-sm" data-print>${icon('upload', 18)}Imprimer / PDF</button>
        </div>
      </header>
      <div class="stack-8">
        <h1 class="title" style="font-size:24px">Relevés de températures — ${esc(monthLabel)}</h1>
        <p class="caption" style="margin:0">plek Bailleul · enceintes froides : ${shown.map((f) => `${esc(f.name)} (${esc(rangeLabel(f))})`).join(', ')}</p>
      </div>
      <div class="table-scroll"><table class="t-table t-report">
        <thead>
          <tr><th scope="col" rowspan="2">Date</th>${shown.map((f) => `<th scope="colgroup" colspan="2">${esc(f.name)}</th>`).join('')}<th scope="col" rowspan="2">Par</th></tr>
          <tr>${shown.map(() => '<th scope="col">Matin</th><th scope="col">Soir</th>').join('')}</tr>
        </thead>
        <tbody>${days.filter((d) => d.date <= today || d.date.slice(0, 7) < today.slice(0, 7)).map((d) => {
          const any = readings.some((r) => r.day === d.date);
          const closed = !openByDay.get(d.date);
          if (!any && closed) return `<tr class="t-closed"><th scope="row">${esc(dayFr(d.date))}</th><td colspan="${shown.length * 2 + 1}">Fermé</td></tr>`;
          const by = [...new Set(readings.filter((r) => r.day === d.date && r.initials).map((r) => r.initials))].join(', ');
          return `<tr><th scope="row">${esc(dayFr(d.date))}</th>${shown.map((f) => SLOTS.map(([s]) => {
            const r = get(f.id, d.date, s);
            if (r?.switched_off) return `<td class="t-miss">NA<br><span class="caption">éteint</span></td>`;
            return r ? `<td class="${r.out_of_range ? 't-out' : ''}">${esc(fmtTemp(r.value_c))}<br><span class="caption">${esc(timeFr(r.recorded_at))}</span></td>` : '<td class="t-miss">—</td>';
          }).join('')).join('')}<td>${esc(by)}</td></tr>`;
        }).join('')}</tbody>
      </table></div>
      <section class="stack-8">
        <h2 class="heading">Écarts et actions correctives · ${outs.length}</h2>
        ${outs.length ? `<ul class="t-actions">${outs.map((r) => `<li><strong>${esc(dayFr(r.day))}, ${r.slot}, ${esc(name(r.fridge_id))} : ${esc(fmtTemp(r.value_c))}</strong> (plage ${esc(rangeLabel(r))}) — ${esc(r.corrective_action ?? '')}${r.initials ? ` · ${esc(r.initials)}` : ''}</li>`).join('')}</ul>` : '<p class="muted" style="margin:0">Aucun relevé hors plage ce mois-ci.</p>'}
      </section>
      <p class="caption" style="margin:0">NA : appareil éteint ou non utilisé au moment du relevé.</p>
      <p class="caption" style="margin:0">Généré le ${esc(new Date().toLocaleString('fr-FR', { timeZone: 'Europe/Paris' }))} depuis Plek HQ. Heures de saisie enregistrées automatiquement.</p>
    </main>`;
  const off = on(root, 'click', '[data-print]', () => window.print());
  return () => off();
}
