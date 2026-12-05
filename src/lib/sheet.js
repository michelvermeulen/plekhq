// Fenêtres (feuilles) : croix de fermeture, seul le contenu défile, seule la fenêtre au premier plan est active.
import { esc } from './dom.js';
import { icon } from './icons.js';

const stack = [];

function refreshInert() {
  const app = document.getElementById('app');
  if (app) app.inert = stack.length > 0;
  stack.forEach((s, i) => { s.backdrop.inert = i !== stack.length - 1; });
  document.body.classList.toggle('sheet-open', stack.length > 0);
}

/**
 * Ouvre une feuille. body et foot sont du HTML déjà échappé.
 * Renvoie { el, close }. onClose est appelé à la fermeture.
 */
export function openSheet({ title, body, foot = '', onClose, labelledIcon = '' }) {
  const backdrop = document.createElement('div');
  backdrop.className = 'sheet-backdrop';
  const id = 'sheet-' + Math.random().toString(36).slice(2);
  backdrop.innerHTML = `
    <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="${id}">
      <div class="sheet-head">
        <div class="row grow">${labelledIcon}<h2 id="${id}" class="heading">${esc(title)}</h2></div>
        <button type="button" class="icon-btn on-cream" data-close aria-label="Fermer">${icon('close', 20, 2.2)}</button>
      </div>
      <div class="sheet-body">${body}</div>
      ${foot ? `<div class="sheet-foot">${foot}</div>` : ''}
    </div>`;
  const previousFocus = document.activeElement;
  const entry = { backdrop };
  const close = () => {
    const i = stack.indexOf(entry);
    if (i === -1) return;
    stack.splice(i, 1);
    backdrop.remove();
    refreshInert();
    document.removeEventListener('keydown', onKey);
    if (previousFocus && previousFocus.focus) previousFocus.focus();
    onClose?.();
  };
  const onKey = (e) => { if (e.key === 'Escape' && stack[stack.length - 1] === entry) close(); };
  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop || e.target.closest('[data-close]')) close();
  });
  document.addEventListener('keydown', onKey);
  document.body.append(backdrop);
  stack.push(entry);
  refreshInert();
  const first = backdrop.querySelector('.sheet-body input, .sheet-body textarea, .sheet-body select, [data-close]');
  first?.focus({ preventScroll: true });
  return { el: backdrop.querySelector('.sheet'), close };
}

/** Confirmation : renvoie une promesse booléenne. */
export function confirmSheet({ title, message, confirmLabel = 'Confirmer', danger = false }) {
  return new Promise((resolve) => {
    let answered = false;
    const s = openSheet({
      title,
      body: `<p style="margin:0">${esc(message)}</p>`,
      foot: `<button type="button" class="btn" data-no>Annuler</button><button type="button" class="btn ${danger ? 'btn-danger' : 'btn-primary'}" data-yes>${esc(confirmLabel)}</button>`,
      onClose: () => { if (!answered) resolve(false); },
    });
    s.el.querySelector('[data-no]').addEventListener('click', () => { answered = true; resolve(false); s.close(); });
    s.el.querySelector('[data-yes]').addEventListener('click', () => { answered = true; resolve(true); s.close(); });
  });
}

export function closeAllSheets() {
  while (stack.length) stack[stack.length - 1].backdrop.querySelector('[data-close]').click();
}
