-- Fournisseurs : table dédiée, clé normalisée unique (casse, accents, espaces et ponctuation ignorés)
create or replace function private.supplier_key(p text)
returns text language sql immutable set search_path = '' as $$
  select regexp_replace(
    replace(replace(translate(lower(coalesce(p, '')),
      'àáâãäåçèéêëìíîïñòóôõöùúûüýÿ', 'aaaaaaceeeeiiiinooooouuuuyy'), 'œ', 'oe'), 'æ', 'ae'),
    '[^a-z0-9]', '', 'g')
$$;
grant execute on function private.supplier_key(text) to authenticated;

create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  name_key text generated always as (private.supplier_key(name)) stored,
  created_at timestamptz not null default now(),
  constraint suppliers_name_key_unique unique (name_key),
  constraint suppliers_name_key_not_empty check (name_key <> '')
);
alter table public.suppliers enable row level security;
create policy suppliers_members on public.suppliers for all to authenticated
  using ((select private.is_member())) with check ((select private.is_member()));
revoke all on public.suppliers from anon;

-- Reprise des fournisseurs existants (le premier nom rencontré dans l'ordre du catalogue l'emporte)
insert into public.suppliers (name)
select distinct on (private.supplier_key(supplier)) trim(supplier)
from public.catalog_items
where supplier is not null and private.supplier_key(supplier) <> ''
order by private.supplier_key(supplier), sort_order, id;

alter table public.catalog_items add column supplier_id uuid references public.suppliers(id) on delete restrict;
create index catalog_items_supplier_idx on public.catalog_items (supplier_id);
update public.catalog_items ci set supplier_id = s.id
from public.suppliers s where s.name_key = private.supplier_key(ci.supplier);

-- La colonne texte « supplier » devient un reflet du nom du fournisseur lié
create or replace function private.catalog_supplier_sync()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.supplier_id is null then
    new.supplier := null;
  else
    select s.name into new.supplier from public.suppliers s where s.id = new.supplier_id;
  end if;
  return new;
end $$;
create trigger catalog_a_supplier_sync before insert or update on public.catalog_items
  for each row execute function private.catalog_supplier_sync();

-- Renommer un fournisseur met à jour ses références, sans les remettre « à vérifier »
create or replace function private.supplier_rename_sync()
returns trigger language plpgsql set search_path = '' as $$
begin
  update public.catalog_items set supplier = new.name where supplier_id = new.id;
  return new;
end $$;
create trigger suppliers_rename after update of name on public.suppliers
  for each row execute function private.supplier_rename_sync();

-- Re-vérification des allergènes : on compare le fournisseur lié, plus son libellé
create or replace function private.catalog_item_reverify()
returns trigger language plpgsql set search_path = '' as $$
begin
  if (new.ingredient_name is distinct from old.ingredient_name or new.supplier_id is distinct from old.supplier_id)
     and new.allergens_verified = old.allergens_verified then
    new.allergens_verified := false;
    new.allergens_verified_at := null;
  end if;
  return new;
end $$;

-- Trouver ou créer un fournisseur sans doublon
create or replace function public.ensure_supplier(p_name text)
returns public.suppliers language plpgsql security invoker set search_path = '' as $$
declare s public.suppliers;
begin
  if coalesce(trim(p_name), '') = '' then raise exception 'missing_name' using errcode = '22023'; end if;
  select * into s from public.suppliers where name_key = private.supplier_key(p_name);
  if found then return s; end if;
  insert into public.suppliers (name) values (trim(p_name))
  on conflict (name_key) do update set name = public.suppliers.name
  returning * into s;
  return s;
end $$;
revoke all on function public.ensure_supplier(text) from public, anon;
grant execute on function public.ensure_supplier(text) to authenticated;
