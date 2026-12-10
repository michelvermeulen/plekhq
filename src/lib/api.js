// Accès aux données Supabase. Chaque fonction lève une ApiError avec un code lisible.
import { createClient } from '@supabase/supabase-js';
import { SUPABASE_PUBLISHABLE_KEY, SUPABASE_URL } from '../config.js';
import { uuid } from './dom.js';

export const supabase = createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: { persistSession: true, autoRefreshToken: true, storageKey: 'plekhq-auth' },
});

export class ApiError extends Error {
  constructor(code, detail) { super(code); this.code = code; this.detail = detail; }
}

function check({ data, error }) {
  if (error) {
    if (!navigator.onLine) throw new ApiError('offline');
    throw new ApiError(error.code === '42501' ? 'not_authorized' : 'db_error', error.message);
  }
  return data;
}

export const MESSAGES = {
  offline: 'Pas de connexion : cette action reprendra quand le réseau reviendra.',
  not_authorized: 'Ce compte n’est pas autorisé.',
  not_signed_in: 'Session expirée : reconnectez-vous.',
  db_error: 'Le serveur a refusé l’opération. Réessayez.',
  missing_key: 'Aucune clé OpenAI : ajoutez-la dans Réglages.',
  key_refused: 'OpenAI refuse la clé. Vérifiez-la dans Réglages.',
  quota: 'Quota OpenAI dépassé sur cette clé.',
  rate_limited: 'OpenAI limite les requêtes : réessayez dans un instant.',
  model_unavailable: 'Ce modèle n’est pas accessible avec cette clé.',
  service_unavailable: 'Service indisponible pour le moment. Réessayez.',
  invalid_output: 'L’analyse n’a pas donné une recette lisible. Réessayez ou modifiez le texte.',
  empty_text: 'Collez d’abord une recette.',
  text_too_long: 'Texte trop long (20 000 caractères maximum).',
  openai_error: 'OpenAI a renvoyé une erreur.',
  conflict: 'La fiche a été modifiée ailleurs entre-temps.',
  network: 'Pas de réponse du serveur. Réessayez.',
  unsupported_file: 'Format non pris en charge : PDF, JPEG, PNG ou WebP.',
  file_too_large: 'Fichier trop lourd (8 Mo maximum).',
  unreadable_file: 'OpenAI n’a pas pu lire ce fichier. Essayez un PDF ou une photo plus nette.',
  not_an_invoice: 'Ce document ne ressemble pas à une facture.',
  readings_action_when_out: 'Température hors plage : indiquez l’action corrective.',
  upload_failed: 'Envoi de la photo impossible. Vérifiez la connexion et réessayez.',
  deliveries_reason: 'Indiquez le motif du refus ou des réserves.',
  invalid_ideas: 'L’IA n’a pas donné d’idées exploitables. Réessayez.',
};
export function message(err) {
  return MESSAGES[err?.code] ?? MESSAGES.db_error;
}

/** Appelle une fonction Edge avec le jeton de session. */
export async function callFunction(name, body) {
  if (!navigator.onLine) throw new ApiError('offline');
  const { data: { session } } = await supabase.auth.getSession();
  if (!session) throw new ApiError('not_signed_in');
  let res;
  try {
    res = await fetch(`${SUPABASE_URL}/functions/v1/${name}`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
        apikey: SUPABASE_PUBLISHABLE_KEY,
        'x-request-id': uuid(),
      },
      body: JSON.stringify(body),
    });
  } catch {
    throw new ApiError('network');
  }
  let json = null;
  try { json = await res.json(); } catch { /* ignore */ }
  if (!res.ok) throw new ApiError(json?.error ?? (res.status === 401 ? 'not_signed_in' : 'service_unavailable'));
  return json;
}

// ——— Membres ———
export async function isMember(userId) {
  const data = check(await supabase.from('members').select('user_id').eq('user_id', userId).maybeSingle());
  return !!data;
}

// ——— Tâches ———
export const tasks = {
  list: async () => check(await supabase.from('tasks').select('*').order('done_at', { nullsFirst: true }).order('due_date', { nullsFirst: false }).order('created_at')),
  create: async (t) => check(await supabase.from('tasks').insert(t).select().single()),
  update: async (id, t) => check(await supabase.from('tasks').update(t).eq('id', id).select().single()),
  remove: async (id) => check(await supabase.from('tasks').delete().eq('id', id)),
  /** Crée l'occurrence suivante d'une tâche récurrente. Déjà créée (même série, même date) : on la garde. */
  async createNext(task, due_date) {
    const next = { title: task.title, notes: task.notes, priority: task.priority, recurrence: task.recurrence,
      recurrence_interval: task.recurrence_interval, moment: task.moment, series_id: task.series_id ?? task.id, due_date };
    const { error } = await supabase.from('tasks').insert(next);
    if (error && error.code !== '23505') check({ error });
  },
  /** Rattache une tâche récurrente à sa série (la première occurrence est la série). */
  ensureSeries: async (task) => (task.series_id ? task : check(await supabase.from('tasks').update({ series_id: task.id }).eq('id', task.id).select().single())),
};

// ——— Comptabilité ———
export const compta = {
  async month(y, m) {
    const start = `${y}-${String(m).padStart(2, '0')}-01`;
    const end = new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
    const [rev, target, ex] = await Promise.all([
      supabase.from('revenue_days').select('day, amount_cents').gte('day', start).lte('day', end),
      supabase.from('monthly_targets').select('*').eq('month', start).maybeSingle(),
      supabase.from('calendar_exceptions').select('day, is_open').gte('day', start).lte('day', end),
    ]);
    return { revenue: check(rev), target: check(target), exceptions: check(ex) };
  },
  setRevenue: async (day, amount_cents) => check(await supabase.from('revenue_days').upsert({ day, amount_cents })),
  removeRevenue: async (day) => check(await supabase.from('revenue_days').delete().eq('day', day)),
  setException: async (day, is_open) => check(await supabase.from('calendar_exceptions').upsert({ day, is_open })),
  clearException: async (day) => check(await supabase.from('calendar_exceptions').delete().eq('day', day)),
  setTarget: async (month, target_cents) => check(await supabase.from('monthly_targets').upsert({ month, target_cents }, { onConflict: 'month' })),
  /** Tout ce qu'il faut pour un cumul sur plusieurs mois (exercice). */
  async period(from, to) {
    const [rev, targets, ex] = await Promise.all([
      supabase.from('revenue_days').select('day, amount_cents').gte('day', from).lte('day', to).limit(2000),
      supabase.from('monthly_targets').select('month, target_cents, imported_target_cents').gte('month', from).lte('month', to),
      supabase.from('calendar_exceptions').select('day, is_open').gte('day', from).lte('day', to),
    ]);
    return { revenue: check(rev), targets: check(targets), exceptions: check(ex) };
  },
  exceptionsBetween: async (from, to) => check(await supabase.from('calendar_exceptions').select('day, is_open').gte('day', from).lte('day', to)),
  /** CA saisi pour quelques jours précis, et premier jour saisi (début de l'historique). */
  async days(list) {
    const [rev, first] = await Promise.all([
      supabase.from('revenue_days').select('day, amount_cents').in('day', list),
      supabase.from('revenue_days').select('day').order('day').limit(1).maybeSingle(),
    ]);
    return { revenue: check(rev), firstDay: check(first)?.day ?? null };
  },
  async recent(limit = 60) {
    return check(await supabase.from('revenue_days').select('day, amount_cents').order('day', { ascending: false }).limit(limit));
  },
};

// ——— Catalogue ———
export const catalog = {
  list: async () => check(await supabase.from('catalog_items').select('*, catalog_allergens(*)').order('sort_order').order('id')),
  async save(item) {
    // « supplier » (texte) est recopié par la base depuis supplier_id : on n'envoie que l'identifiant.
    const { id, catalog_allergens: _a, supplier: _s, ...fields } = item;
    if (id) return check(await supabase.from('catalog_items').update(fields).eq('id', id).select().single());
    const { data: last } = await supabase.from('catalog_items').select('sort_order').order('sort_order', { ascending: false }).limit(1).maybeSingle();
    return check(await supabase.from('catalog_items').insert({ ...fields, sort_order: (last?.sort_order ?? 0) + 1 }).select().single());
  },
  remove: async (id) => check(await supabase.from('catalog_items').delete().eq('id', id)),
  saveAllergens: async (itemId, allergens, verified) =>
    check(await supabase.rpc('save_catalog_allergens', { p_item_id: itemId, p_allergens: allergens, p_verified: verified })),
  allergenTypes: async () => check(await supabase.from('allergen_types').select('*').order('position')),
};

// ——— Fournisseurs ———
export const suppliers = {
  list: async () => check(await supabase.from('suppliers').select('id, name, name_key').order('name')),
  /** Renvoie le fournisseur existant si le nom normalisé correspond, sinon le crée. */
  ensure: async (name) => check(await supabase.rpc('ensure_supplier', { p_name: name })),
};

// ——— Relevés de températures ———
export const temps = {
  fridges: async () => check(await supabase.from('fridges').select('*').order('position').order('created_at')),
  saveFridge: async (f) => (f.id
    ? check(await supabase.from('fridges').update({ name: f.name, min_c: f.min_c, max_c: f.max_c, active: f.active }).eq('id', f.id).select().single())
    : check(await supabase.from('fridges').insert({ name: f.name, min_c: f.min_c, max_c: f.max_c, position: f.position ?? 99 }).select().single())),
  between: async (from, to) => check(await supabase.from('temperature_readings').select('*').gte('day', from).lte('day', to).order('day').limit(5000)),
  /** Enregistre (ou corrige, le jour même) des relevés ; la plage est recopiée par la base. */
  save: async (rows) => check(await supabase.from('temperature_readings')
    .upsert(rows.map((r) => ({ ...r, min_c: 0, max_c: 0 })), { onConflict: 'fridge_id,day,slot' }).select()),
};

// ——— Livraisons (BL, étiquettes, lots) ———
const BUCKET = 'deliveries';
export const deliveries = {
  /** Dernière livraison reçue, pour l'accueil : date, fournisseur et nombre de lots. */
  latest: async () => check(await supabase.from('deliveries')
    .select('received_on, supplier:suppliers(name), lots:delivery_lots(count)')
    .order('received_on', { ascending: false }).order('created_at', { ascending: false }).limit(1).maybeSingle()),
  list: async () => check(await supabase.from('deliveries')
    .select('*, lots:delivery_lots(id, product, lot, date_type, date, category), photos:delivery_photos(id, kind, size_bytes, path, created_at)')
    .order('received_on', { ascending: false }).order('created_at', { ascending: false }).limit(2000)),
  get: async (id) => check(await supabase.from('deliveries')
    .select('*, lots:delivery_lots(*), photos:delivery_photos(*)').eq('id', id).single()),
  /** Enregistre la fiche et remplace ses lots. */
  async save(id, fields, lots) {
    const row = id
      ? check(await supabase.from('deliveries').update(fields).eq('id', id).select().single())
      : check(await supabase.from('deliveries').insert(fields).select().single());
    check(await supabase.from('delivery_lots').delete().eq('delivery_id', row.id));
    if (lots.length) check(await supabase.from('delivery_lots').insert(lots.map((l) => ({ ...l, delivery_id: row.id }))));
    return row;
  },
  async addPhoto(deliveryId, blob, kind) {
    const path = `${deliveryId}/${crypto.randomUUID()}.jpg`;
    const { error } = await supabase.storage.from(BUCKET).upload(path, blob, { contentType: 'image/jpeg', upsert: false });
    if (error) throw new ApiError('upload_failed');
    return check(await supabase.from('delivery_photos').insert({ delivery_id: deliveryId, path, kind, size_bytes: blob.size }).select().single());
  },
  async removePhotos(photos) {
    if (!photos.length) return;
    await supabase.storage.from(BUCKET).remove(photos.map((p) => p.path));
    check(await supabase.from('delivery_photos').delete().in('id', photos.map((p) => p.id)));
  },
  async signedUrls(paths) {
    if (!paths.length) return new Map();
    const { data, error } = await supabase.storage.from(BUCKET).createSignedUrls(paths, 3600);
    if (error) throw new ApiError('service_unavailable');
    return new Map(data.filter((d) => d.signedUrl).map((d) => [d.path, d.signedUrl]));
  },
  /** Supprime des livraisons (photos comprises). La base refuse celles encore sous obligation de conservation. */
  async remove(list) {
    const ids = list.map((d) => d.id);
    if (!ids.length) return 0;
    const photos = check(await supabase.from('delivery_photos').select('path').in('delivery_id', ids));
    const deleted = check(await supabase.from('deliveries').delete().in('id', ids).select('id'));
    const gone = new Set(deleted.map((d) => d.id));
    const paths = photos.filter((p) => gone.has(p.path.split('/')[0])).map((p) => p.path);
    for (let i = 0; i < paths.length; i += 100) await supabase.storage.from(BUCKET).remove(paths.slice(i, i + 100));
    return deleted.length;
  },
  read: (images) => callFunction('read-delivery', { images }),
};

// ——— Panneau de comptoir ———
export const board = {
  /** Idées du jour (générées une fois par jour pour toute l'équipe ; regenerate = nouvelle série). */
  today: (context, regenerate = false) => callFunction('counter-board', { ...context, regenerate }),
};

// ——— Liste de courses ———
export const shopping = {
  /** Articles en cours (pas encore vidés du panier). */
  open: async () => check(await supabase.from('shopping_items').select('*').is('cleared_at', null).order('created_at')),
  /** Historique récent, pour l'autocomplétion. */
  history: async () => check(await supabase.from('shopping_items').select('name, quantity, supplier_id, supplier_name, catalog_item_id, created_at').order('created_at', { ascending: false }).limit(400)),
  add: async (item) => check(await supabase.from('shopping_items').insert(item).select().single()),
  update: async (id, item) => check(await supabase.from('shopping_items').update(item).eq('id', id).select().single()),
  remove: async (id) => check(await supabase.from('shopping_items').delete().eq('id', id)),
  clearChecked: async () => check(await supabase.from('shopping_items').update({ cleared_at: new Date().toISOString() }).is('cleared_at', null).not('checked_at', 'is', null)),
  /** Appelle onChange à chaque modification faite depuis un autre appareil. Renvoie la fonction d'arrêt. */
  subscribe(onChange) {
    const ch = supabase.channel('shopping').on('postgres_changes', { event: '*', schema: 'public', table: 'shopping_items' }, onChange).subscribe();
    return () => supabase.removeChannel(ch);
  },
};

// ——— Recettes ———
export const recipes = {
  list: async () => check(await supabase.from('recipes').select('id, title, yield_parts, online, version, updated_at, recipe_ingredients(name)').order('title')),
  /** Toutes les recettes avec ce qu'il faut pour calculer leurs coûts. */
  forCosts: async () => check(await supabase.from('recipes')
    .select('id, title, yield_parts, vat_rate, price_ttc_cents, price_base, coefficient, packaging_cents, labor_cents, other_cents, recipe_ingredients(name, qty, unit, catalog_item_id)')
    .order('title')),
  async get(id) {
    const [r, ings, pub] = await Promise.all([
      supabase.from('recipes').select('*').eq('id', id).maybeSingle(),
      supabase.from('recipe_ingredients').select('*').eq('recipe_id', id).order('position'),
      supabase.from('public_allergens').select('*').eq('recipe_id', id).maybeSingle(),
    ]);
    return { recipe: check(r), ingredients: check(ings), published: check(pub) };
  },
  /** Sauvegarde idempotente : même attempt_id ⇒ même résultat, jamais de doublon. */
  async save({ id, attemptId, baseVersion, recipe, ingredients }) {
    const data = check(await supabase.rpc('save_recipe', {
      p_recipe_id: id, p_attempt_id: attemptId, p_base_version: baseVersion, p_recipe: recipe, p_ingredients: ingredients,
    }));
    if (data?.status === 'conflict') throw new ApiError('conflict', data);
    // Confirmation : relecture du même enregistrement après écriture.
    const back = check(await supabase.from('recipes').select('id, version').eq('id', id).maybeSingle());
    if (!back || back.version < data.version) throw new ApiError('db_error', 'readback');
    return data;
  },
  setOnline: async (id, online) => check(await supabase.rpc('set_recipe_online', { p_recipe_id: id, p_online: online })),
  remove: async (id) => check(await supabase.from('recipes').delete().eq('id', id)),
};

export const registry = {
  list: async () => check(await supabase.from('public_allergens').select('recipe_id, public_name, contains, traces, updated_at').order('public_name')),
};
