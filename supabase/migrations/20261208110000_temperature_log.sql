-- Relevés de températures des enceintes froides (PMS) : matin et soir.
-- Un relevé se saisit et se corrige le jour même uniquement, et ne se supprime pas : c'est un registre de contrôle.

create table public.fridges (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  min_c numeric(4,1) not null default 0,
  max_c numeric(4,1) not null default 4,
  position integer not null default 0,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint fridges_range check (min_c < max_c)
);
create trigger fridges_touch before update on public.fridges for each row execute function private.touch_updated_at();
alter table public.fridges enable row level security;
create policy fridges_members on public.fridges for all to authenticated
  using ((select private.is_member())) with check ((select private.is_member()));
revoke all on public.fridges from anon;

create table public.temperature_readings (
  id uuid primary key default gen_random_uuid(),
  fridge_id uuid not null references public.fridges (id) on delete restrict,
  day date not null,
  slot text not null check (slot in ('matin', 'soir')),
  value_c numeric(4,1) not null check (value_c between -40 and 40),
  -- Plage en vigueur au moment du relevé : modifier la plage plus tard ne réécrit pas l'historique.
  min_c numeric(4,1) not null,
  max_c numeric(4,1) not null,
  out_of_range boolean generated always as (value_c < min_c or value_c > max_c) stored,
  corrective_action text,
  initials text check (initials is null or length(initials) <= 12),
  recorded_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint readings_one_per_slot unique (fridge_id, day, slot),
  constraint readings_action_when_out check (not (value_c < min_c or value_c > max_c) or length(trim(coalesce(corrective_action, ''))) > 0)
);
create index temperature_readings_day_idx on public.temperature_readings (day);

-- La plage est recopiée depuis l'appareil, côté base.
create or replace function private.reading_snapshot_range()
returns trigger language plpgsql set search_path = '' as $$
begin
  select f.min_c, f.max_c into new.min_c, new.max_c from public.fridges f where f.id = new.fridge_id;
  if new.min_c is null then raise exception 'unknown_fridge'; end if;
  new.updated_at := now();
  if tg_op = 'UPDATE' then
    new.recorded_at := old.recorded_at;
    new.fridge_id := old.fridge_id; new.day := old.day; new.slot := old.slot;
    new.min_c := old.min_c; new.max_c := old.max_c;
  end if;
  return new;
end $$;
create trigger readings_snapshot before insert or update on public.temperature_readings
  for each row execute function private.reading_snapshot_range();

alter table public.temperature_readings enable row level security;
create policy readings_read on public.temperature_readings for select to authenticated using ((select private.is_member()));
create policy readings_insert_today on public.temperature_readings for insert to authenticated
  with check ((select private.is_member()) and day = (now() at time zone 'Europe/Paris')::date);
create policy readings_update_today on public.temperature_readings for update to authenticated
  using ((select private.is_member()) and day = (now() at time zone 'Europe/Paris')::date)
  with check ((select private.is_member()) and day = (now() at time zone 'Europe/Paris')::date);
-- Pas de suppression.
revoke all on public.temperature_readings from anon;
revoke delete on public.temperature_readings from authenticated;

insert into public.fridges (name, min_c, max_c, position) values
  ('Vitrine pâtisserie', 0, 4, 1),
  ('Frigo boissons', 0, 4, 2),
  ('Frigo fruits', 0, 4, 3),
  ('Frigo arrière-cuisine', 0, 4, 4);
