/**
 * Regras do assistente de personagem: funções puras sobre o catálogo do SRD 5.1.
 * Personagem de uma classe só. Os números citam a página do PDF.
 */
import {
  abilities as abilityNames,
  modifier,
  serializeSavingThrows,
  serializeSkills,
  signed,
  type Training,
} from "../sheet.ts";
import { sheetFields } from "../rules.ts";
import { backgrounds, dragons, races } from "./races.ts";
import { classes } from "./classes.ts";
import {
  CAR,
  CON,
  DES,
  FOR,
  SAB,
  exoticLanguages,
  standardLanguages,
} from "./common.ts";
import type {
  AbilityIndex,
  Build,
  Feature,
  SkillChoice,
  ToolChoice,
} from "./types.ts";
export const MAX_LEVEL = 20;
/** Bônus de proficiência por nível, posição 0 = nível 1 (p. 56). */
export const proficiencyTable = [
  2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 6, 6, 6, 6,
];
/** Teto comum de atributo de aventureiro (p. 56 e 76). */
const ABILITY_CAP = 20;
/** Escolha nossa: abaixo de 3, o valor fixo do d6 faria o PV cair ao subir de nível. */
const ABILITY_FLOOR = 3;
const pick = <T extends { id: string }>(
  list: T[],
  id: string,
  what: string,
): T => {
  const found = list.find((item) => item.id === id);
  if (!found) throw new Error(what + " fora do catálogo: " + id);
  return found;
};
export const getRace = (id: string) => pick(races, id, "Raça");
export const getClass = (id: string) => pick(classes, id, "Classe");
export const getSubrace = (raceId: string, id?: string | null) =>
  id ? pick(getRace(raceId).subraces, id, "Sub-raça") : null;
export const getSubclass = (classId: string, id?: string | null) =>
  id ? pick(getClass(classId).subclasses, id, "Subclasse") : null;
export const getBackground = (id?: string | null) =>
  id ? pick(backgrounds, id, "Antecedente") : null;
export const getDragon = (id?: string | null) =>
  id ? pick(dragons, id, "Dragão") : null;
const checkLevel = (level: number) => {
  if (!Number.isInteger(level) || level < 1 || level > MAX_LEVEL)
    throw new Error("O nível precisa ser um número inteiro de 1 a 20.");
};
export const proficiencyAt = (level: number) => {
  checkLevel(level);
  return proficiencyTable[level - 1];
};
/** Subclasse já em vigor no nível do personagem. */
const activeSubclass = (b: Build) =>
  b.level >= getClass(b.classId).subclassLevel
    ? getSubclass(b.classId, b.subclassId)
    : null;

// Atributos ---------------------------------------------------------------
/** Soma os bônus de raça e sub-raça. Não altera a lista recebida. */
export function applyRacialBonuses(
  base: number[],
  raceId: string,
  subraceId?: string | null,
  chosen: AbilityIndex[] = [],
): number[] {
  if (base.length !== 6) throw new Error("São necessários os seis atributos.");
  const race = getRace(raceId),
    subrace = getSubrace(raceId, subraceId),
    choice = race.abilityChoice;
  if (
    chosen.length !== (choice?.count ?? 0) ||
    new Set(chosen).size !== chosen.length ||
    chosen.some((i) => !choice?.options.includes(i))
  )
    throw new Error(
      choice
        ? "Escolha " +
            choice.count +
            " atributos diferentes para o bônus de " +
            race.name +
            ", sem repetir " +
            abilityNames[CAR] +
            "."
        : race.name + " não tem bônus de atributo à escolha.",
    );
  return base.map(
    (score, i) =>
      score +
      race.abilityBonuses[i] +
      (subrace?.abilityBonuses[i] ?? 0) +
      (chosen.includes(i as AbilityIndex) ? choice!.amount : 0),
  );
}
/** Atributos finais: base, raça, aumentos por nível e Campeão Primitivo. */
export function finalAbilities(b: Build): number[] {
  checkLevel(b.level);
  const result = applyRacialBonuses(
    b.abilities,
    b.raceId,
    b.subraceId,
    b.raceAbilities,
  );
  const levels = getClass(b.classId).abilityIncreaseLevels,
    used = new Set<number>();
  for (const step of [...(b.abilityIncreases ?? [])].sort(
    (x, y) => x.level - y.level,
  )) {
    if (step.level > b.level) continue;
    if (!levels.includes(step.level) || used.has(step.level))
      throw new Error(
        "Não há aumento de atributo disponível no nível " + step.level + ".",
      );
    used.add(step.level);
    if (step.abilities.length !== 2)
      throw new Error(
        "Cada aumento soma 2 em um atributo ou 1 em dois atributos.",
      );
    for (const i of step.abilities) {
      if (result[i] === undefined) throw new Error("Atributo desconhecido.");
      if (result[i] >= ABILITY_CAP)
        throw new Error(abilityNames[i] + " não pode passar de 20.");
      result[i] += 1;
    }
  }
  // Campeão Primitivo: +4 em Força e Constituição, até 24 (p. 9).
  if (b.classId === "barbarian" && b.level === MAX_LEVEL)
    for (const i of [FOR, CON]) result[i] = Math.min(24, result[i] + 4);
  return result;
}

// PV, CA, iniciativa e deslocamento ----------------------------------------
/** PV extra por nível: Robustez Anã (p. 4) e Resiliência Dracônica (p. 45). */
export const hitPointBonusPerLevel = (b: Build) =>
  (getSubrace(b.raceId, b.subraceId)?.hpPerLevel ?? 0) +
  (activeSubclass(b)?.hpPerLevel ?? 0);
/**
 * PV máximos pelo valor fixo: dado cheio no nível 1, fixo da classe depois,
 * mais Constituição em todos os níveis. A Constituição atual vale desde o
 * nível 1 (p. 56 e 81). O SRD não traz mínimo de PV por nível.
 */
export function maxHitPoints(
  classId: string,
  level: number,
  constitution: number,
  bonusPerLevel = 0,
): number {
  checkLevel(level);
  const c = getClass(classId);
  return (
    c.hitDie +
    c.hpFixed * (level - 1) +
    (modifier(constitution) + bonusPerLevel) * level
  );
}
export const buildHitPoints = (b: Build) =>
  maxHitPoints(
    b.classId,
    b.level,
    finalAbilities(b)[CON],
    hitPointBonusPerLevel(b),
  );
export type Gear = {
  armor?: "none" | "light" | "medium" | "heavy";
  shield?: boolean;
};
/** CA sem armadura. O escudo soma 2 (p. 63) e anula a defesa do Monge (p. 26). */
export function unarmoredArmorClass(b: Build, shield = false): number {
  const mod = finalAbilities(b).map(modifier),
    bonus = shield ? 2 : 0;
  // Bárbaro (p. 8)
  if (b.classId === "barbarian") return 10 + mod[DES] + mod[CON] + bonus;
  // Monge (p. 26)
  if (b.classId === "monk" && !shield) return 10 + mod[DES] + mod[SAB];
  // Resiliência Dracônica (p. 45)
  if (activeSubclass(b)?.id === "draconic") return 13 + mod[DES] + bonus;
  return 10 + mod[DES] + bonus;
}
/**
 * Iniciativa é um teste de Destreza (p. 90). Por isso entram Faz-Tudo do Bardo
 * (p. 12, metade para baixo) e Atleta Notável do Campeão (p. 25, para cima).
 */
export function initiativeBonus(b: Build): number {
  const base = modifier(finalAbilities(b)[DES]),
    half = proficiencyAt(b.level) / 2;
  if (b.classId === "bard" && b.level >= 2) return base + Math.floor(half);
  if (activeSubclass(b)?.id === "champion" && b.level >= 7)
    return base + Math.ceil(half);
  return base;
}
/** Deslocamento em pés, com Movimento Rápido (p. 9) e o do Monge (p. 26). */
export function speedFeet(b: Build, gear: Gear = {}): number {
  checkLevel(b.level);
  const armor = gear.armor ?? "none";
  let speed = getRace(b.raceId).speedFeet;
  if (b.classId === "barbarian" && b.level >= 5 && armor !== "heavy")
    speed += 10;
  if (b.classId === "monk" && b.level >= 2 && armor === "none" && !gear.shield)
    speed += 10 + 5 * Math.floor((b.level - 2) / 4);
  return speed;
}
/** 5 pés viram 1,5 m, a conversão que a Guilda já usa ("9 m"). */
export const formatSpeed = (feet: number) =>
  String((feet * 3) / 10).replace(".", ",") + " m";

// Perícias, resistências, idiomas e ferramentas ------------------------------
const uniq = (list: string[]) => [...new Set(list)];
/** Perícias que raça e antecedente já dão, sem escolha. */
export const grantedSkills = (b: Build) =>
  uniq([
    ...(getRace(b.raceId).skills ?? []),
    ...(getBackground(b.backgroundId)?.skills ?? []),
  ]);
/** Perícias que a classe permite, tirando as que o personagem já tem. */
export function classSkillChoice(b: Build): SkillChoice {
  const taken = new Set([...grantedSkills(b), ...(b.raceSkills ?? [])]),
    { count, options } = getClass(b.classId).skillChoice;
  return { count, options: options.filter((s) => !taken.has(s)) };
}
export const trainedSkills = (b: Build) =>
  uniq([
    ...grantedSkills(b),
    ...(b.raceSkills ?? []),
    ...(b.classSkills ?? []),
    ...(activeSubclass(b)?.skillChoice ? (b.subclassSkills ?? []) : []),
  ]);
/** Quantas especializações o personagem já deveria ter (p. 13 e 39). */
export const expertiseCount = (b: Build) =>
  2 *
  (getClass(b.classId).expertiseLevels ?? []).filter((l) => l <= b.level)
    .length;
export function skillTraining(b: Build): Training {
  const expert = new Set(b.expertise ?? []);
  return {
    trained: Object.fromEntries(
      trainedSkills(b).map((s) => [
        s,
        expert.has(s) ? ("expert" as const) : ("proficient" as const),
      ]),
    ),
    other: "",
  };
}
/** Resistências treinadas, com Alma de Diamante (p. 28) e Mente Escorregadia (p. 40). */
export function savingThrows(classId: string, level: number): AbilityIndex[] {
  checkLevel(level);
  if (classId === "monk" && level >= 14) return [0, 1, 2, 3, 4, 5];
  const list = [...getClass(classId).savingThrows];
  if (classId === "rogue" && level >= 15) list.push(SAB);
  return list.sort((a, b) => a - b);
}
export const grantedLanguages = (b: Build) =>
  uniq([
    ...getRace(b.raceId).languages,
    ...(getClass(b.classId).languages ?? []),
    ...(activeSubclass(b)?.languages ?? []),
  ]);
/** Idiomas à escolha: `required` precisa preencher; `optional` vem de inimigos favoritos. */
export function languageChoice(b: Build) {
  const granted = new Set(grantedLanguages(b));
  return {
    required:
      getRace(b.raceId).extraLanguages +
      (getSubrace(b.raceId, b.subraceId)?.extraLanguages ?? 0) +
      (getBackground(b.backgroundId)?.extraLanguages ?? 0),
    optional:
      b.classId === "ranger"
        ? [1, 6, 14].filter((l) => l <= b.level).length
        : 0,
    options: standardLanguages.filter((l) => !granted.has(l)),
    /** Só com permissão do mestre (p. 59). */
    withPermission: exoticLanguages.filter((l) => !granted.has(l)),
  };
}
export const raceToolChoice = (b: Build): ToolChoice | null =>
  getRace(b.raceId).toolChoice ?? null;
export const classToolChoice = (b: Build): ToolChoice | null =>
  getClass(b.classId).toolChoice ?? null;
/** Armaduras, armas e ferramentas; a especialização em ferramenta vai marcada. */
export function proficiencies(b: Build): string[] {
  const race = getRace(b.raceId),
    subrace = getSubrace(b.raceId, b.subraceId),
    c = getClass(b.classId),
    expert = new Set(b.expertise ?? []);
  const weapons = uniq([
    ...c.weapons,
    ...(race.weapons ?? []),
    ...(subrace?.weapons ?? []),
  ]);
  const tools = uniq([
    ...c.tools,
    ...(subrace?.tools ?? []),
    ...(b.raceTools ?? []),
    ...(b.classTools ?? []),
  ]).map((t) => (expert.has(t) ? t + " (especialista)" : t));
  return [
    ...uniq([...c.armor, ...(activeSubclass(b)?.armor ?? [])]),
    ...weapons,
    ...tools,
  ];
}

// Características ------------------------------------------------------------
const withDragon = (b: Build, list: Feature[]) =>
  list.map((item) => {
    const dragon = getDragon(
      item.en === "Draconic Ancestry"
        ? b.raceDragon
        : item.en === "Dragon Ancestor"
          ? b.subclassDragon
          : null,
    );
    if (!dragon) return item;
    const detail =
      "Dragão: " +
      dragon.name +
      ", dano: " +
      dragon.damage +
      (item.en === "Draconic Ancestry"
        ? ", sopro em " +
          dragon.breath +
          " (resistência de " +
          abilityNames[dragon.save] +
          ")"
        : "") +
      ".";
    return { ...item, summary: item.summary + " " + detail };
  });
/** Tudo o que o personagem tem até o nível atual, da raça à subclasse. */
export function featuresUpTo(b: Build): Feature[] {
  checkLevel(b.level);
  const upTo = (list: Feature[] = []) => list.filter((f) => f.level <= b.level);
  return withDragon(b, [
    ...upTo(getRace(b.raceId).traits),
    ...upTo(getSubrace(b.raceId, b.subraceId)?.traits),
    ...upTo(getBackground(b.backgroundId)?.traits),
    ...upTo(getClass(b.classId).features),
    ...upTo(activeSubclass(b)?.features),
  ]);
}

// Conferência das escolhas ---------------------------------------------------
/** O que falta ou está errado nas escolhas, em frases para a tela. Vazio = tudo certo. */
export function validateBuild(b: Build): string[] {
  const issues: string[] = [];
  const attempt = (run: () => void) => {
    try {
      run();
      return true;
    } catch (e) {
      issues.push(e instanceof Error ? e.message : String(e));
      return false;
    }
  };
  // Sem catálogo ou nível válido, o resto não tem como ser conferido.
  if (
    !attempt(() => {
      checkLevel(b.level);
      getSubrace(b.raceId, b.subraceId);
      getRace(b.raceId);
      getSubclass(b.classId, b.subclassId);
      getClass(b.classId);
      getBackground(b.backgroundId);
      getDragon(b.raceDragon);
      getDragon(b.subclassDragon);
    })
  )
    return issues;
  const race = getRace(b.raceId),
    c = getClass(b.classId),
    subclass = activeSubclass(b);
  if (
    b.abilities.length !== 6 ||
    b.abilities.some(
      (v) => !Number.isInteger(v) || v < ABILITY_FLOOR || v > ABILITY_CAP,
    )
  )
    issues.push("Preencha os seis atributos com valores de 3 a 20.");
  else
    attempt(() => {
      const withRace = applyRacialBonuses(
        b.abilities,
        b.raceId,
        b.subraceId,
        b.raceAbilities,
      );
      withRace.forEach((v, i) => {
        if (v > ABILITY_CAP)
          issues.push(
            abilityNames[i] + " passa de 20 com o bônus de " + race.name + ".",
          );
      });
      finalAbilities(b);
    });
  if (race.subraces.length && !b.subraceId)
    issues.push("Escolha a sub-raça de " + race.name + ".");
  if (b.level >= c.subclassLevel && !b.subclassId)
    issues.push("Escolha: " + c.subclassLabel + ".");
  if (b.raceId === "dragonborn" && !b.raceDragon)
    issues.push("Escolha o dragão da sua ancestralidade.");
  if (subclass?.id === "draconic" && !b.subclassDragon)
    issues.push("Escolha o dragão da sua linhagem.");
  const choices = (
    label: string,
    chosen: string[] = [],
    count: number,
    options: string[],
  ) => {
    if (chosen.length !== count || new Set(chosen).size !== chosen.length)
      issues.push(label + ": escolha " + count + ", sem repetir.");
    const wrong = chosen.filter((v) => !options.includes(v));
    if (wrong.length)
      issues.push(label + ": não disponível: " + wrong.join(", ") + ".");
  };
  const granted = new Set(grantedSkills(b)),
    free = (options: string[], ...taken: (string[] | undefined)[]) => {
      const used = new Set([...granted, ...taken.flatMap((t) => t ?? [])]);
      return options.filter((s) => !used.has(s));
    };
  choices(
    "Perícias de raça",
    b.raceSkills,
    race.skillChoice?.count ?? 0,
    free(race.skillChoice?.options ?? []),
  );
  const fromClass = classSkillChoice(b);
  choices(
    "Perícias de classe",
    b.classSkills,
    fromClass.count,
    fromClass.options,
  );
  if (subclass?.skillChoice)
    choices(
      "Perícias de subclasse",
      b.subclassSkills,
      subclass.skillChoice.count,
      free(subclass.skillChoice.options, b.raceSkills, b.classSkills),
    );
  choices("Especialização", b.expertise, expertiseCount(b), [
    ...trainedSkills(b),
    ...(b.classId === "rogue" ? c.tools : []),
  ]);
  const raceTools = raceToolChoice(b),
    classTools = classToolChoice(b),
    fixedTools = [
      ...c.tools,
      ...(getSubrace(b.raceId, b.subraceId)?.tools ?? []),
    ];
  choices(
    "Ferramentas de raça",
    b.raceTools,
    raceTools?.count ?? 0,
    raceTools?.options ?? [],
  );
  choices(
    "Ferramentas de classe",
    b.classTools,
    classTools?.count ?? 0,
    (classTools?.options ?? []).filter(
      (t) => !fixedTools.includes(t) && !b.raceTools?.includes(t),
    ),
  );
  const language = languageChoice(b),
    chosen = b.languages ?? [];
  if (
    chosen.length < language.required ||
    chosen.length > language.required + language.optional ||
    new Set(chosen).size !== chosen.length
  )
    issues.push(
      "Idiomas: escolha " +
        (language.optional
          ? "de " +
            language.required +
            " a " +
            (language.required + language.optional)
          : language.required) +
        ", sem repetir.",
    );
  const unknown = chosen.filter(
    (l) => ![...language.options, ...language.withPermission].includes(l),
  );
  if (unknown.length)
    issues.push("Idiomas: não disponível: " + unknown.join(", ") + ".");
  return issues;
}

// Subir de nível -------------------------------------------------------------
type Change<T> = { before: T; after: T };
export type LevelUp = {
  from: number;
  to: number;
  hitPoints: Change<number> & { gain: number };
  proficiency: Change<number>;
  armorClass: Change<number>;
  initiative: Change<number>;
  speedFeet: Change<number>;
  abilities: Change<number[]>;
  /** Características novas ou melhoradas neste nível. */
  features: Feature[];
  /** Colunas da tabela da classe que mudaram, como Dano de Fúria. */
  scales: (Change<string> & { name: string })[];
  newSavingThrows: AbilityIndex[];
  /** Escolhas que o jogador precisa fazer. */
  choices: {
    abilityIncrease: boolean;
    subclass: boolean;
    subclassSkills: number;
    expertise: number;
    optionalLanguage: boolean;
  };
  /** Começa a conjurar neste nível. */
  startsSpellcasting: boolean;
  /** Já conjura: vale conferir magias e espaços à mão. */
  castsSpells: boolean;
};
/**
 * O que muda do nível N para N+1. `next` leva as escolhas novas (aumento de
 * atributo, subclasse); sem elas, a prévia mostra só o que é automático.
 */
export function levelUpChanges(
  current: Build,
  next: Partial<Omit<Build, "level" | "raceId" | "classId">> = {},
): LevelUp {
  checkLevel(current.level);
  if (current.level === MAX_LEVEL)
    throw new Error("O personagem já está no nível máximo.");
  const target: Build = { ...current, ...next, level: current.level + 1 },
    c = getClass(current.classId),
    change = <T>(read: (b: Build) => T): Change<T> => ({
      before: read(current),
      after: read(target),
    }),
    hp = change(buildHitPoints),
    choosesSubclass = target.level === c.subclassLevel,
    has = (b: Build) => new Set(savingThrows(b.classId, b.level));
  const before = has(current);
  return {
    from: current.level,
    to: target.level,
    hitPoints: { ...hp, gain: hp.after - hp.before },
    proficiency: change((b) => proficiencyAt(b.level)),
    armorClass: change((b) => unarmoredArmorClass(b)),
    initiative: change(initiativeBonus),
    speedFeet: change((b) => speedFeet(b)),
    abilities: change(finalAbilities),
    features: featuresUpTo(target).filter((f) => f.level === target.level),
    scales: c.scales.flatMap(({ name, values }) => {
      const from = values[current.level - 1],
        to = values[target.level - 1];
      return from === to ? [] : [{ name, before: from, after: to }];
    }),
    newSavingThrows: [...has(target)].filter((i) => !before.has(i)),
    choices: {
      abilityIncrease: c.abilityIncreaseLevels.includes(target.level),
      subclass: choosesSubclass,
      subclassSkills: choosesSubclass
        ? (activeSubclass(target)?.skillChoice?.count ?? 0)
        : 0,
      expertise: expertiseCount(target) - expertiseCount(current),
      optionalLanguage:
        languageChoice(target).optional > languageChoice(current).optional,
    },
    startsSpellcasting: c.spellcasting?.level === target.level,
    castsSpells: !!c.spellcasting && c.spellcasting.level <= target.level,
  };
}

// Ficha ----------------------------------------------------------------------
/** Campos que o assistente não calcula: entram como o jogador escreveu. */
export type SheetTexts = Partial<
  Record<
    | "feats"
    | "spells"
    | "spell_slots"
    | "equipment"
    | "alignment"
    | "appearance"
    | "personality"
    | "ideals"
    | "bonds"
    | "flaws",
    string
  >
>;
const FIELD_LIMIT = 4000;
/** Lista de características; sem os resumos se não couber no campo. */
function featuresText(list: Feature[]) {
  const line = (f: Feature) => f.name + " (nível " + f.level + ")",
    full = list.map((f) => line(f) + ": " + f.summary).join("\n");
  return full.length <= FIELD_LIMIT ? full : list.map(line).join("\n");
}
/**
 * Monta os 20 campos de sheet_details, nem um a mais: o editor e o servidor
 * recusam campo desconhecido. Sem `hpCurrent`, os PV começam cheios.
 */
export function buildSheetDetails(
  b: Build,
  options: {
    texts?: SheetTexts;
    shield?: boolean;
    /** CA informada quando o personagem usa armadura. */
    armorClass?: number;
    armor?: Gear["armor"];
    hpCurrent?: number;
  } = {},
): Record<string, string> {
  const issues = validateBuild(b);
  if (issues.length) throw new Error(issues.join(" "));
  const hp = buildHitPoints(b),
    background = getBackground(b.backgroundId),
    { texts = {}, shield = false } = options;
  const values: Record<string, string> = {
    equipment: background?.equipment ?? "",
    ...texts,
    hp_current: String(Math.min(options.hpCurrent ?? hp, hp)),
    hp_max: String(hp),
    armor_class: String(options.armorClass ?? unarmoredArmorClass(b, shield)),
    initiative: signed(initiativeBonus(b)),
    speed: formatSpeed(speedFeet(b, { armor: options.armor, shield })),
    saving_throws: serializeSavingThrows({
      trained: Object.fromEntries(
        savingThrows(b.classId, b.level).map((i) => [
          abilityNames[i],
          "proficient" as const,
        ]),
      ),
      other: "",
    }),
    skills: serializeSkills(skillTraining(b)),
    proficiencies: proficiencies(b).join(", "),
    languages: uniq([...grantedLanguages(b), ...(b.languages ?? [])]).join(
      ", ",
    ),
    features: featuresText(featuresUpTo(b)),
  };
  const details = Object.fromEntries(
    sheetFields.map(([key]) => [key, values[key] ?? ""]),
  );
  const long = sheetFields.find(([key]) => details[key].length > FIELD_LIMIT);
  if (long) throw new Error(long[1] + ": o texto passa de 4.000 caracteres.");
  return details;
}
/** Nomes que vão em ancestry, class_name, subclass e background do personagem. */
export const buildIdentity = (b: Build) => ({
  ancestry: getSubrace(b.raceId, b.subraceId)?.name ?? getRace(b.raceId).name,
  class_name: getClass(b.classId).name,
  subclass: activeSubclass(b)?.name ?? "",
  background: getBackground(b.backgroundId)?.name ?? "",
});
