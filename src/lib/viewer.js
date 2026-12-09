// Visionneuse plein écran des photos (bons de livraison) : pages, zoom au toucher, ouverture dans un onglet.
import { esc } from './dom.js';
import { icon } from './icons.js';

export function openViewer(urls, { start = 0, title = '' } = {}) {
  if (!urls.length) return;
  let i = Math.min(start, urls.length - 1);
  let zoom = false;
  const opener = document.activeElement;
  const el = document.createElement('div');
  el.className = 'viewer';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', title || 'Photo');
  document.body.append(el);
  document.body.style.overflow = 'hidden';

  const draw = () => {
    el.innerHTML = `
      <div class="viewer-bar">
        <span class="viewer-title">${esc(title)}${urls.length > 1 ? ` · page ${i + 1}/${urls.length}` : ''}</span>
        <a class="viewer-btn" href="${esc(urls[i])}" target="_blank" rel="noopener" aria-label="Ouvrir la photo dans un onglet">${icon('upload', 20)}</a>
        <button type="button" class="viewer-btn" data-v="close" aria-label="Fermer">${icon('close', 22, 2.4)}</button>
      </div>
      <div class="viewer-stage ${zoom ? 'is-zoom' : ''}" data-v="zoom">
        <img src="${esc(urls[i])}" alt="${esc(title)}${urls.length > 1 ? `, page ${i + 1}` : ''}">
      </div>
      ${urls.length > 1 ? `<div class="viewer-nav">
        <button type="button" class="viewer-btn" data-v="prev" aria-label="Page précédente" ${i === 0 ? 'disabled' : ''}>${icon('back', 22)}</button>
        <button type="button" class="viewer-btn" data-v="next" aria-label="Page suivante" ${i === urls.length - 1 ? 'disabled' : ''}>${icon('next', 22)}</button>
      </div>` : ''}
      <p class="viewer-hint">${zoom ? 'Touchez pour revenir à l’écran entier' : 'Touchez la photo pour zoomer'}</p>`;
  };
  const close = () => {
    el.remove();
    document.body.style.overflow = '';
    document.removeEventListener('keydown', onKey);
    opener?.focus?.();
  };
  const go = (d) => { const n = i + d; if (n >= 0 && n < urls.length) { i = n; zoom = false; draw(); } };
  const onKey = (e) => {
    if (e.key === 'Escape') close();
    if (e.key === 'ArrowLeft') go(-1);
    if (e.key === 'ArrowRight') go(1);
  };
  el.addEventListener('click', (e) => {
    const b = e.target.closest('[data-v]');
    if (!b) return;
    const v = b.dataset.v;
    if (v === 'close') close();
    else if (v === 'prev') go(-1);
    else if (v === 'next') go(1);
    else if (v === 'zoom') { zoom = !zoom; draw(); }
  });
  // Glisser à gauche / à droite pour changer de page (hors zoom).
  let x0 = null;
  el.addEventListener('touchstart', (e) => { x0 = zoom ? null : e.touches[0].clientX; }, { passive: true });
  el.addEventListener('touchend', (e) => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0;
    if (Math.abs(dx) > 60) go(dx < 0 ? 1 : -1);
    x0 = null;
  });
  document.addEventListener('keydown', onKey);
  draw();
  el.querySelector('[data-v=close]').focus();
}
