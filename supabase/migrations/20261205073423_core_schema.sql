-- Plek HQ — schéma de base
create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

-- Membres autorisés (accès privé)
create table public.members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.members enable row level security;

create or replace function private.is_member()
returns boolean language sql stable security definer set search_path = ''
as $$ select exists (select 1 from public.members m where m.user_id = (select auth.uid())) $$;
grant usage on schema private to authenticated;
grant execute on function private.is_member() to authenticated;

create policy members_self_read on public.members for select to authenticated
  using (user_id = (select auth.uid()));

-- updated_at
create or replace function private.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

-- Tâches
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(trim(title)) > 0),
  notes text,
  due_date date,
  priority text not null default 'normal' check (priority in ('normal','important')),
  done_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Comptabilité
create table public.revenue_days (
  day date primary key,
  amount_cents integer not null check (amount_cents >= 0),
  updated_at timestamptz not null default now()
);
create table public.monthly_targets (
  month date primary key check (extract(day from month) = 1),
  imported_target_cents integer,
  target_cents integer,
  plan_days integer,
  updated_at timestamptz not null default now()
);
create table public.calendar_exceptions (
  day date primary key,
  is_open boolean not null,
  updated_at timestamptz not null default now()
);

-- Catalogue (prix matières)
create table public.catalog_items (
  id uuid primary key default gen_random_uuid(),
  ingredient_name text not null check (length(trim(ingredient_name)) > 0),
  supplier text,
  pack_qty numeric check (pack_qty is null or pack_qty > 0),
  pack_unit text check (pack_unit is null or pack_unit in ('g','kg','ml','cl','l','piece')),
  price_ht_cents integer check (price_ht_cents is null or price_ht_cents >= 0),
  purchase_notes text,
  sort_order integer not null default 0,
  source_line integer,
  allergens_verified boolean not null default false,
  allergens_verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index catalog_items_sort_idx on public.catalog_items (sort_order, id);

create table public.allergen_types (
  code text primary key,
  label text not null,
  position integer not null
);
insert into public.allergen_types (code, label, position) values
  ('gluten','Gluten',1),('crustaces','Crustacés',2),('oeufs','Œufs',3),('poissons','Poissons',4),
  ('arachides','Arachides',5),('soja','Soja',6),('lait','Lait',7),('fruits_a_coque','Fruits à coque',8),
  ('celeri','Céleri',9),('moutarde','Moutarde',10),('sesame','Sésame',11),('sulfites','Sulfites',12),
  ('lupin','Lupin',13),('mollusques','Mollusques',14);

create table public.catalog_allergens (
  item_id uuid not null references public.catalog_items(id) on delete cascade,
  allergen text not null references public.allergen_types(code),
  status text not null check (status in ('present','traces')),
  detail text,
  source text not null default 'manual' check (source in ('manual','ai')),
  primary key (item_id, allergen)
);

-- Recettes
create table public.recipes (
  id uuid primary key,
  title text not null check (length(trim(title)) > 0),
  yield_parts numeric check (yield_parts is null or yield_parts > 0),
  steps jsonb not null default '[]'::jsonb,
  raw_text text,
  version integer not null default 1,
  online boolean not null default false,
  public_name text,
  vat_rate numeric check (vat_rate is null or (vat_rate >= 0 and vat_rate < 1)),
  price_base text not null default 'cost' check (price_base in ('material','cost')),
  coefficient numeric not null default 3 check (coefficient > 0),
  packaging_cents integer check (packaging_cents is null or packaging_cents >= 0),
  labor_cents integer check (labor_cents is null or labor_cents >= 0),
  other_cents integer check (other_cents is null or other_cents >= 0),
  price_ttc_cents integer check (price_ttc_cents is null or price_ttc_cents >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table public.recipe_ingredients (
  id uuid primary key default gen_random_uuid(),
  recipe_id uuid not null references public.recipes(id) on delete cascade,
  position integer not null,
  name text not null,
  qty numeric check (qty is null or qty >= 0),
  unit text,
  catalog_item_id uuid references public.catalog_items(id) on delete set null
);
create index recipe_ingredients_recipe_idx on public.recipe_ingredients (recipe_id, position);
create index recipe_ingredients_item_idx on public.recipe_ingredients (catalog_item_id);

create table public.recipe_save_attempts (
  attempt_id uuid primary key,
  recipe_id uuid not null references public.recipes(id) on delete cascade,
  version integer not null,
  created_at timestamptz not null default now()
);
create index recipe_save_attempts_recipe_idx on public.recipe_save_attempts (recipe_id);

-- Registre public (seul contenu lisible sans compte)
create table public.public_allergens (
  recipe_id uuid primary key references public.recipes(id) on delete cascade,
  public_name text not null,
  contains jsonb not null default '[]'::jsonb,
  traces jsonb not null default '[]'::jsonb,
  updated_at timestamptz not null default now()
);

-- Réglages IA (statut seulement ; la clé est dans le Vault)
create table public.ai_settings (
  id integer primary key default 1 check (id = 1),
  model text not null default 'gpt-4o-mini',
  key_set boolean not null default false,
  last_tested_at timestamptz,
  last_status text,
  updated_at timestamptz not null default now()
);
insert into public.ai_settings (id) values (1);

-- Triggers updated_at
create trigger tasks_touch before update on public.tasks for each row execute function private.touch_updated_at();
create trigger revenue_touch before update on public.revenue_days for each row execute function private.touch_updated_at();
create trigger targets_touch before update on public.monthly_targets for each row execute function private.touch_updated_at();
create trigger calendar_touch before update on public.calendar_exceptions for each row execute function private.touch_updated_at();
create trigger catalog_touch before update on public.catalog_items for each row execute function private.touch_updated_at();

-- RLS : membres uniquement
do $$
declare t text;
begin
  foreach t in array array['tasks','revenue_days','monthly_targets','calendar_exceptions','catalog_items','catalog_allergens'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I on public.%I for all to authenticated using ((select private.is_member())) with check ((select private.is_member()))', t || '_members', t);
  end loop;
end $$;

alter table public.allergen_types enable row level security;
create policy allergen_types_read on public.allergen_types for select to anon, authenticated using (true);

-- Recettes : lecture pour les membres, écriture uniquement via save_recipe
alter table public.recipes enable row level security;
alter table public.recipe_ingredients enable row level security;
alter table public.recipe_save_attempts enable row level security;
create policy recipes_read on public.recipes for select to authenticated using ((select private.is_member()));
create policy recipe_ingredients_read on public.recipe_ingredients for select to authenticated using ((select private.is_member()));
create policy recipes_delete on public.recipes for delete to authenticated using ((select private.is_member()));

alter table public.public_allergens enable row level security;
create policy public_allergens_read on public.public_allergens for select to anon, authenticated using (true);

alter table public.ai_settings enable row level security;
create policy ai_settings_read on public.ai_settings for select to authenticated using ((select private.is_member()));

revoke insert, update, delete on public.recipes, public.recipe_ingredients, public.recipe_save_attempts, public.public_allergens, public.ai_settings, public.allergen_types from anon, authenticated;
grant delete on public.recipes to authenticated;
revoke all on public.tasks, public.revenue_days, public.monthly_targets, public.calendar_exceptions, public.catalog_items, public.catalog_allergens, public.members from anon;
