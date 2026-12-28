/** Regras do assistente de criação. Carregado junto com ele, sob demanda. */
import {
  applyRacialBonuses,
  buildIdentity,
  buildSheetDetails,
  classSkillChoice,
  classToolChoice,
  expertiseCount,
  getClass,
  getRace,
  grantedSkills,
  languageChoice,
  raceToolChoice,
  trainedSkills,
  validateBuild,
  type AbilityIndex,
  type Build,
} from "./srd/index.ts";
import { abilities as abilityNames, signed } from "./sheet.ts";
import { spells } from "./srd/spells.ts";
import {
  availableSpells,
  casters,
  isCaster,
  spellCounts,
} from "./srd/spellRules.ts";
/** Matriz padrão da Guilda, que o servidor exige. */
export const matrix = [15, 14, 13, 12, 10, 8];
export const steps = [
  { id: "race", label: "Raça", title: "De que povo você vem?" },
  { id: "class", label: "Classe", title: "Que caminho você trilha?" },
  { id: "abilities", label: "Atributos", title: "Onde está a sua força?" },
  { id: "origin", label: "Origem", title: "Quem você foi antes da Guilda?" },
  { id: "skills", label: "Perícias", title: "O que a estrada ensinou?" },
  { id: "spells", label: "Magias", title: "Que magias você leva?" },
  { id: "review", label: "Revisão", title: "Assine o livro da Guilda" },
] as const;
export type StepId = (typeof steps)[number]["id"];
export const statKeys = [
  "hp_max",
  "armor_class",
  "initiative",
  "speed",
] as const;
export type StatKey = (typeof statKeys)[number];
export type Draft = {
  version: 1;
  step: number;
  /** Passo mais avançado já alcançado: até ele dá para ir e voltar. */
  reached: number;
  build: Build;
  /** O jogador já mexeu nos atributos; não troque pela sugestão da classe. */
  arranged: boolean;
  name: string;
  bio: string;
  /** Valores que o jogador trocou no lugar dos calculados. */
  stats: Partial<Record<StatKey, string>>;
  /** Truques e magias de 1º círculo escolhidos (ciclo 22). */
  spells?: string[];
  /** Já criado no servidor, faltando só o antecedente: não crie de novo. */
  createdId?: string;
  /**
   * Personagens que a conta tinha antes da primeira tentativa. Se a resposta se
   * perder, a próxima procura o que nasceu nela em vez de criar outro.
   */
  before?: string[];
};
/** O personagem criado numa tentativa que ficou sem resposta, se houver. */
export const lostCreation = (
  before: string[] | undefined,
  name: string,
  rows: { id: string; name: string }[],
) => before && rows.find((r) => !before.includes(r.id) && r.name === name)?.id;
export const emptyDraft = (): Draft => ({
  version: 1,
  step: 0,
  reached: 0,
  build: { raceId: "", classId: "", level: 1, abilities: [...matrix] },
  arranged: false,
  name: "",
  bio: "",
  stats: {},
});
/** Ordem sugerida pela Guilda, do atributo mais alto ao mais baixo. */
const suggestions: Record<string, AbilityIndex[]> = {
  barbarian: [0, 2, 1, 4, 5, 3],
  bard: [5, 1, 2, 4, 3, 0],
  cleric: [4, 2, 0, 5, 1, 3],
  druid: [4, 2, 1, 3, 5, 0],
  fighter: [0, 2, 1, 4, 5, 3],
  monk: [1, 4, 2, 0, 3, 5],
  paladin: [0, 5, 2, 4, 1, 3],
  ranger: [1, 4, 2, 0, 3, 5],
  rogue: [1, 2, 3, 4, 5, 0],
  sorcerer: [5, 2, 1, 4, 3, 0],
  warlock: [5, 2, 1, 4, 3, 0],
  wizard: [3, 2, 1, 4, 5, 0],
};
export function suggestedAbilities(classId: string): number[] {
  const result = [...matrix];
  suggestions[classId]?.forEach((ability, i) => {
    result[ability] = matrix[i];
  });
  return result;
}
/** Dá o valor ao atributo e devolve o antigo a quem o tinha: a matriz nunca repete. */
export function swapAbility(list: number[], index: number, value: number) {
  const other = list.indexOf(value);
  if (other < 0) return list;
  const next = [...list];
  next[other] = list[index];
  next[index] = value;
  return next;
}
/** Bônus de raça já definido, mesmo com a escolha do Meio-Elfo pela metade. */
export function bonusSoFar(build: Build): number[] {
  if (!build.raceId) return [0, 0, 0, 0, 0, 0];
  const race = getRace(build.raceId),
    subrace = race.subraces.find((s) => s.id === build.subraceId);
  return race.abilityBonuses.map(
    (v, i) =>
      v +
      (subrace?.abilityBonuses[i] ?? 0) +
      (build.raceAbilities?.includes(i as AbilityIndex)
        ? (race.abilityChoice?.amount ?? 0)
        : 0),
  );
}
export const bonusText = (bonus: number[]) =>
  bonus.every((v) => v === 1)
    ? "+1 em todos os atributos"
    : bonus
        .flatMap((v, i) => (v ? [signed(v) + " " + abilityNames[i]] : []))
        .join(", ");
export const expertiseOptions = (b: Build) => [
  ...trainedSkills(b),
  ...(b.classId === "rogue" ? getClass(b.classId).tools : []),
];
/** Ofícios da classe, sem os que a raça já dá. */
export function classToolOptions(b: Build) {
  const has = [
    ...(b.raceTools ?? []),
    ...(getRace(b.raceId).subraces.find((s) => s.id === b.subraceId)?.tools ??
      []),
  ];
  return (classToolChoice(b)?.options ?? []).filter((t) => !has.includes(t));
}
/** Tira as escolhas que deixaram de valer quando raça, classe ou origem mudam. */
export function prune(build: Build): Build {
  const b: Build = { ...build };
  if (b.raceId) {
    const race = getRace(b.raceId);
    if (!race.subraces.some((s) => s.id === b.subraceId))
      b.subraceId = race.subraces[0]?.id ?? null;
    b.raceAbilities = (b.raceAbilities ?? [])
      .filter((i) => race.abilityChoice?.options.includes(i))
      .slice(0, race.abilityChoice?.count ?? 0);
    if (b.raceId !== "dragonborn") b.raceDragon = null;
  }
  if (b.classId) {
    const c = getClass(b.classId);
    if (!c.subclasses.some((s) => s.id === b.subclassId))
      b.subclassId = c.subclassLevel <= b.level ? c.subclasses[0].id : null;
    if (b.subclassId !== "draconic") b.subclassDragon = null;
  }
  if (!b.raceId || !b.classId) return b;
  const keep = (list: string[] = [], options: string[], count: number) =>
    list.filter((v) => options.includes(v)).slice(0, count);
  const race = getRace(b.raceId),
    granted = grantedSkills(b);
  b.raceSkills = keep(
    b.raceSkills,
    (race.skillChoice?.options ?? []).filter((s) => !granted.includes(s)),
    race.skillChoice?.count ?? 0,
  );
  const skills = classSkillChoice(b);
  b.classSkills = keep(b.classSkills, skills.options, skills.count);
  b.expertise = keep(b.expertise, expertiseOptions(b), expertiseCount(b));
  const language = languageChoice(b);
  b.languages = keep(
    b.languages,
    [...language.options, ...language.withPermission],
    language.required + language.optional,
  );
  const raceTools = raceToolChoice(b);
  b.raceTools = keep(
    b.raceTools,
    raceTools?.options ?? [],
    raceTools?.count ?? 0,
  );
  b.classTools = keep(
    b.classTools,
    classToolOptions(b),
    classToolChoice(b)?.count ?? 0,
  );
  return b;
}
const stepOf = (issue: string): StepId =>
  /ancestralidade/.test(issue)
    ? "race"
    : /linhagem/.test(issue)
      ? "class"
      : issue.startsWith("Idiomas")
        ? "origin"
        : /^(Perícias|Especialização|Ferramentas)/.test(issue)
          ? "skills"
          : "abilities";
const statRules: Record<StatKey, [RegExp, string]> = {
  hp_max: [/^[1-9]\d{0,2}$/, "PV máximos: use um número de 1 a 999."],
  armor_class: [/^[1-9]\d?$/, "Classe de armadura: use um número de 1 a 99."],
  initiative: [/^[+-]?\d{1,2}$/, "Iniciativa: use um número, como +2."],
  speed: [/^.{1,20}$/, "Deslocamento: escreva algo como 9 m."],
};
/** A classe já conjura no 1º nível: o passo "Magias" aparece. */
export const castsAtCreation = (classId: string) =>
  isCaster(classId) && casters[classId].from <= 1;
/** Opções e contadores do passo "Magias", no nível 1. */
export function wizardSpells(draft: Draft) {
  const b = draft.build,
    chosen = draft.spells ?? [],
    mod = Math.floor(
      ((b.abilities[isCaster(b.classId) ? casters[b.classId].ability : 0] ??
        10) -
        10) /
        2,
    );
  if (!castsAtCreation(b.classId)) return null;
  const avail = availableSpells(spells, b.classId, b.level, b.subclassId),
    ids = new Set([...avail.cantrips, ...avail.leveled].map((s) => s.id)),
    valid = chosen.filter((x) => ids.has(x));
  return {
    avail,
    chosen: valid,
    counts: spellCounts(
      spells,
      b.classId,
      b.level,
      mod,
      valid,
      [],
      b.subclassId,
    ),
    prepares: casters[b.classId as keyof typeof casters].learns === "prepared",
  };
}
const missing = (n: number, one: string, many: string) =>
  "Magias: escolha mais " + n + " " + (n === 1 ? one : many) + ".";
const extra = (n: number, one: string, many: string) =>
  "Magias: tire " + n + " " + (n === 1 ? one : many) + ".";
/** O que falta para seguir deste passo. */
export function stepIssues(id: StepId, draft: Draft): string[] {
  const b = draft.build;
  if (id === "spells") {
    const w = b.classId ? wizardSpells(draft) : null;
    if (!w) return [];
    const out: string[] = [],
      { cantrips, known } = w.counts;
    if (cantrips.chosen < cantrips.allowed)
      out.push(
        missing(cantrips.allowed - cantrips.chosen, "truque", "truques"),
      );
    if (cantrips.chosen > cantrips.allowed)
      out.push(extra(cantrips.chosen - cantrips.allowed, "truque", "truques"));
    if (!w.prepares && known.allowed !== null) {
      if (known.chosen < known.allowed)
        out.push(missing(known.allowed - known.chosen, "magia", "magias"));
      if (known.chosen > known.allowed)
        out.push(extra(known.chosen - known.allowed, "magia", "magias"));
    }
    return out;
  }
  if (id === "race" && !b.raceId) return ["Escolha uma raça para seguir."];
  if (id === "class" && !b.classId) return ["Escolha uma classe para seguir."];
  if (id === "race")
    return b.raceId === "dragonborn" && !b.raceDragon
      ? ["Escolha o dragão da sua ancestralidade."]
      : [];
  if (!b.raceId || !b.classId) return ["Escolha primeiro a raça e a classe."];
  if (id === "review")
    return [
      ...(draft.name.trim() ? [] : ["Dê um nome ao seu personagem."]),
      ...validateBuild(b),
      ...statKeys.flatMap((key) => {
        const value = draft.stats[key];
        return value === undefined || statRules[key][0].test(value.trim())
          ? []
          : [statRules[key][1]];
      }),
    ];
  return validateBuild(b).filter((issue) => stepOf(issue) === id);
}
/** Os 20 campos da ficha, com os valores que o jogador trocou. */
export function draftDetails(draft: Draft): Record<string, string> {
  const details = buildSheetDetails(draft.build);
  for (const key of statKeys) {
    const value = draft.stats[key];
    if (value !== undefined) details[key] = value.trim();
  }
  details.hp_current = details.hp_max;
  return details;
}
export function creationPayload(draft: Draft) {
  const b = draft.build,
    identity = buildIdentity(b),
    final = applyRacialBonuses(
      b.abilities,
      b.raceId,
      b.subraceId,
      b.raceAbilities,
    );
  return {
    /** character_create: o servidor confere a matriz e soma o bônus. */
    create: {
      name: draft.name.trim(),
      ancestry: identity.ancestry,
      class_name: identity.class_name,
      bio: draft.bio.trim(),
      abilities: b.abilities,
      bonus: final.map((v, i) => v - b.abilities[i]),
      details: draftDetails(draft),
    },
    /** Campos que só character_edit grava. */
    background: identity.background,
    subclass: identity.subclass,
  };
}
type Store = Pick<Storage, "getItem">;
/** Rascunho salvo, ou um novo se não houver ou não servir mais. */
export function readDraft(key: string, store?: Store): Draft {
  try {
    const saved = JSON.parse(store?.getItem(key) ?? "null") as Draft | null;
    if (!saved || saved.version !== 1) return emptyDraft();
    const draft = { ...emptyDraft(), ...saved },
      sorted = [...draft.build.abilities].sort((a, b) => b - a);
    if (
      sorted.join() !== matrix.join() ||
      draft.build.level !== 1 ||
      typeof draft.name !== "string" ||
      typeof draft.bio !== "string" ||
      !steps[draft.step] ||
      !steps[draft.reached]
    )
      return emptyDraft();
    // Lança erro se raça ou classe saiu do catálogo.
    return { ...draft, build: prune(draft.build) };
  } catch {
    return emptyDraft();
  }
}
