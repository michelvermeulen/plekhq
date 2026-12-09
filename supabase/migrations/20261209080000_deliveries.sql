-- Réception des livraisons : photos des bons de livraison et des étiquettes, lots, contrôles à réception.
-- Durées de conservation (traçabilité, règlement CE 178/2002, instruction DGAL 2005) :
--   périssables (DLC courte, fruits et légumes, vrac) : 6 mois après la livraison (ou la DLC si plus tard) ;
--   autres denrées : 5 ans après la livraison, ou DDM + 6 mois si la DDM dépasse ces 5 ans.
-- La base calcule keep_until et refuse de supprimer une livraison avant cette date (sauf saisie du jour, pour corriger une erreur).

create table public.deliveries (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid references public.suppliers (id) on delete restrict,
  received_on date not null default (now() at time zone 'Europe/Paris')::date,
  kind text check (kind in ('frais', 'longue', 'mixte')),          -- utilisé quand aucun lot n'est saisi
  status text not null default 'accepted' check (status in ('accepted', 'reserve', 'refused')),
  status_reason text,
  product_temp_c numeric(4,1) check (product_temp_c between -40 and 40),
  packaging_ok boolean,
  dates_ok boolean,
  initials text check (initials is null or length(initials) <= 12),
  notes text,
  keep_until date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint deliveries_reason check (status = 'accepted' or length(trim(coalesce(status_reason, ''))) > 0)
);
create index deliveries_received_idx on public.deliveries (received_on desc);
create index deliveries_supplier_idx on public.deliveries (supplier_id);

create table public.delivery_lots (
  id uuid primary key default gen_random_uuid(),
  delivery_id uuid not null references public.deliveries (id) on delete cascade,
  product text not null check (length(trim(product)) > 0),
  catalog_item_id uuid references public.catalog_items (id) on delete set null,
  lot text,
  date_type text check (date_type in ('dlc', 'ddm')),
  date date,
  category text not null default 'frais' check (category in ('frais', 'longue')),
  created_at timestamptz not null default now()
);
create index delivery_lots_delivery_idx on public.delivery_lots (delivery_id);
create index delivery_lots_lot_idx on public.delivery_lots (lower(lot));

create table public.delivery_photos (
  id uuid primary key default gen_random_uuid(),
  delivery_id uuid not null references public.deliveries (id) on delete cascade,
  path text not null unique,
  kind text not null default 'label' check (kind in ('bl', 'label')),
  size_bytes integer not null default 0,
  created_at timestamptz not null default now()
);
create index delivery_photos_delivery_idx on public.delivery_photos (delivery_id);

-- ——— Durée de conservation ———
create or replace function private.refresh_delivery_keep(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare d public.deliveries; k date;
begin
  select * into d from public.deliveries where id = p_id;
  if not found then return; end if;
  select max(case l.category
               when 'frais' then greatest(d.received_on, coalesce(l.date, d.received_on)) + interval '6 months'
               else greatest(d.received_on + interval '5 years', coalesce(l.date + interval '6 months', d.received_on))
             end)::date
    into k from public.delivery_lots l where l.delivery_id = p_id;
  if k is null then
    -- Pas de lot saisi : selon le type déclaré ; inconnu ou mixte = 5 ans (le plus prudent).
    k := (case when d.kind = 'frais' then d.received_on + interval '6 months' else d.received_on + interval '5 years' end)::date;
  end if;
  update public.deliveries set keep_until = k where id = p_id and keep_until is distinct from k;
end $$;
revoke all on function private.refresh_delivery_keep(uuid) from public;

create or replace function private.deliveries_keep_trigger()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.refresh_delivery_keep(coalesce(new.id, old.id));
  return null;
end $$;
create trigger deliveries_keep after insert or update of received_on, kind on public.deliveries
  for each row execute function private.deliveries_keep_trigger();

create or replace function private.delivery_lots_keep_trigger()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  perform private.refresh_delivery_keep(coalesce(new.delivery_id, old.delivery_id));
  return null;
end $$;
create trigger delivery_lots_keep after insert or update or delete on public.delivery_lots
  for each row execute function private.delivery_lots_keep_trigger();

create trigger deliveries_touch before update on public.deliveries for each row execute function private.touch_updated_at();

-- ——— Accès ———
alter table public.deliveries enable row level security;
alter table public.delivery_lots enable row level security;
alter table public.delivery_photos enable row level security;
create policy deliveries_rw on public.deliveries for select to authenticated using ((select private.is_member()));
create policy deliveries_ins on public.deliveries for insert to authenticated with check ((select private.is_member()));
create policy deliveries_upd on public.deliveries for update to authenticated using ((select private.is_member())) with check ((select private.is_member()));
-- Suppression : seulement après la durée de conservation, ou le jour même de la saisie (erreur).
create policy deliveries_del on public.deliveries for delete to authenticated
  using ((select private.is_member()) and (keep_until < (now() at time zone 'Europe/Paris')::date
         or (created_at at time zone 'Europe/Paris')::date = (now() at time zone 'Europe/Paris')::date));
create policy delivery_lots_rw on public.delivery_lots for all to authenticated using ((select private.is_member())) with check ((select private.is_member()));
create policy delivery_photos_rw on public.delivery_photos for all to authenticated using ((select private.is_member())) with check ((select private.is_member()));
revoke all on public.deliveries, public.delivery_lots, public.delivery_photos from anon;

-- ——— Stockage des photos (privé, JPEG compressés côté app) ———
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('deliveries', 'deliveries', false, 3145728, array['image/jpeg', 'image/webp'])
on conflict (id) do nothing;
create policy deliveries_files_read on storage.objects for select to authenticated
  using (bucket_id = 'deliveries' and (select private.is_member()));
create policy deliveries_files_insert on storage.objects for insert to authenticated
  with check (bucket_id = 'deliveries' and (select private.is_member()));
create policy deliveries_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'deliveries' and (select private.is_member()));
