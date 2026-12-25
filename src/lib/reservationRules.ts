import { formatPastDate } from "./format.ts";
import type { Mission } from "./types";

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
