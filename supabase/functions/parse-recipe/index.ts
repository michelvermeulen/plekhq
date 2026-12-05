// Analyse IA d'une recette collée (action "parse") ou modification guidée (action "edit").
// Renvoie des données structurées, validées ici, puis rapprochées du catalogue.
import { classifyOpenAI, corsHeaders, guard, json, logFailure } from "../_shared/common.ts";

const UNITS = ["g", "kg", "ml", "cl", "l", "piece", "cac", "cas", "pincee"];

const SCHEMA = {
  name: "recette",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    required: ["title", "yield_parts", "ingredients", "steps"],
    properties: {
      title: { type: "string" },
      yield_parts: { type: ["number", "null"], description: "Nombre de parts ou portions s'il est indiqué, sinon null." },
      ingredients: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["name", "qty", "unit"],
          properties: {
            name: { type: "string", description: "Nom de l'ingrédient seul, sans quantité ni préparation." },
            qty: { type: ["number", "null"], description: "Quantité chiffrée ; null si absente ou vague (une pincée, à volonté)." },
            unit: { type: ["string", "null"], enum: [...UNITS, null], description: "piece pour un nombre d'unités ; cac/cas pour cuillères ; null si absente." },
          },
        },
      },
      steps: { type: "array", items: { type: "string" }, description: "Étapes de préparation, dans l'ordre, sans numéro." },
    },
  },
};

const SYSTEM = `Tu structures des recettes de pâtisserie et de cuisine pour un café, en français.
Règles :
- Ne jamais inventer d'ingrédient, de quantité ni d'étape absents du texte.
- Une phrase de préparation n'est jamais un ingrédient.
- Quantité absente ou vague (« une pincée », « un peu ») : qty = null (unit = "pincee" si c'est une pincée).
- Convertis seulement l'écriture : « 1/2 » -> 0.5, « 1,5 » -> 1.5. Ne convertis pas d'unités.
- Les durées, températures et réglages restent dans les étapes, tels quels.`;

type Ing = { name: string; qty: number | null; unit: string | null };
type Parsed = { title: string; yield_parts: number | null; ingredients: Ing[]; steps: string[] };

function validate(x: unknown): Parsed | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  if (typeof o.title !== "string" || !o.title.trim()) return null;
  if (!(o.yield_parts === null || (typeof o.yield_parts === "number" && o.yield_parts > 0))) return null;
  if (!Array.isArray(o.ingredients) || !Array.isArray(o.steps)) return null;
  const ingredients: Ing[] = [];
  for (const i of o.ingredients) {
    if (!i || typeof i !== "object") return null;
    const r = i as Record<string, unknown>;
    if (typeof r.name !== "string" || !r.name.trim()) continue;
    const qty = typeof r.qty === "number" && r.qty >= 0 ? r.qty : null;
    const unit = typeof r.unit === "string" && UNITS.includes(r.unit) ? r.unit : null;
    ingredients.push({ name: r.name.trim().slice(0, 120), qty, unit });
  }
  const steps = o.steps.filter((s): s is string => typeof s === "string" && !!s.trim()).map((s) => s.trim().slice(0, 1000));
  return { title: o.title.trim().slice(0, 160), yield_parts: o.yield_parts as number | null, ingredients, steps };
}

export function normalizeName(s: string): string {
  return s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/œ/g, "oe").replace(/[^a-z0-9 ]+/g, " ").replace(/\s+/g, " ").trim()
    .split(" ").map((w) => (w.length > 3 ? w.replace(/(s|x)$/, "") : w)).join(" ");
}

function family(u: string | null): string | null {
  if (u === "g" || u === "kg") return "mass";
  if (u === "ml" || u === "cl" || u === "l") return "volume";
  if (u === "piece") return "count";
  return null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
  const g = await guard(req);
  if (g instanceof Response) return g;
  const { admin } = g;

  let body: { action?: string; text?: string; instruction?: string; recipe?: unknown };
  try { body = await req.json(); } catch { return json(req, 400, { error: "invalid_body" }); }

  let userContent: string;
  if (body.action === "edit") {
    if (!body.instruction?.trim() || !body.recipe) return json(req, 400, { error: "missing_instruction" });
    userContent = `Recette actuelle (JSON) :\n${JSON.stringify(body.recipe).slice(0, 20000)}\n\nConsigne : ${body.instruction.trim().slice(0, 2000)}\n\nRenvoie la recette complète modifiée.`;
  } else {
    const text = (body.text ?? "").trim();
    if (!text) return json(req, 400, { error: "empty_text" });
    if (text.length > 20000) return json(req, 400, { error: "text_too_long" });
    userContent = text;
  }

  const [{ data: key }, { data: settings }] = await Promise.all([
    admin.rpc("ai_read_key"),
    admin.from("ai_settings").select("model").eq("id", 1).single(),
  ]);
  if (!key) return json(req, 400, { error: "missing_key" });

  let res: Response;
  try {
    res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: settings?.model ?? "gpt-4o-mini",
        temperature: 0,
        messages: [{ role: "system", content: SYSTEM }, { role: "user", content: userContent }],
        response_format: { type: "json_schema", json_schema: SCHEMA },
      }),
    });
  } catch {
    logFailure("parse-recipe", req, "openai", "network");
    return json(req, 502, { error: "service_unavailable" });
  }
  if (!res.ok) {
    let code: string | undefined;
    try { code = (await res.json())?.error?.code; } catch { /* ignore */ }
    const category = classifyOpenAI(res.status, code);
    logFailure("parse-recipe", req, "openai", category);
    if (category === "key_refused" || category === "quota") await admin.rpc("ai_record_status", { p_status: category });
    return json(req, 502, { error: category });
  }

  let parsed: Parsed | null = null;
  try {
    const out = await res.json();
    parsed = validate(JSON.parse(out?.choices?.[0]?.message?.content ?? "null"));
  } catch { parsed = null; }
  if (!parsed) { logFailure("parse-recipe", req, "validate", "invalid_output"); return json(req, 502, { error: "invalid_output" }); }

  // Rapprochement : nom exact normalisé + unité compatible ; premier selon l'ordre stable du catalogue.
  const { data: items, error: catErr } = await admin.from("catalog_items")
    .select("id, ingredient_name, supplier, pack_unit, sort_order").order("sort_order").order("id");
  if (catErr) { logFailure("parse-recipe", req, "catalog", "db_error"); return json(req, 500, { error: "service_unavailable" }); }
  const ingredients = parsed.ingredients.map((ing) => {
    const n = normalizeName(ing.name);
    const fam = family(ing.unit);
    const match = (items ?? []).find((it) => {
      if (normalizeName(it.ingredient_name) !== n) return false;
      const itFam = family(it.pack_unit);
      return fam === null || itFam === null || fam === itFam;
    });
    return { ...ing, catalog_item_id: match?.id ?? null };
  });

  return json(req, 200, { recipe: { ...parsed, ingredients } });
});
