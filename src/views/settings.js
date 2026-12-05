import { callFunction, message, supabase } from '../lib/api.js';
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
      <header class="row"><a href="#/" class="icon-btn" aria-label="Retour">${icon('back', 22, 2.2)}</a><h1 class="title">Réglages</h1></header>
      <section class="card" id="ai"><p class="muted">Chargement…</p></section>
      <section class="card">
        <h2 class="heading">Compte</h2>
        <p style="margin:0" id="who" class="muted"></p>
        <button type="button" class="btn" data-action="signout">Se déconnecter</button>
      </section>
    </main>`;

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
