/**
 * Música da taverna, gerada no navegador com a Web Audio API.
 *
 * Sem arquivo de áudio, sem licença e sem rede: acordes lo-fi num piano
 * elétrico abafado, baixo macio, batida de escovinha opcional, chiado de
 * vinil, lareira e burburinho distante. A parte de cima do arquivo é pura
 * (harmonia, sorteio e agenda) e tem testes em `tests/ciclo-24-taverna`;
 * o motor e o controle só tocam em `AudioContext` quando chamados.
 */

// ── Andamento e constantes ──────────────────────────────────────────────

export const BPM = 70;
export const BEAT = 60 / BPM;
export const BAR = BEAT * 4;
/** Na mesa a música desce para esta fração do volume escolhido. */
export const TABLE_DUCK = 0.35;
export const FADE_SECONDS = 1.5;
export const DUCK_SECONDS = 0.8;
export const TICK_MS = 100;
export const LOOKAHEAD = 0.3;
/** Aba em segundo plano: o navegador espaça os timers, então agenda mais longe. */
export const LOOKAHEAD_HIDDEN = 1.5;
export const STORAGE_KEY = "thalmaren.taverna";
/** Proporção do contratempo das colcheias (0,5 = reto). */
export const SWING = 0.6;
export const VOICE_LOW = 50;
export const VOICE_HIGH = 79;
export const BASS_LOW = 36;
export const BASS_HIGH = 47;
export const MELODY_LOW = 69;
export const MELODY_HIGH = 81;

export type Layer = "fire" | "murmur" | "beat";
export type TavernSettings = {
  volume: number;
  fire: boolean;
  murmur: boolean;
  beat: boolean;
};
export const DEFAULT_SETTINGS: TavernSettings = {
  volume: 0.6,
  fire: true,
  murmur: true,
  beat: true,
};
export const LAYERS: { id: Layer; label: string }[] = [
  { id: "fire", label: "Lareira" },
  { id: "murmur", label: "Burburinho" },
  { id: "beat", label: "Batida" },
];

/** Fator de volume pela rota: a mesa (/mesa/:id) fica mais baixa. */
export function duckFactor(pathname: string): number {
  return /^\/mesa\/[^/]+/.test(pathname) ? TABLE_DUCK : 1;
}

/** Volume do controle (0–1) para ganho: curva quadrática, mais natural ao ouvido. */
export function volumeToGain(volume: number): number {
  const v = Math.min(1, Math.max(0, volume));
  return v * v;
}

export function parseSettings(raw: string | null | undefined): TavernSettings {
  const base = { ...DEFAULT_SETTINGS };
  if (!raw) return base;
  try {
    const data = JSON.parse(raw) as Partial<
      Record<keyof TavernSettings, unknown>
    >;
    if (!data || typeof data !== "object") return base;
    if (typeof data.volume === "number" && Number.isFinite(data.volume))
      base.volume = Math.min(1, Math.max(0, data.volume));
    for (const layer of ["fire", "murmur", "beat"] as const)
      if (typeof data[layer] === "boolean")
        base[layer] = data[layer] as boolean;
    return base;
  } catch {
    return base;
  }
}

type StorageLike = Pick<Storage, "getItem" | "setItem">;
function defaultStorage(): StorageLike | null {
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}
export function loadSettings(storage: StorageLike | null = defaultStorage()) {
  try {
    return parseSettings(storage?.getItem(STORAGE_KEY));
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}
export function saveSettings(
  settings: TavernSettings,
  storage: StorageLike | null = defaultStorage(),
) {
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // Armazenamento cheio ou bloqueado: a escolha vale só nesta visita.
  }
}

// ── Sorteio com semente ─────────────────────────────────────────────────

export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hashSeed(...parts: number[]): number {
  let h = 2166136261 >>> 0;
  for (const part of parts) {
    h ^= part >>> 0;
    h = Math.imul(h, 16777619) >>> 0;
    h ^= h >>> 13;
  }
  return h >>> 0;
}
const pick = <T>(rng: () => number, list: readonly T[]) =>
  list[Math.floor(rng() * list.length) % list.length];

// ── Harmonia ────────────────────────────────────────────────────────────

export const QUALITIES = {
  min7: [0, 3, 7, 10],
  min9: [0, 3, 7, 10, 14],
  min11: [0, 3, 7, 10, 14, 17],
  maj7: [0, 4, 7, 11],
  maj9: [0, 4, 7, 11, 14],
  dom9: [0, 4, 7, 10, 14],
  dom13: [0, 4, 10, 14, 21],
  dom7b9: [0, 4, 7, 10, 13],
  m7b5: [0, 3, 6, 10],
} as const;
export type Quality = keyof typeof QUALITIES;
export type ChordSymbol = { degree: number; quality: Quality };
export type Progression = { name: string; chords: ChordSymbol[] };

/** Quatro progressões menores/dóricas, um acorde por compasso. */
export const PROGRESSIONS: Progression[] = [
  {
    // i9 – iv9 – ♭VII13 – ♭IIImaj9
    name: "Lareira",
    chords: [
      { degree: 0, quality: "min9" },
      { degree: 5, quality: "min9" },
      { degree: 10, quality: "dom13" },
      { degree: 3, quality: "maj9" },
    ],
  },
  {
    // i11 – IV9 – v7 – IV9 (dórico)
    name: "Dórico",
    chords: [
      { degree: 0, quality: "min11" },
      { degree: 5, quality: "dom9" },
      { degree: 7, quality: "min7" },
      { degree: 5, quality: "dom9" },
    ],
  },
  {
    // iiø7 – V7♭9 – i9 – ♭VImaj7
    name: "Volta menor",
    chords: [
      { degree: 2, quality: "m7b5" },
      { degree: 7, quality: "dom7b9" },
      { degree: 0, quality: "min9" },
      { degree: 8, quality: "maj7" },
    ],
  },
  {
    // ♭VImaj9 – v7 – iv9 – i9 (descida)
    name: "Chuva",
    chords: [
      { degree: 8, quality: "maj9" },
      { degree: 7, quality: "min7" },
      { degree: 5, quality: "min9" },
      { degree: 0, quality: "min9" },
    ],
  },
];
/** Tônicas possíveis (classe de altura): Lá, Ré, Mi, Sol, Dó. */
export const KEYS = [9, 2, 4, 7, 0] as const;

export function chordPitchClasses(tonic: number, chord: ChordSymbol): number[] {
  const out: number[] = [];
  for (const interval of QUALITIES[chord.quality]) {
    const pc = (((tonic + chord.degree + interval) % 12) + 12) % 12;
    if (!out.includes(pc)) out.push(pc);
  }
  return out;
}

/** Terça e sétima: as notas que definem o acorde e nunca saem da voz. */
export function guideTones(tonic: number, chord: ChordSymbol): number[] {
  const intervals = QUALITIES[chord.quality];
  const root = tonic + chord.degree;
  const third = intervals.find((i) => i === 3 || i === 4)!;
  const seventh = intervals.find((i) => i === 10 || i === 11)!;
  return [(root + third) % 12, (root + seventh) % 12];
}

/**
 * Voz fechada do piano, entre VOICE_LOW e VOICE_HIGH, perto do centro
 * anterior para a mão andar pouco. Acordes de cinco ou mais notas perdem a
 * fundamental (o baixo já toca). Sem segunda menor abaixo do Dó central.
 */
export function voiceChord(
  tonic: number,
  chord: ChordSymbol,
  previousCenter = 63,
): number[] {
  let pcs = chordPitchClasses(tonic, chord);
  if (pcs.length >= 5) pcs = pcs.slice(1);
  if (pcs.length > 5) pcs = pcs.slice(0, 5);
  const center = Math.min(68, Math.max(58, previousCenter));
  const notes = pcs.map((pc) => {
    let best = -1;
    for (let n = VOICE_LOW; n <= VOICE_HIGH; n++)
      if (
        n % 12 === pc &&
        (best < 0 || Math.abs(n - center) < Math.abs(best - center))
      )
        best = n;
    return best;
  });
  notes.sort((a, b) => a - b);
  for (let guard = 0; guard < 12; guard++) {
    let moved = false;
    for (let i = 0; i + 1 < notes.length; i++) {
      const gap = notes[i + 1] - notes[i];
      if (gap <= 0 || (gap <= 2 && notes[i] < 60)) {
        if (notes[i] + 12 <= VOICE_HIGH) notes[i] += 12;
        else
          notes[i + 1] =
            notes[i + 1] - 12 >= VOICE_LOW ? notes[i + 1] - 12 : notes[i + 1];
        notes.sort((a, b) => a - b);
        moved = true;
        break;
      }
    }
    if (!moved) break;
  }
  return [...new Set(notes)].sort((a, b) => a - b);
}

export function bassNote(tonic: number, chord: ChordSymbol): number {
  const pc = (((tonic + chord.degree) % 12) + 12) % 12;
  return BASS_LOW + pc;
}

// ── Composição ──────────────────────────────────────────────────────────

export type EventKind =
  "chord" | "bass" | "melody" | "kick" | "snare" | "hat" | "pop" | "clink";
export type MusicEvent = {
  /** Segundos desde o começo do compasso. */
  at: number;
  kind: EventKind;
  notes: number[];
  velocity: number;
  /** Duração em segundos. */
  length: number;
  /** Arpejo do acorde: atraso entre notas, em segundos. */
  spread?: number;
};
export type Bar = {
  index: number;
  progression: number;
  chordIndex: number;
  chord: ChordSymbol;
  voicing: number[];
  events: MusicEvent[];
};

export function createComposer(seed: number) {
  const base = mulberry32(hashSeed(seed, 0x7a7e));
  const tonic = pick(base, KEYS);
  let progression = Math.floor(base() * PROGRESSIONS.length);
  let center = 63;
  let index = 0;
  const swung = (beat: number) =>
    Math.floor(beat) + (beat % 1 === 0.5 ? SWING : beat % 1);
  return {
    tonic,
    next(): Bar {
      const rng = mulberry32(hashSeed(seed, index + 1));
      if (index > 0 && index % 8 === 0 && rng() < 0.55) {
        const others = PROGRESSIONS.map((_, i) => i).filter(
          (i) => i !== progression,
        );
        progression = pick(rng, others);
      }
      const chordIndex = index % 4;
      const chord = PROGRESSIONS[progression].chords[chordIndex];
      const voicing = voiceChord(tonic, chord, center);
      center = voicing.reduce((s, n) => s + n, 0) / voicing.length;
      const events: MusicEvent[] = [];
      const human = () => (rng() - 0.5) * 0.02;
      const at = (beat: number) =>
        Math.min(BAR - 0.01, Math.max(0, swung(beat) * BEAT + human()));
      const vel = (v: number, spread = 0.1) =>
        Math.min(1, Math.max(0.05, v + (rng() - 0.5) * spread * 2));
      // Piano: acorde no tempo 1, às vezes um toque leve no contratempo.
      const restrike = rng() < 0.32;
      events.push({
        at: Math.max(0, human() + 0.01),
        kind: "chord",
        notes: voicing,
        velocity: vel(0.72),
        length: restrike ? BEAT * 2.3 : BAR * 0.96,
        spread: 0.008 + rng() * 0.018,
      });
      if (restrike)
        events.push({
          at: at(2.5),
          kind: "chord",
          notes: voicing,
          velocity: vel(0.42),
          length: BEAT * 1.3,
          spread: 0.006 + rng() * 0.01,
        });
      // Baixo: fundamental, às vezes a quinta no tempo 3 e meio.
      const root = bassNote(tonic, chord);
      const walk = rng() < 0.4;
      events.push({
        at: Math.max(0, human() + 0.012),
        kind: "bass",
        notes: [root],
        velocity: vel(0.8),
        length: walk ? BEAT * 2.3 : BEAT * 3.6,
      });
      if (walk) {
        const fifth = root + 7;
        events.push({
          at: at(2.5),
          kind: "bass",
          notes: [rng() < 0.7 ? fifth : root + 12],
          velocity: vel(0.6),
          length: BEAT * 1.3,
        });
      }
      // Melodia esparsa com notas do próprio acorde.
      if (rng() < 0.3) {
        const pcs = chordPitchClasses(tonic, chord);
        const pool: number[] = [];
        for (let n = MELODY_LOW; n <= MELODY_HIGH; n++)
          if (pcs.includes(n % 12)) pool.push(n);
        const count = 1 + Math.floor(rng() * 3);
        const slots = [1.5, 2, 2.5, 3, 3.5]
          .filter(() => rng() < 0.6)
          .slice(0, count);
        let last = pick(rng, pool);
        for (const slot of slots) {
          const near = pool.filter(
            (n) => Math.abs(n - last) <= 5 && n !== last,
          );
          last = near.length ? pick(rng, near) : last;
          events.push({
            at: at(slot),
            kind: "melody",
            notes: [last],
            velocity: vel(0.42, 0.08),
            length: BEAT * (0.8 + rng() * 0.8),
          });
        }
      }
      // Batida de escovinha: bumbo em 1 e 3½, caixa em 2 e 4, chimbal em colcheias.
      events.push({
        at: at(0),
        kind: "kick",
        notes: [],
        velocity: vel(0.85),
        length: 0.35,
      });
      events.push({
        at: at(2.5),
        kind: "kick",
        notes: [],
        velocity: vel(0.7),
        length: 0.35,
      });
      if (rng() < 0.25)
        events.push({
          at: at(3.5),
          kind: "kick",
          notes: [],
          velocity: vel(0.4),
          length: 0.3,
        });
      events.push({
        at: at(1),
        kind: "snare",
        notes: [],
        velocity: vel(0.7),
        length: 0.25,
      });
      events.push({
        at: at(3),
        kind: "snare",
        notes: [],
        velocity: vel(0.72),
        length: 0.25,
      });
      for (let k = 0; k < 8; k++) {
        if (rng() < 0.1) continue;
        events.push({
          at: at(k / 2),
          kind: "hat",
          notes: [],
          velocity: vel(k % 2 ? 0.34 : 0.5),
          length: 0.06,
        });
      }
      // Lareira e canecas: estalos e tilintar ocasionais.
      const pops = Math.floor(rng() * 4);
      for (let p = 0; p < pops; p++)
        events.push({
          at: rng() * (BAR - 0.05),
          kind: "pop",
          notes: [],
          velocity: vel(0.5, 0.4),
          length: 0.01 + rng() * 0.04,
        });
      if (rng() < 0.12)
        events.push({
          at: rng() * (BAR - 0.3),
          kind: "clink",
          notes: [],
          velocity: vel(0.5, 0.3),
          length: 0.3,
        });
      events.sort((a, b) => a.at - b.at);
      const bar: Bar = {
        index,
        progression,
        chordIndex,
        chord,
        voicing,
        events,
      };
      index++;
      return bar;
    },
  };
}

/** Começos dos compassos que entram na janela da agenda [nextBar, until). */
export function barsDue(
  nextBar: number,
  until: number,
  barLength = BAR,
): number[] {
  const starts: number[] = [];
  for (let t = nextBar; t < until; t += barLength) starts.push(t);
  return starts;
}
export function lookahead(hidden: boolean): number {
  return hidden ? LOOKAHEAD_HIDDEN : LOOKAHEAD;
}

export const mtof = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);

// ── Motor (precisa de um AudioContext ou OfflineAudioContext) ───────────

function noiseBuffer(
  ctx: BaseAudioContext,
  seconds: number,
  fill: (
    data: Float32Array,
    rate: number,
    rng: () => number,
    channel: number,
  ) => void,
  seed: number,
  channels = 2,
  rate = ctx.sampleRate,
) {
  const buffer = ctx.createBuffer(channels, Math.floor(seconds * rate), rate);
  for (let c = 0; c < channels; c++)
    fill(buffer.getChannelData(c), rate, mulberry32(hashSeed(seed, c + 11)), c);
  return buffer;
}

function vinylFill(data: Float32Array, rate: number, rng: () => number) {
  let lp = 0;
  for (let i = 0; i < data.length; i++) {
    lp += 0.25 * (rng() * 2 - 1 - lp);
    data[i] = lp * 0.012;
  }
  // Estalos esparsos: cerca de 5 por segundo, poucos mais fortes.
  const count = Math.floor((data.length / rate) * 5);
  for (let k = 0; k < count; k++) {
    const start = Math.floor(rng() * (data.length - 64));
    const amp =
      (rng() < 0.15 ? 0.16 : 0.05) *
      (0.4 + rng() * 0.6) *
      (rng() < 0.5 ? -1 : 1);
    const len = 6 + Math.floor(rng() * 30);
    for (let j = 0; j < len; j++)
      data[start + j] += amp * Math.exp(-j / (len / 4)) * (j % 2 ? -0.6 : 1);
  }
}

function fireFill(data: Float32Array, rate: number, rng: () => number) {
  let brown = 0,
    lp = 0;
  for (let i = 0; i < data.length; i++) {
    brown = (brown + 0.02 * (rng() * 2 - 1)) * 0.996;
    lp += 0.04 * (brown - lp);
    data[i] = lp * 0.06;
  }
  const seconds = data.length / rate;
  const crackle = (
    count: number,
    ampLow: number,
    ampHigh: number,
    ms: number,
  ) => {
    for (let k = 0; k < count; k++) {
      const len = Math.floor(((0.3 + rng()) * ms * rate) / 1000);
      const start = Math.floor(rng() * (data.length - len - 1));
      const amp = ampLow + rng() * (ampHigh - ampLow);
      const cut = 0.15 + rng() * 0.5;
      let y = 0;
      for (let j = 0; j < len; j++) {
        y += cut * (rng() * 2 - 1 - y);
        data[start + j] += y * amp * Math.exp((-5 * j) / len);
      }
    }
  };
  crackle(Math.floor(seconds * 16), 0.004, 0.03, 6);
  crackle(Math.floor(seconds * 0.6), 0.04, 0.1, 25);
}

function brownFill(data: Float32Array, _rate: number, rng: () => number) {
  let brown = 0;
  let peak = 0;
  for (let i = 0; i < data.length; i++) {
    brown = (brown + 0.02 * (rng() * 2 - 1)) * 0.998;
    data[i] = brown;
    peak = Math.max(peak, Math.abs(brown));
  }
  for (let i = 0; i < data.length; i++) data[i] = (data[i] / (peak || 1)) * 0.5;
}

/** Envoltória de conversas: várias pessoas, frases com pausas, sílabas suaves. */
function talkFill(data: Float32Array, rate: number, rng: () => number) {
  data.fill(0.12);
  for (let talker = 0; talker < 5; talker++) {
    const level = 0.12 + rng() * 0.18;
    let t = rng() * 2;
    const end = data.length / rate;
    while (t < end) {
      const phrase = 1.2 + rng() * 3.5;
      const stop = Math.min(end, t + phrase);
      while (t < stop) {
        const syl = 0.11 + rng() * 0.16;
        const amp = level * (0.4 + rng() * 0.6);
        const a = Math.floor(t * rate),
          b = Math.min(data.length, Math.floor((t + syl) * rate));
        for (let i = a; i < b; i++)
          data[i] +=
            amp * 0.5 * (1 - Math.cos((2 * Math.PI * (i - a)) / (b - a)));
        t += syl + rng() * 0.05;
      }
      t += 0.4 + rng() * 2.4;
    }
  }
}

type Buses = Record<"music" | "beat" | "vinyl" | "fire" | "murmur", GainNode>;

export class TavernEngine {
  ctx: BaseAudioContext;
  composer: ReturnType<typeof createComposer>;
  level: GainNode;
  buses: Buses;
  layerGain: Record<Layer, GainNode>;
  settings: TavernSettings;
  nextBar = 0;
  wobble: GainNode;
  epFilter: BiquadFilterNode;
  bassFilter: BiquadFilterNode;
  noise: AudioBuffer;
  sources: { node: AudioScheduledSourceNode; offset?: number }[] = [];
  seed: number;

  constructor(
    ctx: BaseAudioContext,
    seed: number,
    settings: TavernSettings,
    destination: AudioNode = ctx.destination,
  ) {
    this.ctx = ctx;
    this.seed = seed;
    this.settings = { ...settings };
    this.composer = createComposer(seed);
    const t = ctx.currentTime;
    // Saída: compressor suave → volume (com fade) → limitador.
    const glue = ctx.createDynamicsCompressor();
    glue.threshold.value = -20;
    glue.knee.value = 10;
    glue.ratio.value = 3;
    glue.attack.value = 0.02;
    glue.release.value = 0.3;
    this.level = ctx.createGain();
    this.level.gain.setValueAtTime(0, t);
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.001;
    limiter.release.value = 0.12;
    const makeup = ctx.createGain();
    makeup.gain.value = 1.8;
    glue
      .connect(makeup)
      .connect(this.level)
      .connect(limiter)
      .connect(destination);
    const bus = (gain: number, target: AudioNode = glue) => {
      const g = ctx.createGain();
      g.gain.value = gain;
      g.connect(target);
      return g;
    };
    // Tudo passa por um filtro "lo-fi" que tira o brilho digital.
    const lofi = ctx.createBiquadFilter();
    lofi.type = "lowpass";
    lofi.frequency.value = 5200;
    lofi.Q.value = 0.4;
    lofi.connect(glue);
    this.layerGain = {
      beat: bus(settings.beat ? 1 : 0, lofi),
      fire: bus(settings.fire ? 1 : 0),
      murmur: bus(settings.murmur ? 1 : 0),
    };
    this.buses = {
      music: bus(0.9, lofi),
      beat: bus(0.32, this.layerGain.beat),
      vinyl: bus(1.1, lofi),
      fire: bus(0.6, this.layerGain.fire),
      murmur: bus(0.4, this.layerGain.murmur),
    };
    // Piano elétrico: filtro quente e tremolo leve.
    this.epFilter = ctx.createBiquadFilter();
    this.epFilter.type = "lowpass";
    this.epFilter.frequency.value = 1700;
    this.epFilter.Q.value = 0.6;
    const tremolo = ctx.createGain();
    tremolo.gain.value = 0.92;
    const tremLfo = ctx.createOscillator();
    tremLfo.frequency.value = 4.2;
    const tremDepth = ctx.createGain();
    tremDepth.gain.value = 0.06;
    tremLfo.connect(tremDepth).connect(tremolo.gain);
    this.epFilter.connect(tremolo).connect(this.buses.music);
    this.bassFilter = ctx.createBiquadFilter();
    this.bassFilter.type = "lowpass";
    this.bassFilter.frequency.value = 420;
    this.bassFilter.connect(this.buses.music);
    // Fita: duas oscilações lentas no afinamento de todas as notas.
    this.wobble = ctx.createGain();
    this.wobble.gain.value = 1;
    const wow = ctx.createOscillator();
    wow.frequency.value = 0.33;
    const wowDepth = ctx.createGain();
    wowDepth.gain.value = 7;
    const flutter = ctx.createOscillator();
    flutter.frequency.value = 5.1;
    const flutterDepth = ctx.createGain();
    flutterDepth.gain.value = 1.5;
    wow.connect(wowDepth).connect(this.wobble);
    flutter.connect(flutterDepth).connect(this.wobble);
    this.sources.push({ node: tremLfo }, { node: wow }, { node: flutter });
    // Camadas contínuas em laço, com durações diferentes para não alinhar.
    this.noise = noiseBuffer(
      ctx,
      1,
      (d, _r, rng) => {
        for (let i = 0; i < d.length; i++) d[i] = rng() * 2 - 1;
      },
      seed + 1,
      1,
    );
    const loop = (buffer: AudioBuffer, target: AudioNode, offset = 0) => {
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.loop = true;
      src.connect(target);
      this.sources.push({ node: src, offset });
      return src;
    };
    loop(noiseBuffer(ctx, 7.3, vinylFill, seed + 2), this.buses.vinyl);
    const fireLp = ctx.createBiquadFilter();
    fireLp.type = "lowpass";
    fireLp.frequency.value = 3800;
    fireLp.connect(this.buses.fire);
    loop(noiseBuffer(ctx, 11.7, fireFill, seed + 3), fireLp);
    // Burburinho: ruído marrom em três faixas de voz, cada uma com sua conversa.
    const brown = noiseBuffer(ctx, 9.1, brownFill, seed + 4);
    const talk = noiseBuffer(ctx, 17.3, talkFill, seed + 5, 1, 3000);
    const murmurPan = [-0.4, 0.3, 0.1];
    [
      [320, 0.9, 1],
      [850, 1.3, 0.8],
      [1900, 2, 0.35],
    ].forEach(([freq, q, amount], i) => {
      const band = ctx.createBiquadFilter();
      band.type = "bandpass";
      band.frequency.value = freq;
      band.Q.value = q;
      const amp = ctx.createGain();
      amp.gain.value = 0;
      const depth = ctx.createGain();
      depth.gain.value = amount * 2.2;
      loop(talk, depth, i * 5.3);
      depth.connect(amp.gain);
      const pan = ctx.createStereoPanner();
      pan.pan.value = murmurPan[i];
      loop(brown, band, i * 2.9);
      band.connect(amp).connect(pan).connect(this.buses.murmur);
    });
  }

  start(when = this.ctx.currentTime) {
    for (const { node, offset } of this.sources) {
      if (node instanceof AudioBufferSourceNode) node.start(when, offset ?? 0);
      else node.start(when);
    }
    this.nextBar = when + 0.05;
  }

  /** Leva o volume ao alvo em `seconds` (fade de entrada, saída e mesa). */
  ramp(target: number, seconds: number) {
    const g = this.level.gain,
      now = this.ctx.currentTime;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.linearRampToValueAtTime(
      Math.max(0, target),
      now + Math.max(0.01, seconds),
    );
  }

  setLayer(layer: Layer, on: boolean) {
    this.settings[layer] = on;
    const g = this.layerGain[layer].gain,
      now = this.ctx.currentTime;
    g.cancelScheduledValues(now);
    g.setValueAtTime(g.value, now);
    g.setTargetAtTime(on ? 1 : 0, now, 0.25);
  }

  /** Depois de pausar, não tenta recuperar compassos perdidos. */
  resync() {
    this.nextBar = Math.max(this.nextBar, this.ctx.currentTime + 0.05);
  }

  scheduleUntil(until: number) {
    for (const start of barsDue(this.nextBar, until)) {
      this.playBar(this.composer.next(), start);
      this.nextBar = start + BAR;
    }
  }

  playBar(bar: Bar, start: number) {
    for (const e of bar.events) {
      const t = start + e.at;
      switch (e.kind) {
        case "chord":
          e.notes.forEach((n, i) =>
            this.key(
              n,
              t + i * (e.spread ?? 0),
              e.velocity * (i === 0 ? 1 : 0.88),
              e.length,
              i % 2 ? 0.22 : -0.22,
            ),
          );
          break;
        case "melody":
          this.key(e.notes[0], t, e.velocity, e.length, 0.1, true);
          break;
        case "bass":
          this.bass(e.notes[0], t, e.velocity, e.length);
          break;
        case "kick":
          if (this.settings.beat) this.kick(t, e.velocity);
          break;
        case "snare":
          if (this.settings.beat)
            this.hit(t, e.velocity, "bandpass", 1900, 0.12, 0.06);
          break;
        case "hat":
          if (this.settings.beat)
            this.hit(t, e.velocity, "highpass", 7000, 0.05, 0.018);
          break;
        case "pop":
          if (this.settings.fire) this.pop(t, e.velocity, e.length);
          break;
        case "clink":
          if (this.settings.murmur) this.clink(t, e.velocity);
          break;
      }
    }
  }

  key(
    midi: number,
    t: number,
    velocity: number,
    length: number,
    pan: number,
    bright = false,
  ) {
    const ctx = this.ctx,
      f = mtof(midi);
    const env = ctx.createGain();
    const peak = velocity * (bright ? 0.05 : 0.042);
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(peak, t + 0.014);
    env.gain.setTargetAtTime(peak * 0.42, t + 0.014, 0.5);
    env.gain.setTargetAtTime(0, t + length, 0.45);
    const panner = ctx.createStereoPanner();
    panner.pan.value = pan;
    env.connect(panner).connect(this.epFilter);
    const stop = t + length + 2.6;
    const voice = (
      type: OscillatorType,
      freq: number,
      detune: number,
      gain: number,
      decay?: number,
    ) => {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = freq;
      osc.detune.value = detune;
      this.wobble.connect(osc.detune);
      const g = ctx.createGain();
      g.gain.setValueAtTime(gain, t);
      if (decay) g.gain.setTargetAtTime(gain * 0.05, t, decay);
      osc.connect(g).connect(env);
      osc.start(t);
      osc.stop(stop);
      osc.onended = () => {
        this.wobble.disconnect(osc.detune);
        g.disconnect();
      };
    };
    voice("sine", f, -4, 1);
    voice("triangle", f, 5, 0.32);
    // Brilho do martelo no ataque, como um piano elétrico.
    voice("sine", f * 2, 2, 0.35, 0.18);
    if (bright) voice("sine", f * 3, 0, 0.12, 0.12);
    setDisconnect(env, panner, stop);
  }

  bass(midi: number, t: number, velocity: number, length: number) {
    const ctx = this.ctx,
      f = mtof(midi);
    const env = ctx.createGain();
    const peak = velocity * 0.05;
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(peak, t + 0.025);
    env.gain.setTargetAtTime(peak * 0.65, t + 0.025, 0.6);
    env.gain.setTargetAtTime(0, t + length, 0.25);
    env.connect(this.bassFilter);
    const stop = t + length + 1.5;
    for (const [type, mult, gain] of [
      ["sine", 1, 1],
      ["triangle", 1, 0.35],
      ["sine", 2, 0.25],
    ] as const) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.value = f * mult;
      const g = ctx.createGain();
      g.gain.value = gain;
      osc.connect(g).connect(env);
      osc.start(t);
      osc.stop(stop);
      osc.onended = () => g.disconnect();
    }
    setDisconnect(env, null, stop);
  }

  kick(t: number, velocity: number) {
    const ctx = this.ctx;
    const osc = ctx.createOscillator();
    osc.frequency.setValueAtTime(115, t);
    osc.frequency.exponentialRampToValueAtTime(46, t + 0.1);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(velocity * 0.55, t + 0.004);
    g.gain.exponentialRampToValueAtTime(0.0008, t + 0.34);
    osc.connect(g).connect(this.buses.beat);
    osc.start(t);
    osc.stop(t + 0.4);
    osc.onended = () => g.disconnect();
  }

  hit(
    t: number,
    velocity: number,
    type: BiquadFilterType,
    freq: number,
    level: number,
    decay: number,
  ) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    filter.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(velocity * level, t + 0.004);
    g.gain.setTargetAtTime(0, t + 0.004, decay);
    src.connect(filter).connect(g).connect(this.buses.beat);
    const offset = (t * 7.31) % 0.5;
    src.start(t, offset, decay * 8 + 0.01);
    src.onended = () => {
      filter.disconnect();
      g.disconnect();
    };
  }

  pop(t: number, velocity: number, length: number) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 1400 + ((t * 977) % 2600);
    const g = ctx.createGain();
    g.gain.setValueAtTime(velocity * 0.07, t);
    g.gain.exponentialRampToValueAtTime(0.0005, t + length);
    const pan = ctx.createStereoPanner();
    pan.pan.value = -0.35;
    src.connect(filter).connect(g).connect(pan).connect(this.buses.fire);
    src.start(t, (t * 3.17) % 0.9, length + 0.01);
    src.onended = () => {
      filter.disconnect();
      g.disconnect();
      pan.disconnect();
    };
  }

  /** Tilintar distante de canecas. */
  clink(t: number, velocity: number) {
    const ctx = this.ctx;
    const base = 2100 + ((t * 431) % 900);
    const pan = ctx.createStereoPanner();
    pan.pan.value = ((t * 13) % 1.2) - 0.6;
    pan.connect(this.buses.murmur);
    for (const [mult, level] of [
      [1, 1],
      [2.76, 0.45],
    ]) {
      const osc = ctx.createOscillator();
      osc.frequency.value = base * mult;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, t);
      g.gain.linearRampToValueAtTime(velocity * 0.014 * level, t + 0.002);
      g.gain.exponentialRampToValueAtTime(0.00005, t + 0.35);
      osc.connect(g).connect(pan);
      osc.start(t);
      osc.stop(t + 0.4);
      osc.onended = () => g.disconnect();
    }
    setDisconnect(pan, null, t + 0.45);
  }

  dispose() {
    for (const { node } of this.sources) {
      try {
        node.stop();
      } catch {
        // Já parado.
      }
    }
    this.level.disconnect();
  }
}

/** Solta nós de envoltória depois que o som acaba (o contexto sabe a hora). */
function setDisconnect(node: AudioNode, next: AudioNode | null, at: number) {
  const ctx = node.context;
  const marker = ctx.createConstantSource();
  marker.offset.value = 0;
  marker.start(Math.max(ctx.currentTime, at - 0.01));
  marker.stop(at);
  marker.onended = () => {
    node.disconnect();
    next?.disconnect();
  };
}

/** Gera uma amostra fora de tempo real (para testes e para o Guilherme ouvir). */
export async function renderSample(
  ctx: OfflineAudioContext,
  seed: number,
  settings: TavernSettings = DEFAULT_SETTINGS,
) {
  const engine = new TavernEngine(ctx, seed, settings);
  engine.start(0);
  engine.ramp(volumeToGain(settings.volume), FADE_SECONDS);
  engine.scheduleUntil(ctx.length / ctx.sampleRate);
  return ctx.startRendering();
}

// ── Controle (um só por aba, fora das telas) ────────────────────────────

export type TavernSnapshot = {
  playing: boolean;
  settings: TavernSettings;
  duck: number;
  /** Estado do AudioContext, ou "none" antes do primeiro toque. */
  context: AudioContextState | "none";
};

export function createTavernController(
  options: {
    createContext?: () => AudioContext;
    storage?: StorageLike | null;
  } = {},
) {
  const storage =
    options.storage === undefined ? defaultStorage() : options.storage;
  let snapshot: TavernSnapshot = {
    playing: false,
    settings: loadSettings(storage),
    duck: 1,
    context: "none",
  };
  const listeners = new Set<() => void>();
  let ctx: AudioContext | null = null;
  let engine: TavernEngine | null = null;
  let timer: ReturnType<typeof setInterval> | null = null;
  let suspendTimer: ReturnType<typeof setTimeout> | null = null;
  const update = (patch: Partial<TavernSnapshot>) => {
    snapshot = { ...snapshot, ...patch };
    listeners.forEach((l) => l());
  };
  const target = () => volumeToGain(snapshot.settings.volume) * snapshot.duck;
  const hidden = () => typeof document !== "undefined" && document.hidden;
  const tick = () => {
    if (ctx && engine)
      engine.scheduleUntil(ctx.currentTime + lookahead(hidden()));
  };
  const stopTimer = () => {
    if (timer) clearInterval(timer);
    timer = null;
  };
  const watchContext = () => update({ context: ctx ? ctx.state : "none" });
  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    target,
    async play() {
      if (snapshot.playing) return;
      if (suspendTimer) clearTimeout(suspendTimer);
      suspendTimer = null;
      try {
        if (!ctx) {
          ctx = options.createContext
            ? options.createContext()
            : new AudioContext({ latencyHint: "playback" });
          ctx.addEventListener("statechange", watchContext);
          engine = new TavernEngine(
            ctx,
            (Date.now() ^ (Math.random() * 1e9)) >>> 0,
            snapshot.settings,
          );
          engine.start(ctx.currentTime + 0.05);
        }
        update({ playing: true });
        await ctx.resume();
        engine!.resync();
        engine!.ramp(target(), FADE_SECONDS);
        tick();
        stopTimer();
        timer = setInterval(tick, TICK_MS);
        watchContext();
      } catch {
        update({ playing: false });
      }
    },
    pause() {
      if (!snapshot.playing) return;
      update({ playing: false });
      engine?.ramp(0, FADE_SECONDS);
      if (suspendTimer) clearTimeout(suspendTimer);
      suspendTimer = setTimeout(
        () => {
          suspendTimer = null;
          if (snapshot.playing) return;
          stopTimer();
          void ctx?.suspend().then(watchContext, watchContext);
        },
        FADE_SECONDS * 1000 + 100,
      );
    },
    toggle() {
      if (snapshot.playing) this.pause();
      else void this.play();
    },
    setVolume(volume: number) {
      const settings = {
        ...snapshot.settings,
        volume: Math.min(1, Math.max(0, volume)),
      };
      update({ settings });
      saveSettings(settings, storage);
      if (snapshot.playing) engine?.ramp(target(), 0.15);
    },
    setLayer(layer: Layer, on: boolean) {
      const settings = { ...snapshot.settings, [layer]: on };
      update({ settings });
      saveSettings(settings, storage);
      engine?.setLayer(layer, on);
    },
    setDuck(duck: number) {
      if (duck === snapshot.duck) return;
      update({ duck });
      if (snapshot.playing) engine?.ramp(target(), DUCK_SECONDS);
    },
  };
}
export type TavernController = ReturnType<typeof createTavernController>;

let shared: TavernController | null = null;
/** O controle da aba, criado na primeira vez que alguém pede. */
export function tavern(): TavernController {
  if (!shared) shared = createTavernController();
  return shared;
}
