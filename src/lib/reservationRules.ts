import { formatPastDate } from "./format.ts";
import { currentCycle } from "./rules.ts";
import type { Mission, Reservation } from "./types";

/** Prazo de sempre; o servidor informa outro em `cancel_hours`. */
export const DEFAULT_CANCEL_HOURS = 48;
/** Prazo em vigor. Banco sem a informação, ou resposta estranha: o de sempre. */
export function cancelHoursOf(features: unknown): number {
  const hours = (features as { cancel_hours?: unknown } | null | undefined)
    ?.cancel_hours;
  return Number.isInteger(hours) && Number(hours) > 0 && Number(hours) <= 720
    ? Number(hours)
    : DEFAULT_CANCEL_HOURS;
}
export const cancelLimit = (m: Pick<Mission, "starts_at">, hours: number) =>
  Date.parse(m.starts_at) - hours * 3600000;

/**
 * O que acontece com o crédito se a reserva for cancelada em `at`, na regra do servidor:
 * só volta o gasto no mês corrente. `free`: plano ilimitado ou cortesia não gastam.
 */
export type Refund = "free" | "back" | "lost";
export function refundOf(
  r: Pick<Reservation, "spent" | "cycle">,
  at: number,
): Refund {
  if (r.spent === false) return "free";
  return r.cycle && r.cycle < currentCycle(at) ? "lost" : "back";
}
const monthName = (time: number) =>
  new Intl.DateTimeFormat("pt-BR", {
    month: "long",
    timeZone: "America/Sao_Paulo",
  }).format(time);
/** Até quando dá para cancelar e o destino do crédito, sem prometer além do mês. */
export function cancelNotes(
  m: Pick<Mission, "starts_at">,
  r: Pick<Reservation, "spent" | "cycle">,
  hours: number,
  now: number,
): { until: string; credit: string } {
  const limit = cancelLimit(m, hours),
    refund = refundOf(r, now);
  return {
    until:
      "Dá para cancelar até " +
      formatPastDate(new Date(limit).toISOString(), now) +
      " (horário de Brasília).",
    credit:
      refund === "free"
        ? "Esta reserva não gastou crédito."
        : refund === "lost"
          ? "O crédito foi gasto em um mês anterior e não volta."
          : refundOf(r, limit) === "lost"
            ? `O crédito só volta se você cancelar até o fim de ${monthName(now)}.`
            : "O crédito volta.",
  };
}
/** O aviso depois de cancelar. */
export const canceledText = (refund: Refund) =>
  "Reserva cancelada. " +
  {
    free: "Ela não tinha gastado crédito.",
    back: "O crédito voltou para o seu saldo.",
    lost: "O crédito era de um mês anterior e não voltou.",
  }[refund];

/** O que a pessoa precisa saber antes de confirmar a reserva, uma linha por regra. */
export function reservationNotes({
  mission,
  name,
  unlimited,
  cancelHours,
  lateWithdraw,
  now,
}: {
  mission: Pick<Mission, "starts_at">;
  name: string;
  unlimited: boolean;
  cancelHours: number;
  lateWithdraw: boolean;
  now: number;
}): string[] {
  const limit = cancelLimit(mission, cancelHours),
    open = now < limit;
  return [
    unlimited
      ? "Créditos ilimitados: nenhum crédito será consumido."
      : "Será consumido 1 crédito deste mês.",
    open
      ? "Dá para cancelar até " +
        formatPastDate(new Date(limit).toISOString(), now) +
        " (horário de Brasília)." +
        (unlimited
          ? ""
          : " O crédito volta se você cancelar no mesmo mês em que reservou.")
      : `O prazo para cancelar já passou: ele termina ${cancelHours} horas antes da sessão. ` +
        (lateWithdraw
          ? "Se mudar de ideia, você pode desistir e liberar a vaga" +
            (unlimited ? "." : ", mas o crédito não volta.")
          : "Depois de confirmar, a reserva não pode ser desfeita."),
    unlimited
      ? `Se você faltar, ${name} não recebe recompensa.`
      : `Se você faltar, perde o crédito, e ${name} não recebe recompensa.`,
  ];
}
