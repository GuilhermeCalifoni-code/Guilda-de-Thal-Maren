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
/** Contrato remarcado depois da reserva: dá para cancelar até o início, sem outro prazo. */
export const reservationLimit = (
  m: Pick<Mission, "starts_at">,
  r: Pick<Reservation, "rescheduled_at"> | undefined,
  hours: number,
) => cancelLimit(m, r?.rescheduled_at ? 0 : hours);

/**
 * O que acontece com o crédito se a reserva for cancelada em `at`, na regra do servidor:
 * só volta o gasto no mês corrente, ou o de qualquer mês se o contrato foi remarcado.
 * `free`: plano ilimitado ou cortesia não gastam. `unlimited`: a reserva remarcada gastou,
 * mas hoje a pessoa tem créditos ilimitados, e não há saldo para receber de volta.
 */
export type Refund = "free" | "back" | "lost" | "unlimited";
export function refundOf(
  r: Pick<Reservation, "spent" | "cycle" | "rescheduled_at">,
  at: number,
  unlimited = false,
): Refund {
  if (r.spent === false) return "free";
  if (r.rescheduled_at) return unlimited ? "unlimited" : "back";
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
  r: Pick<Reservation, "spent" | "cycle" | "rescheduled_at">,
  hours: number,
  now: number,
  unlimited = false,
): { until: string; credit: string } {
  const limit = reservationLimit(m, r, hours),
    refund = refundOf(r, now, unlimited);
  return {
    until:
      (r.rescheduled_at
        ? "O contrato foi remarcado: dá para cancelar até o início, "
        : "Dá para cancelar até ") +
      formatPastDate(new Date(limit).toISOString(), now) +
      " (horário de Brasília).",
    credit:
      refund === "free"
        ? "Esta reserva não gastou crédito."
        : refund === "unlimited"
          ? "Seus créditos são ilimitados."
          : refund === "lost"
            ? "O crédito foi gasto em um mês anterior e não volta."
            : refundOf(r, limit) === "lost"
              ? `O crédito só volta se você cancelar até o fim de ${monthName(now)}.`
              : r.rescheduled_at && r.cycle && r.cycle < currentCycle(now)
                ? "O crédito volta, mesmo sendo de um mês anterior."
                : "O crédito volta.",
  };
}
/** O aviso depois de cancelar. */
export const canceledText = (refund: Refund) =>
  "Reserva cancelada. " +
  {
    free: "Ela não tinha gastado crédito.",
    back: "O crédito voltou para o seu saldo.",
    unlimited: "Seus créditos são ilimitados.",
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
