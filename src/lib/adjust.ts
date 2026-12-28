import { money } from "./format.ts";
import { coins } from "./manage.ts";
import { peg as thresholds } from "./rules.ts";
import type { Char } from "./types.ts";

/** Limites do lançamento manual no servidor (private.guild_adjust). */
export const ADJUST_REASON_MIN = 3;
export const ADJUST_REASON_MAX = 500;
const GOLD_LIMIT = 100000000;
const PEG_LIMIT = 456;

export type AdjustDraft = { gold: string; peg: string; reason: string };
type Balance = Pick<Char, "name" | "gold_cp" | "peg" | "level">;

/** Tira o sinal: aceita "+", "-" e o "−" tipográfico. Vazio vale zero. */
function signOf(value: string): [number, string] {
  const v = value.trim().replace(/^−/, "-");
  if (v.startsWith("-")) return [-1, v.slice(1).trim()];
  if (v.startsWith("+")) return [1, v.slice(1).trim()];
  return [1, v];
}
/** Centavos com sinal de um campo em PO, como "-12,5"; nulo se não der para ter certeza. */
export function signedCoins(value: string): number | null {
  const [sign, rest] = signOf(value);
  if (!rest) return value.trim() ? null : 0;
  const cp = coins(rest);
  return cp === null ? null : sign * cp;
}
/** PEG inteiro com sinal; nulo se não for um número inteiro. */
export function signedPeg(value: string): number | null {
  const [sign, rest] = signOf(value);
  if (!rest) return value.trim() ? null : 0;
  return /^\d+$/.test(rest) ? sign * Number(rest) : null;
}

/** O primeiro problema do lançamento, ou nada. O servidor confere de novo. */
export function adjustProblem(
  c: Balance,
  d: AdjustDraft,
  ownCharacter = false,
): string {
  if (ownCharacter)
    return "Você não pode lançar ouro ou PEG no próprio personagem.";
  const gold = signedCoins(d.gold),
    points = signedPeg(d.peg);
  if (gold === null || Math.abs(gold) > GOLD_LIMIT)
    return "O ouro vai de −1.000.000 a +1.000.000 PO. Escreva sem ponto de milhar, como -12,5 ou 250.";
  if (points === null || Math.abs(points) > PEG_LIMIT)
    return "O PEG é um número inteiro de −456 a +456, como -2 ou 3.";
  if (!gold && !points) return "Informe quanto de ouro ou de PEG dar ou tirar.";
  if (c.gold_cp + gold < 0)
    return `${c.name} tem ${money(c.gold_cp)}: não dá para tirar ${money(-gold)}.`;
  if (c.peg + points < 0)
    return `${c.name} tem ${c.peg} PEG: não dá para tirar ${-points}.`;
  const floor = thresholds[c.level - 1] ?? 0;
  if (points < 0 && c.peg + points < floor)
    return `${c.name} já está no nível ${c.level}, que pede ${floor} PEG, e ficaria com ${c.peg + points}. O nível não desce.`;
  const reason = d.reason.trim().length;
  if (reason < ADJUST_REASON_MIN || reason > ADJUST_REASON_MAX)
    return `Informe o motivo, de ${ADJUST_REASON_MIN} a ${ADJUST_REASON_MAX} caracteres.`;
  return "";
}

const signed = (value: number, text: string) => (value > 0 ? "+" : "−") + text;
/** As linhas do resumo: antes → depois, e se o jogador já pode evoluir. */
export function adjustPreview(c: Balance, gold: number, points: number) {
  const lines = [
    gold
      ? `Ouro: de ${money(c.gold_cp)} para ${money(c.gold_cp + gold)} (${signed(gold, money(Math.abs(gold)))})`
      : `Ouro: ${money(c.gold_cp)}, sem mudança`,
    points
      ? `PEG: de ${c.peg} para ${c.peg + points} (${signed(points, String(Math.abs(points)))})`
      : `PEG: ${c.peg}, sem mudança`,
  ];
  const next = thresholds[c.level];
  if (c.level < 20 && next !== undefined && c.peg + points >= next)
    lines.push(
      `Com ${c.peg + points} PEG, ${c.name} pode evoluir para o nível ${c.level + 1}. A evolução é feita pelo jogador, na ficha.`,
    );
  return lines;
}

/** Busca por nome, sem diferença de acento e maiúscula. */
const plain = (value: string) =>
  value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
export const matchCharacter = (name: string, search: string) =>
  plain(name).includes(plain(search));
