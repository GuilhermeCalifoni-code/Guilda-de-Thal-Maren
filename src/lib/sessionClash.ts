import { formatContractDate } from "./format.ts";
import type { Mission } from "./types";
type Session = Pick<
  Mission,
  "id" | "title" | "status" | "starts_at" | "duration_minutes" | "gm_id"
>;
const span = (m: Session) => {
  const start = Date.parse(m.starts_at);
  return [start, start + m.duration_minutes * 60000];
};
/**
 * A outra sessão aberta da pessoa que ocupa o mesmo horário, na regra de
 * `private.guild_overlap`: conta a que ela mestra, e uma que começa quando a outra
 * termina não choca. O servidor confere de novo ao reservar.
 */
export function clashFor(
  m: Session,
  missions: Session[],
  reserved: Set<string>,
  uid: string,
): string | undefined {
  const [start, end] = span(m);
  const other = missions
    .filter((o) => {
      const [from, to] = span(o);
      return (
        o.id !== m.id &&
        o.status === "open" &&
        from < end &&
        start < to &&
        (o.gm_id === uid || reserved.has(o.id))
      );
    })
    .sort((a, b) => span(a)[0] - span(b)[0] || (a.id < b.id ? -1 : 1))[0];
  return (
    other &&
    `Você ${other.gm_id === uid ? "mestra" : "já tem reserva em"} ${other.title} nesse horário (${formatContractDate(other.starts_at)}).`
  );
}
