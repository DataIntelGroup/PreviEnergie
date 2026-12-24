// Contrôles des règles d'accès et des fonctions SQL sur une base jetable.
// Sans TEST_DB_URL : démarre un PostgreSQL 18 local dans un dossier
// temporaire, applique l'imitation de Supabase puis les migrations.
//   npm run test:sql
import { execFileSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import pg from "pg";

const ROOT = resolve(import.meta.dirname, "..");
const PG_BIN = process.env.PG_BIN ?? "C:/Program Files/PostgreSQL/18/bin";
const PORT = 54329;

let dataDir = null;
let url = process.env.TEST_DB_URL;

function startLocal() {
  dataDir = mkdtempSync(join(tmpdir(), "previenergie-pg-"));
  execFileSync(join(PG_BIN, "initdb"), ["-D", dataDir, "-U", "postgres", "-A", "trust", "-E", "UTF8", "--locale=C"], { stdio: "ignore" });
  execFileSync(join(PG_BIN, "pg_ctl"), ["-D", dataDir, "-o", `-p ${PORT}`, "-l", join(dataDir, "log.txt"), "-w", "start"], { stdio: "ignore" });
  url = `postgresql://postgres@localhost:${PORT}/postgres`;
}

function stopLocal() {
  if (!dataDir) return;
  try {
    execFileSync(join(PG_BIN, "pg_ctl"), ["-D", dataDir, "-m", "fast", "-w", "stop"], { stdio: "ignore" });
  } finally {
    rmSync(dataDir, { recursive: true, force: true });
  }
}

let passed = 0;
const failures = [];

async function check(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`  ok  ${name}`);
  } catch (e) {
    failures.push(name);
    console.log(`  ÉCHEC ${name}\n        ${e.message}`);
  }
}

function assert(cond, msg) {
  if (!cond) throw new Error(msg ?? "assertion fausse");
}

async function main() {
  if (!url) startLocal();
  const db = new pg.Client({ connectionString: url });
  await db.connect();
  await db.query("set client_min_messages = warning");

  await db.query(readFileSync(join(ROOT, "tests/sql/supabase-stub.sql"), "utf8"));
  const migrations = readdirSync(join(ROOT, "supabase/migrations")).filter((f) => f.endsWith(".sql")).sort();
  for (const f of migrations) {
    await db.query(readFileSync(join(ROOT, "supabase/migrations", f), "utf8"));
  }
  console.log(`${migrations.length} migrations appliquées.\n`);

  /** Exécute `fn` dans une transaction, sous un rôle et une identité donnés. */
  async function as(role, uid, fn) {
    await db.query("begin");
    try {
      await db.query(`set local role ${role}`);
      await db.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify(uid ? { sub: uid, role } : { role }),
      ]);
      const out = await fn((sql, params) => db.query(sql, params));
      await db.query("commit");
      return out;
    } catch (e) {
      await db.query("rollback");
      throw e;
    }
  }
  const user = (uid, fn) => as("authenticated", uid, fn);
  const anon = (fn) => as("anon", null, fn);
  const service = (fn) => as("service_role", null, fn);

  async function rejects(fn, pattern) {
    try {
      await fn();
    } catch (e) {
      const text = `${e.code ?? ""} ${e.message}`;
      if (pattern && !pattern.test(text)) throw new Error(`erreur inattendue : ${text}`);
      return;
    }
    throw new Error("aurait dû être refusé");
  }

  async function newUser(email) {
    const { rows } = await db.query("insert into auth.users (email) values ($1) returning id", [email]);
    return rows[0].id;
  }
  async function completeProfile(uid, phone) {
    await user(uid, (q) =>
      q("update profiles set first_name = 'Awa', last_name = 'Koné', phone = $1 where id = $2", [phone, uid]),
    );
  }

  const A = await newUser("awa@previenergie.test");
  const B = await newUser("yao@previenergie.test");
  const SUPPORT = await newUser("support@previenergie.test");
  const ADMIN = await newUser("admin@previenergie.test");
  await db.query("update profiles set role = 'support', first_name = 'Sup', last_name = 'Port', phone = '0700000001' where id = $1", [SUPPORT]);
  await db.query("update profiles set role = 'admin', first_name = 'Ad', last_name = 'Min', phone = '0700000002' where id = $1", [ADMIN]);

  console.log("Comptes et profils");
  await check("le profil est créé à la première connexion", async () => {
    const { rows } = await db.query("select email, plan_code from profiles where id = $1", [A]);
    assert(rows[0]?.email === "awa@previenergie.test" && rows[0].plan_code === "gratuit");
  });
  await check("compte créé avec un numéro : pas d'email au profil, numéro rempli, notifications seulement", async () => {
    const { rows } = await db.query(
      "insert into auth.users (email, raw_user_meta_data) values ('0566666666@telephone.previenergie.invalid', '{\"phone\":\"0566666666\"}') returning id",
    );
    const p = await db.query("select email, phone, channels from profiles where id = $1", [rows[0].id]);
    assert(p.rows[0]?.email === null && p.rows[0].phone === "0566666666" && p.rows[0].channels.join() === "push", JSON.stringify(p.rows[0]));
    await db.query("delete from auth.users where id = $1", [rows[0].id]);
  });
  await check("compte créé avec un numéro déjà pris : refusé", async () => {
    await db.query("insert into auth.users (email, raw_user_meta_data) values ('0577777777@telephone.previenergie.invalid', '{\"phone\":\"0577777777\"}')");
    await rejects(() => db.query("insert into auth.users (email, raw_user_meta_data) values ('x0577777777@telephone.previenergie.invalid', '{\"phone\":\"0577777777\"}')"), /unique|duplicate|invalide/);
    await db.query("delete from auth.users where email = '0577777777@telephone.previenergie.invalid'");
  });
  await check("anon ne lit pas les profils", () => rejects(() => anon((q) => q("select * from profiles")), /42501|permission/));
  await check("offre Éco à 500 FCFA pour 2 compteurs, Essentiel à 3 compteurs", async () => {
    const { rows } = await db.query("select code, price_fcfa, max_meters from plans where code in ('eco', 'essentiel') order by code");
    assert(JSON.stringify(rows.map((r) => [r.code, r.price_fcfa, r.max_meters])) === '[["eco",500,2],["essentiel",1000,3]]', JSON.stringify(rows));
  });
  await check("anon lit les offres actives seulement, sans pouvoir les modifier", async () => {
    await db.query("update plans set active = false where code = 'famille_pro'");
    const { rows } = await anon((q) => q("select code from plans order by sort"));
    await db.query("update plans set active = true where code = 'famille_pro'");
    assert(rows.map((r) => r.code).join() === "gratuit,eco,essentiel,entreprise", rows.map((r) => r.code).join());
    await rejects(() => anon((q) => q("update plans set price_fcfa = 0")), /42501|permission/);
  });
  await check("anon ne lit pas les réglages", () => rejects(() => anon((q) => q("select * from settings")), /42501|permission/));
  await check("un utilisateur ne voit que son profil", async () => {
    const { rows } = await user(A, (q) => q("select id from profiles"));
    assert(rows.length === 1 && rows[0].id === A, `${rows.length} profils vus`);
  });
  await check("profil incomplet : pas de compteur", () =>
    rejects(() => user(A, (q) => q("insert into meters (name) values ('Maison')")), /42501|row-level/));
  await check("téléphone invalide refusé", () =>
    rejects(() => user(A, (q) => q("update profiles set phone = '0800000000' where id = $1", [A])), /23514|check/));
  await check("téléphone, prénom et nom acceptés", async () => {
    await completeProfile(A, "0707070707");
    await completeProfile(B, "0505050505");
    const { rows } = await db.query("select phone from profiles where id = $1", [A]);
    assert(rows[0].phone === "0707070707");
  });
  await check("l'utilisateur ne change pas son offre", () =>
    rejects(() => user(A, (q) => q("update profiles set plan_code = 'famille_pro' where id = $1", [A])), /42501|permission/));
  await check("l'utilisateur ne change pas son rôle", () =>
    rejects(() => user(A, (q) => q("update profiles set role = 'admin' where id = $1", [A])), /42501|permission/));
  await check("l'utilisateur ne se lève pas une suspension", () =>
    rejects(() => user(A, (q) => q("update profiles set suspended = false where id = $1", [A])), /42501|permission/));
  await check("modifier le profil d'un autre ne touche rien", async () => {
    const { rowCount } = await user(A, (q) => q("update profiles set commune = 'Cocody' where id = $1", [B]));
    assert(rowCount === 0);
  });

  console.log("\nCompteurs, relevés, recharges");
  let meterA;
  let meterB;
  await check("création d'un compteur", async () => {
    const { rows } = await user(A, (q) => q("insert into meters (name, kind) values ('Maison', 'prepaid') returning id, user_id"));
    meterA = rows[0].id;
    assert(rows[0].user_id === A);
    meterB = (await user(B, (q) => q("insert into meters (name) values ('Boutique') returning id"))).rows[0].id;
  });
  await check("offre gratuite : un seul compteur", () =>
    rejects(() => user(A, (q) => q("insert into meters (name) values ('Boutique')")), /meter_limit|compteur/));
  await check("un compteur ne peut pas être créé pour un autre", () =>
    rejects(() => user(A, (q) => q("insert into meters (name, user_id) values ('X', $1)", [B])), /42501|row-level/));
  await check("les compteurs d'un autre sont invisibles", async () => {
    const { rows } = await user(A, (q) => q("select id from meters"));
    assert(rows.length === 1 && rows[0].id === meterA);
  });
  await check("relevé sur son compteur", async () => {
    await user(A, (q) => q("insert into readings (meter_id, value, taken_at) values ($1, 40, now() - interval '2 days'), ($1, 35, now() - interval '1 day')", [meterA]));
  });
  await check("relevé sur le compteur d'un autre refusé", () =>
    rejects(() => user(A, (q) => q("insert into readings (meter_id, value) values ($1, 10)", [meterB])), /42501|row-level/));
  await check("relevé attribué à un autre refusé", () =>
    rejects(() => user(A, (q) => q("insert into readings (meter_id, user_id, value) values ($1, $2, 10)", [meterA, B])), /42501|row-level/));
  await check("recharge sur son compteur, moyen de paiement contrôlé", async () => {
    await user(A, (q) => q("insert into recharges (meter_id, kwh, amount_fcfa, payment_method, code) values ($1, 45, 5000, 'wave', '1234-5678')", [meterA]));
    await rejects(() => user(A, (q) => q("insert into recharges (meter_id, kwh, payment_method) values ($1, 5, 'bitcoin')", [meterA])), /23514|check/);
  });
  await check("les relevés d'un autre sont invisibles et indestructibles", async () => {
    await user(B, (q) => q("insert into readings (meter_id, value) values ($1, 99)", [meterB]));
    const seen = await user(A, (q) => q("select meter_id from readings"));
    assert(seen.rows.every((r) => r.meter_id === meterA), "relevé étranger visible");
    const del = await user(A, (q) => q("delete from readings where meter_id = $1", [meterB]));
    assert(del.rowCount === 0);
  });
  await check("un compte suspendu n'écrit plus", async () => {
    await db.query("update profiles set suspended = true where id = $1", [B]);
    await rejects(() => user(B, (q) => q("insert into readings (meter_id, value) values ($1, 98)", [meterB])), /42501|row-level/);
    await db.query("update profiles set suspended = false where id = $1", [B]);
  });

  console.log("\nTables réservées au serveur");
  await check("l'utilisateur n'écrit pas de prévision", () =>
    rejects(() => user(A, (q) => q("insert into forecasts (meter_id, user_id, status, cycle_key) values ($1, $2, 'standard', 'x')", [meterA, A])), /42501|permission/));
  await check("l'utilisateur n'écrit pas de paiement", () =>
    rejects(() => user(A, (q) => q("insert into payments (user_id, plan_code, amount_fcfa, transaction_id) values ($1, 'essentiel', 1000, 'x')", [A])), /42501|permission/));
  await check("l'utilisateur n'écrit pas d'alerte", () =>
    rejects(() => user(A, (q) => q("insert into alerts (user_id, meter_id, type, channel, cycle_key, status) values ($1, $2, 'veille', 'sms', 'x', 'sent')", [A, meterA])), /42501|permission/));
  await check("l'utilisateur ne lit pas les lectures de photos", () =>
    rejects(() => user(A, (q) => q("select * from ai_reads")), /42501|permission/));
  await check("l'utilisateur n'écrit pas les réglages", () =>
    rejects(() => user(A, (q) => q("insert into settings (key, value) values ('thresholds', '{}')")), /42501|permission/));
  await check("l'utilisateur ne lit pas le journal", async () => {
    await db.query("insert into audit_log (action) values ('essai')");
    const { rows } = await user(A, (q) => q("select * from audit_log"));
    assert(rows.length === 0);
  });
  await check("le serveur lit et écrit tout", async () => {
    await service((q) => q("insert into forecasts (meter_id, user_id, status, cycle_key) values ($1, $2, 'standard', 'x')", [meterA, A]));
    await service((q) => q("insert into alerts (user_id, meter_id, type, channel, cycle_key, status) values ($1, $2, 'veille', 'push', 'x', 'sent')", [A, meterA]));
    await service((q) => q("insert into alerts (user_id, meter_id, type, channel, cycle_key, status) values ($1, $2, 'veille', 'push', 'x', 'sent')", [B, meterB]));
  });
  await check("une alerte part une seule fois par type, cycle et canal", () =>
    rejects(() => service((q) => q("insert into alerts (user_id, meter_id, type, channel, cycle_key, status) values ($1, $2, 'veille', 'push', 'x', 'sent')", [A, meterA])), /23505|unique/));
  await check("chacun ne voit que ses alertes", async () => {
    const { rows } = await user(A, (q) => q("select user_id from alerts"));
    assert(rows.length === 1 && rows[0].user_id === A);
  });

  console.log("\nFonctions du back-office");
  await check("anon n'appelle aucune fonction d'administration", () =>
    rejects(() => anon((q) => q("select admin_dashboard(30)")), /42501|permission/));
  await check("un utilisateur n'ouvre pas le tableau de bord", () =>
    rejects(() => user(A, (q) => q("select admin_dashboard(30)")), /42501|Réservé/));
  await check("un utilisateur ne modifie pas d'offre", () =>
    rejects(() => user(A, (q) => q("select admin_update_user($1, 'famille_pro')", [A])), /42501|Réservé/));
  await check("un utilisateur n'active pas de paiement", () =>
    rejects(() => user(A, (q) => q("select apply_payment('x', 'accepted', 'wave', '{}')")), /42501|permission/));
  await check("un utilisateur ne fait pas expirer les offres", () =>
    rejects(() => user(A, (q) => q("select expire_plans()")), /42501|permission/));
  await check("le support ouvre le tableau de bord", async () => {
    const { rows } = await user(SUPPORT, (q) => q("select admin_dashboard(30) as d"));
    const d = rows[0].d;
    assert(d.signups.total === 2, `total ${d.signups.total}`);
    assert(d.activity.readings === 3, `relevés ${d.activity.readings}`);
  });
  await check("le support lit sans modifier", () =>
    rejects(() => user(SUPPORT, (q) => q("select admin_update_user($1, 'famille_pro')", [A])), /42501|administrateurs/));
  await check("recherche par téléphone et par nom", async () => {
    const byPhone = await user(SUPPORT, (q) => q("select admin_users('07 07 07') as r"));
    assert(byPhone.rows[0].r.total === 1 && byPhone.rows[0].r.rows[0].id === A);
    const byName = await user(SUPPORT, (q) => q("select admin_users('koné') as r"));
    assert(byName.rows[0].r.total === 2, `nom : ${byName.rows[0].r.total}`);
  });
  await check("l'admin change une offre, le journal le garde", async () => {
    await user(ADMIN, (q) => q("select admin_update_user($1, 'essentiel')", [B]));
    const { rows } = await db.query("select plan_code, plan_expires_at from profiles where id = $1", [B]);
    assert(rows[0].plan_code === "essentiel" && rows[0].plan_expires_at > new Date());
    const log = await db.query("select count(*)::int n from audit_log where action = 'user.update' and actor_id = $1", [ADMIN]);
    assert(log.rows[0].n === 1);
  });
  await check("prolonger un essai : admin seulement, 1 à 60 jours, journalisé", async () => {
    await rejects(() => user(A, (q) => q("select admin_extend_trial($1, 7)", [A])), /42501|Réservé/);
    await rejects(() => user(SUPPORT, (q) => q("select admin_extend_trial($1, 7)", [A])), /42501|administrateurs/);
    await rejects(() => user(ADMIN, (q) => q("select admin_extend_trial($1, 90)", [A])), /Durée invalide/);
    await db.query("update profiles set trial_ends_at = now() - interval '3 days' where id = $1", [A]);
    await user(ADMIN, (q) => q("select admin_extend_trial($1, 7)", [A]));
    const { rows } = await db.query("select trial_ends_at > now() + interval '6 days' ok from profiles where id = $1", [A]);
    assert(rows[0].ok, "un essai fini repart d'aujourd'hui");
    const log = await db.query("select count(*)::int n from audit_log where action = 'user.trial' and target_id = $1", [A]);
    assert(log.rows[0].n === 1);
  });
  await check("offrir des jours d'offre : s'ajoutent à la même offre, admin seulement, journalisé", async () => {
    const before = (await db.query("select plan_expires_at from profiles where id = $1", [B])).rows[0].plan_expires_at;
    await user(ADMIN, (q) => q("select admin_gift_plan($1, 'essentiel', 10)", [B]));
    const after = (await db.query("select plan_code, plan_expires_at from profiles where id = $1", [B])).rows[0];
    assert(after.plan_code === "essentiel" && Math.round((after.plan_expires_at - before) / 86_400_000) === 10, JSON.stringify(after));
    await user(ADMIN, (q) => q("select admin_gift_plan($1, 'famille_pro', 5)", [B]));
    const other = (await db.query("select plan_code, plan_expires_at < now() + interval '6 days' ok from profiles where id = $1", [B])).rows[0];
    assert(other.plan_code === "famille_pro" && other.ok, "une autre offre repart d'aujourd'hui");
    await rejects(() => user(ADMIN, (q) => q("select admin_gift_plan($1, 'gratuit', 5)", [B])), /Offre invalide/);
    await rejects(() => user(ADMIN, (q) => q("select admin_gift_plan($1, 'essentiel', 400)", [B])), /Durée invalide/);
    await rejects(() => user(SUPPORT, (q) => q("select admin_gift_plan($1, 'essentiel', 5)", [B])), /42501|administrateurs/);
    await rejects(() => user(B, (q) => q("select admin_gift_plan($1, 'essentiel', 5)", [B])), /42501|Réservé|administrateurs/);
    const log = await db.query("select count(*)::int n from audit_log where action = 'user.gift' and target_id = $1", [B]);
    assert(log.rows[0].n === 2);
    await user(ADMIN, (q) => q("select admin_gift_plan($1, 'essentiel', 30)", [B]));
  });
  await check("la liste des utilisateurs donne l'accès et les appareils abonnés", async () => {
    const { rows } = await user(SUPPORT, (q) => q("select admin_users('') as r"));
    const a = rows[0].r.rows.find((x) => x.id === A);
    assert(a.access === "trial" && a.push_devices === 0 && a.trial_ends_at, JSON.stringify(a));
  });
  await check("un message de l'équipe s'enregistre comme alerte", async () => {
    await db.query("insert into alerts (user_id, type, channel, cycle_key, status) values ($1, 'message', 'push', 'campagne-1', 'sent')", [A]);
    const { rows } = await user(A, (q) => q("select count(*)::int n from alerts where type = 'message'"));
    assert(rows[0].n === 1);
  });
  await check("un numéro de téléphone ne sert qu'à un compte", async () => {
    const { rows } = await db.query("select phone from profiles where id = $1", [A]);
    await rejects(() => db.query("update profiles set phone = $1 where id = $2", [rows[0].phone, B]), /profiles_phone_unique|duplicate/);
  });
  await check("les tentatives de connexion sont invisibles des utilisateurs", async () => {
    await db.query("insert into login_attempts (phone, success) values ('0700000000', false)");
    await rejects(() => user(A, (q) => q("select * from login_attempts")), /42501|permission/);
    await rejects(() => user(ADMIN, (q) => q("insert into login_attempts (phone, success) values ('0700000000', true)")), /42501|permission/);
  });
  await check("l'admin ne se retire pas son propre rôle", () =>
    rejects(() => user(ADMIN, (q) => q("select admin_update_user($1, null, null, 'user')", [ADMIN])), /propre rôle/));
  await check("l'admin modifie un réglage, un réglage inconnu est refusé", async () => {
    await user(ADMIN, (q) => q(`select admin_set_setting('thresholds', '{"j5": 4, "j2": 2}')`));
    const { rows } = await user(A, (q) => q("select value from settings where key = 'thresholds'"));
    assert(rows[0].value.j5 === 4);
    await rejects(() => user(ADMIN, (q) => q(`select admin_set_setting('pirate', '1')`)), /inconnu/);
  });
  await check("prix d'offre en multiple de 5, offre gratuite intouchable", async () => {
    await rejects(() => user(ADMIN, (q) => q("select admin_update_plan('essentiel', 'Essentiel', '', 1002, 2, array['push'], null, true)")), /23514|check/);
    await rejects(() => user(ADMIN, (q) => q("select admin_update_plan('gratuit', 'Gratuit', '', 500, 1, array['push'], 30, true)")), /gratuite/);
    await user(ADMIN, (q) => q("select admin_update_plan('essentiel', 'Essentiel', 'x', 1500, 2, array['push','email','whatsapp','sms'], null, true)"));
  });

  console.log("\nPaiements et expiration");
  await check("paiement accepté : offre active 30 jours", async () => {
    await service((q) => q("insert into payments (user_id, plan_code, amount_fcfa, transaction_id) values ($1, 'famille_pro', 2500, 'TX-OK')", [A]));
    const { rows } = await service((q) => q("select apply_payment('TX-OK', 'accepted', 'wave', '{}') as r"));
    assert(rows[0].r.changed === true);
    const p = (await db.query("select plan_code, plan_expires_at - now() as left from profiles where id = $1", [A])).rows[0];
    assert(p.plan_code === "famille_pro" && p.left.days >= 29, JSON.stringify(p));
  });
  await check("une notification répétée ne prolonge pas deux fois", async () => {
    const before = (await db.query("select plan_expires_at from profiles where id = $1", [A])).rows[0].plan_expires_at;
    const { rows } = await service((q) => q("select apply_payment('TX-OK', 'accepted', 'wave', '{}') as r"));
    const after = (await db.query("select plan_expires_at from profiles where id = $1", [A])).rows[0].plan_expires_at;
    assert(rows[0].r.changed === false && before.getTime() === after.getTime());
  });
  await check("paiement refusé : l'offre n'est pas activée", async () => {
    await service((q) => q("insert into payments (user_id, plan_code, amount_fcfa, transaction_id) values ($1, 'famille_pro', 2500, 'TX-KO')", [B]));
    await service((q) => q("select apply_payment('TX-KO', 'refused', 'orange_money', '{}')"));
    const { rows } = await db.query("select plan_code from profiles where id = $1", [B]);
    assert(rows[0].plan_code === "essentiel");
  });
  await check("paiement manuel : une même transaction ne sert qu'une fois, sauf après refus", async () => {
    const ins = (tx, ref) => service((q) => q(
      "insert into payments (user_id, plan_code, amount_fcfa, transaction_id, method, reference, payer_phone, declared_amount) values ($1, 'essentiel', 1500, $2, 'wave', $3, '0700000003', 1500)",
      [B, tx, ref]));
    await ins("PM-1", "ABC12345");
    await rejects(() => ins("PM-2", "abc12345"), /payments_reference_unique|duplicate/);
    await service((q) => q("select apply_payment('PM-1', 'refused', 'wave', '{}')"));
    await ins("PM-3", "ABC12345");
    await rejects(() => ins("PM-4", "x"), /23514|check/);
  });
  await check("paiement manuel : le client ne voit que ses déclarations", async () => {
    const { rows } = await user(A, (q) => q("select * from payments where reference is not null"));
    assert(rows.length === 0, "A voit les paiements de B");
  });
  await check("les demandes de mot de passe sont invisibles, même de l'admin", async () => {
    await db.query("insert into password_resets (user_id) values ($1)", [A]);
    await rejects(() => user(A, (q) => q("select * from password_resets")), /42501|permission/);
    await rejects(() => user(ADMIN, (q) => q("select * from password_resets")), /42501|permission/);
    await rejects(() => anon((q) => q("insert into password_resets (user_id) values ($1)", [A])), /42501|permission/);
  });
  await check("numéros de paiement : contrôlés, lisibles par les abonnés", async () => {
    await user(ADMIN, (q) => q(`select admin_set_setting('manualPayment', '{"numbers": {"wave": "0700000010", "orange_money": ""}, "holder": "DIG", "delayMinutes": 30}')`));
    const { rows } = await user(A, (q) => q("select value from settings where key = 'manualPayment'"));
    assert(rows[0].value.numbers.wave === "0700000010");
    await rejects(() => user(ADMIN, (q) => q(`select admin_set_setting('manualPayment', '{"numbers": {"wave": "12345"}}')`)), /invalide/);
    await rejects(() => user(SUPPORT, (q) => q(`select admin_set_setting('manualPayment', '{"numbers": {}}')`)), /42501|admin|réservé|permission/i);
  });
  await check("l'offre plus large ouvre un deuxième compteur", async () => {
    await user(A, (q) => q("insert into meters (name) values ('Boutique')"));
  });
  await check("une offre échue vaut « gratuit » avant même la tâche d'expiration", async () => {
    await db.query("update profiles set plan_expires_at = now() - interval '1 minute' where id = $1", [A]);
    const { rows } = await user(A, (q) => q("select effective_plan($1) p", [A]));
    assert(rows[0].p === "gratuit");
    await rejects(() => user(A, (q) => q("insert into meters (name) values ('Troisième')")), /meter_limit|compteur/);
  });
  await check("la tâche d'expiration remet l'offre gratuite", async () => {
    const { rows } = await service((q) => q("select expire_plans() n"));
    assert(rows[0].n === 1);
    const p = (await db.query("select plan_code, plan_expires_at from profiles where id = $1", [A])).rows[0];
    assert(p.plan_code === "gratuit" && p.plan_expires_at === null);
  });

  console.log("\nPartage de compteur (BF-15) et factures (BF-14)");
  const OWNER = await newUser("proprio@previenergie.test");
  const GUEST = await newUser("Diaspora@previenergie.test");
  const OTHER = await newUser("voisin@previenergie.test");
  await completeProfile(OWNER, "0101010101");
  await completeProfile(GUEST, "0101010102");
  await completeProfile(OTHER, "0101010103");
  const shared = (await user(OWNER, (q) => q("insert into meters (name) values ('Maison des parents') returning id"))).rows[0].id;
  await user(OWNER, (q) => q("insert into readings (meter_id, value) values ($1, 50)", [shared]));
  let shareId;
  const shareCode = async () => (await db.query("select code from meter_share_codes where share_id = $1", [shareId])).rows[0].code;

  await check("seul le propriétaire partage son compteur", async () => {
    await rejects(() => user(OTHER, (q) => q("select share_meter($1, 'diaspora@previenergie.test')", [shared])), /propriétaire/);
    await rejects(() => user(OWNER, (q) => q("select share_meter($1, 'proprio@previenergie.test')", [shared])), /propre compteur/);
    const { rows } = await user(OWNER, (q) => q("select share_meter($1, ' DIASPORA@previenergie.test ', 'lecteur') r", [shared]));
    shareId = rows[0].r.id;
    assert(rows[0].r.email === "diaspora@previenergie.test" && rows[0].r.status === "pending");
  });
  await check("avant acceptation, l'invité voit l'invitation mais pas le compteur", async () => {
    const inv = await user(GUEST, (q) => q("select id, owner_name from meter_shares"));
    assert(inv.rows.length === 1 && inv.rows[0].owner_name === "Awa Koné", JSON.stringify(inv.rows));
    const m = await user(GUEST, (q) => q("select id from meters where id = $1", [shared]));
    assert(m.rows.length === 0);
    const other = await user(OTHER, (q) => q("select id from meter_shares"));
    assert(other.rows.length === 0, "un tiers voit l'invitation");
  });
  await check("un tiers ne peut pas accepter l'invitation d'un autre, même avec le code", async () => {
    const code = await shareCode();
    await rejects(() => user(OTHER, (q) => q("select accept_share($1, $2)", [shareId, code])), /introuvable/);
  });
  await check("l'email ne suffit pas : l'invité ne voit pas le code et doit le recevoir", async () => {
    const seen = await user(GUEST, (q) => q("select * from meter_share_codes"));
    assert(seen.rows.length === 0, "l'invité lit le code");
    assert((await user(SUPPORT, (q) => q("select * from meter_share_codes"))).rows.length === 0, "l'équipe lit le code");
    const mine = await user(OWNER, (q) => q("select code from meter_share_codes where share_id = $1", [shareId]));
    assert(/^[0-9A-F]{10}$/.test(mine.rows[0]?.code ?? ""), "le propriétaire ne voit pas le code");
    for (const bad of ["", null, "0000000000"]) await rejects(() => user(GUEST, (q) => q("select accept_share($1, $2)", [shareId, bad])), /introuvable/);
    await rejects(() => user(GUEST, (q) => q("select accept_share($1)", [shareId])), /42883|does not exist/);
  });
  await check("une fois acceptée, le lecteur voit compteur et relevés, sans pouvoir saisir", async () => {
    const code = await shareCode();
    await user(GUEST, (q) => q("select accept_share($1, $2)", [shareId, `${code.slice(0, 5).toLowerCase()}-${code.slice(5)}`]));
    assert((await db.query("select 1 from meter_share_codes")).rows.length === 0, "le code reste après acceptation");
    const m = await user(GUEST, (q) => q("select id from meters"));
    assert(m.rows.some((r) => r.id === shared));
    const r = await user(GUEST, (q) => q("select value from readings where meter_id = $1", [shared]));
    assert(r.rows.length === 1 && Number(r.rows[0].value) === 50);
    await rejects(() => user(GUEST, (q) => q("insert into readings (meter_id, value) values ($1, 45)", [shared])), /42501|row-level/);
  });
  await check("le compteur partagé ne compte pas dans la limite de l'invité", async () => {
    await user(GUEST, (q) => q("insert into meters (name) values ('Mon studio')"));
  });
  await check("seul le propriétaire change le rôle ; le contributeur saisit", async () => {
    await rejects(() => user(GUEST, (q) => q("select update_share($1, 'contributeur')", [shareId])), /propriétaire/);
    await user(OWNER, (q) => q("select update_share($1, 'contributeur')", [shareId]));
    await user(GUEST, (q) => q("insert into readings (meter_id, value) values ($1, 45)", [shared]));
    const r = await user(OWNER, (q) => q("select count(*)::int n from readings where meter_id = $1", [shared]));
    assert(r.rows[0].n === 2, "le propriétaire ne voit pas le relevé du contributeur");
  });
  await check("le contributeur ne supprime que ses propres relevés", async () => {
    const del = await user(GUEST, (q) => q("delete from readings where meter_id = $1 and value = 50", [shared]));
    assert(del.rowCount === 0);
  });
  await check("le membre coupe ses alertes ; un tiers ne touche à rien", async () => {
    await user(GUEST, (q) => q("select update_share($1, null, false)", [shareId]));
    const { rows } = await db.query("select alerts from meter_shares where id = $1", [shareId]);
    assert(rows[0].alerts === false);
    await rejects(() => user(OTHER, (q) => q("select update_share($1, null, true)", [shareId])), /42501|autorisée/);
    await rejects(() => user(OTHER, (q) => q("select remove_share($1)", [shareId])), /introuvable/);
  });
  await check("factures : le membre les voit, le tiers non ; contrôles de cohérence", async () => {
    await user(OWNER, (q) => q("insert into bills (meter_id, period_start, period_end, index_start, index_end, kwh, amount_fcfa, fixed_fcfa) values ($1, '2026-08-04', '2026-10-04', 28546, 29383, 837, 69905, 8415)", [shared]));
    const seen = await user(GUEST, (q) => q("select kwh from bills where meter_id = $1", [shared]));
    assert(seen.rows.length === 1);
    const hidden = await user(OTHER, (q) => q("select kwh from bills"));
    assert(hidden.rows.length === 0);
    await rejects(() => user(OWNER, (q) => q("insert into bills (meter_id, period_start, period_end, kwh, amount_fcfa) values ($1, '2026-10-04', '2026-08-04', 10, 1000)", [shared])), /23514|check/);
    await rejects(() => user(OWNER, (q) => q("insert into bills (meter_id, period_start, period_end, kwh, amount_fcfa, fixed_fcfa) values ($1, '2026-10-04', '2026-12-04', 10, 1000, 1000)", [shared])), /23514|check/);
  });
  await check("retirer le partage coupe l'accès", async () => {
    await user(OWNER, (q) => q("select remove_share($1)", [shareId]));
    const m = await user(GUEST, (q) => q("select id from meters where id = $1", [shared]));
    const r = await user(GUEST, (q) => q("select id from readings where meter_id = $1", [shared]));
    assert(m.rows.length === 0 && r.rows.length === 0);
  });
  await check("une alerte part à chaque destinataire, une fois", async () => {
    const ins = "insert into alerts (user_id, meter_id, type, channel, cycle_key, status) values ($1, $2, 'veille', 'push', 'c1', 'sent')";
    await service((q) => q(ins, [OWNER, shared]));
    await service((q) => q(ins, [GUEST, shared]));
    await rejects(() => service((q) => q(ins, [GUEST, shared])), /23505|unique/);
  });
  await check("l'abonné peut refuser le bilan hebdomadaire", async () => {
    await user(OWNER, (q) => q("update profiles set weekly_summary = false where id = $1", [OWNER]));
    const { rows } = await db.query("select weekly_summary from profiles where id = $1", [OWNER]);
    assert(rows[0].weekly_summary === false);
  });

  console.log("\nEssai gratuit de 7 jours et lecture seule");
  await check("un nouveau compte a 14 jours d'essai", async () => {
    const id = await newUser("essai@previenergie.test");
    const { rows } = await db.query("select extract(epoch from trial_ends_at - now()) / 86400 as d from profiles where id = $1", [id]);
    assert(Math.abs(Number(rows[0].d) - 14) < 0.01, `essai de ${rows[0].d} jours`);
  });
  await check("la durée d'essai se règle dans le back-office", async () => {
    await user(ADMIN, (q) => q(`select admin_set_setting('trialDays', '3')`));
    const id = await newUser("essai3@previenergie.test");
    const { rows } = await db.query("select extract(epoch from trial_ends_at - now()) / 86400 as d from profiles where id = $1", [id]);
    assert(Math.abs(Number(rows[0].d) - 3) < 0.01, `essai de ${rows[0].d} jours`);
    await rejects(() => user(ADMIN, (q) => q(`select admin_set_setting('trialDays', '400')`)), /entre 0 et 90/);
    await user(ADMIN, (q) => q(`select admin_set_setting('trialDays', null)`));
  });
  await check("l'utilisateur ne prolonge pas son essai", () =>
    rejects(() => user(OWNER, (q) => q("update profiles set trial_ends_at = now() + interval '1 year' where id = $1", [OWNER])), /42501|permission/));
  await check("le statut d'un autre compte n'est pas interrogeable", () =>
    rejects(() => user(OWNER, (q) => q("select access_status($1)", [GUEST])), /42501|permission/));
  await check("essai terminé sans offre : lecture seule", async () => {
    await db.query("update profiles set trial_ends_at = now() - interval '1 minute', plan_code = 'gratuit', plan_expires_at = null where id = $1", [OWNER]);
    const seen = await user(OWNER, (q) => q("select count(*)::int n from readings where meter_id = $1", [shared]));
    assert(seen.rows[0].n >= 1, "l'historique doit rester visible");
    await rejects(() => user(OWNER, (q) => q("insert into readings (meter_id, value) values ($1, 40)", [shared])), /42501|row-level/);
    await rejects(() => user(OWNER, (q) => q("insert into meters (name) values ('Autre')")), /42501|row-level|compteur/);
  });
  await check("Découverte n'est plus proposée ; une offre payée (Essentiel) rouvre la saisie", async () => {
    const plan = await db.query("select active from plans where code = 'decouverte'");
    assert(plan.rows[0].active === false);
    await service((q) => q("insert into payments (user_id, plan_code, amount_fcfa, transaction_id) values ($1, 'essentiel', 1500, 'TX-DEC')", [OWNER]));
    await service((q) => q("select apply_payment('TX-DEC', 'accepted', 'wave', '{}')"));
    await user(OWNER, (q) => q("insert into readings (meter_id, value) values ($1, 40)", [shared]));
  });

  console.log("\nNotifications push");
  await check("un appareil passe au dernier compte abonné", async () => {
    const ep = "https://fcm.googleapis.com/fcm/send/abc";
    await user(A, (q) => q("select register_push($1, 'k', 'a', 'ua')", [ep]));
    await user(SUPPORT, (q) => q("select register_push($1, 'k2', 'a2', 'ua')", [ep]));
    const { rows } = await db.query("select user_id, p256dh from push_subscriptions where endpoint = $1", [ep]);
    assert(rows.length === 1 && rows[0].user_id === SUPPORT && rows[0].p256dh === "k2");
    const mine = await user(A, (q) => q("select * from push_subscriptions"));
    assert(mine.rows.length === 0, "l'ancien compte voit encore l'abonnement");
  });
  await check("anon ne s'abonne pas", () =>
    rejects(() => anon((q) => q("select register_push('https://x', 'k', 'a', 'ua')")), /42501|permission/));
  await check("abonnement push : navigateurs seulement, jamais une adresse libre", async () => {
    for (const bad of ["https://exemple.com/x", "https://fcm.googleapis.com@exemple.com/x", "https://fcm.googleapis.com.exemple.com/x", "http://fcm.googleapis.com/x", "https://169.254.169.254/x", "https://exemplegoogle.com/x"])
      await rejects(() => user(A, (q) => q("select register_push($1, 'k', 'a', 'ua')", [bad])), /22023|invalide/);
    for (const good of ["https://updates.push.services.mozilla.com/wpush/v2/x", "https://web.push.apple.com/x", "https://wns2-par02p.notify.windows.com/w/?token=x"])
      await user(A, (q) => q("select register_push($1, 'k', 'a', 'ua')", [good]));
    await rejects(() => user(A, (q) => q("insert into push_subscriptions (endpoint, p256dh, auth) values ('https://exemple.com/y', 'k', 'a')")), /42501|permission/);
  });
  await check("un membre de l'équipe suspendu perd ses droits ; un admin ne se suspend pas lui-même", async () => {
    await db.query("update profiles set suspended = true where id = $1", [SUPPORT]);
    assert((await user(SUPPORT, (q) => q("select is_staff() s"))).rows[0].s === false);
    await rejects(() => user(SUPPORT, (q) => q("select admin_users()")), /42501|équipe/);
    await db.query("update profiles set suspended = false where id = $1", [SUPPORT]);
    assert((await user(SUPPORT, (q) => q("select is_staff() s"))).rows[0].s === true);
    await rejects(() => user(ADMIN, (q) => q("select admin_update_user($1, p_suspended => true)", [ADMIN])), /propre compte/);
  });
  await check("compte par numéro : le numéro vient de l'adresse interne, pas des données envoyées", async () => {
    const { rows } = await db.query("insert into auth.users (email, raw_user_meta_data) values ('0544444444@telephone.previenergie.invalid', '{\"phone\":\"0533333333\"}') returning id");
    const p = (await db.query("select phone from profiles where id = $1", [rows[0].id])).rows[0];
    assert(p.phone === "0544444444", p.phone);
    await db.query("delete from auth.users where id = $1", [rows[0].id]);
    await rejects(() => db.query("insert into auth.users (email) values ('nimporte@telephone.previenergie.invalid')"), /22023|invalide/);
  });
  await check("un anonyme n'a aucun droit sur les tables privées", async () => {
    for (const t of ["profiles", "meters", "readings", "recharges", "bills", "meter_shares", "meter_share_codes", "payments", "password_resets", "login_attempts"])
      await rejects(() => anon((q) => q(`select 1 from ${t}`)), /42501|permission/);
  });

  console.log("\nPhotos et suppression de compte");
  await check("photos : chacun dans son dossier", async () => {
    await user(A, (q) => q("insert into storage.objects (bucket_id, name) values ('photos', $1)", [`${A}/releve.jpg`]));
    await rejects(() => user(A, (q) => q("insert into storage.objects (bucket_id, name) values ('photos', $1)", [`${B}/x.jpg`])), /42501|row-level/);
    const seen = await user(B, (q) => q("select name from storage.objects"));
    assert(seen.rows.length === 0);
  });
  await check("le bucket photos est privé", async () => {
    const { rows } = await db.query("select public from storage.buckets where id = 'photos'");
    assert(rows[0].public === false);
  });
  await check("supprimer le compte efface ses données, garde les paiements anonymisés", async () => {
    await db.query("delete from auth.users where id = $1", [B]);
    const left = await db.query("select (select count(*) from meters where user_id = $1)::int m, (select count(*) from readings where user_id = $1)::int r", [B]);
    assert(left.rows[0].m === 0 && left.rows[0].r === 0);
    const pay = await db.query("select user_id from payments where transaction_id = 'TX-KO'");
    assert(pay.rows[0].user_id === null);
  });

  await db.end();
  console.log(`\n${passed} contrôles validés, ${failures.length} en échec.`);
  if (failures.length) process.exitCode = 1;
}

main()
  .catch((e) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(stopLocal);
