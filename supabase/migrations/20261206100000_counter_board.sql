-- Idées du jour pour le panneau de comptoir : une série par jour, la même pour toute l'équipe.
create table public.counter_board (
  day date primary key,
  ideas jsonb not null,
  created_at timestamptz not null default now()
);
alter table public.counter_board enable row level security;
create policy counter_board_read on public.counter_board for select to authenticated using ((select private.is_member()));
revoke all on public.counter_board from anon;
-- Écriture réservée à la fonction Edge (service role).
