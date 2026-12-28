/**
 * Tabelas de conjuração do SRD 5.1 (ciclo 22): espaços por nível, truques e magias
 * conhecidas, quantas se preparam e qual o círculo mais alto ao alcance.
 * Posição 0 = nível 1 do personagem.
 */
import type { Spell, SpellClass } from "./spells.ts";

export type CasterKind = "full" | "half" | "pact";
export type Caster = {
  kind: CasterKind;
  /** Atributo de conjuração: 0 FOR … 5 CAR. */
  ability: number;
  /** "known": aprende uma lista fixa; "prepared": prepara da lista da classe; "book": grimório. */
  learns: "known" | "prepared" | "book";
  /** Nível em que começa a conjurar. */
  from: number;
};
export const casters: Record<SpellClass, Caster> = {
  bard: { kind: "full", ability: 5, learns: "known", from: 1 },
  cleric: { kind: "full", ability: 4, learns: "prepared", from: 1 },
  druid: { kind: "full", ability: 4, learns: "prepared", from: 1 },
  paladin: { kind: "half", ability: 5, learns: "prepared", from: 2 },
  ranger: { kind: "half", ability: 4, learns: "known", from: 2 },
  sorcerer: { kind: "full", ability: 5, learns: "known", from: 1 },
  warlock: { kind: "pact", ability: 5, learns: "known", from: 1 },
  wizard: { kind: "full", ability: 3, learns: "book", from: 1 },
};
export const isCaster = (classId: string): classId is SpellClass =>
  classId in casters;

/** Espaços do conjurador completo (p. 51 e seguintes), por nível e círculo. */
const fullSlots = [
  [2],
  [3],
  [4, 2],
  [4, 3],
  [4, 3, 2],
  [4, 3, 3],
  [4, 3, 3, 1],
  [4, 3, 3, 2],
  [4, 3, 3, 3, 1],
  [4, 3, 3, 3, 2],
  [4, 3, 3, 3, 2, 1],
  [4, 3, 3, 3, 2, 1],
  [4, 3, 3, 3, 2, 1, 1],
  [4, 3, 3, 3, 2, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 2, 1, 1, 1, 1],
  [4, 3, 3, 3, 3, 1, 1, 1, 1],
  [4, 3, 3, 3, 3, 2, 1, 1, 1],
  [4, 3, 3, 3, 3, 2, 2, 1, 1],
];
/** Paladino e Patrulheiro (p. 31 e 36). */
const halfSlots = [
  [],
  [2],
  [3],
  [3],
  [4, 2],
  [4, 2],
  [4, 3],
  [4, 3],
  [4, 3, 2],
  [4, 3, 2],
  [4, 3, 3],
  [4, 3, 3],
  [4, 3, 3, 1],
  [4, 3, 3, 1],
  [4, 3, 3, 2],
  [4, 3, 3, 2],
  [4, 3, 3, 3, 1],
  [4, 3, 3, 3, 1],
  [4, 3, 3, 3, 2],
  [4, 3, 3, 3, 2],
];
/** Magia de Pacto do Bruxo (p. 47): quantos espaços e de que círculo. */
const pactCount = [1, 2, 2, 2, 2, 2, 2, 2, 2, 2, 3, 3, 3, 3, 3, 3, 4, 4, 4, 4];
const pactLevel = [1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5];
/** Arcana Mística do Bruxo: uma magia de cada círculo, sem espaço do pacto. */
const arcanumAt: [number, number][] = [
  [11, 6],
  [13, 7],
  [15, 8],
  [17, 9],
];
const at = (list: number[], level: number) =>
  list[Math.max(1, Math.min(20, level)) - 1];

/** Espaços por círculo (posição 0 = 1º círculo), sempre 9 posições. */
export function slotsFor(classId: string, level: number): number[] {
  const out = Array<number>(9).fill(0);
  if (!isCaster(classId)) return out;
  const c = casters[classId];
  if (c.kind === "pact") {
    out[at(pactLevel, level) - 1] = at(pactCount, level);
    return out;
  }
  const row = (c.kind === "full" ? fullSlots : halfSlots)[
    Math.max(1, Math.min(20, level)) - 1
  ];
  row.forEach((n, i) => (out[i] = n));
  return out;
}
/** Círculo mais alto que o personagem conjura (0 = só truques ou nada). */
export function maxSpellLevel(classId: string, level: number): number {
  if (!isCaster(classId)) return 0;
  if (casters[classId].kind === "pact") return at(pactLevel, level);
  const slots = slotsFor(classId, level);
  return slots.reduce((max, n, i) => (n > 0 ? i + 1 : max), 0);
}
/**
 * Círculo do maior espaço na mesa, pelo nome da classe já sem acento. O mesmo que
 * private.guild_max_slot: classe que não conjura pelo SRD segue a tabela completa.
 */
export function tableMaxSlot(className: string, level: number): number {
  const n = Math.max(1, Math.min(20, level));
  if (/^(paladino|paladin|patrulheiro|ranger|guardiao)$/.test(className))
    return n < 2 ? 0 : Math.floor((n + 3) / 4);
  return Math.min(
    /^(bruxo|warlock)$/.test(className) ? 5 : 9,
    Math.floor((n + 1) / 2),
  );
}
/** Círculos da Arcana Mística já liberados. */
export const arcanumLevels = (classId: string, level: number) =>
  classId === "warlock"
    ? arcanumAt.filter(([l]) => l <= level).map(([, c]) => c)
    : [];

const cantripTable: Partial<Record<SpellClass, [number, number, number]>> = {
  bard: [2, 3, 4],
  cleric: [3, 4, 5],
  druid: [2, 3, 4],
  sorcerer: [4, 5, 6],
  warlock: [2, 3, 4],
  wizard: [3, 4, 5],
};
/** Truques conhecidos: a coluna muda nos níveis 4 e 10. */
export function cantripsKnown(classId: string, level: number): number {
  const row = isCaster(classId) ? cantripTable[classId] : undefined;
  if (!row) return 0;
  return level >= 10 ? row[2] : level >= 4 ? row[1] : row[0];
}
const knownTable: Partial<Record<SpellClass, number[]>> = {
  bard: [
    4, 5, 6, 7, 8, 9, 10, 11, 12, 14, 15, 15, 16, 18, 19, 19, 20, 22, 22, 22,
  ],
  ranger: [0, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11],
  sorcerer: [
    2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 12, 13, 13, 14, 14, 15, 15, 15, 15,
  ],
  warlock: [
    2, 3, 4, 5, 6, 7, 8, 9, 10, 10, 11, 11, 12, 12, 13, 13, 14, 14, 15, 15,
  ],
};
/**
 * Magias de círculo que o personagem guarda: as conhecidas (Bardo, Feiticeiro, Bruxo,
 * Patrulheiro) ou as do grimório (Mago: 6 no 1º nível e 2 a cada nível). Quem prepara
 * da lista da classe inteira não tem limite aqui: null.
 */
export function spellsKnown(classId: string, level: number): number | null {
  if (!isCaster(classId)) return 0;
  if (classId === "wizard") return 6 + 2 * (Math.max(1, level) - 1);
  const row = knownTable[classId];
  return row ? at(row, level) : null;
}
/** Quantas se preparam por dia; null para quem não prepara. Mínimo 1 (p. 17, 21, 31, 53). */
export function preparedCount(
  classId: string,
  level: number,
  abilityMod: number,
): number | null {
  if (!isCaster(classId) || casters[classId].learns === "known") return null;
  if (classId === "paladin")
    return level < 2 ? 0 : Math.max(1, abilityMod + Math.floor(level / 2));
  return Math.max(1, abilityMod + level);
}

/**
 * Magias sempre preparadas da subclasse (Domínio da Vida, Juramento de Devoção), que
 * não contam no limite, e a lista ampliada do Corruptor, que só abre opções.
 */
export const subclassSpells: Record<
  string,
  { always: boolean; byLevel: [number, string[]][] }
> = {
  life: {
    always: true,
    byLevel: [
      [1, ["bless", "cure-wounds"]],
      [3, ["lesser-restoration", "spiritual-weapon"]],
      [5, ["beacon-of-hope", "revivify"]],
      [7, ["death-ward", "guardian-of-faith"]],
      [9, ["mass-cure-wounds", "raise-dead"]],
    ],
  },
  devotion: {
    always: true,
    byLevel: [
      [3, ["protection-from-evil-and-good", "sanctuary"]],
      [5, ["lesser-restoration", "zone-of-truth"]],
      [9, ["beacon-of-hope", "dispel-magic"]],
      [13, ["freedom-of-movement", "guardian-of-faith"]],
      [17, ["commune", "flame-strike"]],
    ],
  },
  fiend: {
    always: false,
    byLevel: [
      [1, ["burning-hands", "command"]],
      [3, ["blindness-deafness", "scorching-ray"]],
      [5, ["fireball", "stinking-cloud"]],
      [7, ["fire-shield", "wall-of-fire"]],
      [9, ["flame-strike", "hallow"]],
    ],
  },
};
export const subclassSpellIds = (
  subclassId: string | null | undefined,
  level: number,
  always: boolean,
) => {
  const s = subclassId ? subclassSpells[subclassId] : undefined;
  return s && s.always === always
    ? s.byLevel.filter(([l]) => l <= level).flatMap(([, ids]) => ids)
    : [];
};

/** Magias que a classe pode escolher neste nível, com os truques à parte. */
export function availableSpells(
  list: Spell[],
  classId: string,
  level: number,
  subclassId?: string | null,
) {
  if (!isCaster(classId)) return { cantrips: [], leveled: [] };
  const max = maxSpellLevel(classId, level),
    arcana = arcanumLevels(classId, level),
    extra = new Set(subclassSpellIds(subclassId, level, false)),
    always = new Set(subclassSpellIds(subclassId, level, true));
  const mine = list.filter(
    (s) => s.classes.includes(classId) || extra.has(s.id) || always.has(s.id),
  );
  return {
    cantrips:
      cantripsKnown(classId, level) > 0
        ? mine.filter((s) => s.level === 0)
        : [],
    leveled: mine.filter(
      (s) => s.level > 0 && (s.level <= max || arcana.includes(s.level)),
    ),
  };
}

/** Quanto falta ou sobra em cada escolha de magia: o que a tela mostra como contador. */
export type SpellCounts = {
  cantrips: { chosen: number; allowed: number };
  /** Conhecidas ou do grimório; allowed null quando a classe prepara da lista toda. */
  known: { chosen: number; allowed: number | null };
  /** Preparadas hoje; null para quem não prepara. */
  prepared: { chosen: number; allowed: number } | null;
};
export function spellCounts(
  list: Spell[],
  classId: string,
  level: number,
  abilityMod: number,
  known: string[],
  prepared: string[],
  subclassId?: string | null,
): SpellCounts {
  const byId = new Map(list.map((s) => [s.id, s])),
    always = new Set(subclassSpellIds(subclassId, level, true)),
    arcana = new Set(arcanumLevels(classId, level));
  const cantrips = known.filter((id) => byId.get(id)?.level === 0).length;
  // Arcana Mística e magias sempre preparadas não contam no limite.
  const leveled = known.filter((id) => {
    const s = byId.get(id);
    return s && s.level > 0 && !always.has(id) && !arcana.has(s.level);
  }).length;
  const prep = preparedCount(classId, level, abilityMod);
  return {
    cantrips: { chosen: cantrips, allowed: cantripsKnown(classId, level) },
    known: { chosen: leveled, allowed: spellsKnown(classId, level) },
    prepared:
      prep === null
        ? null
        : {
            chosen: prepared.filter(
              (id) => (byId.get(id)?.level ?? 0) > 0 && !always.has(id),
            ).length,
            allowed: prep,
          },
  };
}
