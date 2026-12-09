// Lecture IA des photos d'une livraison (bon de livraison et étiquettes) : fournisseur, date, produits, lots, DLC/DDM.
// Ne modifie rien : l'app préremplit la fiche, l'équipe vérifie avant d'enregistrer.
import { classifyOpenAI, corsHeaders, guard, json, logFailure } from "../_shared/common.ts";

const MAX_IMAGES = 8;
const MAX_BYTES = 3 * 1024 * 1024;

const SCHEMA = {
  name: "livraison",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    required: ["supplier_name", "delivery_date", "lots"],
    properties: {
      supplier_name: { type: ["string", "null"], description: "Fournisseur qui livre (en-tête du bon de livraison), pas le client." },
      delivery_date: { type: ["string", "null"], description: "Date de livraison du bon, AAAA-MM-JJ." },
      lots: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["product", "catalog_item_id", "lot", "date_type", "date", "category"],
          properties: {
            product: { type: "string", description: "Nom générique du produit en français, sans marque ni poids." },
            catalog_item_id: { type: ["string", "null"], description: "id de la référence du catalogue correspondante, sinon null. Seulement si évident." },
            lot: { type: ["string", "null"], description: "Numéro de lot tel qu'imprimé (après « Lot », « L », « N° de lot »)." },
            date_type: { type: ["string", "null"], enum: ["dlc", "ddm", null], description: "dlc = « à consommer jusqu'au » ; ddm = « à consommer de préférence avant »." },
            date: { type: ["string", "null"], description: "Date limite imprimée, AAAA-MM-JJ. Si seuls mois et année figurent, dernier jour du mois." },
            category: { type: "string", enum: ["frais", "longue"], description: "frais = DLC courte (moins de 3 mois), fruits, légumes, produits en vrac ou sans date ; longue = DDM, produits secs, conserves, surgelés, boissons." },
          },
        },
      },
    },
  },
};

const SYSTEM = `Tu lis les photos d'une livraison reçue par un café-restaurant français : bon de livraison et étiquettes de produits.
Extrais une ligne par produit (et par lot s'il y en a plusieurs). Combine les informations : le bon donne souvent les produits, les étiquettes donnent lots et dates.
Règles :
- Recopie lots et dates tels qu'imprimés ; n'invente rien. Une valeur illisible ou absente reste null.
- Dates au format AAAA-MM-JJ (les étiquettes françaises sont en JJ/MM/AA ou JJ/MM/AAAA).
- Ne confonds pas date de fabrication, date d'emballage et date limite : seule la date limite (DLC ou DDM) nous intéresse.
- Ignore transport, consignes, emballages vides et frais.`;

const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);
const isDate = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : null);

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
  const g = await guard(req);
  if (g instanceof Response) return g;
  const { admin } = g;

  let body: { images?: { data?: string; type?: string }[]; supplier_id?: string };
  try { body = await req.json(); } catch { return json(req, 400, { error: "invalid_body" }); }
  const images = (body.images ?? []).filter((i) => typeof i?.data === "string" && i.data && ["image/jpeg", "image/webp", "image/png"].includes(i.type ?? ""));
  if (!images.length) return json(req, 400, { error: "unsupported_file" });
  if (images.length > MAX_IMAGES || images.some((i) => i.data!.length * 0.75 > MAX_BYTES)) return json(req, 400, { error: "file_too_large" });

  const [{ data: key }, { data: settings }, { data: items }] = await Promise.all([
    admin.rpc("ai_read_key"),
    admin.from("ai_settings").select("model").eq("id", 1).single(),
    admin.from("catalog_items").select("id, ingredient_name, supplier").order("sort_order").order("id"),
  ]);
  if (!key) return json(req, 400, { error: "missing_key" });
  const ids = new Set((items ?? []).map((i) => i.id));
  const catalogText = (items ?? []).map((i) => `${i.id} | ${i.ingredient_name} | ${i.supplier ?? "—"}`).join("\n");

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
            { type: "text", text: `Catalogue (id | ingrédient | fournisseur) :\n${catalogText}\n\nPhotos de la livraison :` },
            ...images.map((i) => ({ type: "image_url", image_url: { url: `data:${i.type};base64,${i.data}`, detail: "high" } })),
          ] },
        ],
        response_format: { type: "json_schema", json_schema: SCHEMA },
      }),
    });
  } catch {
    logFailure("read-delivery", req, "openai", "network");
    return json(req, 502, { error: "service_unavailable" });
  }
  if (!res.ok) {
    let code: string | undefined;
    try { code = (await res.json())?.error?.code; } catch { /* ignore */ }
    const category = classifyOpenAI(res.status, code);
    logFailure("read-delivery", req, "openai", category);
    if (category === "key_refused" || category === "quota") await admin.rpc("ai_record_status", { p_status: category });
    return json(req, 502, { error: category === "openai_error" ? "unreadable_file" : category });
  }

  try {
    const out = await res.json();
    const x = JSON.parse(out?.choices?.[0]?.message?.content ?? "null");
    if (!x || !Array.isArray(x.lots)) throw new Error("shape");
    const lots = x.lots.slice(0, 60).map((l: Record<string, unknown>) => ({
      product: str(l.product, 120),
      catalog_item_id: typeof l.catalog_item_id === "string" && ids.has(l.catalog_item_id) ? l.catalog_item_id : null,
      lot: str(l.lot, 60),
      date_type: l.date_type === "dlc" || l.date_type === "ddm" ? l.date_type : null,
      date: isDate(str(l.date, 10)),
      category: l.category === "longue" ? "longue" : "frais",
    })).filter((l: { product: string | null }) => l.product);
    return json(req, 200, { supplier_name: str(x.supplier_name, 120), delivery_date: isDate(str(x.delivery_date, 10)), lots });
  } catch {
    logFailure("read-delivery", req, "validate", "invalid_output");
    return json(req, 502, { error: "invalid_output" });
  }
});
