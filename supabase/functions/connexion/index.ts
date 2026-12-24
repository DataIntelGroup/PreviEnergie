// Connexion avec un numéro de téléphone et un mot de passe. Supabase ne
// connaît que l'email : le serveur retrouve l'email du numéro, sans jamais le
// révéler, ouvre la session et renvoie ses jetons. 5 échecs en 15 minutes
// bloquent le numéro ; le message d'erreur ne dit pas si le numéro existe.
import { createClient } from "npm:@supabase/supabase-js@2.118.0";
import { isValidPhone, normalizePhone } from "../_shared/validation.ts";
import { adminClient, handler, HttpError, json, readJson, requireEnv } from "../_shared/serveur.ts";

const WRONG = "Numéro ou mot de passe incorrect.";
const MAX_FAILURES = 5;
const WINDOW_MS = 15 * 60_000;

Deno.serve(handler(async (req) => {
  const { phone, password } = await readJson<{ phone?: string; password?: string }>(req);
  const p = normalizePhone(phone ?? "");
  if (!isValidPhone(p) || !password) throw new HttpError(400, WRONG);

  const db = adminClient();
  // L'essai est enregistré avant d'être compté : des requêtes envoyées en même
  // temps se voient entre elles et ne dépassent pas la limite.
  const { data: attempt, error: attemptError } = await db.from("login_attempts").insert({ phone: p, success: false }).select("id").single();
  if (attemptError) throw attemptError;
  const { count, error: countError } = await db.from("login_attempts").select("id", { count: "exact", head: true })
    .eq("phone", p).eq("success", false).gte("created_at", new Date(Date.now() - WINDOW_MS).toISOString());
  if (countError || count === null) throw countError ?? new Error("compte des essais indisponible");
  if (count > MAX_FAILURES) {
    // Un essai refusé ne prolonge pas le blocage.
    await db.from("login_attempts").delete().eq("id", attempt.id);
    throw new HttpError(429, "Trop d'essais : réessaie dans 15 minutes, ou connecte-toi avec ton email.");
  }

  // L'email de connexion est celui du compte Supabase (adresse interne pour
  // un compte créé avec le numéro), pas celui du profil, vide dans ce cas.
  const { data: profile } = await db.from("profiles").select("id").eq("phone", p).maybeSingle();
  let session: { access_token: string; refresh_token: string } | null = null;
  const { data: account } = profile ? await db.auth.admin.getUserById(profile.id) : { data: null };
  const email = account?.user?.email;
  if (email) {
    const auth = createClient(requireEnv("SUPABASE_URL"), requireEnv("SUPABASE_ANON_KEY"), { auth: { persistSession: false, autoRefreshToken: false } });
    const { data, error } = await auth.auth.signInWithPassword({ email, password });
    if (!error && data.session) session = data.session;
  }

  if (session) await db.from("login_attempts").update({ success: true }).eq("id", attempt.id);
  // Ménage : on ne garde qu'une journée de tentatives.
  await db.from("login_attempts").delete().lt("created_at", new Date(Date.now() - 86_400_000).toISOString());
  if (!session) throw new HttpError(401, WRONG);
  return json(req, { access_token: session.access_token, refresh_token: session.refresh_token });
}));
