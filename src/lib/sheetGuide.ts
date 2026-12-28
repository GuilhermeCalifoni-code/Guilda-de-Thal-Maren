/**
 * Ficha automática (ciclo 22): o que o SRD diz sobre o personagem, para guiar as escolhas
 * da ficha montada. Carregado sob demanda, junto com as listas do SRD.
 */
import type { Char } from "./types";
import {
  abilities as abilityNames,
  parseSavingThrows,
  parseSkills,
  serializeSavingThrows,
  serializeSkills,
  modifier,
  type Training,
} from "./sheet.ts";
import {
  backgrounds,
  getClass,
  getRace,
  getSubrace,
  savingThrows,
  skillTraining,
  term,
  type Build,
  type Term,
} from "./srd/index.ts";
import { identify, type Known } from "./characterEvolution.ts";
import { srdItems } from "./srd/items.ts";
import { spells, type Spell, type SpellClass } from "./srd/spells.ts";
import {
  availableSpells,
  casters,
  isCaster,
  maxSpellLevel,
  subclassSpellIds,
} from "./srd/spellRules.ts";
import {
  hasBuild,
  skillNames,
  type SheetBuild,
  type SheetPlay,
} from "./sheetBuild.ts";
import type { StatsSpell } from "./stats.ts";

export type Guide = Known & { backgroundId: string | null; level: number };
const fold = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("pt-BR")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
/** Classe, raça, subclasse e antecedente reconhecidos pelo nome; fora do SRD fica null. */
export function guideOf(char: Char): Guide {
  return {
    ...identify(char),
    backgroundId:
      backgrounds.find((b) => fold(b.name) === fold(char.background ?? ""))
        ?.id ?? null,
    level: char.level,
  };
}

// Proficiências -------------------------------------------------------------
const weaponTerms: Partial<Record<Term, string>> = {
  "Simple weapons": "simples",
  "Martial weapons": "marciais",
  Battleaxe: "battleaxe",
  Handaxe: "handaxe",
  "Light hammer": "light-hammer",
  Warhammer: "warhammer",
  Longsword: "longsword",
  Shortsword: "shortsword",
  Shortbow: "shortbow",
  Longbow: "longbow",
  "Hand crossbow": "hand-crossbow",
  "Light crossbow": "light-crossbow",
  Rapier: "rapier",
  Club: "club",
  Dagger: "dagger",
  Dart: "dart",
  Javelin: "javelin",
  Mace: "mace",
  Quarterstaff: "quarterstaff",
  Scimitar: "scimitar",
  Sickle: "sickle",
  Sling: "sling",
  Spear: "spear",
};
const armorTerms: Partial<Record<Term, string>> = {
  "Light armor": "leve",
  "Medium armor": "media",
  "Heavy armor": "pesada",
  Shields: "escudo",
};
/** Do texto traduzido de volta ao identificador. "(não de metal)" do Druida conta igual. */
const fromTerms = (list: string[], map: Partial<Record<Term, string>>) =>
  list.flatMap((text) => {
    const hit = (Object.keys(map) as Term[]).find(
      (en) => text === term(en) || text.startsWith(term(en) + " "),
    );
    return hit ? [map[hit]!] : [];
  });
const uniq = <T>(list: T[]) => [...new Set(list)];
/** Armas e armaduras que classe, raça e subclasse dão. */
export function grantedProficiencies(g: Guide) {
  if (!g.classId) return { weapons: [] as string[], armor: [] as string[] };
  const c = getClass(g.classId),
    race = g.raceId ? getRace(g.raceId) : null,
    sub = race ? getSubrace(race.id, g.subraceId) : null,
    subclass =
      g.level >= c.subclassLevel
        ? c.subclasses.find((s) => s.id === g.subclassId)
        : undefined;
  return {
    weapons: uniq(
      fromTerms(
        [...c.weapons, ...(race?.weapons ?? []), ...(sub?.weapons ?? [])],
        weaponTerms,
      ),
    ),
    armor: uniq(
      fromTerms([...c.armor, ...(subclass?.armor ?? [])], armorTerms),
    ),
  };
}
/** Opções da lista de armas: os dois grupos e cada arma do SRD, com o nome da Guilda. */
export const weaponOptions: [string, string][] = [
  ["simples", "Armas simples"],
  ["marciais", "Armas marciais"],
  ...srdItems
    .filter((i) => i.effects.weapon)
    .map((i): [string, string] => [
      i.effects.srd_id!,
      i.names[0][0].toLocaleUpperCase("pt-BR") + i.names[0].slice(1),
    ])
    .sort((a, b) => a[1].localeCompare(b[1], "pt-BR")),
];
export const weaponLabel = (id: string) =>
  weaponOptions.find(([k]) => k === id)?.[1] ?? id;
export const armorLabels: Record<string, string> = {
  leve: "Armaduras leves",
  media: "Armaduras médias",
  pesada: "Armaduras pesadas",
  escudo: "Escudos",
};

// Perícias -------------------------------------------------------------------
export type SkillGuide = {
  /** Perícias que raça ou antecedente já dão. */
  granted: string[];
  /** Escolha da classe: quantas e entre quais. */
  count: number;
  options: string[];
  /** Quantas especializações o nível dá (Bardo e Ladino). */
  expertise: number;
};
export function skillGuide(g: Guide): SkillGuide {
  if (!g.classId) return { granted: [], count: 0, options: [], expertise: 0 };
  const c = getClass(g.classId),
    race = g.raceId ? getRace(g.raceId) : null,
    bg = backgrounds.find((b) => b.id === g.backgroundId);
  const granted = uniq([...(race?.skills ?? []), ...(bg?.skills ?? [])]);
  const subclass =
    g.level >= c.subclassLevel
      ? c.subclasses.find((s) => s.id === g.subclassId)
      : undefined;
  const extra = [
    ...(race?.skillChoice?.options ?? []),
    ...(subclass?.skillChoice?.options ?? []),
  ];
  return {
    granted,
    count:
      c.skillChoice.count +
      (race?.skillChoice?.count ?? 0) +
      (subclass?.skillChoice?.count ?? 0),
    options: uniq([...c.skillChoice.options, ...extra]).filter(
      (s) => !granted.includes(s),
    ),
    expertise: 2 * (c.expertiseLevels ?? []).filter((l) => l <= g.level).length,
  };
}

// Magias --------------------------------------------------------------------
export const casterOf = (g: Guide): SpellClass | null =>
  g.classId && isCaster(g.classId) ? g.classId : null;
/** Os nomes que o jogador escreveu na ficha antiga, quando batem com o SRD. */
export function spellsFromText(text: string, classId: string | null): string[] {
  const names = text
    .split(/[,;\n•]+/)
    .map((t) => fold(t.replace(/\(.*?\)/g, "")))
    .filter(Boolean);
  return uniq(
    names.flatMap((n) => {
      const hit = spells.filter((s) => fold(s.name) === n || fold(s.en) === n);
      const mine = hit.find(
        (s) => !classId || s.classes.includes(classId as SpellClass),
      );
      return mine ? [mine.id] : hit.length ? [hit[0].id] : [];
    }),
  );
}
/**
 * Quem prepara da lista inteira (Clérigo, Druida, Paladino) guarda na ficha montada a lista
 * da classe até o círculo que alcança, mais as da subclasse: a revisão do mestre fica
 * simples, e as preparadas do dia mudam sem revisão.
 */
export function autoSpells(g: Guide): string[] {
  const cls = casterOf(g);
  if (!cls || casters[cls].learns !== "prepared") return [];
  const { leveled } = availableSpells(spells, cls, g.level, g.subclassId);
  return uniq([
    ...leveled.map((s) => s.id),
    ...subclassSpellIds(g.subclassId, g.level, true),
  ]);
}
/** Sempre preparadas pela subclasse: não contam no limite. */
export const alwaysPrepared = (g: Guide) =>
  subclassSpellIds(g.subclassId, g.level, true);

// Ficha montada a partir do que existe -------------------------------------
/** Ajustes automáticos do nível: Faz-Tudo, resistências do Monge e do Ladino, lista do clérigo. */
export function syncBuild(build: SheetBuild, g: Guide): SheetBuild {
  const next: SheetBuild = { ...build };
  if (g.classId === "bard") next.half_prof = g.level >= 2;
  if (g.classId) {
    const saves = savingThrows(g.classId, g.level);
    next.saves = uniq([...(build.saves ?? []), ...saves]).sort((a, b) => a - b);
  }
  const auto = autoSpells(g);
  if (auto.length) {
    const cantrips = (build.spells_known ?? []).filter(
      (id) => spells.find((s) => s.id === id)?.level === 0,
    );
    next.spells_known = uniq([...cantrips, ...auto]).slice(0, 100);
  }
  return next;
}
const acFormulaOf = (g: Guide): SheetBuild["ac_formula"] =>
  g.classId === "barbarian"
    ? "barbaro"
    : g.classId === "monk"
      ? "monge"
      : g.subclassId === "draconic"
        ? "draconico"
        : "armadura";
/** Criação pelo assistente: a ficha montada sai das escolhas, sem texto para ler. */
export function buildFromChoices(b: Build, chosen: string[]): SheetBuild {
  const g: Guide = {
      raceId: b.raceId,
      subraceId: b.subraceId ?? null,
      classId: b.classId,
      subclassId: b.subclassId ?? null,
      backgroundId: b.backgroundId ?? null,
      level: b.level,
    },
    prof = grantedProficiencies(g),
    cls = casterOf(g);
  return syncBuild(
    {
      saves: savingThrows(b.classId, b.level),
      skills: Object.fromEntries(
        Object.entries(skillTraining(b).trained).filter(([k]) =>
          skillNames.includes(k),
        ),
      ),
      half_prof: false,
      weapon_prof: prof.weapons,
      armor_prof: prof.armor,
      ac_formula: acFormulaOf(g),
      fighting_style: null,
      spell_ability: cls ? casters[cls].ability : null,
      spells_known: uniq(chosen).slice(0, 100),
      bonus: { initiative: 0, ac: 0 },
    },
    g,
  );
}
/** Primeira abertura: a ficha montada nasce do texto antigo e da classe. */
export function defaultBuild(char: Char, g: Guide): SheetBuild {
  const d = char.sheet_details ?? {},
    skills = parseSkills(d.skills ?? "").trained,
    saves = parseSavingThrows(d.saving_throws ?? "").trained,
    prof = grantedProficiencies(g),
    cls = casterOf(g);
  const build: SheetBuild = {
    saves: abilityNames.flatMap((name, i) => (saves[name] ? [i] : [])),
    skills: Object.fromEntries(
      Object.entries(skills).filter(([k]) => skillNames.includes(k)),
    ),
    half_prof: g.classId === "bard" && g.level >= 2,
    weapon_prof: prof.weapons,
    armor_prof: prof.armor,
    ac_formula: acFormulaOf(g),
    fighting_style: null,
    spell_ability: cls ? casters[cls].ability : null,
    spells_known: spellsFromText(d.spells ?? "", cls).slice(0, 100),
    bonus: { initiative: 0, ac: 0 },
  };
  return syncBuild(build, g);
}

/** Texto antigo das perícias e resistências, refeito da ficha montada para a mesa virtual. */
export function legacyTexts(build: SheetBuild, d: Record<string, string>) {
  const skills: Training = {
    trained: { ...(build.skills ?? {}) },
    other: parseSkills(d.skills ?? "").other,
  };
  const saves: Training = {
    trained: Object.fromEntries(
      (build.saves ?? []).map((i) => [abilityNames[i], "proficient" as const]),
    ),
    other: parseSavingThrows(d.saving_throws ?? "").other,
  };
  return {
    skills: serializeSkills(skills),
    saving_throws: serializeSavingThrows(saves),
  };
}

/** As magias que entram em "Ataques": truques e as do dia (ou todas as conhecidas). */
export function attackSpells(
  build: SheetBuild,
  play: SheetPlay,
  g: Guide,
): StatsSpell[] {
  const cls = casterOf(g),
    known = build.spells_known ?? [],
    prepares = cls ? casters[cls].learns !== "known" : false,
    ready = new Set([...(play.prepared ?? []), ...alwaysPrepared(g)]);
  return known.flatMap((id) => {
    const s = spells.find((x) => x.id === id);
    if (!s?.roll || (prepares && s.level > 0 && !ready.has(id))) return [];
    return [
      {
        name: s.name,
        level: s.level,
        mode: s.roll.mode,
        save: s.roll.save,
        dice: s.roll.dice,
        damage_type: s.roll.damage_type,
        add_mod: s.roll.add_mod,
        cantrip_scale: s.roll.cantrip_scale,
      },
    ];
  });
}
export const spellModifier = (char: Char, build: SheetBuild) =>
  typeof build.spell_ability === "number"
    ? modifier(char.abilities[build.spell_ability] ?? 10)
    : 0;
export { hasBuild, spells, maxSpellLevel, type Spell };
