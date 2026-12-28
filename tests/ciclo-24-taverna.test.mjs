import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  BAR,
  BASS_HIGH,
  BASS_LOW,
  DEFAULT_SETTINGS,
  MELODY_HIGH,
  MELODY_LOW,
  PROGRESSIONS,
  KEYS,
  QUALITIES,
  STORAGE_KEY,
  TABLE_DUCK,
  VOICE_HIGH,
  VOICE_LOW,
  barsDue,
  bassNote,
  chordPitchClasses,
  createComposer,
  createTavernController,
  duckFactor,
  guideTones,
  lookahead,
  parseSettings,
  voiceChord,
  volumeToGain,
} from "../src/lib/tavernAudio.ts";

test("progressões: quatro, de quatro acordes, todos com qualidade conhecida", () => {
  assert.ok(PROGRESSIONS.length >= 3 && PROGRESSIONS.length <= 4);
  for (const p of PROGRESSIONS) {
    assert.equal(p.chords.length, 4);
    for (const c of p.chords) {
      assert.ok(c.quality in QUALITIES, c.quality);
      assert.ok(c.degree >= 0 && c.degree < 12);
      assert.equal(guideTones(0, c).length, 2);
    }
  }
});

test("vozes: dentro da extensão, com terça e sétima, sem segunda menor grave", () => {
  for (const tonic of KEYS)
    for (const p of PROGRESSIONS)
      for (const c of p.chords)
        for (const center of [52, 60, 63, 70, 78]) {
          const v = voiceChord(tonic, c, center);
          assert.ok(v.length >= 3 && v.length <= 5, `${v}`);
          assert.ok(v.every((n) => n >= VOICE_LOW && n <= VOICE_HIGH), `${v}`);
          const pcs = v.map((n) => n % 12);
          for (const g of guideTones(tonic, c)) assert.ok(pcs.includes(g), `${c.quality} ${v}`);
          const all = chordPitchClasses(tonic, c);
          assert.ok(pcs.every((pc) => all.includes(pc)), "só notas do acorde");
          for (let i = 0; i + 1 < v.length; i++) {
            assert.ok(v[i + 1] > v[i]);
            if (v[i] < 60) assert.ok(v[i + 1] - v[i] > 2, `cacho grave ${v}`);
          }
        }
});

test("baixo na região grave", () => {
  for (const tonic of KEYS)
    for (const p of PROGRESSIONS)
      for (const c of p.chords) {
        const b = bassNote(tonic, c);
        assert.ok(b >= BASS_LOW && b <= BASS_HIGH);
        assert.equal(b % 12, (tonic + c.degree) % 12);
      }
});

test("composição: mesma semente, mesma música; outra semente, outra", () => {
  const take = (seed) => {
    const c = createComposer(seed);
    return Array.from({ length: 24 }, () => c.next());
  };
  assert.deepEqual(take(42), take(42));
  assert.notDeepEqual(
    take(42).map((b) => b.events),
    take(43).map((b) => b.events),
  );
});

test("composição: eventos dentro do compasso e com intensidade válida", () => {
  for (const seed of [1, 7, 99, 2026]) {
    const c = createComposer(seed);
    for (let i = 0; i < 64; i++) {
      const bar = c.next();
      assert.equal(bar.index, i);
      assert.equal(bar.chordIndex, i % 4);
      assert.deepEqual(bar.chord, PROGRESSIONS[bar.progression].chords[i % 4]);
      assert.ok(bar.events.some((e) => e.kind === "chord"));
      assert.ok(bar.events.some((e) => e.kind === "bass"));
      for (const e of bar.events) {
        assert.ok(e.at >= 0 && e.at < BAR, `${e.kind} ${e.at}`);
        assert.ok(e.velocity > 0 && e.velocity <= 1);
        assert.ok(e.length > 0);
        if (e.kind === "melody")
          assert.ok(e.notes[0] >= MELODY_LOW && e.notes[0] <= MELODY_HIGH);
      }
      for (let j = 1; j < bar.events.length; j++)
        assert.ok(bar.events[j].at >= bar.events[j - 1].at, "em ordem");
    }
  }
});

test("composição: troca de progressão só no começo de um bloco de 8", () => {
  const c = createComposer(5);
  let last = null;
  for (let i = 0; i < 128; i++) {
    const bar = c.next();
    if (last !== null && bar.progression !== last) assert.equal(i % 8, 0);
    last = bar.progression;
  }
});

test("agenda: compassos na janela e janela maior em segundo plano", () => {
  assert.deepEqual(barsDue(10, 10.3, 3), [10]);
  assert.deepEqual(barsDue(10, 10, 3), []);
  assert.deepEqual(barsDue(10, 16.5, 3), [10, 13, 16]);
  assert.ok(lookahead(true) > lookahead(false));
  assert.ok(lookahead(false) >= 0.2 && lookahead(false) <= 0.5);
});

test("mesa: a música desce para 35% só em /mesa/:id", () => {
  assert.equal(TABLE_DUCK, 0.35);
  assert.equal(duckFactor("/mesa/abc"), 0.35);
  assert.equal(duckFactor("/mesa/abc/"), 0.35);
  assert.equal(duckFactor("/"), 1);
  assert.equal(duckFactor("/contratos/abc"), 1);
  assert.equal(duckFactor("/mesas"), 1);
});

test("volume e preferências guardadas", () => {
  assert.equal(volumeToGain(0), 0);
  assert.equal(volumeToGain(1), 1);
  assert.equal(volumeToGain(2), 1);
  assert.deepEqual(parseSettings(null), DEFAULT_SETTINGS);
  assert.deepEqual(parseSettings("{quebrado"), DEFAULT_SETTINGS);
  assert.deepEqual(parseSettings('"texto"'), DEFAULT_SETTINGS);
  assert.deepEqual(parseSettings('{"volume":3,"fire":false,"beat":"sim"}'), {
    ...DEFAULT_SETTINGS,
    volume: 1,
    fire: false,
  });
});

test("controle: começa desligado, guarda volume e camadas, tolera armazenamento quebrado", () => {
  const data = new Map();
  const storage = {
    getItem: (k) => data.get(k) ?? null,
    setItem: (k, v) => data.set(k, v),
  };
  const a = createTavernController({ storage });
  assert.equal(a.getSnapshot().playing, false);
  assert.equal(a.getSnapshot().context, "none");
  let calls = 0;
  a.subscribe(() => calls++);
  a.setVolume(0.3);
  a.setLayer("beat", false);
  a.setDuck(TABLE_DUCK);
  assert.equal(calls, 3);
  assert.ok(Math.abs(a.target() - 0.09 * 0.35) < 1e-9);
  const b = createTavernController({ storage });
  assert.equal(b.getSnapshot().settings.volume, 0.3);
  assert.equal(b.getSnapshot().settings.beat, false);
  assert.equal(b.getSnapshot().playing, false, "nunca começa tocando");
  assert.ok(data.has(STORAGE_KEY));
  const broken = {
    getItem: () => {
      throw new Error("bloqueado");
    },
    setItem: () => {
      throw new Error("cheio");
    },
  };
  const c = createTavernController({ storage: broken });
  assert.deepEqual(c.getSnapshot().settings, DEFAULT_SETTINGS);
  assert.doesNotThrow(() => c.setVolume(0.5));
});

test("sem rede nem arquivo: nada de fetch, Audio() ou caminho de áudio", () => {
  const src = readFileSync(new URL("../src/lib/tavernAudio.ts", import.meta.url), "utf8");
  assert.doesNotMatch(src, /fetch\(|new Audio\(|\.mp3|\.ogg|\.wav|decodeAudioData/);
});
