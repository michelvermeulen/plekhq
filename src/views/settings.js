import { callFunction, message, supabase, temps as tempsApi } from '../lib/api.js';
import { parseTemp } from '../lib/temps.js';
import { esc, notice, on, toast } from '../lib/dom.js';
import { dateTimeFr } from '../lib/format.js';
import { icon } from '../lib/icons.js';

const STATUS = {
  ok: ['ok', 'Clé active'],
  key_refused: ['alert', 'Clé refusée par OpenAI'],
  quota: ['alert', 'Quota dépassé'],
};

export async function renderSettings(root) {
  root.innerHTML = `
    <main class="screen no-tabs">
      <header class="row sticky-head"><a href="#/" class="icon-btn" aria-label="Retour">${icon('back', 22, 2.2)}</a><h1 class="title">Réglages</h1></header>
      <section class="card" id="ai"><p class="muted">Chargement…</p></section>
      <section class="card" id="fridges"><p class="muted">Chargement…</p></section>
      <section class="card">
        <h2 class="heading">Compte</h2>
        <p style="margin:0" id="who" class="muted"></p>
        <button type="button" class="btn" data-action="signout">Se déconnecter</button>
      </section>
    </main>`;

  drawFridges(root.querySelector('#fridges'));
  const { data: { user } } = await supabase.auth.getUser();
  root.querySelector('#who').textContent = user?.email ?? '';

  const drawAi = (st, msg = '') => {
    const [kind, label] = st.key_set ? (STATUS[st.last_status] ?? ['warn', 'À retester']) : ['warn', 'Aucune clé'];
    root.querySelector('#ai').innerHTML = `
      <div class="row-between">
        <h2 class="heading row" style="gap:8px"><span class="badge-icon m-recipes" style="width:36px;height:36px">${icon('ai', 20)}</span>Connexion IA</h2>
        <span class="pill pill-${kind}">${esc(label)}</span>
      </div>
      <p class="muted" style="margin:0;font-size:14px">${st.key_set ? `Testée le ${esc(dateTimeFr(st.last_tested_at))} · modèle ${esc(st.model)}. ` : ''}La clé est chiffrée sur le serveur et n’est jamais réaffichée.</p>
      <form id="ai-form" class="stack" novalidate autocomplete="off">
        <label class="field">${st.key_set ? 'Nouvelle clé OpenAI' : 'Clé OpenAI'}
          <span class="search" style="padding:0 4px 0 12px"><input type="password" name="key" autocomplete="off" spellcheck="false" placeholder="sk-…">
          <button type="button" class="icon-btn" style="background:transparent" data-reveal aria-label="Afficher la clé saisie">${icon('eye', 20)}</button></span></label>
        <label class="field">Modèle<input class="input" name="model" value="${esc(st.model)}" spellcheck="false"></label>
        <button class="btn btn-primary" type="submit">Tester et enregistrer</button>
        <div id="ai-msg">${msg}</div>
      </form>`;
  };

  const loadAi = async (msg) => {
    try { drawAi(await callFunction('ai-settings', { action: 'status' }), msg); }
    catch (err) { root.querySelector('#ai').innerHTML = notice('alert', message(err)); }
  };

  const offs = [
    on(root, 'click', '[data-reveal]', (e, b) => { const i = b.parentElement.querySelector('input'); i.type = i.type === 'password' ? 'text' : 'password'; }),
    on(root, 'submit', '#ai-form', async (e, form) => {
      e.preventDefault();
      const key = form.key.value.trim();
      const msgEl = form.querySelector('#ai-msg');
      if (!key) { msgEl.innerHTML = notice('alert', 'Saisissez la clé.'); return; }
      const btn = form.querySelector('[type=submit]');
      btn.disabled = true; msgEl.innerHTML = '<p class="muted" style="margin:0">Test en cours…</p>';
      try {
        await callFunction('ai-settings', { action: 'save', key, model: form.model.value.trim() });
        form.key.value = '';
        await loadAi(notice('ok', 'Clé testée et enregistrée.'));
      } catch (err) {
        btn.disabled = false;
        msgEl.innerHTML = notice('alert', `${message(err)} L’ancienne clé reste utilisée.`);
      }
    }),
    on(root, 'click', '[data-action=signout]', async () => { await supabase.auth.signOut(); toast('Déconnecté'); }),
  ];
  await loadAi();
  return () => offs.forEach((f) => f());
}

// ——— Appareils froids des relevés de températures ———
const num = (v) => String(Number(v)).replace('.', ',');
async function drawFridges(el) {
  let list;
  try { list = await tempsApi.fridges(); } catch (err) { el.innerHTML = notice('alert', message(err)); return; }
  const row = (f, i) => `
    <form class="stack" data-fridge-form="${i}" style="gap:12px;padding:12px 0;border-top:${i ? '1px solid var(--divider)' : '0'}" novalidate>
      <label class="field">Nom<input class="input" name="name" value="${esc(f.name ?? '')}" placeholder="Ex. Congélateur"></label>
      <div class="grid-2">
        <label class="field">Minimum (°C)<input class="input" name="min" inputmode="decimal" value="${f.min_c === undefined ? '0' : esc(num(f.min_c))}"></label>
        <label class="field">Maximum (°C)<input class="input" name="max" inputmode="decimal" value="${f.max_c === undefined ? '4' : esc(num(f.max_c))}"></label>
      </div>
      <div class="row-between" style="gap:8px">
        ${f.id ? `<label class="check"><input type="checkbox" name="active" ${f.active ? 'checked' : ''}>Relevé chaque jour</label>` : '<span></span>'}
        <button type="submit" class="btn btn-sm ${f.id ? '' : 'btn-primary'}">${f.id ? 'Enregistrer' : 'Ajouter'}</button>
      </div>
      <div data-msg></div>
    </form>`;
  const draw = () => {
    el.innerHTML = `
      <h2 class="heading row" style="gap:8px"><span class="badge-icon m-temps" style="width:36px;height:36px">${icon('thermo', 20)}</span>Relevés de température</h2>
      <p class="muted" style="margin:0;font-size:14px">Vos frigos et la plage autorisée. Une valeur hors plage demande une action corrective. Changer une plage ne modifie pas les relevés déjà faits.</p>
      <div>${list.map(row).join('')}${row({ active: true }, list.length)}</div>`;
  };
  draw();
  el.addEventListener('submit', async (e) => {
    const form = e.target.closest('[data-fridge-form]');
    if (!form) return;
    e.preventDefault();
    const i = Number(form.dataset.fridgeForm);
    const cur = list[i] ?? {};
    const min = parseTemp(form.min.value), max = parseTemp(form.max.value);
    const msg = form.querySelector('[data-msg]');
    if (!form.name.value.trim()) { msg.innerHTML = notice('alert', 'Donnez un nom à l’appareil.'); return; }
    if (min === null || max === null || Number.isNaN(min) || Number.isNaN(max) || min >= max) { msg.innerHTML = notice('alert', 'Plage invalide : le minimum doit être inférieur au maximum.'); return; }
    try {
      const saved = await tempsApi.saveFridge({ id: cur.id, name: form.name.value.trim(), min_c: min, max_c: max, active: cur.id ? form.active.checked : true, position: list.length + 1 });
      if (cur.id) list[i] = saved; else list.push(saved);
      draw();
      toast(cur.id ? 'Appareil enregistré' : 'Appareil ajouté');
    } catch (err) { msg.innerHTML = notice('alert', message(err)); }
  });
}
