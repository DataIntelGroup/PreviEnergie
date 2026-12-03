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
  { href: "#questions", label: "Questions" },
];

// Navigateurs qui savent installer une application web.
const INSTALL_PLATFORMS: { icon: IconName; title: string; text: string }[] = [
  { icon: "phone", title: "iPhone et iPad", text: "Dans Safari : Partager, puis « Sur l'écran d'accueil »." },
  { icon: "download", title: "Android", text: "Chrome ou Samsung Internet propose l'installation." },
  { icon: "monitor", title: "Windows et Mac", text: "Chrome ou Edge ; Safari à partir de macOS Sonoma." },
];

const STEPS: { icon: IconName; title: string; text: string }[] = [
  { icon: "camera", title: "Tu photographies ton compteur", text: "Une photo de l'écran suffit. Le chiffre est lu tout seul, tu n'as qu'à confirmer." },
  { icon: "trend", title: "On apprend ta consommation", text: "Après 3 relevés sur 2 jours, on connaît ta moyenne par jour, recharges déduites." },
  { icon: "bell", title: "Tu es prévenu à temps", text: "5 jours avant, 2 jours avant et la veille, toujours à 18 h." },
];

const FEATURES: { icon: IconName; title: string; text: string }[] = [
  { icon: "clock", title: "Jours de courant restants", text: "Une jauge et la date probable de la coupure, calculée avec une marge pour ne pas te prendre de court." },
  { icon: "bell", title: "Alertes sur ton téléphone", text: "Notification et email. WhatsApp et SMS à partir de l'offre Essentiel." },
  { icon: "camera", title: "Lecture des photos", text: "Écran du compteur, reçu ou SMS de recharge : les chiffres sont repris pour toi, tu vérifies." },
  { icon: "receipt", title: "Recharges et codes gardés", text: "Wave, Orange Money, MTN MoMo, Moov Money : tout ton historique au même endroit, codes compris." },
  { icon: "chart", title: "Ce que tu dépenses", text: "Consommation par jour, coût par jour et dépenses du mois, pour savoir combien recharger." },
  { icon: "users", title: "Partage avec tes proches", text: "Un parent à l'étranger, un colocataire : chacun suit le compteur depuis son compte et reçoit les alertes." },
  { icon: "history", title: "Bilan de la semaine", text: "Chaque semaine, ta consommation comparée à la semaine d'avant, avec tes recharges." },
  { icon: "layers", title: "Plusieurs compteurs", text: "La maison, la boutique, chez les parents : prépayés ou postpayés. Au-delà de 5, c'est l'offre Entreprise." },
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
function SectionTitle({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="reveal mx-auto max-w-2xl text-center">
      <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl">{title}</h2>
      {children && <p className="mt-3 text-lg text-stone-600">{children}</p>}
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

  return (
    <div ref={page} className="min-h-dvh bg-[#fffaf5] text-stone-900">
      <LandingHeader nav={NAV} />
      <Hero onHowItWorks={() => goToSection("#fonctionnement")} />

      {/* Chiffres */}
      <section className="mx-auto max-w-5xl px-5">
        <div className="reveal grid divide-y divide-stone-200 rounded-2xl bg-white text-center ring-1 ring-stone-200 sm:grid-cols-3 sm:divide-x sm:divide-y-0">
          {[
            ["58 %", "des clients CIE sont en compteur prépayé (CIE, 2022)."],
            ["2 h du matin", "l'heure où la coupure tombe, quand plus personne ne peut recharger."],
            ["3 alertes", "avant que le crédit s'épuise : 5 jours, 2 jours et la veille."],
          ].map(([big, text]) => (
            <div key={big} className="px-6 py-7">
              <p className="text-3xl font-extrabold text-brand-600">{big}</p>
              <p className="mx-auto mt-2 max-w-[16rem] text-sm text-stone-600">{text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Comment ça marche */}
      <section id="fonctionnement" className="mx-auto max-w-5xl scroll-mt-20 px-5 py-24">
        <SectionTitle title="Comment ça marche">Trois étapes, et les coupures ne te tombent plus dessus.</SectionTitle>
        <ol className="mt-12 grid gap-5 md:grid-cols-3">
          {STEPS.map((s, i) => (
            <li key={s.title} className="reveal rounded-2xl bg-white p-7 text-center ring-1 ring-stone-200" style={{ transitionDelay: `${i * 80}ms` }}>
              <span className="mx-auto grid h-12 w-12 place-items-center rounded-full bg-brand-50 text-brand-700">
                <Icon name={s.icon} className="h-6 w-6" />
              </span>
              <p className="mt-4 text-sm font-semibold text-brand-700">Étape {i + 1}</p>
              <h3 className="mt-1 text-lg font-bold">{s.title}</h3>
              <p className="mt-2 text-stone-600">{s.text}</p>
            </li>
          ))}
        </ol>
      </section>

      {/* Calendrier des alertes */}
      <section className="mx-auto max-w-5xl px-5">
        <div className="reveal rounded-3xl bg-brand-600 px-6 py-12 text-center text-white sm:px-12">
          <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Prévenu au bon moment</h2>
          <p className="mx-auto mt-4 max-w-xl text-white/90">
            Les alertes partent à 18 h, jamais la nuit. Une seule alerte de chaque sorte par recharge, pour ne pas te fatiguer.
          </p>
          <ol className="mx-auto mt-9 grid max-w-3xl gap-3 sm:grid-cols-3">
            {[
              ["J-5", "Environ 5 jours de courant", "Pense à prévoir ta recharge."],
              ["J-2", "Plus que 2 jours", "Recharge avant la date indiquée."],
              ["Veille", "Coupure possible cette nuit", "Rappel à 21 h si besoin."],
            ].map(([tag, title, sub]) => (
              <li key={tag} className="rounded-2xl bg-white/10 p-5 ring-1 ring-white/20">
                <span className="inline-block rounded-lg bg-white px-3 py-1 text-sm font-extrabold text-brand-700">{tag}</span>
                <p className="mt-3 font-bold">{title}</p>
                <p className="mt-1 text-sm text-white/80">{sub}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      {/* Fonctionnalités */}
      <section id="fonctionnalites" className="mx-auto max-w-6xl scroll-mt-20 px-5 py-24">
        <SectionTitle title="Ce que tu trouves dans l'application">Tout ce qu'il faut pour suivre ton courant, sans tableur ni calcul de tête.</SectionTitle>
        <div className="mt-12 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map((f, i) => (
            <div key={f.title} className="reveal rounded-2xl bg-white p-6 text-center ring-1 ring-stone-200" style={{ transitionDelay: `${(i % 4) * 70}ms` }}>
              <span className="mx-auto grid h-11 w-11 place-items-center rounded-full bg-brand-50 text-brand-700">
                <Icon name={f.icon} className="h-5 w-5" />
              </span>
              <h3 className="mt-4 font-bold">{f.title}</h3>
              <p className="mt-1.5 text-sm text-stone-600">{f.text}</p>
            </div>
          ))}
        </div>
      </section>

      {/* Installer l'application */}
      <section id="installer" className="mx-auto max-w-5xl scroll-mt-20 px-5 pb-24">
        <div className="reveal rounded-3xl bg-white px-6 py-12 text-center ring-1 ring-stone-200 sm:px-12">
          <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Sur ton écran d'accueil</h2>
          <p className="mx-auto mt-4 max-w-xl text-lg text-stone-600">
            Pas besoin du store : l'application s'installe depuis ton navigateur, s'ouvre en plein écran et se met à jour toute seule. Elle pèse moins de 1 Mo.
          </p>
          <div className="mt-8 flex justify-center"><InstallAppButton className="w-full sm:w-auto" /></div>
          <ul className="mt-10 grid gap-4 sm:grid-cols-3">
            {INSTALL_PLATFORMS.map((p) => (
              <li key={p.title} className="rounded-2xl bg-[#fffaf5] p-5 ring-1 ring-stone-200">
                <Icon name={p.icon} className="mx-auto h-6 w-6 text-brand-700" />
                <p className="mt-3 font-bold text-stone-900">{p.title}</p>
                <p className="mt-1 text-sm text-stone-600">{p.text}</p>
              </li>
            ))}
          </ul>
          <p className="mt-6 text-sm text-stone-500">Sur iPhone, il faut installer l'application pour recevoir les alertes par notification.</p>
        </div>
      </section>

      {/* Tarifs */}
      <section id="tarifs" className="scroll-mt-20 border-y border-stone-200 bg-white py-24">
        <div className="mx-auto max-w-6xl px-5">
          <SectionTitle title="14 jours gratuits, puis dès 1 000 FCFA par mois">
            L'essai ne demande aucun paiement. Ensuite, tu paies chaque mois par Wave, Orange Money ou MTN MoMo, et ton offre est activée en moins de 30 minutes.
          </SectionTitle>
          <div className="reveal mt-6 flex items-center justify-center gap-3">
            {LOGO_METHODS.map((m) => <PaymentLogo key={m} method={m} className="h-11 w-11" />)}
          </div>
          <div className="mt-12 flex flex-wrap justify-center gap-5">
            {(plans ?? []).filter((p) => p.price_fcfa > 0).map((p, i) => {
              const featured = i === 1;
              return (
                <div
                  key={p.code}
                  className={`reveal relative flex w-full flex-col rounded-2xl p-7 text-center sm:w-[calc(50%-0.625rem)] lg:w-[calc(33.333%-0.84rem)] ${featured ? "bg-stone-900 text-white" : "bg-stone-50 ring-1 ring-stone-200"}`}
                >
                  {featured && <span className="absolute -top-3 left-1/2 -translate-x-1/2 rounded-full bg-brand-500 px-3 py-1 text-xs font-bold text-white">Le plus choisi</span>}
                  <h3 className="text-lg font-bold">{p.name}</h3>
                  <p className="mt-4">
                    <span className="text-4xl font-extrabold">{fcfa(p.price_fcfa).replace(" FCFA", "")}</span>
                    <span className={featured ? "text-stone-300" : "text-stone-500"}> FCFA / mois</span>
                  </p>
                  <ul className={`mt-6 flex-1 space-y-3 text-left text-sm ${featured ? "text-stone-200" : "text-stone-700"}`}>
                    <li className="flex gap-2"><Icon name="check" className="h-5 w-5 shrink-0 text-brand-500" /> {p.max_meters} compteur{p.max_meters > 1 ? "s" : ""}</li>
                    <li className="flex gap-2"><Icon name="check" className="h-5 w-5 shrink-0 text-brand-500" /> Prévision et jours restants</li>
                    <li className="flex gap-2"><Icon name="check" className="h-5 w-5 shrink-0 text-brand-500" /> Alertes : {p.channels.map((c) => CHANNEL_LABELS[c].toLowerCase()).join(", ")}</li>
                    <li className="flex gap-2"><Icon name="check" className="h-5 w-5 shrink-0 text-brand-500" /> Historique {p.history_days ? `de ${p.history_days} jours` : "illimité"}</li>
                  </ul>
                  <Link
                    to={R.connexion}
                    className={`mt-8 rounded-xl py-3.5 text-center font-bold transition ${featured ? "bg-brand-500 text-white hover:bg-brand-400" : "bg-white text-stone-900 ring-1 ring-stone-300 hover:ring-stone-400"}`}
                  >
                    Choisir {p.name}
                  </Link>
                </div>
              );
            })}
            {plans === null && [0, 1, 2].map((i) => <div key={i} className="h-96 w-full animate-pulse rounded-2xl bg-stone-100 sm:w-[calc(50%-0.625rem)] lg:w-[calc(33.333%-0.84rem)]" />)}
          </div>
        </div>
      </section>

      {/* Questions */}
      <section id="questions" className="mx-auto max-w-3xl scroll-mt-20 px-5 py-24">
        <SectionTitle title="Questions fréquentes" />
        <div className="mt-10 space-y-3">
          {FAQ.map((f) => (
            <details key={f.q} className="reveal group rounded-2xl bg-white p-5 ring-1 ring-stone-200 open:ring-stone-300">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-semibold">
                {f.q}
                <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-stone-100 text-stone-700 transition group-open:rotate-45">
                  <Icon name="plus" className="h-4 w-4" />
                </span>
              </summary>
              <p className="mt-3 text-stone-600">{f.a}</p>
            </details>
          ))}
        </div>
      </section>

      {/* Appel final */}
      <section className="mx-auto max-w-5xl px-5 pb-20">
        <div className="reveal rounded-3xl bg-stone-900 px-6 py-14 text-center text-white sm:px-12">
          <h2 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Ton premier relevé prend une minute</h2>
          <p className="mx-auto mt-3 max-w-xl text-stone-300">
            Crée ton compte avec ton numéro de téléphone ou ton email, ajoute ton compteur et envoie la première photo. Les 14 premiers jours sont gratuits.
          </p>
          <Link to={R.connexion} className="mt-8 inline-flex items-center gap-2 rounded-xl bg-brand-500 px-8 py-4 font-bold text-white transition hover:bg-brand-400">
            Commencer gratuitement <Icon name="arrowRight" className="h-5 w-5" />
          </Link>
        </div>
      </section>

      <footer className="border-t border-stone-200 bg-white">
        <div className="mx-auto flex max-w-5xl flex-col items-center gap-3 px-5 py-10 text-center text-sm text-stone-500">
          <div className="flex items-center gap-2">
            <Logo className="h-7 w-7" />
            <span>© {new Date().getFullYear()} PréviÉnergie · Data Intelligence Group</span>
          </div>
          <p className="font-medium text-stone-600">Service indépendant, non affilié à la CIE.</p>
          <div className="flex gap-5">
            <Link to={R.confidentialite} className="hover:text-brand-700">Confidentialité</Link>
            <a href="mailto:contact@previenergie.ci" className="hover:text-brand-700">Contact</a>
          </div>
        </div>
      </footer>
    </div>
  );
}
