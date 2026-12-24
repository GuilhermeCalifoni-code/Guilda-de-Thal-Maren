import { plural } from "./format.ts";
import type { Mission, Reservation } from "./types.ts";

export const missionEnd = (
  m: Pick<Mission, "starts_at" | "duration_minutes">,
) => Date.parse(m.starts_at) + m.duration_minutes * 60000;
/** Aberto depois do fim previsto: falta encerrar ou registrar que não aconteceu. */
export const isOverdue = (
  m: Pick<Mission, "status" | "starts_at" | "duration_minutes">,
  now = Date.now(),
) => m.status === "open" && missionEnd(m) <= now;

/** O que acontece com os créditos das reservas ativas, na regra do servidor. */
export function refundLines(
  reservations: Pick<Reservation, "spent" | "cycle">[],
  cycle: string,
): string[] {
  if (!reservations.length)
    return ["Não há reservas ativas: nenhum crédito muda."];
  const back = reservations.filter((r) => r.spent && r.cycle === cycle).length,
    lost = reservations.filter((r) => r.spent && r.cycle !== cycle).length,
    free = reservations.length - back - lost;
  const lines: string[] = [];
  if (back)
    lines.push(
      `${back} ${plural(back, "crédito gasto neste mês volta ao jogador", "créditos gastos neste mês voltam aos jogadores")}.`,
    );
  if (lost)
    lines.push(
      `${lost} ${plural(lost, "crédito gasto em mês anterior não volta", "créditos gastos em meses anteriores não voltam")}.`,
    );
  if (free)
    lines.push(
      `${free} ${plural(free, "reserva não gastou crédito", "reservas não gastaram crédito")}.`,
    );
  return lines;
}
