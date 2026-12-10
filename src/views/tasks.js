import { tasks as api, message } from '../lib/api.js';
import { todayParis } from '../lib/calendar.js';
import { saveDone } from '../lib/task-done.js';
import { loadTempTasks } from '../lib/temp-tasks.js';
import { esc, notice, on, toast } from '../lib/dom.js';
import { shortDate } from '../lib/format.js';
import { icon } from '../lib/icons.js';
import { MOMENTS, momentRank, RECURRENCES, recurrenceLabel } from '../lib/recurrence.js';
import { confirmSheet, openSheet } from '../lib/sheet.js';
import { tasksSwitch } from './shopping.js';

const MOMENT_LABEL = Object.fromEntries(MOMENTS);
const repeatIcon = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17 2l4 4-4 4"/><path d="M3 11v-1a4 4 0 0 1 4-4h14"/><path d="M7 22l-4-4 4-4"/><path d="M21 13v1a4 4 0 0 1-4 4H3"/></svg>';

export async function renderTasks(root) {
  let list = [];
  let autoTasks = []; // relevés de températures du jour, non modifiables
  let filter = 'today'; // par défaut : la journée en cours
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
      ${tasksSwitch('tasks')}
      <div class="stack">
        <label class="search">${icon('search', 18)}<input type="search" id="q" placeholder="Rechercher dans les titres et notes" aria-label="Rechercher une tâche"></label>
        <div class="chips" role="group" aria-label="Filtres">
          <button type="button" class="chip" data-filter="today" aria-pressed="true">Aujourd’hui</button>
          <button type="button" class="chip" data-filter="all" aria-pressed="false">Toutes</button>
          <button type="button" class="chip" data-filter="recurring" aria-pressed="false">Récurrentes</button>
          <button type="button" class="chip" data-filter="done" aria-pressed="false">Terminées</button>
        </div>
      </div>
      <div id="lists" class="stack" style="gap:24px"></div>
    </main>`;

  const sortOpen = (a, b) => (a.due_date ?? '9999').localeCompare(b.due_date ?? '9999') || momentRank(a.moment) - momentRank(b.moment) || a.created_at.localeCompare(b.created_at);

  const draw = () => {
    const today = todayParis();
    const q = query.trim().toLowerCase();
    const matches = (t) => !q || t.title.toLowerCase().includes(q) || (t.notes ?? '').toLowerCase().includes(q);
    const all = [...autoTasks, ...list];
    let shown = all.filter(matches);
    // Aujourd'hui : les tâches du jour, plus celles en retard (encore à faire), comme dans la plupart des apps de tâches.
    if (filter === 'today') shown = shown.filter((t) => t.due_date === today || (!t.done_at && t.due_date && t.due_date < today));
    if (filter === 'recurring') shown = shown.filter((t) => t.recurrence);
    if (filter === 'done') shown = shown.filter((t) => t.done_at);
    const open = shown.filter((t) => !t.done_at).sort(sortOpen);
    const done = shown.filter((t) => t.done_at).sort((a, b) => b.done_at.localeCompare(a.done_at));
    const doneTotal = all.filter((t) => t.done_at).length;
    root.querySelector('#count').textContent = `${doneTotal} terminée${doneTotal > 1 ? 's' : ''} sur ${all.length}`;
    root.querySelectorAll('[data-filter]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.filter === filter)));
    const todayCount = all.filter((t) => !t.done_at && t.due_date && t.due_date <= today).length;
    root.querySelector('[data-filter=today]').textContent = `Aujourd’hui${todayCount ? ` · ${todayCount}` : ''}`;

    const autoRow = (t) => `
        <a href="${t.href}" class="row" style="align-items:flex-start;padding:12px 0;color:inherit;text-decoration:none">
          <span class="auto-check ${t.done_at ? 'is-done' : ''}" aria-hidden="true">${t.done_at ? icon('tick', 16, 3) : icon('thermo', 16)}</span>
          <span style="flex:1;display:flex;flex-direction:column;gap:4px;min-width:0">
            <span style="font-size:16px;line-height:22px;font-weight:600;${t.done_at ? 'text-decoration:line-through;color:var(--ink-soft)' : ''}">${esc(t.title)}</span>
            <span style="font-size:14px;line-height:20px;color:${t.out ? 'var(--alert-ink)' : 'var(--ink-soft)'}">${esc(t.notes)}</span>
            <span class="chips" style="gap:8px;padding-top:4px">${t.done_at ? '' : '<span class="pill pill-sun">Aujourd’hui</span>'}<span class="pill" style="background:var(--sky);color:var(--sky-ink)">${esc(MOMENT_LABEL[t.moment])}</span><span class="pill pill-blush">Automatique</span></span>
          </span>
          <span style="color:var(--ink-3);padding-top:2px">${icon('next', 20)}</span>
        </a>`;
    const row = (t) => {
      if (t.auto) return autoRow(t);
      const lateTask = !t.done_at && t.due_date && t.due_date < today;
      const pills = [];
      if (lateTask) pills.push(`<span class="pill pill-alert">En retard · ${esc(shortDate(t.due_date))}</span>`);
      else if (t.due_date === today && !t.done_at) pills.push('<span class="pill pill-sun">Aujourd’hui</span>');
      else if (t.due_date) pills.push(`<span class="pill" style="background:var(--cream);color:var(--ink-soft)">${esc(shortDate(t.due_date))}</span>`);
      if (t.moment) pills.push(`<span class="pill" style="background:var(--sky);color:var(--sky-ink)">${esc(MOMENT_LABEL[t.moment])}</span>`);
      if (t.recurrence) pills.push(`<span class="pill" style="background:var(--sage);color:var(--sage-ink)">${repeatIcon}${esc(recurrenceLabel(t))}</span>`);
      if (t.priority === 'important') pills.push('<span class="pill pill-ink">Importante</span>');
      return `
        <div class="row" style="align-items:flex-start;padding:12px 0">
          <input type="checkbox" data-toggle="${t.id}" ${t.done_at ? 'checked' : ''} aria-label="${t.done_at ? 'Rouvrir' : 'Terminer'} : ${esc(t.title)}" style="width:24px;height:24px;margin:0;accent-color:var(--forest);flex:none">
          <button type="button" data-edit="${t.id}" style="all:unset;flex:1;cursor:pointer;display:flex;flex-direction:column;gap:4px;min-width:0">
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

  const load = async () => {
    [list, autoTasks] = await Promise.all([api.list(), loadTempTasks(todayParis())]);
    draw();
  };

  const openForm = (task = null) => {
    const today = todayParis();
    const s = openSheet({
      title: task ? 'Modifier la tâche' : 'Nouvelle tâche',
      labelledIcon: `<span class="badge-icon m-tasks" style="width:40px;height:40px">${icon('tasks', 20)}</span>`,
      body: `
        <form id="task-form" class="stack" novalidate>
          <label class="field">Titre *<input class="input" name="title" required value="${esc(task?.title ?? '')}"></label>
          <label class="field">Notes<textarea class="textarea" name="notes" rows="3">${esc(task?.notes ?? '')}</textarea></label>
          <label class="field">Répétition<select class="select" name="recurrence">${RECURRENCES.map(([v, l]) => `<option value="${v}" ${(task?.recurrence ?? '') === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
          <label class="field" id="interval-field">Tous les…<select class="select" name="interval">${[1, 2, 3, 4, 6].map((n) => `<option value="${n}" ${(task?.recurrence_interval ?? 1) === n ? 'selected' : ''}>${n === 1 ? '1 (chaque fois)' : n}</option>`).join('')}</select></label>
          <div class="grid-2">
            <label class="field"><span id="due-label">Échéance</span><input class="input" type="date" name="due_date" value="${esc(task?.due_date ?? '')}"></label>
            <label class="field">Moment<select class="select" name="moment">${MOMENTS.map(([v, l]) => `<option value="${v}" ${(task?.moment ?? '') === v ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select></label>
          </div>
          <p class="caption" id="repeat-help" style="margin:0"></p>
          <label class="check"><input type="checkbox" name="important" ${task?.priority === 'important' ? 'checked' : ''}>Importante</label>
          <div id="form-msg"></div>
        </form>`,
      foot: `${task ? `<button type="button" class="btn btn-danger" data-delete>${icon('trash', 18)}Supprimer</button>` : ''}<button type="submit" form="task-form" class="btn btn-primary">Enregistrer</button>`,
    });
    const form = s.el.querySelector('form');
    const sync = () => {
      const rule = form.recurrence.value;
      s.el.querySelector('#interval-field').hidden = !['daily', 'weekly', 'monthly', 'yearly'].includes(rule);
      s.el.querySelector('#due-label').textContent = rule ? 'Prochaine fois *' : 'Échéance';
      if (rule && !form.due_date.value) form.due_date.value = today;
      s.el.querySelector('#repeat-help').textContent = rule
        ? `Quand vous cochez la tâche, la suivante est créée automatiquement${rule === 'open_days' ? ' pour le prochain jour d’ouverture (calendrier de Compta)' : ''}.`
        : '';
    };
    form.recurrence.addEventListener('change', sync);
    sync();
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const msg = form.querySelector('#form-msg');
      const title = form.title.value.trim();
      if (!title) { msg.innerHTML = notice('alert', 'Le titre est obligatoire.'); form.title.focus(); return; }
      const recurrence = form.recurrence.value || null;
      if (recurrence && !form.due_date.value) { msg.innerHTML = notice('alert', 'Une tâche récurrente a besoin d’une date.'); return; }
      const data = {
        title, notes: form.notes.value.trim() || null, due_date: form.due_date.value || null,
        priority: form.important.checked ? 'important' : 'normal', recurrence,
        recurrence_interval: recurrence && recurrence !== 'open_days' ? Number(form.interval.value) : 1,
        moment: form.moment.value || null,
      };
      try {
        if (task) {
          await api.update(task.id, data);
          if (recurrence && !task.series_id) await api.ensureSeries({ ...task, ...data });
        } else {
          const created = await api.create(data);
          if (recurrence) await api.ensureSeries(created);
        }
        s.close(); await load(); toast('Tâche enregistrée');
      } catch (err) { msg.innerHTML = notice('alert', message(err)); }
    });
    s.el.querySelector('[data-delete]')?.addEventListener('click', async () => {
      const msgText = task.recurrence
        ? `« ${task.title} » sera supprimée et ne se répétera plus.`
        : `« ${task.title} » sera supprimée définitivement.`;
      if (!(await confirmSheet({ title: 'Supprimer la tâche ?', message: msgText, confirmLabel: 'Supprimer', danger: true }))) return;
      try { await api.remove(task.id); s.close(); await load(); toast('Tâche supprimée'); } catch (err) { toast(message(err)); }
    });
  };

  const complete = async (t, box) => {
    const previous = t.done_at;
    t.done_at = box.checked ? new Date().toISOString() : null;
    draw();
    try {
      const due = await saveDone(t);
      if (due) { await load(); toast(`Prochaine fois : ${shortDate(due)}`); }
    } catch (err) { t.done_at = previous; draw(); toast(message(err)); }
  };

  const offs = [
    on(root, 'click', '[data-action=new]', () => openForm()),
    on(root, 'click', '[data-filter]', (e, b) => { filter = b.dataset.filter; draw(); }),
    on(root, 'click', '[data-edit]', (e, b) => openForm(list.find((t) => t.id === b.dataset.edit))),
    on(root, 'change', '[data-toggle]', (e, box) => complete(list.find((x) => x.id === box.dataset.toggle), box)),
    on(root, 'input', '#q', (e, input) => { query = input.value; draw(); }),
  ];
  await load();
  return () => offs.forEach((f) => f());
}
