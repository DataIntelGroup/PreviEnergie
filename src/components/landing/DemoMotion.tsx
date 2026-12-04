// Démo animée de la page d'accueil : 15 secondes dans un téléphone, en boucle.
// Photo du compteur → confirmation → jours restants → alerte de 18 h.
// Tout est dessiné en HTML et CSS : pas de vidéo à télécharger, net sur tous
// les écrans. Les étapes à côté du téléphone suivent la scène en cours et
// permettent d'y sauter. Avec « réduire les animations », rien ne défile seul.
// Le son (demoSound.ts) est coupé au départ : on l'active d'un clic, ou en
// touchant « Voir en 15 secondes » en haut de la page.
import { useCallback, useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { Icon, type IconName } from "@/components/icons";
import { sfx, startPad, stopPad, unlock } from "@/components/landing/demoSound";

const STEPS: { icon: IconName; title: string; text: string; ms: number }[] = [
  { icon: "scan", title: "Scanne ton compteur", text: "Une photo de l'écran : le chiffre est lu tout seul.", ms: 4000 },
  { icon: "check", title: "Confirme en un geste", text: "Tu vérifies la valeur, le relevé est enregistré.", ms: 3200 },
  { icon: "gauge", title: "Vois tes jours restants", text: "Et la date probable de la coupure, avec une marge.", ms: 3800 },
  { icon: "bell", title: "Sois prévenu à 18 h", text: "Tu recharges à temps, la lumière reste allumée.", ms: 4000 },
];

// Sons de chaque scène, calés sur les animations (en millisecondes).
const CUES: [number, keyof typeof sfx][][] = [
  [[0, "whoosh"], [1650, "shutter"], [2200, "pop"]],
  [[0, "whoosh"], [250, "pop"], [1500, "tap"], [1900, "success"]],
  [[0, "whoosh"], [200, "rise"], [600, "pop"], [1300, "pop"]],
  [[0, "whoosh"], [350, "ding"], [2100, "ding"]],
];

const PLAY_EVENT = "previenergie:demo";

/** Relance la démo depuis le début, avec le son. À appeler pendant un clic. */
export function playDemoWithSound() {
  unlock();
  window.dispatchEvent(new Event(PLAY_EVENT));
}

/** Délai d'apparition d'un élément dans sa scène. */
const at = (ms: number) => ({ "--d": `${ms}ms` }) as CSSProperties;

function useReducedMotion() {
  const [reduced, setReduced] = useState(() => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const on = () => setReduced(mq.matches);
    mq.addEventListener("change", on);
    return () => mq.removeEventListener("change", on);
  }, []);
  return reduced;
}

export function DemoMotion() {
  const reduced = useReducedMotion();
  const [scene, setScene] = useState(0);
  const [round, setRound] = useState(0);
  const [playing, setPlaying] = useState(!reduced);
  const [visible, setVisible] = useState(true);
  const [sound, setSound] = useState(false);
  const elapsed = useRef(0);
  const fills = useRef<(HTMLSpanElement | null)[]>([]);
  const root = useRef<HTMLDivElement>(null);
  const running = playing && visible;

  useEffect(() => {
    if (reduced) setPlaying(false);
  }, [reduced]);

  // Hors de l'écran, la démo s'arrête : elle reprend quand on revient.
  useEffect(() => {
    const el = root.current;
    if (!el || !("IntersectionObserver" in window)) return;
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.2 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const paint = useCallback((s: number, p: number) => {
    fills.current.forEach((el, i) => {
      if (el) el.style.transform = `scaleX(${i < s ? 1 : i === s ? Math.min(1, p) : 0})`;
    });
  }, []);

  useEffect(() => {
    paint(scene, elapsed.current / STEPS[scene].ms);
    if (!running) return;
    let raf = 0;
    let last = performance.now();
    const tick = (now: number) => {
      elapsed.current += Math.min(100, now - last);
      last = now;
      if (elapsed.current >= STEPS[scene].ms) {
        elapsed.current = 0;
        const next = (scene + 1) % STEPS.length;
        if (next === 0) setRound((r) => r + 1);
        setScene(next);
        return;
      }
      paint(scene, elapsed.current / STEPS[scene].ms);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [scene, running, paint]);

  const go = (i: number) => {
    elapsed.current = 0;
    setRound((r) => r + 1);
    setScene(i);
  };

  // Bouton « Voir en 15 secondes » : on repart du début, son allumé.
  useEffect(() => {
    const onPlay = () => {
      setSound(true);
      setPlaying(true);
      elapsed.current = 0;
      setRound((r) => r + 1);
      setScene(0);
    };
    window.addEventListener(PLAY_EVENT, onPlay);
    return () => window.removeEventListener(PLAY_EVENT, onPlay);
  }, []);

  // Les sons de la scène en cours (seulement ceux qui restent à venir).
  useEffect(() => {
    if (!sound || !running) return;
    const timers = CUES[scene]
      .filter(([ms]) => ms >= elapsed.current)
      .map(([ms, name]) => window.setTimeout(() => sfx[name](), ms - elapsed.current));
    return () => timers.forEach((t) => clearTimeout(t));
  }, [scene, round, sound, running]);

  // La nappe musicale, tant que la démo joue avec le son.
  useEffect(() => {
    if (!sound || !running) return;
    startPad();
    return () => stopPad();
  }, [sound, running]);

  const toggleSound = () => {
    if (sound) return setSound(false);
    if (!unlock()) return;
    setSound(true);
    setPlaying(true);
  };

  const step = (i: number, align: "left" | "right") => {
    const s = STEPS[i];
    const on = i === scene;
    return (
      <li key={s.title}>
        <button
          type="button"
          onClick={() => go(i)}
          aria-current={on ? "step" : undefined}
          className={`group flex w-full items-start gap-4 rounded-2xl p-4 text-left transition ${align === "right" ? "lg:flex-row-reverse lg:text-right" : ""} ${on ? "bg-white/[0.07] ring-1 ring-white/15" : "opacity-60 hover:opacity-100"}`}
        >
          <span className={`grid h-11 w-11 shrink-0 place-items-center rounded-xl transition ${on ? "bg-brand-500 text-white" : "bg-white/10 text-white"}`}>
            <Icon name={s.icon} className="h-5 w-5" strokeWidth={2.2} />
          </span>
          <span>
            <span className="block text-xs font-semibold tracking-wide text-brand-300">Étape {i + 1}</span>
            <span className="mt-0.5 block font-display text-lg font-bold text-white">{s.title}</span>
            <span className="mt-1 block text-sm text-white/65">{s.text}</span>
          </span>
        </button>
      </li>
    );
  };

  return (
    <div ref={root} className="demo mx-auto grid max-w-6xl items-center gap-8 lg:grid-cols-[1fr_auto_1fr] lg:gap-12">
      <ol className="hidden space-y-3 lg:block">{[0, 1].map((i) => step(i, "right"))}</ol>

      <figure className="mx-auto" aria-label="Démonstration de PréviÉnergie en quatre étapes">
        <Phone time={["17:52", "17:53", "17:53", ""][scene]} dark={scene === 0 || scene === 3}>
          <div key={`${round}-${scene}`} className="absolute inset-0" aria-hidden>
            {scene === 0 && <SceneScan />}
            {scene === 1 && <SceneConfirm />}
            {scene === 2 && <SceneDashboard />}
            {scene === 3 && <SceneAlert />}
          </div>
        </Phone>
        <figcaption className="mt-6 flex items-center justify-center gap-3">
          <div className="flex gap-1.5">
            {STEPS.map((s, i) => (
              <button key={s.title} type="button" onClick={() => go(i)} className="py-2" aria-label={`Étape ${i + 1} : ${s.title}`}>
                <span className="block h-1 w-10 overflow-hidden rounded-full bg-white/15 sm:w-12">
                  <span ref={(el) => { fills.current[i] = el; }} className="block h-full origin-left scale-x-0 rounded-full bg-brand-400" />
                </span>
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => setPlaying((p) => !p)}
            className="grid h-8 w-8 place-items-center rounded-full bg-white/10 text-white transition hover:bg-white/20"
            aria-label={playing ? "Mettre la démo en pause" : "Lire la démo"}
          >
            {playing ? (
              <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="currentColor" aria-hidden><rect x="6" y="5" width="4" height="14" rx="1" /><rect x="14" y="5" width="4" height="14" rx="1" /></svg>
            ) : (
              <svg viewBox="0 0 24 24" className="h-3.5 w-3.5" fill="currentColor" aria-hidden><path d="M8 5v14l11-7z" /></svg>
            )}
          </button>
          <button
            type="button"
            onClick={toggleSound}
            aria-pressed={sound}
            className={`inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition ${sound ? "bg-brand-500 text-white hover:bg-brand-400" : "bg-white/10 text-white hover:bg-white/20"}`}
          >
            <Icon name={sound ? "volume" : "volumeOff"} className="h-4 w-4" />
            {sound ? "Son activé" : "Activer le son"}
          </button>
        </figcaption>
        {/* Sur mobile : la légende de l'étape en cours, sous le téléphone. */}
        <div className="mt-4 text-center lg:hidden" aria-live="polite">
          <p className="text-xs font-semibold tracking-wide text-brand-300">Étape {scene + 1} sur 4</p>
          <p className="mt-1 font-display text-xl font-bold text-white">{STEPS[scene].title}</p>
          <p className="mx-auto mt-1 max-w-xs text-sm text-white/65">{STEPS[scene].text}</p>
        </div>
      </figure>

      <ol className="hidden space-y-3 lg:block">{[2, 3].map((i) => step(i, "left"))}</ol>
    </div>
  );
}

/** Cadre du téléphone, avec sa barre d'état. */
function Phone({ time, dark, children }: { time: string; dark: boolean; children: ReactNode }) {
  return (
    <div className="relative w-[16.5rem] rounded-[2.75rem] bg-[#0a0f0d] p-[0.6rem] shadow-[0_50px_100px_-30px_rgba(0,0,0,0.8),0_0_0_1px_rgba(255,255,255,0.08)] sm:w-[18rem]">
      <div className="relative aspect-[9/19] overflow-hidden rounded-[2.2rem] bg-white">
        {children}
        <div className={`pointer-events-none absolute inset-x-0 top-0 z-20 flex items-center justify-between px-6 pt-3 text-[11px] font-semibold ${dark ? "text-white" : "text-stone-900"}`}>
          <span className={time ? "" : "opacity-0"}>{time || "0"}</span>
          <span className="absolute left-1/2 top-2.5 h-[1.35rem] w-[5.5rem] -translate-x-1/2 rounded-full bg-[#0a0f0d]" />
          <span className="flex items-center gap-1">
            <svg viewBox="0 0 18 12" className="h-2.5 w-3.5" fill="currentColor" aria-hidden><rect x="0" y="8" width="3" height="4" rx="1" /><rect x="5" y="5" width="3" height="7" rx="1" /><rect x="10" y="2" width="3" height="10" rx="1" /><rect x="15" y="0" width="3" height="12" rx="1" opacity="0.4" /></svg>
            <svg viewBox="0 0 26 12" className="h-2.5 w-5" fill="none" aria-hidden><rect x="0.5" y="0.5" width="22" height="11" rx="3" stroke="currentColor" opacity="0.5" /><rect x="2" y="2" width="15" height="8" rx="1.6" fill="currentColor" /><rect x="24" y="4" width="1.6" height="4" rx="0.8" fill="currentColor" opacity="0.5" /></svg>
          </span>
        </div>
      </div>
    </div>
  );
}

/** Écran d'un compteur prépayé, tel qu'on le photographie. */
function MeterScreen({ small = false }: { small?: boolean }) {
  return (
    <div className={`relative flex items-center justify-end overflow-hidden rounded-md bg-[#b4d18f] shadow-[inset_0_2px_6px_rgba(0,0,0,0.25)] ${small ? "h-8 px-2" : "h-14 px-3"}`}>
      <span className={`absolute top-1 left-2 font-semibold text-[#2b3a22]/70 ${small ? "text-[6px]" : "text-[8px]"}`}>CRÉDIT</span>
      <span className={`font-mono font-bold tracking-[0.12em] text-[#1d2a16] ${small ? "text-sm" : "text-[1.7rem]"}`}>0412.6</span>
      <span className={`ml-1 self-end font-semibold text-[#2b3a22] ${small ? "mb-1 text-[6px]" : "mb-2 text-[9px]"}`}>kWh</span>
    </div>
  );
}

function SceneScan() {
  return (
    <div className="absolute inset-0 bg-[#0f1714] text-white">
      {/* Le mur et la lumière de la pièce, flous comme à travers l'objectif */}
      <div className="absolute inset-0 bg-[radial-gradient(18rem_14rem_at_50%_35%,#2a3a33,transparent_70%)]" />
      <div className="relative z-10 flex items-center justify-between px-5 pt-11 text-xs font-semibold">
        <Icon name="x" className="h-4 w-4" />
        <span>Photographie l'écran</span>
        <span className="w-4" />
      </div>

      {/* Le compteur */}
      <div className="d-zoom absolute top-[19%] left-1/2 w-[80%] -translate-x-1/2 rounded-2xl bg-[#e8e4d8] p-3 shadow-[0_20px_40px_-10px_rgba(0,0,0,0.6)]">
        <div className="mb-2 flex items-center justify-between text-[8px] font-bold text-stone-500">
          <span>COMPTEUR PRÉPAYÉ</span>
          <span className="flex items-center gap-1"><span className="h-1.5 w-1.5 rounded-full bg-red-500" />1000 imp/kWh</span>
        </div>
        <div className="relative">
          <MeterScreen />
          {/* Ligne de lecture */}
          <span className="d-scan absolute inset-x-1 top-1 h-0.5 rounded-full bg-brand-400 shadow-[0_0_10px_2px_rgba(251,146,60,0.8)]" />
          {/* Viseur */}
          <span className="d-frame pointer-events-none absolute -inset-2.5" style={at(250)}>
            <span className="absolute top-0 left-0 h-4 w-4 rounded-tl-md border-t-[3px] border-l-[3px] border-brand-400" />
            <span className="absolute top-0 right-0 h-4 w-4 rounded-tr-md border-t-[3px] border-r-[3px] border-brand-400" />
            <span className="absolute bottom-0 left-0 h-4 w-4 rounded-bl-md border-b-[3px] border-l-[3px] border-brand-400" />
            <span className="absolute right-0 bottom-0 h-4 w-4 rounded-br-md border-r-[3px] border-b-[3px] border-brand-400" />
          </span>
        </div>
        <div className="mt-3 grid grid-cols-4 gap-1.5">
          {["1", "2", "3", "←", "4", "5", "6", "0", "7", "8", "9", "↵"].map((k) => (
            <span key={k} className="grid h-5 place-items-center rounded bg-[#d4cfc0] text-[8px] font-bold text-stone-600 shadow-[0_1px_0_rgba(0,0,0,0.15)]">{k}</span>
          ))}
        </div>
      </div>

      {/* Déclencheur, flash, puis le résultat */}
      <div className="absolute bottom-[7%] left-1/2 -translate-x-1/2">
        <span className="d-press grid h-14 w-14 place-items-center rounded-full ring-4 ring-white/80" style={at(1500)}>
          <span className="h-11 w-11 rounded-full bg-white" />
        </span>
      </div>
      <div className="d-flash pointer-events-none absolute inset-0 bg-white" style={at(1650)} />
      <div className="d-up absolute inset-x-3 top-[55%] rounded-2xl bg-white p-3.5 text-stone-900 shadow-2xl" style={at(2200)}>
        <div className="flex items-center gap-3">
          <span className="grid h-9 w-9 place-items-center rounded-full bg-brand-600 text-white"><Icon name="check" className="h-4 w-4" strokeWidth={3} /></span>
          <div>
            <p className="text-[10px] font-medium text-stone-500">Valeur lue sur la photo</p>
            <p className="font-display text-lg leading-tight font-extrabold">412,6 kWh</p>
          </div>
        </div>
      </div>
    </div>
  );
}

function SceneConfirm() {
  return (
    <div className="absolute inset-0 flex flex-col bg-stone-50 px-4 pt-11 pb-4 text-stone-900">
      <div className="flex items-center gap-2 text-sm font-bold">
        <Icon name="arrowLeft" className="h-4 w-4" /> Nouveau relevé
      </div>
      <div className="d-in mt-4 rounded-2xl bg-[#0f1714] p-3" style={at(0)}>
        <div className="mx-auto w-[70%]"><MeterScreen small /></div>
        <p className="mt-2 flex items-center justify-center gap-1 text-[9px] font-semibold text-brand-300">
          <Icon name="check" className="h-3 w-3" strokeWidth={3} /> Photo lue
        </p>
      </div>
      <p className="d-in mt-4 text-[11px] font-medium text-stone-500" style={at(150)}>Index du compteur</p>
      <p className="d-pop font-display text-4xl font-extrabold tracking-tight" style={at(250)}>
        412,6 <span className="text-lg font-bold text-stone-500">kWh</span>
      </p>
      <span className="d-in mt-2 inline-flex w-max items-center gap-1 rounded-full bg-brand-50 px-2.5 py-1 text-[10px] font-semibold text-brand-700" style={at(500)}>
        <Icon name="trend" className="h-3 w-3" /> 5,1 kWh consommés depuis hier
      </span>
      <div className="d-in mt-4 divide-y divide-stone-200 rounded-2xl bg-white text-[11px] ring-1 ring-stone-200" style={at(650)}>
        <p className="flex justify-between px-3 py-2.5"><span className="text-stone-500">Compteur</span><span className="font-semibold">Maison</span></p>
        <p className="flex justify-between px-3 py-2.5"><span className="text-stone-500">Relevé</span><span className="font-semibold">Aujourd'hui, 17:52</span></p>
      </div>
      <div className="mt-auto">
        <div className="relative overflow-hidden rounded-xl">
          <div className="d-press-soft bg-brand-600 py-3 text-center text-sm font-bold text-white" style={at(1500)}>Confirmer le relevé</div>
          <span className="d-ripple absolute top-1/2 left-1/2 h-24 w-24 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white/40" style={at(1500)} />
          <div className="d-swap absolute inset-0 flex items-center justify-center gap-1.5 bg-brand-700 text-sm font-bold text-white" style={at(1900)}>
            <Icon name="check" className="h-4 w-4" strokeWidth={3} /> Relevé enregistré
          </div>
        </div>
      </div>
    </div>
  );
}

function SceneDashboard() {
  const len = Math.PI * 70;
  return (
    <div className="absolute inset-0 flex flex-col bg-stone-50 px-4 pt-11 pb-4 text-stone-900">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-[10px] font-medium text-stone-500">Mon compteur</p>
          <p className="font-display text-base font-bold">Maison</p>
        </div>
        <span className="rounded-full bg-white px-2.5 py-1 text-[9px] font-semibold ring-1 ring-stone-200">Prépayé</span>
      </div>

      <div className="d-in mt-3 rounded-2xl bg-brand-700 p-4 text-white" style={at(0)}>
        <div className="flex items-center justify-between text-[10px]">
          <span className="font-semibold">Jours de courant</span>
          <span className="d-pop rounded-full bg-white px-2 py-0.5 font-bold text-brand-700" style={at(1300)}>Pense à recharger</span>
        </div>
        <div className="relative mx-auto mt-1 w-[78%]">
          <svg viewBox="0 0 160 92" className="w-full">
            <path d="M10 82a70 70 0 0 1 140 0" fill="none" stroke="rgba(255,255,255,0.18)" strokeWidth="13" strokeLinecap="round" />
            <path
              className="d-arc"
              d="M10 82a70 70 0 0 1 140 0"
              fill="none"
              stroke="#ffffff"
              strokeWidth="13"
              strokeLinecap="round"
              strokeDasharray={`${len} ${len}`}
              style={{ "--len": `${len}`, strokeDashoffset: len * (1 - 4 / 9), ...at(200) } as CSSProperties}
            />
          </svg>
          <div className="absolute inset-x-0 bottom-0 text-center">
            <p className="d-pop font-display text-4xl leading-none font-extrabold" style={at(600)}>4</p>
            <p className="text-[10px] text-white/80">jours restants</p>
          </div>
        </div>
        <p className="d-in mt-2 text-center text-[10px] text-white/75" style={at(900)}>Coupure probable</p>
        <p className="d-in text-center text-sm font-bold" style={at(950)}>vendredi vers 20 h</p>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2">
        {[
          ["Moyenne", "5,1 kWh/j"],
          ["Coût / jour", "560 F"],
          ["Crédit", "21 kWh"],
        ].map(([l, v], i) => (
          <div key={l} className="d-in rounded-xl bg-white p-2 ring-1 ring-stone-200" style={at(1100 + i * 90)}>
            <p className="text-[8px] text-stone-500">{l}</p>
            <p className="text-[11px] font-extrabold">{v}</p>
          </div>
        ))}
      </div>

      <div className="mt-3 flex-1 rounded-xl bg-white p-2.5 ring-1 ring-stone-200">
        <p className="text-[9px] font-semibold text-stone-500">10 derniers jours</p>
        <div className="mt-2 flex h-[calc(100%-1.25rem)] items-end gap-1">
          {[58, 72, 50, 80, 64, 70, 55, 76, 68, 62].map((h, i) => (
            <span key={i} className={`d-bar flex-1 rounded-t ${i === 9 ? "bg-brand-600" : "bg-brand-200"}`} style={{ height: `${h}%`, ...at(1300 + i * 60) }} />
          ))}
        </div>
      </div>
    </div>
  );
}

function SceneAlert() {
  return (
    <div className="absolute inset-0 bg-[linear-gradient(170deg,#1c1917_0%,#431407_55%,#7c2d12_100%)] text-white">
      <div className="pt-16 text-center">
        <p className="text-xs font-medium text-white/75">Mercredi</p>
        <p className="font-display text-6xl leading-none font-bold tracking-tight">18:00</p>
      </div>
      <div className="mt-6 space-y-2.5 px-3">
        <Notif delay={350} title="Plus que 2 jours de courant" when="maintenant" icon="bolt">
          Maison : recharge avant vendredi soir pour éviter la coupure.
        </Notif>
        <Notif delay={2100} title="Recharge enregistrée" when="18:12" icon="check" ok>
          +36 kWh · Wave · 4 000 FCFA. Tu as 11 jours de courant.
        </Notif>
      </div>
      <div className="absolute inset-x-0 bottom-5 flex items-center justify-between px-8">
        <span className="grid h-10 w-10 place-items-center rounded-full bg-white/15"><Icon name="bolt" className="h-4 w-4" /></span>
        <span className="h-1 w-24 rounded-full bg-white/70" />
        <span className="grid h-10 w-10 place-items-center rounded-full bg-white/15"><Icon name="camera" className="h-4 w-4" /></span>
      </div>
    </div>
  );
}

function Notif({ delay, title, when, icon, ok = false, children }: { delay: number; title: string; when: string; icon: IconName; ok?: boolean; children: ReactNode }) {
  return (
    <div className="d-down rounded-2xl bg-white/90 p-3 text-stone-900 shadow-lg backdrop-blur" style={at(delay)}>
      <div className="flex items-start gap-2.5">
        <span className={`grid h-8 w-8 shrink-0 place-items-center rounded-lg ${ok ? "bg-brand-600 text-white" : "bg-brand-600 text-white"}`}>
          <Icon name={icon} className="h-4 w-4" strokeWidth={2.4} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="flex items-center justify-between gap-2 text-[9px] text-stone-500">
            <span className="font-semibold tracking-wide">PRÉVIÉNERGIE</span>
            <span>{when}</span>
          </p>
          <p className="text-[11px] font-bold">{title}</p>
          <p className="text-[10px] leading-snug text-stone-600">{children}</p>
        </div>
      </div>
    </div>
  );
}
