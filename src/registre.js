// Registre public des allergènes : lecture seule, sans compte. Seul le contenu public est lisible.
import './styles.css';
import { registry } from './lib/api.js';
import { esc } from './lib/dom.js';
import { dayMonthFr } from './lib/format.js';
import { icon } from './lib/icons.js';
import { normalizeName } from './lib/text.js';

const root = document.getElementById('registre');
let rows = [];
let query = '';

const label = (a) => `${a.label}${a.detail ? ` (${a.detail})` : ''}`;

function draw() {
  const q = normalizeName(query);
  const shown = rows.filter((r) => !q || normalizeName(r.public_name).includes(q));
  root.querySelector('#rows').innerHTML = shown.length ? shown.map((r) => `
    <article class="card">
      <h2 class="heading">${esc(r.public_name)}</h2>
      <div class="stack-8"><span class="caption strong">Contient</span>
        ${r.contains.length ? `<div class="chips">${r.contains.map((a) => `<span class="pill pill-ink" style="font-size:14px;line-height:20px;padding:4px 12px;border-radius:999px">${esc(label(a))}</span>`).join('')}</div>` : '<span>Aucun des 14 allergènes à déclaration obligatoire.</span>'}
      </div>
      <div class="stack-8"><span class="caption strong">Traces possibles</span>
        ${r.traces.length ? `<div class="chips">${r.traces.map((a) => `<span class="pill" style="font-size:14px;line-height:20px;padding:3px 12px;border-radius:999px;border:1.5px solid var(--ink)">${esc(label(a))}</span>`).join('')}</div>` : '<span>Aucune déclarée.</span>'}
      </div>
      <span class="caption">Mis à jour le ${esc(dayMonthFr(r.updated_at))}</span>
    </article>`).join('') : `<p class="card empty">${rows.length ? 'Aucun produit ne correspond.' : 'Aucun produit publié pour le moment.'}</p>`;
}

root.innerHTML = `
  <header style="background:var(--sage);border-radius:0 0 var(--r-lg) var(--r-lg)">
    <div style="max-width:640px;margin:0 auto;padding:24px 20px;display:flex;flex-direction:column;gap:12px">
      <span class="badge-icon" style="background:#fff;color:var(--sage-ink)">${icon('leaf')}</span>
      <span class="label" style="color:var(--sage-ink);font-weight:700">plek Bailleul</span>
      <h1 class="title">Allergènes de nos produits</h1>
      <p style="margin:0;font-size:14px;line-height:20px">Les 14 allergènes à déclaration obligatoire, vérifiés sur les étiquettes et fiches de nos fournisseurs. Une question ? Demandez au comptoir.</p>
    </div>
  </header>
  <main class="screen no-tabs" style="gap:12px">
    <label class="search">${icon('search', 18)}<input type="search" placeholder="Filtrer par produit" aria-label="Filtrer par produit"></label>
    <div id="rows" class="stack"><p class="muted">Chargement…</p></div>
  </main>`;
root.querySelector('input').addEventListener('input', (e) => { query = e.target.value; draw(); });

registry.list().then((r) => { rows = r; draw(); }).catch(() => {
  root.querySelector('#rows').innerHTML = '<p class="card notice notice-alert">Le registre est momentanément indisponible. Demandez la liste des allergènes au comptoir.</p>';
});
