-- Frigo éteint ou non utilisé (NA) : le relevé est noté sans température.
alter table public.temperature_readings add column switched_off boolean not null default false;
alter table public.temperature_readings alter column value_c drop not null;
alter table public.temperature_readings add constraint readings_value_or_off
  check ((switched_off and value_c is null) or (not switched_off and value_c is not null));
alter table public.temperature_readings drop column out_of_range;
alter table public.temperature_readings add column out_of_range boolean
  generated always as (coalesce(value_c < min_c or value_c > max_c, false)) stored;
