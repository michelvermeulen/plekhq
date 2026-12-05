# Plek HQ

Application privée de gestion de Plek (Bailleul) : tâches, comptabilité, recettes, prix matières, et registre public des allergènes.

- App : https://michelvermeulen.github.io/plekhq/
- Registre public : https://michelvermeulen.github.io/plekhq/registre/

## Architecture

- **Front** : JavaScript sans framework, construit avec Vite, publié sur GitHub Pages par `.github/workflows/deploy.yml` à chaque push sur `main`. Installable sur téléphone (manifeste + service worker `public/sw.js`, cache de présentation versionné ; les API passent toujours par le réseau).
- **Supabase** (projet `goncapompifekjsfkvmq`) :
  - Auth e-mail + mot de passe. Seuls les comptes listés dans `public.members` voient les données (règles RLS).
  - Base Postgres : schéma dans `supabase/migrations/`.
  - `save_recipe` : sauvegarde versionnée et idempotente (même `attempt_id` ⇒ même résultat, pas de doublon ; version périmée ⇒ conflit).
  - Registre public (`public_allergens`) recalculé automatiquement depuis les allergènes vérifiés de chaque référence, dès qu'une recette en ligne est enregistrée. Si un ingrédient n'est pas vérifié, le registre garde sa dernière version complète.
  - Fonctions Edge (`supabase/functions/`) : `ai-settings` (teste puis enregistre la clé OpenAI chiffrée dans le Vault, jamais renvoyée au navigateur) et `parse-recipe` (analyse IA structurée, validée côté serveur, puis rapprochement avec le catalogue).

## Développer

```bash
npm install
npm run dev      # http://localhost:5173/plekhq/
npm test         # calendrier, prévisionnel, unités, coûts, proportions
npm run build
```

La clé publishable Supabase dans `src/config.js` est faite pour être publique ; la sécurité repose sur les règles RLS.

## Donner l'accès à un compte

1. La personne crée son compte depuis l'écran de connexion.
2. Dans Supabase (SQL editor) : `insert into public.members (user_id) select id from auth.users where email = 'adresse@exemple.fr';`

## Déployer les fonctions Edge

```bash
supabase functions deploy ai-settings --project-ref goncapompifekjsfkvmq
supabase functions deploy parse-recipe --project-ref goncapompifekjsfkvmq
```

Origines autorisées pour les fonctions : `supabase/functions/_shared/common.ts`.
