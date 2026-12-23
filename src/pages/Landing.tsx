// Page d'accueil publique : présenter PréviÉnergie et donner envie de
// commencer. Les tarifs viennent de la base (offres actives).
import { CHANNEL_LABELS } from "@shared/reglages.ts";
import { useEffect, useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Icon, type IconName } from "@/components/icons";
import { InstallAppButton } from "@/components/InstallAppButton";
import { goToSection, Hero, LandingHeader } from "@/components/landing/Hero";
import { Logo } from "@/components/Layout";
import { fcfa } from "@/lib/format";
import { LOGO_METHODS, PaymentLogo } from "@/components/PaymentLogo";
import { useReveal } from "@/lib/install";
import { R } from "@/lib/routes";
import { supabase } from "@/lib/supabase";
import type { Plan } from "@/lib/types";

const NAV = [
  { href: "#fonctionnement", label: "Comment ça marche" },
  { href: "#fonctionnalites", label: "Fonctionnalités" },
  { href: "#tarifs", label: "Tarifs" },
];

// Navigateurs qui savent installer une application web.
const INSTALL_PLATFORMS: { icon: IconName; title: string; text: string }[] = [
  { icon: "phone", title: "iPhone et iPad", text: "Dans Safari : Partager, puis « Sur l'écran d'accueil »." },
  { icon: "download", title: "Android", text: "Chrome ou Samsung Internet propose l'installation." },
  { icon: "monitor", title: "Windows et Mac", text: "Chrome ou Edge ; Safari à partir de macOS Sonoma." },
];

// Teintes des pastilles d'icônes, en alternance.
const TINTS = [
  "bg-brand-50 text-brand-700 ring-brand-100",
  "bg-amber-50 text-amber-700 ring-amber-100",
  "bg-sky-50 text-sky-700 ring-sky-100",
  "bg-rose-50 text-rose-600 ring-rose-100",
];

const FEATURES: { icon: IconName; title: string; text: string }[] = [
  { icon: "gauge", title: "Jours de courant restants", text: "Une jauge et la date probable de la coupure, calculée avec une marge pour ne pas te prendre de court." },
  { icon: "bell", title: "Alertes sur ton téléphone", text: "Notification et email. WhatsApp et SMS à partir de l'offre Essentiel." },
  { icon: "scan", title: "Lecture des photos", text: "Écran du compteur, reçu ou SMS de recharge : les chiffres sont repris pour toi, tu vérifies." },
  { icon: "receipt", title: "Recharges et codes gardés", text: "Wave, Orange Money, MTN MoMo, Moov Money : tout ton historique au même endroit, codes compris." },
  { icon: "chart", title: "Ce que tu dépenses", text: "Consommation par jour, coût par jour et dépenses du mois, pour savoir combien recharger." },
  { icon: "users", title: "Partage avec tes proches", text: "Un parent à l'étranger, un colocataire : chacun suit le compteur depuis son compte et reçoit les alertes." },
  { icon: "calendar", title: "Bilan de la semaine", text: "Chaque semaine, ta consommation comparée à la semaine d'avant, avec tes recharges." },
  { icon: "layers", title: "Plusieurs compteurs", text: "La maison, la boutique, chez les parents : prépayés ou postpayés. Au-delà de 5, c'est l'offre Entreprise." },
];

const TIMELINE: { tag: string; icon: IconName; title: string; text: string; tone: string }[] = [
  { tag: "J-5", icon: "bell", title: "Environ 5 jours", text: "Tu prévois ta recharge, sans stress.", tone: "bg-amber-400 text-night-950" },
  { tag: "J-2", icon: "bell", title: "Plus que 2 jours", text: "Recharge avant la date indiquée.", tone: "bg-brand-600 text-white" },
  { tag: "Veille", icon: "moon", title: "Coupure possible cette nuit", text: "Un rappel à 21 h si tu n'as pas rechargé.", tone: "bg-rose-600 text-white" },
  { tag: "Après", icon: "sun", title: "La lumière reste allumée", text: "Recharge notée, le compte repart à zéro.", tone: "bg-white text-night-950" },
];

const FAQ = [
  {
    q: "PréviÉnergie est-il lié à la CIE ?",
    a: "Non. PréviÉnergie est un service indépendant, non affilié à la CIE. Nous n'avons pas accès à ton compte CIE : toutes les données viennent des relevés et recharges que tu enregistres.",
  },
  {
    q: "Comment la date de coupure est-elle calculée ?",
    a: "À partir de tes relevés, on calcule ta consommation réelle entre deux relevés (recharges déduites), puis une moyenne qui donne plus de poids aux jours récents. On ajoute 20 % de marge : l'alerte part un peu tôt plutôt qu'un peu tard.",
  },
  {
    q: "Combien de relevés faut-il faire ?",
    a: "Pendant les premiers jours, un relevé par jour. Ensuite, un relevé tous les deux jours suffit pour garder une prévision juste. Si tu oublies, on te le rappelle à 19 h.",
  },
  {
    q: "Ça marche sur iPhone ?",
    a: "Oui. Ouvre PréviÉnergie dans Safari, touche Partager puis « Sur l'écran d'accueil ». Les notifications fonctionnent à partir d'iOS 16.4, une fois l'application installée.",
  },
  {
    q: "Et si j'ai un compteur postpayé ?",
    a: "Ajoute ta dernière facture CIE, en photo ou à la main : on en tire ta période de facturation, la part fixe et le vrai prix du kWh, taxes comprises. Avec tes relevés d'index, PréviÉnergie estime ta prochaine facture avant de la recevoir.",
  },
  {
    q: "Comment désinstaller l'application ?",
    a: "Comme une autre app : sur iPhone, appui long sur l'icône puis « Supprimer l'app » ; sur Android, appui long puis « Désinstaller » ; sur ordinateur, ouvre PréviÉnergie, menu ⋮ ou … en haut de la fenêtre, puis « Désinstaller ». Ton compte et ton historique restent intacts : tu les retrouves en te reconnectant. Pour effacer définitivement tes données, utilise « Supprimer mon compte » dans Mon compte.",
  },
  {
    q: "Comment payer une offre ?",
    a: "Par Wave, Orange Money ou MTN MoMo : tu envoies le montant sur notre numéro, tu indiques l'identifiant de la transaction, et ton offre est activée en moins de 30 minutes. Chaque compte commence par 14 jours d'essai gratuit. Les offres sont ensuite mensuelles et sans engagement : sans renouvellement, ton compte passe en lecture seule et ton historique reste visible.",
  },
];

/** Titre de section centré, avec une phrase d'explication facultative. */
function SectionTitle({ kicker, title, children, dark = false }: { kicker?: string; title: string; children?: ReactNode; dark?: boolean }) {
  return (
    <div className="reveal mx-auto max-w-2xl text-center">
      {kicker && <p className={`text-sm font-semibold ${dark ? "text-brand-400" : "text-brand-600"}`}>{kicker}</p>}
      <h2 className={`mt-2 text-balance font-display text-[2.1rem] leading-[1.05] font-extrabold tracking-[-0.02em] sm:text-5xl ${dark ? "text-white" : "text-night-950"}`}>{title}</h2>
      {children && <p className={`mt-4 text-lg ${dark ? "text-white/70" : "text-stone-600"}`}>{children}</p>}
    </div>
  );
}

export default function Landing() {
  const [plans, setPlans] = useState<Plan[] | null>(null);
  const page = useReveal<HTMLDivElement>();

  useEffect(() => {
    supabase.from("plans").select("*").eq("active", true).order("sort")
      .then(({ data }) => setPlans((data as Plan[]) ?? []));
  }, []);

  const paid = (plans ?? []).filter((p) => p.price_fcfa > 0);
  const lowest = paid.length ? Math.min(...paid.map((p) => p.price_fcfa)) : 500;
  // Jusqu'à 4 offres sur une ligne, sans carte isolée en dessous.
  const card = `w-full sm:w-[calc(50%-0.625rem)] ${plans === null || paid.length >= 4 ? "lg:w-[calc(25%-0.94rem)]" : "lg:w-[calc(33.333%-0.84rem)]"}`;

  return (
    <div ref={page} className="min-h-dvh bg-white text-stone-900">
      <LandingHeader nav={NAV} />
      <Hero onHowItWorks={() => goToSection("#fonctionnement")} />

      {/* Chiffres */}
      <section className="relative z-10 mx-auto -mt-10 max-w-5xl px-5">
        <div className="reveal grid divide-y divide-stone-200 rounded-3xl bg-white text-center shadow-[0_30px_60px_-30px_rgba(28,25,23,0.35)] ring-1 ring-stone-200 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          {([
            ["chart", "58 %", "des clients CIE sont en compteur prépayé (CIE, 2022)."],
            ["moon", "2 h du matin", "l'heure où la coupure tombe, quand plus personne ne peut recharger."],
            ["bell", "3 alertes", "avant que le crédit s'épuise : 5 jours, 2 jours et la veille."],
          ] as [IconName, string, string][]).map(([icon, big, text]) => (
            <div key={big} className="px-6 py-8">
              <span className="mx-auto grid h-10 w-10 place-items-center rounded-full bg-night-950 text-brand-400">
                <Icon name={icon} className="h-5 w-5" />
              </span>
              <p className="mt-4 font-display text-4xl font-extrabold tracking-tight text-night-950">{big}</p>
              <p className="mx-auto mt-2 max-w-[16rem] text-sm text-stone-600">{text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Calendrier des alertes */}
      <section id="alertes" className="mx-auto max-w-6xl scroll-mt-20 px-5 pt-24">
        <SectionTitle kicker="Les alertes" title="Prévenu au bon moment">
          Toujours à 18 h, jamais la nuit. Une seule alerte de chaque sorte par recharge, pour ne pas te fatiguer.
        </SectionTitle>
        <div className="reveal relative mt-14">
          <div className="absolute top-7 right-[12%] left-[12%] hidden h-0.5 bg-gradient-to-r from-amber-400 via-brand-500 to-rose-500 lg:block" aria-hidden />
          <ol className="relative grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {TIMELINE.map((t) => (
              <li key={t.tag} className="text-center">
                <span className={`mx-auto grid h-14 w-14 place-items-center rounded-2xl shadow-lg ${t.tone} ${t.tag === "Après" ? "ring-1 ring-stone-200" : "ring-4 ring-white"}`}>
                  <Icon name={t.icon} className="h-6 w-6" strokeWidth={2.2} />
                </span>
                <p className="mt-4 text-sm font-bold text-stone-500">{t.tag} · 18:00</p>
                <p className="mt-1 font-display text-lg font-bold text-night-950">{t.title}</p>
                <p className="mx-auto mt-1 max-w-[15rem] text-sm text-stone-600">{t.text}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Fonctionnalités */}
      <section id="fonctionnalites" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-28">
        <SectionTitle kicker="Fonctionnalités" title="Tout ton courant, dans ta poche">
          Ce qu'il faut pour suivre ta consommation, sans tableur ni calcul de tête.
        </SectionTitle>
        <div className="mt-14 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map((f, i) => (
            <div key={f.title} className="reveal group rounded-3xl bg-stone-50 p-6 text-center ring-1 ring-stone-200/70 transition hover:bg-white hover:shadow-[0_20px_40px_-24px_rgba(28,25,23,0.35)]" style={{ transitionDelay: `${(i % 4) * 70}ms` }}>
              <span className={`mx-auto grid h-12 w-12 place-items-center rounded-2xl ring-1 transition group-hover:scale-105 ${TINTS[i % TINTS.length]}`}>
                <Icon name={f.icon} className="h-6 w-6" />
              </span>
              <h3 className="mt-4 font-display text-lg font-bold text-night-950">{f.title}</h3>
              <p className="mt-1.5 text-sm text-stone-600">{f.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Installer l'application */}
      <section id="installer" className="mx-auto max-w-6xl scroll-mt-20 px-5 pb-28">
        <div className="reveal bg-dots relative overflow-hidden rounded-[2.5rem] bg-night-900 px-6 py-14 text-center text-white sm:px-12">
          <span className="mx-auto grid h-14 w-14 place-items-center rounded-2xl bg-brand-500 text-white">
            <Icon name="download" className="h-7 w-7" strokeWidth={2.2} />
          </span>
          <h2 className="mt-5 font-display text-[2.1rem] leading-[1.05] font-extrabold tracking-[-0.02em] sm:text-5xl">Sur ton écran d'accueil</h2>
          <p className="mx-auto mt-4 max-w-xl text-lg text-white/70">
            Pas besoin du store : l'application s'installe depuis ton navigateur, s'ouvre en plein écran et se met à jour toute seule. Elle pèse moins de 1 Mo.
          </p>
          <div className="mt-8 flex justify-center"><InstallAppButton className="w-full sm:w-auto" /></div>
          <ul className="mx-auto mt-10 grid max-w-4xl gap-4 sm:grid-cols-3">
            {INSTALL_PLATFORMS.map((p) => (
              <li key={p.title} className="rounded-2xl bg-white/[0.05] p-5 ring-1 ring-white/10">
                <Icon name={p.icon} className="mx-auto h-6 w-6 text-brand-400" />
                <p className="mt-3 font-bold">{p.title}</p>
                <p className="mt-1 text-sm text-white/65">{p.text}</p>
              </li>
            ))}
          </ul>
          <p className="mt-6 text-sm text-white/50">Sur iPhone, il faut installer l'application pour recevoir les alertes par notification.</p>
        </div>
      </section>

      {/* Tarifs */}
      <section id="tarifs" className="scroll-mt-20 bg-stone-50 py-28">
        <div className="mx-auto max-w-6xl px-5">
          <SectionTitle kicker="Tarifs" title={`14 jours gratuits, puis dès ${fcfa(lowest)} par mois`}>
            L'essai ne demande aucun paiement. Ensuite, tu paies chaque mois par Wave, Orange Money ou MTN MoMo, et ton offre est activée en moins de 30 minutes.
          </SectionTitle>
          <div className="reveal mt-6 flex items-center justify-center gap-3">
            {LOGO_METHODS.map((m) => <PaymentLogo key={m} method={m} className="h-11 w-11" />)}
          </div>
          <div className="mt-14 flex flex-wrap justify-center gap-5">
            {paid.map((p) => {
              const featured = p.code === "famille_pro";
              return (
                <div
                  key={p.code}
                  className={`reveal relative flex flex-col rounded-3xl p-7 text-center ${card} ${featured ? "bg-night-950 text-white shadow-[0_30px_60px_-25px_rgba(28,25,23,0.6)] lg:-translate-y-3" : "bg-white ring-1 ring-stone-200"}`}
                >
                  {featured && <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-brand-500 px-3 py-1 text-xs font-bold text-white">Le plus choisi</span>}
                  <h3 className="font-display text-xl font-bold">{p.name}</h3>
                  <p className="mt-4">
                    <span className="font-display text-5xl font-extrabold tracking-tight">{fcfa(p.price_fcfa).replace(" FCFA", "")}</span>
                    <span className={`mt-1 block text-sm ${featured ? "text-white/60" : "text-stone-500"}`}>FCFA / mois</span>
                  </p>
                  <ul className={`mt-6 flex-1 space-y-3 text-left text-sm ${featured ? "text-white/80" : "text-stone-700"}`}>
                    <li className="flex gap-2"><Icon name="check" className={`h-5 w-5 shrink-0 ${featured ? "text-brand-400" : "text-brand-600"}`} /> {p.max_meters} compteur{p.max_meters > 1 ? "s" : ""}</li>
                    <li className="flex gap-2"><Icon name="check" className={`h-5 w-5 shrink-0 ${featured ? "text-brand-400" : "text-brand-600"}`} /> Prévision et jours restants</li>
                    <li className="flex gap-2"><Icon name="check" className={`h-5 w-5 shrink-0 ${featured ? "text-brand-400" : "text-brand-600"}`} /> Alertes : {p.channels.map((c) => CHANNEL_LABELS[c].toLowerCase()).join(", ")}</li>
                    <li className="flex gap-2"><Icon name="check" className={`h-5 w-5 shrink-0 ${featured ? "text-brand-400" : "text-brand-600"}`} /> Historique {p.history_days ? `de ${p.history_days} jours` : "illimité"}</li>
                  </ul>
                  <Link
                    to={R.connexion}
                    className={`mt-8 rounded-xl py-3.5 text-center font-bold transition ${featured ? "bg-brand-500 text-white hover:bg-brand-400" : "bg-night-950 text-white hover:bg-night-800"}`}
                  >
                    Choisir {p.name}
                  </Link>
                </div>
              );
            })}
            {plans === null && [0, 1, 2, 3].map((i) => <div key={i} className={`h-96 animate-pulse rounded-3xl bg-stone-200/60 ${card}`} />)}
          </div>
        </div>
      </section>

      {/* Questions */}
      <section id="questions" className="mx-auto max-w-3xl scroll-mt-20 px-5 py-28">
        <SectionTitle kicker="Questions" title="Tu te demandes peut-être…" />
        <div className="mt-12 space-y-3">
          {FAQ.map((f) => (
            <details key={f.q} className="reveal group rounded-2xl bg-white p-5 ring-1 ring-stone-200 transition open:shadow-[0_16px_40px_-24px_rgba(28,25,23,0.35)]">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold text-night-950">
                {f.q}
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-stone-100 text-night-950 transition group-open:rotate-45 group-open:bg-brand-500 group-open:text-white">
                  <Icon name="plus" className="h-4 w-4" />
                </span>
              </summary>
              <p className="mt-3 text-stone-600">{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      {/* Appel final */}
      <section className="mx-auto max-w-6xl px-5 pb-24">
        <div className="reveal relative overflow-hidden rounded-[2.5rem] bg-hero px-6 py-16 text-center text-white sm:px-12">
          <svg viewBox="0 0 24 24" className="pointer-events-none absolute -top-10 -right-10 h-64 w-64 text-white/10 sm:h-80 sm:w-80" fill="currentColor" aria-hidden>
            <path d="M13 2 3 14h9l-1 8 10-12h-9z" />
          </svg>
          <h2 className="relative font-display text-[2.1rem] leading-[1.05] font-extrabold tracking-[-0.02em] sm:text-5xl">Ton premier relevé prend une minute</h2>
          <p className="relative mx-auto mt-4 max-w-xl text-lg text-white/85">
            Crée ton compte avec ton numéro de téléphone ou ton email, ajoute ton compteur et envoie la première photo. Les 14 premiers jours sont gratuits.
          </p>
          <Link to={R.connexion} className="group relative mt-8 inline-flex items-center gap-2 rounded-xl bg-night-950 px-8 py-4 text-lg font-bold text-white transition hover:bg-night-800">
            Commencer gratuitement <Icon name="arrowRight" className="h-5 w-5 transition group-hover:translate-x-0.5" />
          </Link>
        </div>
      </section>

      <footer className="bg-night-950 text-white">
        <div className="mx-auto flex max-w-5xl flex-col items-center gap-4 px-5 py-12 text-center text-sm text-white/60">
          <div className="flex items-center gap-2.5">
            <Logo className="h-8 w-8" />
            <span className="font-display text-lg font-extrabold text-white">Prévi<span className="text-brand-400">Énergie</span></span>
          </div>
          <p className="font-medium text-white/75">Service indépendant, non affilié à la CIE.</p>
          <div className="flex gap-6">
            <Link to={R.confidentialite} className="hover:text-white">Confidentialité</Link>
            <a href="#questions" onClick={(e) => { e.preventDefault(); goToSection("#questions"); }} className="hover:text-white">Questions fréquentes</a>
            <a href="mailto:contact@previenergie.ci" className="hover:text-white">Contact</a>
          </div>
          <p>© {new Date().getFullYear()} PréviÉnergie · Data Intelligence Group</p>
        </div>
      </footer>
    </div>
  );
}
