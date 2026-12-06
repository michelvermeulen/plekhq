// Lecture IA d'une facture fournisseur (PDF ou photo) : fournisseur, lignes d'achat et rapprochement avec le catalogue.
// Ne modifie rien : l'app affiche une proposition que l'équipe valide ligne par ligne.
import { classifyOpenAI, corsHeaders, guard, json, logFailure } from "../_shared/common.ts";

const PACK_UNITS = ["g", "kg", "ml", "cl", "l", "piece"];
const MAX_BYTES = 8 * 1024 * 1024;
const TYPES: Record<string, string> = { "application/pdf": "pdf", "image/jpeg": "image", "image/png": "image", "image/webp": "image", "image/heic": "image" };

const SCHEMA = {
  name: "facture",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    required: ["is_invoice", "supplier_name", "invoice_date", "invoice_number", "lines"],
    properties: {
      is_invoice: { type: "boolean", description: "false si le document n'est pas une facture ou un bon de livraison chiffré." },
      supplier_name: { type: ["string", "null"], description: "Nom commercial du fournisseur qui émet la facture (pas le client)." },
      invoice_date: { type: ["string", "null"], description: "Date de la facture au format AAAA-MM-JJ." },
      invoice_number: { type: ["string", "null"] },
      lines: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["label", "clean_name", "brand", "is_ingredient", "catalog_item_id", "sold_qty", "pack_qty", "pack_unit", "unit_price_ht", "line_total_ht"],
          properties: {
            label: { type: "string", description: "Désignation telle qu'écrite sur la facture." },
            clean_name: { type: "string", description: "Nom générique de l'ingrédient en français, sans marque ni conditionnement (ex. « Beurre doux », « Lait entier »)." },
            brand: { type: ["string", "null"], description: "Marque si elle figure dans la désignation." },
            is_ingredient: { type: "boolean", description: "false pour transport, consigne, frais, remise globale, emballage non alimentaire." },
            catalog_item_id: { type: ["string", "null"], description: "id de la référence du catalogue fourni qui correspond au même produit, sinon null. Ne choisir qu'en cas de correspondance évidente." },
            sold_qty: { type: ["number", "null"], description: "Quantité facturée (nombre d'unités de vente)." },
            pack_qty: { type: ["number", "null"], description: "Contenu d'UNE unité de vente, dans pack_unit (ex. carton 6 × 1 L -> 6 et l ; sac de 25 kg -> 25 et kg ; plateau de 30 œufs -> 30 et piece). null si inconnu." },
            pack_unit: { type: ["string", "null"], enum: [...PACK_UNITS, null] },
            unit_price_ht: { type: ["number", "null"], description: "Prix unitaire HT net (après remise de ligne) d'UNE unité de vente, en euros." },
            line_total_ht: { type: ["number", "null"], description: "Montant HT de la ligne, en euros." },
          },
        },
      },
    },
  },
};

const SYSTEM = `Tu lis des factures fournisseurs d'un café-restaurant français et tu en extrais les lignes d'achat.
Règles :
- Recopie les nombres tels qu'ils figurent ; virgule décimale -> point. N'invente aucun prix, aucune quantité.
- Prix : toujours HT, unitaire, net de la remise de ligne. Si seul le total HT de la ligne est lisible, laisse unit_price_ht à null.
- Une valeur illisible ou absente reste null.
- Le conditionnement décrit le contenu total d'UNE unité de vente : un carton « Lait 1L x6 » contient 6 l, donc pack_qty 6 et pack_unit "l". Si l'unité de vente est le kilo ou le litre, pack_qty 1.
- Rapprochement : n'associe une ligne à une référence du catalogue que si c'est clairement le même produit, en priorité chez le même fournisseur. Dans le doute, null.`;

type Line = {
  label: string; clean_name: string; brand: string | null; is_ingredient: boolean; catalog_item_id: string | null;
  sold_qty: number | null; pack_qty: number | null; pack_unit: string | null; unit_price_ht: number | null; line_total_ht: number | null;
};
type Parsed = { is_invoice: boolean; supplier_name: string | null; invoice_date: string | null; invoice_number: string | null; lines: Line[] };

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null);
const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

function validate(x: unknown, ids: Set<string>): Parsed | null {
  if (!x || typeof x !== "object") return null;
  const o = x as Record<string, unknown>;
  if (typeof o.is_invoice !== "boolean" || !Array.isArray(o.lines)) return null;
  const date = str(o.invoice_date, 10);
  const lines: Line[] = [];
  for (const l of o.lines.slice(0, 200)) {
    if (!l || typeof l !== "object") continue;
    const r = l as Record<string, unknown>;
    const label = str(r.label, 200);
    if (!label) continue;
    let unit = num(r.unit_price_ht);
    const qty = num(r.sold_qty);
    const total = num(r.line_total_ht);
    // Prix unitaire manquant mais total et quantité lisibles : on le déduit.
    if (unit === null && total !== null && qty) unit = Math.round((total / qty) * 10000) / 10000;
    const packQty = num(r.pack_qty);
    lines.push({
      label,
      clean_name: str(r.clean_name, 120) ?? label,
      brand: str(r.brand, 80),
      is_ingredient: r.is_ingredient !== false,
      catalog_item_id: typeof r.catalog_item_id === "string" && ids.has(r.catalog_item_id) ? r.catalog_item_id : null,
      sold_qty: qty,
      pack_qty: packQty && packQty > 0 ? packQty : null,
      pack_unit: typeof r.pack_unit === "string" && PACK_UNITS.includes(r.pack_unit) ? r.pack_unit : null,
      unit_price_ht: unit,
      line_total_ht: total,
    });
  }
  return {
    is_invoice: o.is_invoice,
    supplier_name: str(o.supplier_name, 120),
    invoice_date: date && /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null,
    invoice_number: str(o.invoice_number, 60),
    lines,
  };
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
  const g = await guard(req);
  if (g instanceof Response) return g;
  const { admin } = g;

  let body: { file?: string; type?: string; name?: string };
  try { body = await req.json(); } catch { return json(req, 400, { error: "invalid_body" }); }
  const kind = TYPES[body.type ?? ""];
  if (!kind || typeof body.file !== "string" || !body.file) return json(req, 400, { error: "unsupported_file" });
  if (body.file.length * 0.75 > MAX_BYTES) return json(req, 400, { error: "file_too_large" });

  const [{ data: key }, { data: settings }, { data: items, error: catErr }] = await Promise.all([
    admin.rpc("ai_read_key"),
    admin.from("ai_settings").select("model").eq("id", 1).single(),
    admin.from("catalog_items").select("id, ingredient_name, supplier, pack_qty, pack_unit, purchase_notes").order("sort_order").order("id"),
  ]);
  if (!key) return json(req, 400, { error: "missing_key" });
  if (catErr) { logFailure("parse-invoice", req, "catalog", "db_error"); return json(req, 500, { error: "service_unavailable" }); }

  const catalogText = (items ?? []).map((i) =>
    `${i.id} | ${i.ingredient_name} | ${i.supplier ?? "—"} | ${i.pack_qty ?? "?"} ${i.pack_unit ?? ""}${i.purchase_notes ? ` | ${String(i.purchase_notes).slice(0, 80)}` : ""}`).join("\n");
  const dataUrl = `data:${body.type};base64,${body.file}`;
  const doc = kind === "pdf"
    ? { type: "file", file: { filename: (body.name ?? "facture.pdf").slice(0, 100), file_data: dataUrl } }
    : { type: "image_url", image_url: { url: dataUrl, detail: "high" } };

  let res: Response;
  try {
    res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: settings?.model ?? "gpt-4o-mini",
        temperature: 0,
        messages: [
          { role: "system", content: SYSTEM },
          { role: "user", content: [
            { type: "text", text: `Catalogue actuel (id | ingrédient | fournisseur | conditionnement | notes) :\n${catalogText}\n\nVoici la facture :` },
            doc,
          ] },
        ],
        response_format: { type: "json_schema", json_schema: SCHEMA },
      }),
    });
  } catch {
    logFailure("parse-invoice", req, "openai", "network");
    return json(req, 502, { error: "service_unavailable" });
  }
  if (!res.ok) {
    let code: string | undefined;
    try { code = (await res.json())?.error?.code; } catch { /* ignore */ }
    const category = classifyOpenAI(res.status, code);
    logFailure("parse-invoice", req, "openai", category);
    if (category === "key_refused" || category === "quota") await admin.rpc("ai_record_status", { p_status: category });
    return json(req, 502, { error: category === "openai_error" ? "unreadable_file" : category });
  }

  let parsed: Parsed | null = null;
  try {
    const out = await res.json();
    parsed = validate(JSON.parse(out?.choices?.[0]?.message?.content ?? "null"), new Set((items ?? []).map((i) => i.id)));
  } catch { parsed = null; }
  if (!parsed) { logFailure("parse-invoice", req, "validate", "invalid_output"); return json(req, 502, { error: "invalid_output" }); }
  if (!parsed.is_invoice) return json(req, 422, { error: "not_an_invoice" });
  return json(req, 200, { invoice: parsed });
});
