-- Liste de courses partagée, regroupée par fournisseur (enregistré dans la table suppliers ou saisi librement).
create table public.shopping_items (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  quantity text,
  catalog_item_id uuid references public.catalog_items (id) on delete set null,
  supplier_id uuid references public.suppliers (id) on delete set null,
  supplier_name text,                       -- fournisseur non enregistré (texte libre)
  checked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint shopping_one_supplier check (supplier_id is null or supplier_name is null)
);
create index shopping_items_open_idx on public.shopping_items (checked_at, created_at);
create trigger shopping_items_touch before update on public.shopping_items for each row execute function private.touch_updated_at();
alter table public.shopping_items enable row level security;
create policy shopping_items_members on public.shopping_items for all to authenticated
  using ((select private.is_member())) with check ((select private.is_member()));
revoke all on public.shopping_items from anon;
-- Mise à jour en direct entre les téléphones de l'équipe.
alter publication supabase_realtime add table public.shopping_items;

-- « Vider le panier » archive les articles achetés : ils restent pour l'autocomplétion.
alter table public.shopping_items add column cleared_at timestamptz;
drop index public.shopping_items_open_idx;
create index shopping_items_open_idx on public.shopping_items (created_at) where cleared_at is null;
