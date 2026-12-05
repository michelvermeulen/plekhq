-- Tâches récurrentes : une occurrence ouverte à la fois ; la suivante est créée quand on coche la tâche.
alter table public.tasks
  add column recurrence text check (recurrence in ('daily', 'open_days', 'weekly', 'monthly', 'yearly')),
  add column recurrence_interval integer not null default 1 check (recurrence_interval between 1 and 52),
  add column moment text check (moment in ('matin', 'midi', 'soir')),
  add column series_id uuid;
alter table public.tasks add constraint tasks_recurring_needs_due check (recurrence is null or due_date is not null);
-- Une seule occurrence par série et par date : recocher ou renvoyer la même action ne crée pas de doublon.
create unique index tasks_series_due_unique on public.tasks (series_id, due_date) where series_id is not null;
