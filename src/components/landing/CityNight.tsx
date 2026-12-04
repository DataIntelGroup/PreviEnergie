// Fond de la bannière : une ville la nuit au bord de la lagune, fenêtres
// allumées (la lumière reste allumée), reflet dans l'eau et ciel étoilé.
// Dessin calculé une fois, avec un tirage pseudo-aléatoire fixe : la même
// ville à chaque visite, sans image à télécharger.

/** Tirage pseudo-aléatoire reproductible (mulberry32). */
function rng(seed: number) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const GROUND = 300; // ligne de l'eau dans le repère 1440 × 470
const LIT = ["#fdba74", "#fed7aa", "#fde68a", "#fff7ed", "#fb923c"];

interface Building { x: number; w: number; h: number; top: "flat" | "antenna" | "slant" | "pyramid" | "spire" }
interface Win { x: number; y: number; w: number; h: number; c: string; twinkle: number | null }

function city() {
  const r = rng(20261204);
  const back: Building[] = [];
  const front: Building[] = [];
  for (let x = -20; x < 1460; ) {
    const w = 40 + r() * 70;
    back.push({ x, w, h: 70 + r() * 120, top: r() < 0.15 ? "antenna" : "flat" });
    x += w - 6;
  }
  for (let x = -10; x < 1460; ) {
    const w = 30 + r() * 55;
    const tall = r() < 0.18;
    const top = r() < 0.1 ? "slant" : r() < 0.12 ? "antenna" : r() < 0.06 ? "spire" : "flat";
    front.push({ x, w, h: tall ? 150 + r() * 80 : 45 + r() * 95, top });
    x += w + 2 + r() * 10;
  }
  // Quelques silhouettes qui donnent du caractère au centre de la vue.
  front.push({ x: 560, w: 120, h: 150, top: "pyramid" });
  front.push({ x: 760, w: 46, h: 245, top: "antenna" });
  front.push({ x: 420, w: 40, h: 215, top: "spire" });
  front.push({ x: 980, w: 54, h: 225, top: "slant" });

  const wins: Win[] = [];
  for (const b of front) {
    if (b.top === "pyramid") continue;
    const cols = Math.max(1, Math.floor((b.w - 8) / 9));
    const rows = Math.floor((b.h - 14) / 12);
    const ox = b.x + (b.w - cols * 9) / 2 + 2.5;
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        if (r() > 0.36) continue;
        wins.push({
          x: ox + col * 9,
          y: GROUND - b.h + 10 + row * 12,
          w: 4,
          h: 6,
          c: LIT[Math.floor(r() * LIT.length)],
          twinkle: r() < 0.05 ? Math.round(r() * 6000) : null,
        });
      }
    }
  }
  // La pyramide : des rangées de fenêtres qui rétrécissent avec les étages.
  const p = front.find((b) => b.top === "pyramid")!;
  for (let row = 0; row < 11; row++) {
    const inset = row * 5;
    const y = GROUND - 14 - row * 12;
    for (let x = p.x + 8 + inset; x < p.x + p.w - 10 - inset; x += 9) {
      if (r() > 0.5) continue;
      wins.push({ x, y, w: 4, h: 6, c: LIT[Math.floor(r() * LIT.length)], twinkle: null });
    }
  }

  const stars = Array.from({ length: 70 }, () => ({
    x: r() * 1440,
    y: r() * 170,
    s: r() < 0.15 ? 1.6 : 0.9,
    twinkle: r() < 0.3 ? Math.round(r() * 5000) : null,
  }));
  return { back, front, wins, stars };
}

const CITY = city();

function shape(b: Building) {
  const { x, w, h } = b;
  const y = GROUND - h;
  switch (b.top) {
    case "slant":
      return `M${x} ${GROUND}V${y + 18}L${x + w} ${y}V${GROUND}Z`;
    case "pyramid":
      return `M${x} ${GROUND}L${x + w / 2 - 6} ${y}h12L${x + w} ${GROUND}Z`;
    case "spire":
      return `M${x} ${GROUND}V${y + 10}L${x + w / 2} ${y - 30}L${x + w} ${y + 10}V${GROUND}Z`;
    case "antenna":
      return `M${x} ${GROUND}V${y}H${x + w}V${GROUND}ZM${x + w / 2 - 1} ${y}v-26h2v26Z`;
    default:
      return `M${x} ${GROUND}V${y}H${x + w}V${GROUND}Z`;
  }
}

export function CityNight({ className = "" }: { className?: string }) {
  const { back, front, wins, stars } = CITY;
  return (
    <svg viewBox="0 0 1440 470" preserveAspectRatio="xMidYMid slice" className={className} aria-hidden>
      <defs>
        <radialGradient id="pe-horizon" cx="50%" cy="100%" r="70%" fy="100%">
          <stop offset="0" stopColor="#f97316" stopOpacity="0.45" />
          <stop offset="0.45" stopColor="#9a3412" stopOpacity="0.18" />
          <stop offset="1" stopColor="#0f0d0c" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="pe-water" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity="0.55" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <mask id="pe-reflet">
          <rect x="0" y={GROUND} width="1440" height={470 - GROUND} fill="url(#pe-water)" />
        </mask>
        <g id="pe-ville">
          <g fill="#2a1d17" opacity="0.8">{back.map((b, i) => <path key={i} d={shape(b)} />)}</g>
          <g fill="#160f0c">{front.map((b, i) => <path key={i} d={shape(b)} />)}</g>
          <g>
            {wins.map((w, i) => (
              <rect key={i} x={w.x} y={w.y} width={w.w} height={w.h} rx="0.6" fill={w.c}
                className={w.twinkle !== null ? "pe-twinkle" : undefined}
                style={w.twinkle !== null ? { animationDelay: `${w.twinkle}ms` } : undefined} />
            ))}
          </g>
          {/* Feux rouges au sommet des tours */}
          {front.filter((b) => b.top === "antenna").map((b, i) => (
            <circle key={i} cx={b.x + b.w / 2} cy={GROUND - b.h - 27} r="2.2" fill="#ef4444" className="pe-beacon" style={{ animationDelay: `${i * 700}ms` }} />
          ))}
        </g>
      </defs>

      {/* Ciel : lueur de la ville à l'horizon, étoiles */}
      <rect x="0" y="0" width="1440" height={GROUND + 40} fill="url(#pe-horizon)" />
      <g fill="#fff">
        {stars.map((s, i) => (
          <circle key={i} cx={s.x} cy={s.y} r={s.s} opacity={s.s > 1 ? 0.9 : 0.5}
            className={s.twinkle !== null ? "pe-twinkle" : undefined}
            style={s.twinkle !== null ? { animationDelay: `${s.twinkle}ms` } : undefined} />
        ))}
      </g>

      {/* La ville, puis son reflet dans la lagune */}
      <use href="#pe-ville" />
      <g mask="url(#pe-reflet)" opacity="0.35">
        <use href="#pe-ville" transform={`translate(0 ${GROUND * 2}) scale(1 -1)`} />
      </g>
      <rect x="0" y={GROUND} width="1440" height="1.5" fill="#fb923c" opacity="0.35" />
      {/* Reflets qui scintillent sur l'eau */}
      <g fill="#fdba74">
        {[318, 334, 352, 372, 396].map((y, i) => (
          <rect key={y} x={180 + i * 210} y={y} width={260 - i * 30} height="1.2" rx="0.6" opacity={0.25 - i * 0.03} className="pe-shimmer" style={{ animationDelay: `${i * 900}ms` }} />
        ))}
      </g>
    </svg>
  );
}
