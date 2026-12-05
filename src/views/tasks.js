import { tasks as api, message } from '../lib/api.js';
import { todayParis } from '../lib/calendar.js';
import { esc, on, toast } from '../lib/dom.js';
import { shortDate } from '../lib/format.js';
import { icon } from '../lib/icons.js';
import { confirmSheet, openSheet } from '../lib/sheet.js';

export async function renderTasks(root) {
  let list = [];
  let filter = 'all';
  let query = '';

  root.innerHTML = `
    <main class="screen">
      <header class="screen-head">
        <div class="row">
          <span class="badge-icon m-tasks">${icon('tasks')}</span>
          <div class="stack-8" style="gap:4px"><h1 class="title">Tâches</h1><span class="label" id="count"></span></div>
        </div>
        <button class="btn btn-primary btn-sm" type="button" data-action="new">${icon('plus', 20, 2.4)}Nouvelle</button>
      </header>
      <div class="stack">
        <label class="search">${icon('search', 18)}<input type="search" id="q" placeholder="Rechercher dans les titres et notes" aria-label="Rechercher une tâche"></label>
        <div class="chips" role="group" aria-label="Filtres">
          <button type="button" class="chip" data-filter="all" aria-pressed="true">Toutes</button>
          <button type="button" class="chip" data-filter="today" aria-pressed="false">Aujourd’hui</button>
          <button type="button" class="chip" data-filter="done" aria-pressed="false">Terminées</button>
        </div>
      </div>
      <div id="lists" class="stack" style="gap:24px"></div>
    </main>`;

  const draw = () => {
    const today = todayParis();
    const q = query.trim().toLowerCase();
    const matches = (t) => !q || t.title.toLowerCase().includes(q) || (t.notes ?? '').toLowerCase().includes(q);
    let shown = list.filter(matches);
    if (filter === 'today') shown = shown.filter((t) => t.due_date === today);
    if (filter === 'done') shown = shown.filter((t) => t.done_at);
    const open = shown.filter((t) => !t.done_at);
    const done = shown.filter((t) => t.done_at);
    const doneTotal = list.filter((t) => t.done_at).length;
    root.querySelector('#count').textContent = `${doneTotal} terminée${doneTotal > 1 ? 's' : ''} sur ${list.length}`;
    root.querySelectorAll('[data-filter]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.filter === filter)));
    const todayCount = list.filter((t) => t.due_date === today && !t.done_at).length;
    root.querySelector('[data-filter=today]').textContent = `Aujourd’hui${todayCount ? ` · ${todayCount}` : ''}`;

    const row = (t) => {
      const lateTask = !t.done_at && t.due_date && t.due_date < today;
      const pills = [];
      if (lateTask) pills.push(`<span class="pill pill-alert">En retard · ${esc(shortDate(t.due_date))}</span>`);
      else if (t.due_date === today && !t.done_at) pills.push('<span class="pill pill-sun">Aujourd’hui</span>');
      else if (t.due_date) pills.push(`<span class="pill pill-warn" style="background:var(--cream);color:var(--ink-soft)">${esc(shortDate(t.due_date))}</span>`);
      if (t.priority === 'important') pills.push('<span class="pill pill-ink">Importante</span>');
      return `
        <div class="row" style="align-items:flex-start;padding:12px 0">
          <input type="checkbox" data-toggle="${t.id}" ${t.done_at ? 'checked' : ''} aria-label="${t.done_at ? 'Rouvrir' : 'Terminer'} : ${esc(t.title)}" style="width:24px;height:24px;margin:0;accent-color:var(--forest);flex:none">
          <button type="button" data-edit="${t.id}" class="grow" style="all:unset;cursor:pointer;display:flex;flex-direction:column;gap:4px;min-width:0">
            <span style="font-size:16px;line-height:22px;font-weight:600;${t.done_at ? 'text-decoration:line-through;color:var(--ink-soft)' : ''}">${esc(t.title)}</span>
            ${t.notes ? `<span style="font-size:14px;line-height:20px;color:var(--ink-soft)">${esc(t.notes)}</span>` : ''}
            ${pills.length ? `<span class="chips" style="gap:8px;padding-top:4px">${pills.join('')}</span>` : ''}
          </button>
        </div>`;
    };
    const section = (title, items) => `
      <section class="stack-8">
        <h2 class="label">${title} · ${items.length}</h2>
        ${items.length ? `<div class="list">${items.map(row).join('')}</div>` : '<p class="empty card">Aucune tâche.</p>'}
      </section>`;
    root.querySelector('#lists').innerHTML = filter === 'done'
      ? section('Terminées', done)
      : section('À faire', open) + (done.length ? `<details><summary class="label" style="min-height:44px;display:flex;align-items:center;cursor:pointer">Terminées · ${done.length}</summary><div class="list">${done.map(row).join('')}</div></details>` : '');
  };

  const load = async () => { list = await api.list(); draw(); };

  const openForm = (task = null) => {
    const s = openSheet({
      title: task ? 'Modifier la tâche' : 'Nouvelle tâche',
      labelledIcon: `<span class="badge-icon m-tasks" style="width:40px;height:40px">${icon('tasks', 20)}</span>`,
      body: `
        <form id="task-form" class="stack" novalidate>
          <label class="field">Titre *<input class="input" name="title" required value="${esc(task?.title ?? '')}"></label>
          <label class="field">Notes<textarea class="textarea" name="notes" rows="3">${esc(task?.notes ?? '')}</textarea></label>
          <label class="field">Échéance<input class="input" type="date" name="due_date" value="${esc(task?.due_date ?? '')}"></label>
          <label class="check"><input type="checkbox" name="important" ${task?.priority === 'important' ? 'checked' : ''}>Importante</label>
          <div id="form-msg"></div>
        </form>`,
      foot: `${task ? `<button type="button" class="btn btn-danger" data-delete>${icon('trash', 18)}Supprimer</button>` : ''}<button type="submit" form="task-form" class="btn btn-primary">Enregistrer</button>`,
    });
    const form = s.el.querySelector('form');
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const title = form.title.value.trim();
      if (!title) { form.querySelector('#form-msg').innerHTML = '<p class="notice notice-alert">Le titre est obligatoire.</p>'; form.title.focus(); return; }
      const data = { title, notes: form.notes.value.trim() || null, due_date: form.due_date.value || null, priority: form.important.checked ? 'important' : 'normal' };
      try {
        if (task) await api.update(task.id, data); else await api.create(data);
        s.close(); await load(); toast('Tâche enregistrée');
      } catch (err) { form.querySelector('#form-msg').innerHTML = `<p class="notice notice-alert">${esc(message(err))}</p>`; }
    });
    s.el.querySelector('[data-delete]')?.addEventListener('click', async () => {
      if (!(await confirmSheet({ title: 'Supprimer la tâche ?', message: `« ${task.title} » sera supprimée définitivement.`, confirmLabel: 'Supprimer', danger: true }))) return;
      try { await api.remove(task.id); s.close(); await load(); toast('Tâche supprimée'); } catch (err) { toast(message(err)); }
    });
  };

  const offs = [
    on(root, 'click', '[data-action=new]', () => openForm()),
    on(root, 'click', '[data-filter]', (e, b) => { filter = b.dataset.filter; draw(); }),
    on(root, 'click', '[data-edit]', (e, b) => openForm(list.find((t) => t.id === b.dataset.edit))),
    on(root, 'change', '[data-toggle]', async (e, box) => {
      const t = list.find((x) => x.id === box.dataset.toggle);
      const previous = t.done_at;
      t.done_at = box.checked ? new Date().toISOString() : null;
      draw();
      try { await api.update(t.id, { done_at: t.done_at }); }
      catch (err) { t.done_at = previous; draw(); toast(message(err)); }
    }),
    on(root, 'input', '#q', (e, input) => { query = input.value; draw(); }),
  ];
  await load();
  return () => offs.forEach((f) => f());
}
