/**
 * Ficha montada (ciclo 22): o que a ficha automática guarda em guild_characters.sheet_build
 * (revisado pelo mestre) e sheet_play (o dia a dia da mesa, sem revisão).
 * A validação é a mesma de private.guild_sheet_build_check e private.guild_sheet_play_check,
 * com as mesmas mensagens; o modo de teste usa estas funções.
 */
import { skills as skillRows } from "./sheet.ts";

export type Training = "proficient" | "expert";
export type AcFormula = "armadura" | "barbaro" | "monge" | "draconico";
export type FightingStyle = "arquearia" | "defesa" | "duelismo" | "duas_armas";
export type SheetBuild = {
  /** Atributos com proficiência em resistência: 0 FOR … 5 CAR. */
  saves?: number[];
  skills?: Record<string, Training>;
  /** Faz-Tudo do Bardo: metade da proficiência no que não é treinado. */
  half_prof?: boolean;
  /** "simples", "marciais" ou o identificador do SRD de uma arma ("longsword"). */
  weapon_prof?: string[];
  armor_prof?: string[];
  ac_formula?: AcFormula;
  fighting_style?: FightingStyle | null;
  spell_ability?: number | null;
  spells_known?: string[];
  bonus?: { initiative?: number; ac?: number };
};
export type SheetPlay = {
  /** Espaços gastos por círculo, posição 0 = 1º círculo. */
  slots_used?: number[];
  prepared?: string[];
};

export const BUILD_LIMIT = 16000;
export const PLAY_LIMIT = 4000;
export const buildKeys = [
  "saves",
  "skills",
  "half_prof",
  "weapon_prof",
  "armor_prof",
  "ac_formula",
  "fighting_style",
  "spell_ability",
  "spells_known",
  "bonus",
] as const;
export const skillNames: readonly string[] = skillRows.map(([n]) => n);
export const armorKinds = ["leve", "media", "pesada", "escudo"] as const;
export const acFormulas: [AcFormula, string][] = [
  ["armadura", "Armadura (ou 10 + Destreza sem ela)"],
  ["barbaro", "Defesa sem Armadura do Bárbaro: 10 + Destreza + Constituição"],
  ["monge", "Defesa sem Armadura do Monge: 10 + Destreza + Sabedoria"],
  ["draconico", "Resiliência Dracônica: 13 + Destreza"],
];
export const fightingStyles: [FightingStyle, string, string][] = [
  ["arquearia", "Arquearia", "+2 para acertar com armas à distância."],
  ["defesa", "Defesa", "+1 na CA quando usa armadura."],
  [
    "duelismo",
    "Duelismo",
    "+2 no dano com uma arma corpo a corpo numa mão e nenhuma outra arma.",
  ],
  [
    "duas_armas",
    "Combate com Duas Armas",
    "Soma o modificador no dano do ataque da outra mão.",
  ],
];
const id = /^[a-z0-9-]{1,60}$/;
const isObject = (v: unknown): v is Record<string, unknown> =>
  !!v && typeof v === "object" && !Array.isArray(v);
const isInt = (v: unknown, lo: number, hi: number) =>
  typeof v === "number" && Number.isInteger(v) && v >= lo && v <= hi;
const bytes = (v: unknown) =>
  new TextEncoder().encode(JSON.stringify(v)).length;
const unique = (list: unknown[]) => new Set(list).size === list.length;

/** O primeiro problema da ficha montada, ou null. */
export function buildProblem(build: unknown): string | null {
  if (!isObject(build)) return "A ficha montada está em formato inválido";
  if (bytes(build) > BUILD_LIMIT)
    return "A ficha montada passa do limite de 16000 bytes";
  for (const k of Object.keys(build))
    if (!(buildKeys as readonly string[]).includes(k))
      return "Campo desconhecido na ficha: " + k;
  const b = build as Record<string, unknown>;
  if ("saves" in b) {
    const s = b.saves;
    if (
      !Array.isArray(s) ||
      s.length > 6 ||
      !s.every((v) => isInt(v, 0, 5)) ||
      !unique(s)
    )
      return "Resistências: atributos de 0 a 5, sem repetir";
  }
  if ("skills" in b) {
    if (!isObject(b.skills)) return "Perícias em formato inválido";
    for (const [k, v] of Object.entries(b.skills)) {
      if (!skillNames.includes(k)) return "Perícia desconhecida: " + k;
      if (v !== "proficient" && v !== "expert")
        return "Perícia " + k + ": proficiente ou especialista";
    }
  }
  if ("half_prof" in b && typeof b.half_prof !== "boolean")
    return "Faz-Tudo é sim ou não";
  if ("weapon_prof" in b) {
    const w = b.weapon_prof;
    if (
      !Array.isArray(w) ||
      w.length > 40 ||
      !w.every((v) => typeof v === "string" && id.test(v)) ||
      !unique(w)
    )
      return "Proficiência em armas: até 40 grupos ou armas do SRD, sem repetir";
  }
  if ("armor_prof" in b) {
    const a = b.armor_prof;
    if (
      !Array.isArray(a) ||
      !a.every((v) => (armorKinds as readonly unknown[]).includes(v)) ||
      !unique(a)
    )
      return "Proficiência em armaduras: leve, média, pesada e escudo";
  }
  if ("ac_formula" in b && !acFormulas.some(([k]) => k === b.ac_formula))
    return "Conta da CA desconhecida";
  if (
    "fighting_style" in b &&
    b.fighting_style !== null &&
    !fightingStyles.some(([k]) => k === b.fighting_style)
  )
    return "Estilo de luta desconhecido";
  if (
    "spell_ability" in b &&
    b.spell_ability !== null &&
    !isInt(b.spell_ability, 0, 5)
  )
    return "Atributo de conjuração: de 0 a 5, ou nenhum";
  if ("spells_known" in b) {
    const s = b.spells_known;
    if (
      !Array.isArray(s) ||
      s.length > 100 ||
      !s.every((v) => typeof v === "string" && id.test(v)) ||
      !unique(s)
    )
      return "Magias: até 100, pelo identificador do SRD, sem repetir";
  }
  if ("bonus" in b) {
    if (!isObject(b.bonus)) return "Bônus em formato inválido";
    for (const [k, v] of Object.entries(b.bonus)) {
      if (k !== "initiative" && k !== "ac") return "Bônus desconhecido: " + k;
      if (!isInt(v, -5, 10)) return "Os bônus vão de −5 a +10";
    }
  }
  return null;
}

/** O primeiro problema do estado de jogo, ou null. Preparadas só entre as conhecidas. */
export function playProblem(play: unknown, build: unknown): string | null {
  if (!isObject(play)) return "O estado de jogo está em formato inválido";
  if (bytes(play) > PLAY_LIMIT)
    return "O estado de jogo passa do limite de 4000 bytes";
  for (const k of Object.keys(play))
    if (k !== "slots_used" && k !== "prepared")
      return "Campo desconhecido no estado de jogo: " + k;
  if ("slots_used" in play) {
    const s = play.slots_used;
    if (!Array.isArray(s) || s.length !== 9 || !s.every((v) => isInt(v, 0, 4)))
      return "Espaços gastos: nove números de 0 a 4";
  }
  if ("prepared" in play) {
    const p = play.prepared,
      known =
        isObject(build) && Array.isArray(build.spells_known)
          ? (build.spells_known as unknown[])
          : [];
    if (
      !Array.isArray(p) ||
      p.length > 60 ||
      !p.every((v) => typeof v === "string" && id.test(v)) ||
      !unique(p)
    )
      return "Preparadas: até 60 magias, sem repetir";
    const missing = p.find((v) => !known.includes(v));
    if (missing !== undefined)
      return "Só prepara magia da ficha: " + missing + " não está nela";
  }
  return null;
}

/** A ficha já foi organizada no formato novo. */
export const hasBuild = (b: unknown): b is SheetBuild =>
  isObject(b) && Object.keys(b).length > 0;
export const emptySlots = () => Array<number>(9).fill(0);
