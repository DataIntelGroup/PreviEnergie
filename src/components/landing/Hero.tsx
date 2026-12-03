// En-tête et héros de la page publique : une seule colonne, centrée.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Icon } from "@/components/icons";
import { Logo } from "@/components/Layout";
import { InstallAppButton } from "@/components/InstallAppButton";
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
            ? `rounded-xl px-3 py-3 font-semibold transition active:scale-[0.98] ${on ? "bg-brand-50 text-brand-700" : "text-stone-700"}`
            : `relative py-2 text-[15px] font-medium transition ${on ? "text-brand-700" : "text-stone-600 hover:text-stone-900"}`
        }
      >
        {n.label}
        {!mobile && (
          <span
            aria-hidden
            className={`absolute -bottom-0.5 left-0 h-0.5 rounded-full bg-brand-600 transition-all duration-300 ${on ? "w-full opacity-100" : "w-0 opacity-0"}`}
          />
        )}
      </a>
    );
  };

  return (
    <header className={`sticky top-0 z-40 transition-colors ${scrolled ? "border-b border-stone-200/80 bg-[#fffaf5]/90 backdrop-blur" : "bg-transparent"}`}>
      <div className="mx-auto flex max-w-6xl items-center justify-between px-5 py-3.5">
        <Link to={R.accueilPublic} className="flex items-center gap-2.5 font-extrabold" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })}>
          <Logo className="h-10 w-10" />
          <span className="text-xl tracking-tight sm:text-2xl">Prévi<span className="text-brand-600">Énergie</span></span>
        </Link>
        <nav className="hidden items-center gap-8 md:flex" aria-label="Sections">{nav.map((n) => link(n))}</nav>
        <div className="hidden items-center gap-2 md:flex">
          <Link to={R.connexion} className="rounded-full px-4 py-2 text-[15px] font-semibold text-stone-800 transition hover:bg-white">Se connecter</Link>
          <Link to={R.connexion} className="rounded-full bg-stone-900 px-5 py-2.5 text-[15px] font-semibold text-white transition hover:bg-stone-800">
            Créer un compte
          </Link>
        </div>
        <button className="rounded-xl p-2 transition active:scale-90 md:hidden" onClick={() => setMenu((m) => !m)} aria-label="Menu" aria-expanded={menu}>
          <Icon name={menu ? "x" : "menu"} className="h-6 w-6" />
        </button>
      </div>
      {menu && (
        <div className="animate-fade-up border-t border-stone-200 bg-white px-5 py-4 md:hidden">
          <nav className="flex flex-col gap-1" aria-label="Sections">{nav.map((n) => link(n, true))}</nav>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <Link to={R.connexion} className="rounded-xl py-3 text-center font-semibold ring-1 ring-stone-200 active:scale-[0.98]">Se connecter</Link>
            <Link to={R.connexion} className="rounded-xl bg-stone-900 py-3 text-center font-semibold text-white active:scale-[0.98]">Créer un compte</Link>
          </div>
        </div>
      )}
    </header>
  );
}

export function Hero({ onHowItWorks }: { onHowItWorks: () => void }) {
  return (
    <section className="mx-auto max-w-3xl px-5 pt-14 pb-16 text-center sm:pt-20 sm:pb-20">
      <p className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-1.5 text-sm font-medium text-stone-700 ring-1 ring-stone-200">
        <span className="h-2 w-2 rounded-full bg-emerald-500" aria-hidden /> Pour les abonnés CIE, prépayé et postpayé
      </p>
      <h1 className="mt-7 text-[2.6rem] leading-[1.05] font-extrabold tracking-tight text-stone-900 sm:text-6xl">
        Plus jamais de
        <br />
        <span className="text-brand-600">coupure surprise.</span>
      </h1>
      <p className="mx-auto mt-6 max-w-2xl text-lg leading-relaxed text-stone-600 sm:text-xl">
        Tu prends ton compteur en photo, PréviÉnergie compte les jours de courant qu'il te reste.
        Tu reçois un message à 18 h, à l'heure où tu peux encore aller recharger.
      </p>
      <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
        <Link
          to={R.connexion}
          className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-brand-600 px-7 py-3.5 text-lg font-bold text-white transition hover:bg-brand-700 active:scale-[0.98] sm:w-auto"
        >
          Commencer gratuitement <Icon name="arrowRight" className="h-5 w-5" />
        </Link>
        <button
          onClick={onHowItWorks}
          className="inline-flex w-full items-center justify-center rounded-xl bg-white px-7 py-3.5 text-lg font-bold text-stone-800 ring-1 ring-stone-300 transition hover:ring-stone-400 active:scale-[0.98] sm:w-auto"
        >
          Voir comment ça marche
        </button>
      </div>
      <ul className="mt-7 flex flex-wrap justify-center gap-x-6 gap-y-2 text-[15px] text-stone-600">
        {["14 jours gratuits", "Sans engagement"].map((t) => (
          <li key={t} className="flex items-center gap-2">
            <Icon name="check" className="h-4 w-4 text-emerald-600" strokeWidth={3} />
            {t}
          </li>
        ))}
      </ul>
      <div className="mt-6 flex justify-center"><InstallAppButton variant="link" /></div>
    </section>
  );
}
