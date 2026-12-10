import { supabase } from '../lib/api.js';
import { esc, notice } from '../lib/dom.js';
import { wordmark } from '../lib/brand.js';

export function renderLogin(root) {
  const draw = (msg = '') => {
    root.innerHTML = `
      <main class="login">
        <div class="login-brand">
          <h1>${wordmark(64)}</h1>
          <p class="display" style="font-size:30px;margin:0">Les coûts, l’hygiène et les tâches du café, <span class="hl">au même endroit</span></p>
        </div>
        <form class="card" novalidate>
          <p class="muted" style="margin:0">Connectez-vous pour accéder à l’app.</p>
          <label class="field">E-mail<input class="input" type="email" name="email" autocomplete="username" required></label>
          <label class="field">Mot de passe<input class="input" type="password" name="password" autocomplete="current-password" minlength="8" required></label>
          <div id="msg">${msg}</div>
          <button class="btn btn-primary" type="submit">Se connecter</button>
        </form>
      </main>`;
    const form = root.querySelector('form');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = form.email.value.trim();
      const password = form.password.value;
      const msgEl = form.querySelector('#msg');
      if (!email || password.length < 8) { msgEl.innerHTML = notice('alert', 'E-mail et mot de passe de 8 caractères minimum.'); return; }
      const btn = form.querySelector('[type=submit]');
      btn.disabled = true;
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      btn.disabled = false;
      if (error) { msgEl.innerHTML = notice('alert', error.message.includes('Invalid login') ? 'E-mail ou mot de passe incorrect.' : error.message); return; }
    });
  };
  draw();
}

export function renderNotAllowed(root, email) {
  root.innerHTML = `
    <main class="login"><div class="card">
      <h1 class="title">Accès en attente</h1>
      <p style="margin:0">Le compte <strong>${esc(email)}</strong> est connecté mais pas encore autorisé à voir les données de Plek.</p>
      <button class="btn" type="button" data-out>Se déconnecter</button>
    </div></main>`;
  root.querySelector('[data-out]').addEventListener('click', () => supabase.auth.signOut());
}
