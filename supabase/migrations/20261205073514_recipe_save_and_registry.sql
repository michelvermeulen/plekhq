-- Registre public : recalcul à partir des ingrédients
create or replace function private.refresh_public_allergens(p_recipe_id uuid)
returns text language plpgsql security definer set search_path = '' as $$
declare
  r public.recipes%rowtype;
  v_contains jsonb;
  v_traces jsonb;
begin
  select * into r from public.recipes where id = p_recipe_id;
  if not found then return 'missing'; end if;
  if not r.online then
    delete from public.public_allergens where recipe_id = p_recipe_id;
    return 'offline';
  end if;
  if not exists (select 1 from public.recipe_ingredients where recipe_id = p_recipe_id)
     or exists (
       select 1 from public.recipe_ingredients ri
       left join public.catalog_items ci on ci.id = ri.catalog_item_id
       where ri.recipe_id = p_recipe_id and (ci.id is null or not ci.allergens_verified)
     ) then
    return 'pending';
  end if;

  with a as (
    select ca.allergen, ca.status, ca.detail
    from public.recipe_ingredients ri
    join public.catalog_allergens ca on ca.item_id = ri.catalog_item_id
    where ri.recipe_id = p_recipe_id
  ), present as (
    select allergen, string_agg(distinct detail, ', ') filter (where detail is not null and detail <> '') as detail
    from a where status = 'present' group by allergen
  ), traces as (
    select allergen, string_agg(distinct detail, ', ') filter (where detail is not null and detail <> '') as detail
    from a where status = 'traces' and allergen not in (select allergen from present) group by allergen
  )
  select
    coalesce((select jsonb_agg(jsonb_build_object('code', p.allergen, 'label', t.label, 'detail', p.detail) order by t.position)
              from present p join public.allergen_types t on t.code = p.allergen), '[]'::jsonb),
    coalesce((select jsonb_agg(jsonb_build_object('code', x.allergen, 'label', t.label, 'detail', x.detail) order by t.position)
              from traces x join public.allergen_types t on t.code = x.allergen), '[]'::jsonb)
  into v_contains, v_traces;

  insert into public.public_allergens (recipe_id, public_name, contains, traces, updated_at)
  values (p_recipe_id, coalesce(nullif(trim(r.public_name), ''), r.title), v_contains, v_traces, now())
  on conflict (recipe_id) do update
    set public_name = excluded.public_name, contains = excluded.contains, traces = excluded.traces,
        updated_at = case when public.public_allergens.contains is distinct from excluded.contains
                           or public.public_allergens.traces is distinct from excluded.traces
                           or public.public_allergens.public_name is distinct from excluded.public_name
                          then now() else public.public_allergens.updated_at end;
  return 'published';
end $$;

create or replace function private.refresh_recipes_for_item(p_item_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare rid uuid;
begin
  for rid in select distinct r.id from public.recipes r
             join public.recipe_ingredients ri on ri.recipe_id = r.id
             where ri.catalog_item_id = p_item_id and r.online loop
    perform private.refresh_public_allergens(rid);
  end loop;
end $$;

-- Sauvegarde idempotente et versionnée
create or replace function public.save_recipe(
  p_recipe_id uuid, p_attempt_id uuid, p_base_version integer, p_recipe jsonb, p_ingredients jsonb
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  r public.recipes%rowtype;
  a public.recipe_save_attempts%rowtype;
  v_version integer;
  v_registry text;
begin
  if not private.is_member() then
    raise exception 'not_authorized' using errcode = '42501';
  end if;
  if p_recipe_id is null or p_attempt_id is null then
    raise exception 'missing_ids' using errcode = '22023';
  end if;
  if coalesce(trim(p_recipe->>'title'), '') = '' then
    raise exception 'missing_title' using errcode = '22023';
  end if;
  if jsonb_typeof(coalesce(p_ingredients, '[]'::jsonb)) <> 'array' then
    raise exception 'invalid_ingredients' using errcode = '22023';
  end if;

  select * into a from public.recipe_save_attempts where attempt_id = p_attempt_id;
  if found then
    return jsonb_build_object('status', 'saved', 'recipe_id', a.recipe_id, 'version', a.version, 'replay', true);
  end if;

  select * into r from public.recipes where id = p_recipe_id for update;
  if not found then
    if p_base_version is not null then
      return jsonb_build_object('status', 'conflict', 'reason', 'missing');
    end if;
    v_version := 1;
    insert into public.recipes (id, title, yield_parts, steps, raw_text, version, online, public_name, vat_rate,
                                price_base, coefficient, packaging_cents, labor_cents, other_cents, price_ttc_cents)
    values (p_recipe_id, trim(p_recipe->>'title'), (p_recipe->>'yield_parts')::numeric,
            coalesce(p_recipe->'steps', '[]'::jsonb), p_recipe->>'raw_text', v_version,
            coalesce((p_recipe->>'online')::boolean, false), p_recipe->>'public_name', (p_recipe->>'vat_rate')::numeric,
            coalesce(p_recipe->>'price_base', 'cost'), coalesce((p_recipe->>'coefficient')::numeric, 3),
            (p_recipe->>'packaging_cents')::integer, (p_recipe->>'labor_cents')::integer,
            (p_recipe->>'other_cents')::integer, (p_recipe->>'price_ttc_cents')::integer);
  else
    if p_base_version is distinct from r.version then
      return jsonb_build_object('status', 'conflict', 'reason', 'version', 'current_version', r.version);
    end if;
    v_version := r.version + 1;
    update public.recipes set
      title = trim(p_recipe->>'title'),
      yield_parts = (p_recipe->>'yield_parts')::numeric,
      steps = coalesce(p_recipe->'steps', '[]'::jsonb),
      raw_text = coalesce(p_recipe->>'raw_text', r.raw_text),
      version = v_version,
      online = coalesce((p_recipe->>'online')::boolean, r.online),
      public_name = p_recipe->>'public_name',
      vat_rate = (p_recipe->>'vat_rate')::numeric,
      price_base = coalesce(p_recipe->>'price_base', r.price_base),
      coefficient = coalesce((p_recipe->>'coefficient')::numeric, r.coefficient),
      packaging_cents = (p_recipe->>'packaging_cents')::integer,
      labor_cents = (p_recipe->>'labor_cents')::integer,
      other_cents = (p_recipe->>'other_cents')::integer,
      price_ttc_cents = (p_recipe->>'price_ttc_cents')::integer,
      updated_at = now()
    where id = p_recipe_id;
    delete from public.recipe_ingredients where recipe_id = p_recipe_id;
  end if;

  insert into public.recipe_ingredients (recipe_id, position, name, qty, unit, catalog_item_id)
  select p_recipe_id, (e.ord - 1)::integer, trim(e.val->>'name'), (e.val->>'qty')::numeric,
         nullif(e.val->>'unit', ''), nullif(e.val->>'catalog_item_id', '')::uuid
  from jsonb_array_elements(coalesce(p_ingredients, '[]'::jsonb)) with ordinality as e(val, ord)
  where coalesce(trim(e.val->>'name'), '') <> '';

  insert into public.recipe_save_attempts (attempt_id, recipe_id, version) values (p_attempt_id, p_recipe_id, v_version);
  v_registry := private.refresh_public_allergens(p_recipe_id);

  return jsonb_build_object('status', 'saved', 'recipe_id', p_recipe_id, 'version', v_version, 'registry', v_registry);
end $$;

-- Allergènes d'une référence + vérification, en une seule opération
create or replace function public.save_catalog_allergens(p_item_id uuid, p_allergens jsonb, p_verified boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
begin
  if not private.is_member() then
    raise exception 'not_authorized' using errcode = '42501';
  end if;
  if not exists (select 1 from public.catalog_items where id = p_item_id) then
    raise exception 'missing_item' using errcode = '22023';
  end if;
  delete from public.catalog_allergens where item_id = p_item_id;
  insert into public.catalog_allergens (item_id, allergen, status, detail, source)
  select p_item_id, e->>'allergen', e->>'status', nullif(trim(e->>'detail'), ''), coalesce(e->>'source', 'manual')
  from jsonb_array_elements(coalesce(p_allergens, '[]'::jsonb)) e;
  update public.catalog_items
     set allergens_verified = coalesce(p_verified, false),
         allergens_verified_at = case when coalesce(p_verified, false) then now() else null end
   where id = p_item_id;
  perform private.refresh_recipes_for_item(p_item_id);
  return jsonb_build_object('status', 'saved', 'verified', coalesce(p_verified, false));
end $$;

-- Retirer une recette du registre ou l'y remettre sans autre modification
create or replace function public.set_recipe_online(p_recipe_id uuid, p_online boolean)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare v text;
begin
  if not private.is_member() then
    raise exception 'not_authorized' using errcode = '42501';
  end if;
  update public.recipes set online = p_online, updated_at = now() where id = p_recipe_id;
  if not found then raise exception 'missing_recipe' using errcode = '22023'; end if;
  v := private.refresh_public_allergens(p_recipe_id);
  return jsonb_build_object('status', 'saved', 'registry', v);
end $$;

-- Un changement de nom ou de fournisseur remet la référence à vérifier
create or replace function private.catalog_item_reverify()
returns trigger language plpgsql set search_path = '' as $$
begin
  if (new.ingredient_name is distinct from old.ingredient_name or new.supplier is distinct from old.supplier)
     and new.allergens_verified = old.allergens_verified then
    new.allergens_verified := false;
    new.allergens_verified_at := null;
  end if;
  return new;
end $$;
create trigger catalog_reverify before update on public.catalog_items
  for each row execute function private.catalog_item_reverify();

-- Les allergènes ne s'écrivent que par save_catalog_allergens
revoke insert, update, delete on public.catalog_allergens from authenticated;

revoke all on function public.save_recipe(uuid, uuid, integer, jsonb, jsonb) from public, anon;
revoke all on function public.save_catalog_allergens(uuid, jsonb, boolean) from public, anon;
revoke all on function public.set_recipe_online(uuid, boolean) from public, anon;
grant execute on function public.save_recipe(uuid, uuid, integer, jsonb, jsonb) to authenticated;
grant execute on function public.save_catalog_allergens(uuid, jsonb, boolean) to authenticated;
grant execute on function public.set_recipe_online(uuid, boolean) to authenticated;
revoke all on function private.refresh_public_allergens(uuid) from public, anon, authenticated;
revoke all on function private.refresh_recipes_for_item(uuid) from public, anon, authenticated;
