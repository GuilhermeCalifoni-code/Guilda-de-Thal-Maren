import type { Mission } from "./types";

/** Tolerância para sessões que passam da duração prevista. */
const ONGOING_MS = 12 * 3600000;
/** Quanto antes do início vale acompanhar se o mestre abriu a mesa. */
const WATCH_MS = 3600000;
/** Perto do início e durante a sessão; fora disso, consultar sempre seria à toa. */
export const watchRoom = (m: Pick<Mission, "starts_at">, now: number) => {
  const since = now - Date.parse(m.starts_at);
  return since >= -WATCH_MS && since < ONGOING_MS;
};
export type NextTable = {
  mission: Mission;
  phase: "upcoming" | "ongoing" | "awaiting";
};
/**
 * Mesa em andamento, depois a mais próxima e, por último, a que só espera o
 * mestre encerrar: um contrato antigo esquecido não pode esconder a próxima.
 */
export function nextTable(
  missions: Mission[],
  reserved: Set<string>,
  now: number,
): NextTable | undefined {
  const start = (m: Mission) => Date.parse(m.starts_at);
  const mine = missions
    .filter((m) => m.status === "open" && reserved.has(m.id))
    .sort((a, b) => start(a) - start(b));
  const started = mine.filter((m) => start(m) <= now).reverse();
  const ongoing = started.find((m) => now - start(m) < ONGOING_MS);
  if (ongoing) return { mission: ongoing, phase: "ongoing" };
  const upcoming = mine.find((m) => start(m) > now);
  if (upcoming) return { mission: upcoming, phase: "upcoming" };
  return started[0] && { mission: started[0], phase: "awaiting" };
}
