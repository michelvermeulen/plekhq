-- Clé OpenAI chiffrée dans le Vault ; accessible seulement au rôle serveur (fonctions Edge)
create or replace function public.ai_store_key(p_key text, p_model text)
returns void language plpgsql security definer set search_path = '' as $$
declare v_id uuid;
begin
  select id into v_id from vault.secrets where name = 'plek_openai_key';
  if v_id is null then
    perform vault.create_secret(p_key, 'plek_openai_key', 'Clé OpenAI Plek HQ');
  else
    perform vault.update_secret(v_id, p_key);
  end if;
  update public.ai_settings
     set key_set = true, model = coalesce(nullif(p_model, ''), model),
         last_tested_at = now(), last_status = 'ok', updated_at = now()
   where id = 1;
end $$;

create or replace function public.ai_read_key()
returns text language sql security definer set search_path = '' as $$
  select decrypted_secret from vault.decrypted_secrets where name = 'plek_openai_key' limit 1
$$;

create or replace function public.ai_record_status(p_status text)
returns void language sql security definer set search_path = '' as $$
  update public.ai_settings set last_status = p_status, last_tested_at = now(), updated_at = now() where id = 1
$$;

revoke all on function public.ai_store_key(text, text) from public, anon, authenticated;
revoke all on function public.ai_read_key() from public, anon, authenticated;
revoke all on function public.ai_record_status(text) from public, anon, authenticated;
grant execute on function public.ai_store_key(text, text) to service_role;
grant execute on function public.ai_read_key() to service_role;
grant execute on function public.ai_record_status(text) to service_role;
