-- Objectifs mensuels importés du tableau Plek (valeurs initiales ; un objectif modifié dans l'app a priorité)
insert into public.monthly_targets (month, imported_target_cents, plan_days) values
  ('2025-12-01', 1160400, 11), ('2026-01-01', 831100, 22), ('2026-02-01', 1013000, 18),
  ('2026-03-01', 1100000, 21), ('2026-04-01', 1200000, 22), ('2026-05-01', 1100000, 19),
  ('2026-06-01', 1250000, 21), ('2026-07-01', 1010000, 22), ('2026-08-01', 200000, 5),
  ('2026-09-01', 1150000, 22), ('2026-10-01', 1250000, 22), ('2026-11-01', 1200000, 19),
  ('2026-12-01', 1350000, 22)
on conflict (month) do update set imported_target_cents = excluded.imported_target_cents, plan_days = excluded.plan_days;
