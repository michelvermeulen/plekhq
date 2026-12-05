// Réglages IA : statut, test puis enregistrement chiffré de la clé OpenAI.
import { classifyOpenAI, corsHeaders, guard, json, logFailure } from "../_shared/common.ts";

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
  const g = await guard(req);
  if (g instanceof Response) return g;
  const { admin } = g;

  let body: { action?: string; key?: string; model?: string };
  try { body = await req.json(); } catch { return json(req, 400, { error: "invalid_body" }); }

  if (body.action === "status") {
    const { data, error } = await admin.from("ai_settings").select("model, key_set, last_tested_at, last_status").eq("id", 1).single();
    if (error) { logFailure("ai-settings", req, "status", "db_error"); return json(req, 500, { error: "service_unavailable" }); }
    return json(req, 200, data);
  }

  if (body.action === "save") {
    const key = (body.key ?? "").trim();
    const model = (body.model ?? "").trim() || "gpt-4o-mini";
    if (!key) return json(req, 400, { error: "missing_key" });
    if (!/^[\w.\-:]{1,64}$/.test(model)) return json(req, 400, { error: "invalid_model" });

    // Teste l'accès au modèle avant de remplacer l'ancienne clé.
    let res: Response;
    try {
      res = await fetch(`https://api.openai.com/v1/models/${encodeURIComponent(model)}`, {
        headers: { Authorization: `Bearer ${key}` },
      });
    } catch {
      logFailure("ai-settings", req, "test", "network");
      return json(req, 502, { error: "service_unavailable" });
    }
    if (!res.ok) {
      let code: string | undefined;
      try { code = (await res.json())?.error?.code; } catch { /* ignore */ }
      const category = classifyOpenAI(res.status, code);
      logFailure("ai-settings", req, "test", category);
      return json(req, 400, { error: category });
    }

    const { error } = await admin.rpc("ai_store_key", { p_key: key, p_model: model });
    if (error) { logFailure("ai-settings", req, "store", "db_error"); return json(req, 500, { error: "service_unavailable" }); }
    return json(req, 200, { ok: true, model });
  }

  return json(req, 400, { error: "unknown_action" });
});
