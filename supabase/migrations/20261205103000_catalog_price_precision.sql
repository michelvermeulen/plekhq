-- Prix d'achat au millième d'euro près (ex. 0,285 € l'œuf) : centimes avec décimales.
alter table public.catalog_items
  alter column price_ht_cents type numeric(14,4) using price_ht_cents::numeric;
