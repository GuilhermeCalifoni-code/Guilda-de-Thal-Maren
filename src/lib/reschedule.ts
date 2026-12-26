import { clashFor } from "./sessionClash.ts";
import { formatContractDate } from "./format.ts";
import type { Mission } from "./types";

export type Rescheduled = {
  from: string;
  to: string;
  reason: string;
  /** Outra mesa da pessoa no mesmo horário da nova data, já escrita. */
  clash?: string;
};
/** Contrato aberto, ainda por começar, com a data mudada. O banco sem as colunas nunca tem. */
export const wasRescheduled = (m: Mission, now: number) =>
  m.status === "open" &&
  !!m.rescheduled_at &&
  !!m.rescheduled_from &&
  Date.parse(m.starts_at) > now;
/**
 * O que mostrar de um contrato remarcado. O choque só interessa a quem está na mesa ou na
 * fila (`joined`), e vale mesmo com `no_overlap` desligado: é aviso, não impedimento.
 */
export function rescheduled(
  m: Mission,
  missions: Mission[],
  reserved: Set<string>,
  uid: string,
  joined: boolean,
  now: number,
): Rescheduled | null {
  if (!wasRescheduled(m, now)) return null;
  return {
    from: formatContractDate(m.rescheduled_from!),
    to: formatContractDate(m.starts_at),
    reason: m.reschedule_reason?.trim() || "Sem motivo informado.",
    clash: joined ? clashFor(m, missions, reserved, uid) : undefined,
  };
}
