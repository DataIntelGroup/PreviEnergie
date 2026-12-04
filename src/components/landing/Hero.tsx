// En-tête et héros de la page publique : fond nuit, texte centré, puis la
// démo animée du téléphone avec ses quatre étapes.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "@/components/icons";
import { Logo } from "@/components/Layout";
import { InstallAppButton } from "@/components/InstallAppButton";
import { LOGO_METHODS, PaymentLogo } from "@/components/PaymentLogo";
import { CityNight } from "@/components/landing/CityNight";
import { DemoMotion, playDemoWithSound } from "@/components/landing/DemoMotion";
import { R } from "@/lib/routes";

export interface NavItem {
  href: string;
  label: string;
}

/** Section visible à l'écran, pour souligner le bon lien du menu. */
function useActiveSection(ids: string[]): string | null {
  const [active, setActive] = useState<string | null>(null);
  useEffect(() => {
    if (!("IntersectionObserver" in window)) return;
    const visible = new Map<string, number>();
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) visible.set(e.target.id, e.isIntersecting ? e.intersectionRatio : 0);
        const best = [...visible.entries()].sort((a, b) => b[1] - a[1])[0];
        setActive(best && best[1] > 0 ? best[0] : null);
      },
      { rootMargin: "-30% 0px -50% 0px", threshold: [0, 0.1, 0.3, 0.6] },
    );
    for (const id of ids) {
      const el = document.getElementById(id);
      if (el) io.observe(el);
    }
    return () => io.disconnect();
  }, [ids.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps
  return active;
}

/** Défilement vers une section, puis un bref halo pour montrer où l'on arrive. */
export function goToSection(href: string) {
  const el = document.getElementById(href.replace("#", ""));
  if (!el) return;
  el.scrollIntoView({ behavior: "smooth", block: "start" });
  history.replaceState(null, "", href);
  el.classList.remove("section-flash");
  void el.offsetWidth; // relance l'animation
  el.classList.add("section-flash");
}

export function LandingHeader({ nav }: { nav: NavItem[] }) {
  const [menu, setMenu] = useState(false);
  const active = useActiveSection(nav.map((n) => n.href.slice(1)));
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const link = (n: NavItem, mobile = false) => {
    const on = active === n.href.slice(1);
    return (
      <a
        key={n.href}
        href={n.href}
        aria-current={on ? "true" : undefined}
        onClick={(e) => {
          e.preventDefault();
          setMenu(false);
          goToSection(n.href);
        }}
        className={
          mobile
            ? `rounded-xl px-3 py-3 font-semibold transition active:scale-[0.98] ${on ? "bg-white/10 text-brand-400" : "text-white/85"}`
            : `relative py-2 text-[15px] font-medium transition ${on ? "text-white" : "text-white/65 hover:text-white"}`
        }
      >
        {n.label}
        {!mobile && (
          <span
            aria-hidden
            className={`absolute -bottom-0.5 left-0 h-0.5 rounded-full bg-brand-400 transition-all duration-300 ${on ? "w-full opacity-100" : "w-0 opacity-0"}`}
          />
        )}
      </a>
    );
  };

  return (
    <header className={`sticky top-0 z-40 text-white transition-colors ${scrolled || menu ? "border-b border-white/10 bg-night-950/90 backdrop-blur-md" : "bg-night-950"}`}>
      <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-3.5">
        <Link to={R.accueilPublic} className="flex items-center gap-2.5" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}>
          <Logo className="h-10 w-10" />
          <span className="font-display text-xl font-extrabold tracking-tight sm:text-2xl">Prévi<span className="text-brand-400">Énergie</span></span>
        </Link>
        <nav className="hidden items-center gap-8 md:flex" aria-label="Sections">{nav.map((n) => link(n))}</nav>
        <div className="hidden items-center gap-2 md:flex">
          <Link to={R.connexion} className="inline-flex items-center gap-2 rounded-full px-4 py-2 text-[15px] font-semibold text-white/85 transition hover:text-white">
            <Icon name="login" className="h-4 w-4" /> Se connecter
          </Link>
          <Link to={R.connexion} className="inline-flex items-center gap-2 rounded-full bg-brand-500 px-5 py-2.5 text-[15px] font-bold text-white transition hover:bg-brand-400">
            <Icon name="userPlus" className="h-4 w-4" /> Créer un compte
          </Link>
        </div>
        <button className="rounded-xl p-2 transition active:scale-90 md:hidden" onClick={() => setMenu((m) => !m)} aria-label="Menu" aria-expanded={menu}>
          <Icon name={menu ? "x" : "menu"} className="h-6 w-6" />
        </button>
      </div>
      {menu && (
        <div className="animate-fade-up border-t border-white/10 px-5 py-4 md:hidden">
          <nav className="flex flex-col gap-1" aria-label="Sections">{nav.map((n) => link(n, true))}</nav>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Link to={R.connexion} className="flex items-center justify-center gap-2 rounded-xl py-3 font-semibold ring-1 ring-white/20 active:scale-[0.98]"><Icon name="login" className="h-4 w-4" /> Se connecter</Link>
            <Link to={R.connexion} className="flex items-center justify-center gap-2 rounded-xl bg-brand-500 py-3 font-bold text-white active:scale-[0.98]"><Icon name="userPlus" className="h-4 w-4" /> Créer un compte</Link>
          </div>
        </div>
      )}
    </header>
  );
}

export function Hero({ onHowItWorks }: { onHowItWorks: () => void }) {
  return (
    <section className="relative overflow-hidden bg-night-950 text-white">
      {/* Ville de nuit : la lumière reste allumée. Un voile sombre en haut
          garde le titre lisible. */}
      <CityNight className="pointer-events-none absolute inset-x-0 top-[33rem] h-[30rem] w-full sm:top-[16rem] sm:h-[36rem]" />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[52rem] bg-[radial-gradient(ellipse_34rem_22rem_at_50%_52%,rgba(15,13,12,0.82),rgba(15,13,12,0.45)_55%,transparent_80%)]" aria-hidden />
      <div className="pointer-events-none absolute inset-x-0 top-0 h-[24rem] bg-gradient-to-b from-night-950 via-night-950/80 to-transparent sm:h-[20rem]" aria-hidden />

      <div className="relative mx-auto max-w-3xl px-5 pt-14 pb-14 text-center sm:pt-20">
        <p className="animate-fade-up inline-flex items-center gap-2 rounded-full bg-white/[0.06] px-4 py-1.5 text-sm font-medium text-white/85 ring-1 ring-white/15">
          <Icon name="bolt" className="h-4 w-4 text-brand-400" strokeWidth={2.4} /> Pour les abonnés CIE, prépayé et postpayé
        </p>
        <h1 className="animate-fade-up mt-7 font-display text-[2.9rem] leading-[0.98] font-extrabold tracking-[-0.03em] sm:text-7xl">
          Plus jamais de
          <br />
          <span className="text-brand-400">coupure surprise.</span>
        </h1>
        <p className="animate-fade-up mx-auto mt-6 max-w-2xl text-lg leading-relaxed text-white/70 sm:text-xl" style={{ animationDelay: "80ms" }}>
          Tu prends ton compteur en photo, PréviÉnergie compte les jours de courant qu'il te reste.
          Tu reçois un message à 18 h, à l'heure où tu peux encore aller recharger.
        </p>
        <div className="animate-fade-up mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row" style={{ animationDelay: "140ms" }}>
          <Link
            to={R.connexion}
            className="group inline-flex w-full items-center justify-center gap-2 rounded-xl bg-brand-500 px-7 py-4 text-lg font-bold text-white shadow-[0_10px_30px_-8px_rgba(249,115,22,0.5)] transition hover:bg-brand-400 active:scale-[0.98] sm:w-auto"
          >
            Commencer gratuitement <Icon name="arrowRight" className="h-5 w-5 transition group-hover:translate-x-0.5" />
          </Link>
          <button
            onClick={() => {
              playDemoWithSound();
              onHowItWorks();
            }}
            className="inline-flex w-full items-center justify-center gap-2.5 rounded-xl bg-white/[0.06] px-7 py-4 text-lg font-bold text-white ring-1 ring-white/20 transition hover:bg-white/10 active:scale-[0.98] sm:w-auto"
          >
            <span className="grid h-6 w-6 place-items-center rounded-full bg-white text-night-950">
              <svg viewBox="0 0 24 24" className="ml-0.5 h-3 w-3" fill="currentColor" aria-hidden><path d="M7 4.5v15l12-7.5z" /></svg>
            </span>
            Voir en 15 secondes
          </button>
        </div>
        <ul className="animate-fade-up mt-8 flex flex-wrap items-center justify-center gap-x-6 gap-y-3 text-[15px] text-white/70" style={{ animationDelay: "200ms" }}>
          {["14 jours gratuits", "Sans engagement"].map((t) => (
            <li key={t} className="flex items-center gap-2">
              <Icon name="check" className="h-4 w-4 text-brand-400" strokeWidth={3} />
              {t}
            </li>
          ))}
          <li className="flex items-center gap-2">
            <span className="flex -space-x-1.5">
              {LOGO_METHODS.map((m) => <PaymentLogo key={m} method={m} className="h-6 w-6 rounded-full ring-2 ring-night-950" decorative />)}
            </span>
            Wave, Orange Money, MTN
          </li>
        </ul>
        <div className="mt-5 flex justify-center"><InstallAppButton variant="dark" /></div>
      </div>

      <div id="fonctionnement" className="relative scroll-mt-16 px-5 pt-6 pb-20 sm:pb-24">
        <DemoMotion />
      </div>
    </section>
  );
}
