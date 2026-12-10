// Outils partagés par les fonctions Edge de Plek HQ.
// Règle : ne jamais journaliser une clé, un contenu de recette ou un coût.
import { createClient, type SupabaseClient } from "npm:@supabase/supabase-js@2.45.4";

const ALLOWED_ORIGINS = [
  "https://app.lardoise.pro",
  "https://michelvermeulen.github.io",
  "http://localhost:5173",
  "http://127.0.0.1:5173",
];

export function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("Origin") ?? "";
  const allow = ALLOWED_ORIGINS.includes(origin) ? origin : ALLOWED_ORIGINS[0];
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-request-id",
    "Access-Control-Allow-Methods": "POST, OPTIONS",
    "Vary": "Origin",
  };
}

export function json(req: Request, status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(req), "Content-Type": "application/json" },
  });
}

export function adminClient(): SupabaseClient {
  return createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
}

/** Vérifie l'origine, le jeton et l'appartenance à l'équipe. Renvoie une Response en cas de refus. */
export async function guard(req: Request): Promise<{ admin: SupabaseClient; userId: string } | Response> {
  if (req.method !== "POST") return json(req, 405, { error: "method_not_allowed" });
  const origin = req.headers.get("Origin");
  if (origin && !ALLOWED_ORIGINS.includes(origin)) return json(req, 403, { error: "forbidden_origin" });
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!token) return json(req, 401, { error: "not_signed_in" });
  const admin = adminClient();
  const { data, error } = await admin.auth.getUser(token);
  if (error || !data?.user) return json(req, 401, { error: "not_signed_in" });
  const { data: member } = await admin.from("members").select("user_id").eq("user_id", data.user.id).maybeSingle();
  if (!member) return json(req, 403, { error: "not_authorized" });
  return { admin, userId: data.user.id };
}

export function logFailure(fn: string, req: Request, phase: string, code: string) {
  // Journal minimal : date, identifiant de requête, phase et code d'erreur.
  console.log(JSON.stringify({ at: new Date().toISOString(), fn, request_id: req.headers.get("x-request-id") ?? null, phase, code }));
}

/** Classe une réponse d'erreur OpenAI en catégorie compréhensible. */
export function classifyOpenAI(status: number, bodyCode?: string): string {
  if (status === 401 || status === 403) return "key_refused";
  if (status === 429) return bodyCode === "insufficient_quota" ? "quota" : "rate_limited";
  if (status === 404) return "model_unavailable";
  if (status >= 500) return "service_unavailable";
  return "openai_error";
}
