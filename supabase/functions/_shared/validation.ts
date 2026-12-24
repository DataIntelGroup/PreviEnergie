// Règles de saisie communes à l'application et au serveur.

/** 10 chiffres commençant par 01, 05, 07, 21, 25 ou 27 (BF-02). */
export const PHONE_RE = /^(01|05|07|21|25|27)\d{8}$/;

/** Retire espaces, points, tirets et l'indicatif +225 / 00225. */
export function normalizePhone(raw: string): string {
  let p = raw.replace(/[\s.\-()]/g, "");
  if (p.startsWith("+225")) p = p.slice(4);
  else if (p.startsWith("00225")) p = p.slice(5);
  return p;
}

export function isValidPhone(raw: string): boolean {
  return PHONE_RE.test(normalizePhone(raw));
}

/** 07 08 09 10 11 */
export function formatPhone(p: string): string {
  return p.replace(/(\d{2})(?=\d)/g, "$1 ");
}

/**
 * Compte créé avec un numéro : Supabase exige un email, on lui donne une
 * adresse interne en `.invalid` (domaine réservé, jamais livrable). Elle
 * n'est jamais affichée ni copiée dans le profil (voir handle_new_user).
 */
export const PHONE_EMAIL_DOMAIN = "telephone.previenergie.invalid";

export function phoneEmail(phone: string): string {
  return `${normalizePhone(phone)}@${PHONE_EMAIL_DOMAIN}`;
}

export function isPhoneEmail(email: string | null | undefined): boolean {
  return !!email && email.toLowerCase().endsWith(`@${PHONE_EMAIL_DOMAIN}`);
}

/** Longueur minimale d'un mot de passe (même réglage côté Supabase : npm run deploy -- auth). */
export const PASSWORD_MIN = 8;

/** Services de notification des navigateurs (même liste que register_push en base). */
const PUSH_HOSTS = ["googleapis.com", "google.com", "push.services.mozilla.com", "push.apple.com", "notify.windows.com"];

/** Adresse d'abonnement d'un vrai navigateur : le serveur n'appelle jamais une adresse libre. */
export function isPushEndpoint(raw: string): boolean {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return false;
  }
  if (url.protocol !== "https:" || url.port || url.username || url.password) return false;
  return PUSH_HOSTS.some((h) => url.hostname === h || url.hostname.endsWith(`.${h}`));
}

export const PAYMENT_METHODS = ["wave", "orange_money", "mtn_momo", "moov_money", "carte", "especes", "autre"] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_LABELS: Record<PaymentMethod, string> = {
  wave: "Wave",
  orange_money: "Orange Money",
  mtn_momo: "MTN MoMo",
  moov_money: "Moov Money",
  carte: "Carte bancaire",
  especes: "Espèces",
  autre: "Autre",
};

/** Moyens acceptés pour le paiement manuel (numéros réglés dans le back-office). */
export const MANUAL_METHODS = ["wave", "orange_money", "mtn_momo", "moov_money"] as const;
export type ManualMethod = (typeof MANUAL_METHODS)[number];

export function isManualMethod(v: unknown): v is ManualMethod {
  return typeof v === "string" && (MANUAL_METHODS as readonly string[]).includes(v);
}

/** Identifiant de transaction recopié du SMS : sans espaces, en majuscules. */
export function normalizeReference(raw: string): string {
  return raw.replace(/\s+/g, "").toUpperCase();
}

/** 4 à 40 caractères : lettres, chiffres, point, tiret, barre (formats Wave, Orange, MTN, Moov). */
export function isValidReference(raw: string): boolean {
  return /^[A-Z0-9.\-_/]{4,40}$/.test(normalizeReference(raw));
}

/** CinetPay n'accepte que des multiples de 5 FCFA. */
export function isCinetPayAmount(n: number): boolean {
  return Number.isInteger(n) && n > 0 && n % 5 === 0;
}

export const COMMUNES = [
  "Abobo", "Adjamé", "Anyama", "Attécoubé", "Bingerville", "Cocody", "Koumassi",
  "Marcory", "Plateau", "Port-Bouët", "Songon", "Treichville", "Yopougon",
  "Bouaké", "Daloa", "Korhogo", "San-Pédro", "Yamoussoukro", "Man", "Gagnoa",
  "Abengourou", "Grand-Bassam", "Divo", "Soubré", "Autre",
];
