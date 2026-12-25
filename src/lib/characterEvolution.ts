/** O que a evolução muda na ficha. Carregado junto com a tela, sob demanda. */
import type { Char } from "./types";
import type { Basis } from "./evolutionBasis.ts";
import {
  buildHitPoints,
  classes,
  featuresUpTo,
  formatSpeed,
  getClass,
  getRace,
  getSubrace,
  initiativeBonus,
  proficiencyAt,
  races,
  savingThrows,
  speedFeet,
  unarmoredArmorClass,
  type AbilityIndex,
  type Build,
  type Feature,
} from "./srd/index.ts";
import {
  abilities as abilityNames,
  parseSavingThrows,
  serializeSavingThrows,
  signed,
} from "./sheet.ts";
const FIELD_LIMIT = 4000;
/** Ignora acento, hífen, maiúscula e gênero: "Anã da Colina" acha "Anão da Colina". */
const stem = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z]+/g, " ")
    .trim()
    .split(" ")
    .map((word) => (/^anao?$/.test(word) ? "an" : word.replace(/[ao]$/, "")))
    .join(" ");
const same = (a: string, b: string) => stem(a) === stem(b);
export type Known = {
  raceId: string | null;
  subraceId: string | null;
  classId: string | null;
  subclassId: string | null;
};
/** Reconhece o que o jogador escreveu. Fora do catálogo fica null e segue à mão. */
export function identify(
  char: Pick<Char, "ancestry" | "class_name" | "subclass"> & {
    ability_increases?: Record<string, number[]>;
  },
): Known {
  const text = char.ancestry ?? "",
    withSubrace = races.find((r) => r.subraces.some((s) => same(s.name, text))),
    race = withSubrace ?? races.find((r) => same(r.name, text)),
    c = classes.find(
      (x) =>
        same(x.name, char.class_name ?? "") ||
        (x.id === "monk" && stem(char.class_name ?? "") === "monj"),
    );
  const applied = char.ability_increases?.race;
  const subrace =
    race?.subraces.find((s) => same(s.name, text)) ??
    // "Anão" que já recebeu o bônus do Anão da Colina é da Colina.
    race?.subraces.find((s) =>
      applied?.every(
        (v, i) => v === race.abilityBonuses[i] + s.abilityBonuses[i],
      ),
    );
  return {
    raceId: race?.id ?? null,
    subraceId: subrace?.id ?? null,
    classId: c?.id ?? null,
    subclassId:
      c?.subclasses.find((s) => same(s.name, char.subclass ?? ""))?.id ?? null,
  };
}
/** Ponte para as funções do SRD, que somam a raça a partir do valor de base. */
function buildAt(known: Known, basis: Basis): Build | null {
  if (!known.classId) return null;
  const race = getRace(known.raceId ?? "human"),
    subrace = getSubrace(race.id, known.subraceId),
    raceAbilities = race.abilityChoice?.options.slice(
      0,
      race.abilityChoice.count,
    );
  return {
    raceId: race.id,
    subraceId: known.subraceId,
    classId: known.classId,
    subclassId: known.subclassId,
    level: basis.level,
    raceAbilities,
    abilities: basis.abilities.map(
      (v, i) =>
        v -
        race.abilityBonuses[i] -
        (subrace?.abilityBonuses[i] ?? 0) -
        (raceAbilities?.includes(i as AbilityIndex)
          ? race.abilityChoice!.amount
          : 0),
    ),
  };
}
/** Aumentos de nível que o personagem já alcançou e o servidor ainda não tem. */
export function pendingIncreases(char: Char, known: Known): number[] {
  if (!char.ability_increases || !known.classId) return [];
  return getClass(known.classId).abilityIncreaseLevels.filter(
    (l) => l <= char.level && !(String(l) in char.ability_increases!),
  );
}
export const canApplyRace = (char: Char, known: Known) =>
  !!known.raceId && !!char.ability_increases && !char.ability_increases.race;
/** [2, 2] vira +2 em Constituição; [0, 2], +1 em Força e em Constituição. */
export function bonusOf(points: number[]): number[] {
  const bonus = [0, 0, 0, 0, 0, 0];
  for (const i of points) bonus[i] += 1;
  return bonus;
}
export const addBonus = (scores: number[], bonus: number[]) =>
  scores.map((v, i) => v + bonus[i]);
/** Os atributos de `from` mais os aumentos que o jogador disse já contar nos PV. */
export const countedAbilities = (
  from: Basis,
  sources: string[],
  increases: Record<string, number[]>,
) =>
  [...new Set(sources)].reduce(
    (scores, s) => (increases[s] ? addBonus(scores, increases[s]) : scores),
    from.abilities,
  );
const featureKey = (f: Feature) => f.name + " (nível " + f.level + ")";
export type Row = { label: string; before: string; after: string };
export type Evolution = {
  /** Cálculo não disponível: classe fora do catálogo. */
  manual: boolean;
  rows: Row[];
  features: Feature[];
  /** O que o jogador precisa conferir ou escolher na ficha. */
  todo: string[];
  details: Record<string, string>;
};
/**
 * Compara o personagem anotado em `basis` com o de agora e aplica só a diferença
 * sobre a ficha recebida. Texto do jogador nunca é trocado: características vão
 * para o fim do campo, e valor diferente do calculado fica como está.
 */
export function evolve(
  known: Known,
  basis: Basis,
  now: Basis,
  current: Record<string, string>,
  /** Atributos que os PV da ficha já contam; por padrão, os de `basis`. */
  inHitPoints: number[] = basis.abilities,
): Evolution {
  const details = { ...current },
    rows: Row[] = [],
    todo: string[] = [];
  const old = buildAt(known, basis),
    next = buildAt(known, now);
  if (proficiencyAt(basis.level) !== proficiencyAt(now.level))
    rows.push({
      label: "Proficiência",
      before: signed(proficiencyAt(basis.level)),
      after: signed(proficiencyAt(now.level)),
    });
  if (!old || !next)
    return {
      manual: true,
      rows,
      features: [],
      todo: ["Atualize na ficha os PV e as características que mudaram."],
      details,
    };
  const c = getClass(next.classId);
  // PV: soma o ganho ao que está na ficha, que pode ter dado rolado ou dano sofrido.
  const gain =
      buildHitPoints(next) -
      buildHitPoints(
        buildAt(known, { level: basis.level, abilities: inHitPoints })!,
      ),
    number = (key: string) => {
      const text = (current[key] ?? "").trim();
      return /^\d+$/.test(text) ? Number(text) : null;
    },
    max = number("hp_max"),
    life = number("hp_current");
  if (!(current.hp_max ?? "").trim()) {
    details.hp_max = String(buildHitPoints(next));
    if (!(current.hp_current ?? "").trim()) details.hp_current = details.hp_max;
    rows.push({ label: "PV máximos", before: "—", after: details.hp_max });
  } else if (max === null) {
    if (gain)
      todo.push("Some " + gain + " aos PV máximos: o campo não é um número.");
  } else if (gain) {
    details.hp_max = String(max + gain);
    if (life !== null)
      details.hp_current = String(Math.min(life + gain, max + gain));
    rows.push({
      label: "PV máximos",
      before: String(max),
      after: details.hp_max,
    });
  }
  // CA, iniciativa e deslocamento: só quando a ficha ainda tem o valor calculado.
  const stat = (
    key: string,
    label: string,
    read: (b: Build) => string,
    missing: string,
  ) => {
    const before = read(old),
      after = read(next),
      written = (current[key] ?? "").trim();
    if (before === after || written === after) return;
    if (written === before) {
      details[key] = after;
      rows.push({ label, before, after });
    } else if (written) todo.push(missing);
  };
  stat(
    "armor_class",
    "CA sem armadura",
    (b) => String(unarmoredArmorClass(b)),
    "Confira a classe de armadura: um atributo que entra na conta mudou.",
  );
  stat(
    "initiative",
    "Iniciativa",
    (b) => signed(initiativeBonus(b)),
    "Confira a iniciativa, que mudou com este avanço.",
  );
  stat(
    "speed",
    "Deslocamento",
    (b) => formatSpeed(speedFeet(b)),
    "Confira o deslocamento: sua classe agora anda mais.",
  );
  // Resistências novas (Monge 14, Ladino 15).
  const had = savingThrows(old.classId, old.level),
    gained = savingThrows(next.classId, next.level).filter(
      (i) => !had.includes(i),
    );
  if (gained.length) {
    const saves = parseSavingThrows(current.saving_throws ?? ""),
      names = gained
        .map((i) => abilityNames[i])
        .filter((name) => !saves.trained[name]);
    if (names.length) {
      details.saving_throws = saves.other
        ? current.saving_throws.trimEnd() + ", " + names.join(", ")
        : serializeSavingThrows({
            other: "",
            trained: {
              ...saves.trained,
              ...Object.fromEntries(
                names.map((n) => [n, "proficient" as const]),
              ),
            },
          });
      rows.push({
        label: "Resistências",
        before: "—",
        after: names.join(", "),
      });
    }
  }
  const features = featuresUpTo(next).filter(
      (f) =>
        f.level > basis.level &&
        f.en !== "Ability Score Improvement" &&
        // A escolha em si não é uma característica.
        !(f.level === c.subclassLevel && f.name === c.subclassLabel),
    ),
    text = current.features ?? "",
    fresh = features.filter((f) => !text.includes(featureKey(f)));
  if (fresh.length) {
    const added = fresh.map((f) => featureKey(f) + ": " + f.summary).join("\n"),
      whole = text.trim() ? text.trimEnd() + "\n" + added : added;
    if (whole.length <= FIELD_LIMIT) details.features = whole;
    else
      todo.push(
        "O campo de características está cheio: anote as novas em outro campo.",
      );
  }
  const crossed = (level: number) => level > basis.level && level <= now.level;
  if (crossed(c.subclassLevel) && !known.subclassId)
    todo.push("Escreva na ficha a sua subclasse e as características dela.");
  if ((c.expertiseLevels ?? []).some(crossed))
    todo.push("Marque duas novas especializações nas perícias.");
  if (known.subclassId === "lore" && crossed(3))
    todo.push("Marque três novas perícias do Colégio do Conhecimento.");
  if (known.subclassId === "champion" && crossed(10))
    todo.push("Anote o segundo estilo de luta.");
  if (c.id === "ranger" && [6, 14].some(crossed))
    todo.push("Anote o novo inimigo favorito e o idioma dele.");
  if (
    c.spellcasting &&
    now.level >= c.spellcasting.level &&
    now.level > basis.level
  )
    todo.push("Confira suas magias e espaços de magia.");
  if (c.id === "barbarian" && crossed(20))
    todo.push(
      "Campeão Primitivo já conta nos PV. O +4 em Força e Constituição ainda não aparece nos atributos: avise a administração.",
    );
  return { manual: false, rows, features, todo, details };
}
