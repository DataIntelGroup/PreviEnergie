// Sons de la démo animée, fabriqués avec Web Audio : aucun fichier à charger.
// Les navigateurs n'autorisent le son qu'après un geste de l'utilisateur :
// `unlock()` doit être appelé pendant un clic.

type Ctx = AudioContext;

let ctx: Ctx | null = null;
let master: GainNode | null = null;
let pad: { stop: () => void } | null = null;

export function unlock(): boolean {
  try {
    if (!ctx) {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return false;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.7;
      master.connect(ctx.destination);
    }
    if (ctx.state === "suspended") void ctx.resume();
    return true;
  } catch {
    return false;
  }
}

function ready(): { c: Ctx; out: GainNode } | null {
  return ctx && master && ctx.state !== "closed" ? { c: ctx, out: master } : null;
}

/** Note courte avec attaque et extinction. */
function tone(freq: number, { at = 0, dur = 0.25, gain = 0.18, type = "sine" as OscillatorType, to }: { at?: number; dur?: number; gain?: number; type?: OscillatorType; to?: number } = {}) {
  const r = ready();
  if (!r) return;
  const t = r.c.currentTime + at;
  const o = r.c.createOscillator();
  const g = r.c.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur * 0.8);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(gain, t + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(r.out);
  o.start(t);
  o.stop(t + dur + 0.05);
}

/** Souffle filtré (bruit blanc) : déclencheur, glissement. */
function noise({ dur = 0.12, gain = 0.25, freq = 3000, q = 0.8, type = "bandpass" as BiquadFilterType, sweepTo }: { dur?: number; gain?: number; freq?: number; q?: number; type?: BiquadFilterType; sweepTo?: number } = {}) {
  const r = ready();
  if (!r) return;
  const t = r.c.currentTime;
  const len = Math.max(1, Math.floor(r.c.sampleRate * dur));
  const buf = r.c.createBuffer(1, len, r.c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
  const src = r.c.createBufferSource();
  src.buffer = buf;
  const f = r.c.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(freq, t);
  if (sweepTo) f.frequency.exponentialRampToValueAtTime(sweepTo, t + dur);
  f.Q.value = q;
  const g = r.c.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(r.out);
  src.start(t);
}

export const sfx = {
  /** Passage d'une scène à l'autre. */
  whoosh: () => noise({ dur: 0.35, gain: 0.08, freq: 500, sweepTo: 2500, q: 0.6 }),
  /** Déclencheur de l'appareil photo. */
  shutter: () => {
    noise({ dur: 0.05, gain: 0.35, freq: 4000, type: "highpass" });
    setTimeout(() => noise({ dur: 0.07, gain: 0.25, freq: 2500, type: "highpass" }), 70);
  },
  /** Une valeur apparaît. */
  pop: () => tone(660, { dur: 0.14, gain: 0.14, to: 990 }),
  /** Doigt qui touche un bouton. */
  tap: () => tone(220, { dur: 0.06, gain: 0.2, type: "triangle" }),
  /** Action réussie : trois notes montantes. */
  success: () => {
    tone(784, { dur: 0.25, gain: 0.12 });
    tone(988, { at: 0.08, dur: 0.25, gain: 0.12 });
    tone(1319, { at: 0.16, dur: 0.45, gain: 0.12 });
  },
  /** La jauge se remplit. */
  rise: () => tone(260, { dur: 1.1, gain: 0.07, type: "triangle", to: 620 }),
  /** Notification du téléphone. */
  ding: () => {
    tone(1175, { dur: 0.5, gain: 0.13 });
    tone(1568, { at: 0.12, dur: 0.7, gain: 0.11 });
  },
};

/** Nappe musicale douce sous la démo (accord tenu, très bas). */
export function startPad() {
  const r = ready();
  if (!r || pad) return;
  const t = r.c.currentTime;
  const g = r.c.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(0.05, t + 1.5);
  const lp = r.c.createBiquadFilter();
  lp.type = "lowpass";
  lp.frequency.value = 1100;
  lp.connect(g).connect(r.out);
  // Fa majeur 7 : fa, la, do, mi ; deux oscillateurs légèrement désaccordés par note.
  const oscs = [174.6, 220, 261.6, 329.6].flatMap((f) =>
    [-4, 4].map((detune) => {
      const o = r.c.createOscillator();
      o.type = "triangle";
      o.frequency.value = f;
      o.detune.value = detune;
      o.connect(lp);
      o.start(t);
      return o;
    }),
  );
  // Légère respiration du volume.
  const lfo = r.c.createOscillator();
  const lfoGain = r.c.createGain();
  lfo.frequency.value = 0.18;
  lfoGain.gain.value = 0.015;
  lfo.connect(lfoGain).connect(g.gain);
  lfo.start(t);
  pad = {
    stop: () => {
      const now = r.c.currentTime;
      g.gain.cancelScheduledValues(now);
      g.gain.setValueAtTime(g.gain.value, now);
      g.gain.exponentialRampToValueAtTime(0.0001, now + 0.6);
      [...oscs, lfo].forEach((o) => o.stop(now + 0.7));
    },
  };
}

export function stopPad() {
  pad?.stop();
  pad = null;
}
