/**
 * Vantagem e desvantagem nas rolagens da mesa (ciclo 23). Mesma regra de
 * private.guild_vtt_play, com os mesmos textos: a escolha de quem rola entra junto com o que a
 * regra já dá, e vantagem com desvantagem viram normal, não importa quantas de cada.
 * A tela usa para avisar antes ("Envenenado: desvantagem"); o modo de teste, para rolar igual.
 */
import { skills } from "./sheet.ts";

export type Choice = "normal" | "vantagem" | "desvantagem";
export type CheckKind = "ability" | "skill" | "save" | "initiative" | "attack";
export type ModeInput = {
  kind: CheckKind;
  /** Atributo (0 FOR … 5 CAR) do teste ou da resistência. */
  ability?: number;
  /** Nome da perícia, para "skill". */
  skill?: string;
  conditions?: string[];
  /** Armadura ou escudo sem proficiência (stats.disadvantage). */
  armorDis?: boolean;
  /** A armadura equipada atrapalha a Furtividade. */
  stealthDis?: boolean;
};

const attackConditions: [string, string][] = [
  ["envenenado", "Envenenado"],
  ["amedrontado", "Amedrontado"],
  ["cego", "Cego"],
  ["caido", "Caído"],
  ["impedido", "Impedido"],
];

/** O que a regra já dá, sem a escolha: motivos de vantagem e de desvantagem. */
export function autoMode(input: ModeInput): { adv: string[]; dis: string[] } {
  const adv: string[] = [],
    dis: string[] = [],
    has = (c: string) => (input.conditions ?? []).includes(c);
  let ability = input.ability ?? -1;
  if (input.kind === "attack") {
    for (const [id, label] of attackConditions)
      if (has(id)) dis.push(label + ": desvantagem");
    if (has("invisivel")) adv.push("Invisível: vantagem");
    if (input.armorDis) dis.unshift("Armadura sem proficiência: desvantagem");
    return { adv, dis };
  }
  if (input.kind === "skill") {
    ability = skills.find(([name]) => name === input.skill)?.[1] ?? -1;
    if (input.skill === "Furtividade" && input.stealthDis)
      dis.push("Armadura: desvantagem em Furtividade");
  }
  if (input.kind === "initiative") ability = 1;
  if (input.kind !== "save") {
    if (has("envenenado")) dis.push("Envenenado: desvantagem");
    if (has("amedrontado")) dis.push("Amedrontado: desvantagem");
  } else if (ability === 1 && has("impedido"))
    dis.push("Impedido: desvantagem");
  if ((ability === 0 || ability === 1) && input.armorDis)
    dis.push("Armadura sem proficiência: desvantagem");
  return { adv, dis };
}

/** Paralisado e afins: a regra faz falhar em Força e Destreza sem olhar o dado. */
export const autoFail = (ability: number, conditions: string[] = []) =>
  (ability === 0 || ability === 1) &&
  ["paralisado", "atordoado", "inconsciente", "petrificado"].some((c) =>
    conditions.includes(c),
  );

/** A escolha junto com a regra. `reasons` na ordem do servidor: vantagens, depois desvantagens. */
export function combineMode(
  choice: Choice,
  auto: { adv: string[]; dis: string[] },
): { mode: Choice; reasons: string[] } {
  const adv = [
      ...(choice === "vantagem" ? ["Escolha: vantagem"] : []),
      ...auto.adv,
    ],
    dis = [
      ...(choice === "desvantagem" ? ["Escolha: desvantagem"] : []),
      ...auto.dis,
    ];
  const mode: Choice =
    adv.length && dis.length
      ? "normal"
      : adv.length
        ? "vantagem"
        : dis.length
          ? "desvantagem"
          : "normal";
  return { mode, reasons: [...adv, ...dis] };
}

/** Aviso curto para a escolha: "Já vem com desvantagem: Envenenado." */
export function autoHint(auto: { adv: string[]; dis: string[] }): string {
  const name = (r: string) => r.split(":")[0];
  if (auto.adv.length && auto.dis.length)
    return (
      "Vantagem (" +
      auto.adv.map(name).join(", ") +
      ") e desvantagem (" +
      auto.dis.map(name).join(", ") +
      ") já se anulam."
    );
  if (auto.dis.length)
    return "Já vem com desvantagem: " + auto.dis.map(name).join(", ") + ".";
  if (auto.adv.length)
    return "Já vem com vantagem: " + auto.adv.map(name).join(", ") + ".";
  return "";
}
