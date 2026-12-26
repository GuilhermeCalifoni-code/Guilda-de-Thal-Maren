import { formatPastDate, money, plural } from "./format.ts";
import { brasiliaIso } from "./promotions.ts";
import type { Item, Mission, Reservation } from "./types.ts";

/** Limite do motivo no servidor, na remarcação e na correção de recompensa. */
export const REASON_LIMIT = 300;
const DAY = 86400000;
const reasonProblem = (reason: string) =>
  reason.trim() ? "" : "Informe o motivo.";
/**
 * Centavos de ouro de um campo em PO, com vírgula ou ponto e até duas casas; nulo se não der
 * para ter certeza do valor, como em "1.000".
 */
export const coins = (po: string): number | null =>
  /^\d+([.,]\d{1,2})?$/.test(po.trim())
    ? Math.round(Number(po.trim().replace(",", ".")) * 100)
    : null;
/** O valor atual como a pessoa digitaria: "12,5". */
export const coinField = (cp: number) => String(cp / 100).replace(".", ",");

/** O primeiro problema da remarcação, ou nada. O servidor confere de novo. */
export function rescheduleProblem(
  mission: Pick<Mission, "starts_at">,
  date: string,
  reason: string,
  now = Date.now(),
): string {
  const next = Date.parse(brasiliaIso(date) ?? "");
  if (Number.isNaN(next)) return "Informe a nova data.";
  // O campo não tem segundos: compara o que a pessoa vê.
  if (Math.floor(Date.parse(mission.starts_at) / 60000) === next / 60000)
    return "O contrato já está marcado para essa data.";
  if (next < now + DAY)
    return "A nova data precisa ser daqui a pelo menos 24 horas.";
  const limit = new Date(now);
  limit.setUTCFullYear(limit.getUTCFullYear() + 1);
  if (next > limit.getTime())
    return "A nova data pode ser no máximo daqui a 1 ano.";
  return reasonProblem(reason);
}

/** Quem recebe o aviso; `null` é uma contagem que ainda não foi lida. */
export function noticeLines(
  booked: number | null,
  waiting: number | null,
): string[] {
  const line = (
    count: number | null,
    one: string,
    many: string,
    none: string,
  ) =>
    count === null
      ? `Ainda não foi possível contar ${none}: todos serão avisados.`
      : count
        ? `${count} ${plural(count, one, many)}.`
        : "";
  const lines = [
    line(
      booked,
      "inscrito será avisado",
      "inscritos serão avisados",
      "os inscritos",
    ),
    line(
      waiting,
      "pessoa na fila será avisada",
      "pessoas na fila serão avisadas",
      "quem está na fila",
    ),
  ].filter(Boolean);
  if (booked !== 0)
    lines.push(
      "Os inscritos podem cancelar até o início da sessão sem perder o crédito.",
    );
  return lines.length
    ? lines
    : ["Ninguém está inscrito nem na fila: nenhum jogador será avisado."];
}

/** "Remarcado. Antes: …"; vazio em contrato que nunca mudou de data. */
export const previousDate = (
  m: Pick<Mission, "rescheduled_at" | "rescheduled_from">,
  now = Date.now(),
) =>
  m.rescheduled_at && m.rescheduled_from
    ? "Remarcado. Antes: " + formatPastDate(m.rescheduled_from, now)
    : "";

type Given = Pick<Reservation, "peg_awarded" | "gold_awarded_cp">;
export type RewardDraft = { peg: string; gold: string; reason: string };
export function rewardProblem(
  current: Given,
  difficulty: number,
  d: RewardDraft,
): string {
  const peg = Number(d.peg),
    gold = coins(d.gold);
  if (!d.peg || !Number.isInteger(peg) || peg < 0 || peg > difficulty)
    return `O PEG deste contrato vai de 0 a ${difficulty}.`;
  if (gold === null || gold < 0 || gold > 100000000)
    return "O ouro vai de 0 a 1.000.000 PO. Escreva sem ponto de milhar, como 1250,5.";
  if (peg === current.peg_awarded && gold === current.gold_awarded_cp)
    return "A recompensa já é essa.";
  return reasonProblem(d.reason);
}
const signed = (value: number, text: string) => (value > 0 ? "+" : "−") + text;
/** "PEG: de 2 para 1 (−1)" e o mesmo para o ouro. */
export function rewardDiff(current: Given, peg: number, gold: number) {
  const points = peg - current.peg_awarded,
    change = gold - current.gold_awarded_cp;
  return [
    points
      ? `PEG: de ${current.peg_awarded} para ${peg} (${signed(points, String(Math.abs(points)))})`
      : `PEG: ${peg}, sem mudança`,
    change
      ? `Ouro: de ${money(current.gold_awarded_cp)} para ${money(gold)} (${signed(change, money(Math.abs(change)))})`
      : `Ouro: ${money(gold)}, sem mudança`,
  ];
}

export function itemProblem(
  item: Pick<Item, "name" | "price_cp">,
  name: string,
  price: string,
): string {
  const cp = coins(price);
  if (!name.trim() || name.trim().length > 100)
    return "Informe o nome, com até 100 caracteres.";
  if (cp === null || cp < 1 || cp > 100000000)
    return "O preço vai de 0,01 a 1.000.000 PO. Escreva sem ponto de milhar, como 1250,5.";
  return name.trim() === item.name && cp === item.price_cp
    ? "O item já tem esse nome e esse preço."
    : "";
}
