// Phrases du jour pour l'ardoise du comptoir de plek (une positive, deux drôles) : une série par jour, gardée en base pour toute l'équipe.
// « regenerate » remplace la série du jour. Les séries des 60 derniers jours servent à éviter les répétitions.
import { classifyOpenAI, corsHeaders, guard, json, logFailure } from "../_shared/common.ts";

const KINDS = ["mood", "fun"];
const SCHEMA = {
  name: "panneau",
  strict: true,
  schema: {
    type: "object",
    additionalProperties: false,
    required: ["ideas"],
    properties: {
      ideas: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["kind", "text"],
          properties: {
            kind: { type: "string", enum: KINDS },
            text: { type: "string", description: "Une seule phrase courte, prête à écrire à la craie (90 caractères maximum)." },
          },
        },
      },
    },
  },
};

const SYSTEM = `Tu écris les phrases du jour pour l'ardoise posée sur le comptoir de plek, un coffee shop à Bailleul (Nord) où l'on vient boire un café, déjeuner, goûter une pâtisserie et travailler.
C'est le style des ardoises de café qu'on voit partout : une phrase courte, lisible de loin, qui fait sourire ou fait du bien.
Donne exactement 3 phrases :
- 1 phrase "mood" : positive, inspirante, bonne humeur, douce (ex. d'esprit : « Aujourd'hui, on prend le temps. Le café aussi. »).
- 2 phrases "fun" : drôles, autour du café, du goûter, des pâtisseries, du lundi ou de la météo du Nord ; jeux de mots, fausses règles, petites vérités du quotidien (ex. d'esprit : « Le café est un fruit, prenez-en au moins 5 par jour :) »).
Règles :
- Une phrase, deux au plus, 90 caractères maximum. Simple, naturelle, en français courant.
- Écrites par toi : jamais une citation, jamais attribuée à quelqu'un. Ne reprends pas les exemples ci-dessus.
- Pas de fait ni de chiffre présentés comme vrais. Pas d'alcool, de politique, de religion ni de moquerie.
- Pas de hashtag. Un smiley texte « :) » ou « ;) » est permis de temps en temps, pas d'emoji.
- N'invente aucune offre, aucun prix, aucun produit de plek.
- Varie les sujets et les tournures d'un jour à l'autre ; ne reprends ni l'idée ni la formule d'une phrase déjà écrite.`;

function parisToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Paris", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}
const clean = (a: unknown, max = 5) =>
  (Array.isArray(a) ? a : []).filter((x): x is string => typeof x === "string" && !!x.trim()).slice(0, max).map((x) => x.trim().slice(0, 60));

function validate(x: unknown): { kind: string; text: string }[] | null {
  const ideas = (x as { ideas?: unknown })?.ideas;
  if (!Array.isArray(ideas)) return null;
  const clean = ideas
    .filter((i) => i && typeof i === "object" && KINDS.includes((i as Record<string, unknown>).kind as string) && typeof (i as Record<string, unknown>).text === "string")
    .map((i) => ({ kind: (i as Record<string, string>).kind, text: (i as Record<string, string>).text.trim().replace(/\s+/g, " ").slice(0, 140) }))
    .filter((i) => i.text);
  if (!clean.some((i) => i.kind === "mood") || !clean.some((i) => i.kind === "fun")) return null;
  // Bonne humeur d'abord, puis les phrases drôles ; trois au plus.
  return [...clean.filter((i) => i.kind === "mood").slice(0, 1), ...clean.filter((i) => i.kind === "fun").slice(0, 2)];
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders(req) });
  const g = await guard(req);
  if (g instanceof Response) return g;
  const { admin } = g;

  let body: { names?: unknown; feasts?: unknown; regenerate?: boolean };
  try { body = await req.json(); } catch { body = {}; }
  const day = parisToday();

  if (!body.regenerate) {
    const { data: existing } = await admin.from("counter_board").select("day, ideas").eq("day", day).maybeSingle();
    if (existing) return json(req, 200, existing);
  }

  const since = new Date(Date.now() - 60 * 86400000).toISOString().slice(0, 10);
  const [{ data: key }, { data: settings }, { data: past }] = await Promise.all([
    admin.rpc("ai_read_key"),
    admin.from("ai_settings").select("model").eq("id", 1).single(),
    admin.from("counter_board").select("ideas").gte("day", since).order("day", { ascending: false }).limit(60),
  ]);
  if (!key) return json(req, 400, { error: "missing_key" });

  const names = clean(body.names);
  const feasts = clean(body.feasts);
  const weekday = new Intl.DateTimeFormat("fr-FR", { timeZone: "Europe/Paris", weekday: "long", day: "numeric", month: "long" }).format(new Date());
  const previous = (past ?? []).flatMap((p) => (Array.isArray(p.ideas) ? p.ideas : []).map((i: { text?: string }) => `- ${i.text ?? ""}`)).slice(0, 180).join("\n");
  const user = `Aujourd'hui : ${weekday}.
Fête du jour : ${names.length ? names.join(", ") : "aucun prénom"}.${feasts.length ? `\nFête ou jour particulier : ${feasts.join(", ")}.` : ""}
${previous ? `Idées déjà écrites ces dernières semaines (à ne pas répéter) :\n${previous}` : ""}`;

  let res: Response;
  try {
    res = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: settings?.model ?? "gpt-4o-mini",
        temperature: 0.9,
        messages: [{ role: "system", content: SYSTEM }, { role: "user", content: user }],
        response_format: { type: "json_schema", json_schema: SCHEMA },
      }),
    });
  } catch {
    logFailure("counter-board", req, "openai", "network");
    return json(req, 502, { error: "service_unavailable" });
  }
  if (!res.ok) {
    let code: string | undefined;
    try { code = (await res.json())?.error?.code; } catch { /* ignore */ }
    const category = classifyOpenAI(res.status, code);
    logFailure("counter-board", req, "openai", category);
    if (category === "key_refused" || category === "quota") await admin.rpc("ai_record_status", { p_status: category });
    return json(req, 502, { error: category });
  }
  let ideas: { kind: string; text: string }[] | null = null;
  try {
    const out = await res.json();
    ideas = validate(JSON.parse(out?.choices?.[0]?.message?.content ?? "null"));
  } catch { ideas = null; }
  if (!ideas) { logFailure("counter-board", req, "validate", "invalid_output"); return json(req, 502, { error: "invalid_ideas" }); }

  const { data: saved, error } = await admin.from("counter_board")
    .upsert({ day, ideas, created_at: new Date().toISOString() }, { onConflict: "day", ignoreDuplicates: !body.regenerate })
    .select("day, ideas").maybeSingle();
  if (error) { logFailure("counter-board", req, "save", "db_error"); return json(req, 500, { error: "service_unavailable" }); }
  if (!saved) {
    // Un autre téléphone a généré la série du jour au même moment : on renvoie celle-là.
    const { data: existing } = await admin.from("counter_board").select("day, ideas").eq("day", day).single();
    return json(req, 200, existing);
  }
  return json(req, 200, saved);
});
