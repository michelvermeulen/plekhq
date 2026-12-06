// Champ texte avec suggestions sous la saisie (fournisseurs, articles…).

/** Champ avec suggestions sous la saisie. `suggest(texte)` renvoie [{ html, value }]. */
export function combo(input, box, suggest, onPick) {
  let open = false;
  let options = [];
  const draw = () => {
    options = open ? suggest(input.value) : [];
    input.setAttribute('aria-expanded', String(options.length > 0));
    box.innerHTML = options.length
      ? `<div class="results" role="listbox">${options.map((o, i) => `<button type="button" role="option" data-opt="${i}">${o.html}</button>`).join('')}</div>`
      : '';
  };
  input.addEventListener('focus', () => { open = true; draw(); });
  input.addEventListener('input', () => { open = true; draw(); });
  input.addEventListener('keydown', (e) => { if (e.key === 'Escape' && open) { e.stopPropagation(); open = false; draw(); } });
  input.addEventListener('blur', () => setTimeout(() => { if (!box.contains(document.activeElement)) { open = false; draw(); } }, 150));
  box.addEventListener('mousedown', (e) => e.preventDefault()); // garde le focus dans le champ
  box.addEventListener('click', (e) => {
    const b = e.target.closest('[data-opt]');
    if (!b) return;
    const o = options[Number(b.dataset.opt)];
    open = false; draw();
    onPick(o);
  });
  return { close: () => { open = false; draw(); } };
}

