import { money, plural } from "./format.ts";
import type { ServerSupport } from "./monthlyCredits.ts";
import type { Reservation } from "./types.ts";

/** `present` indefinido: o mestre ainda não marcou. */
export type Attendance = { present?: boolean; peg: string; gold: string };
export type Reward = { present: boolean; peg: number; gold_cp: number };

/** Ausente nunca leva recompensa, mesmo que os campos guardem um rascunho. */
export const toReward = (a: Attendance): Reward =>
  a.present
    ? {
        present: true,
        peg: Number(a.peg),
        gold_cp: Math.round(Number(a.gold) * 100),
      }
    : { present: false, peg: 0, gold_cp: 0 };

/**
 * Mexer no PEG ou no ouro de quem ainda não foi marcado já marca Presente. De quem está
 * Ausente, só guarda o valor: `absent` pede para a tela lembrar que ausente não recebe nada.
 */
export function rewardEdit(
  mark: Attendance,
  part: Partial<Pick<Attendance, "peg" | "gold">>,
): { mark: Attendance; absent: boolean } {
  return mark.present === false
    ? { mark: { ...mark, ...part }, absent: true }
    : { mark: { ...mark, ...part, present: true }, absent: false };
}
export const ABSENT_HINT =
  "Ausente não recebe PEG nem ouro. Para dar a recompensa, marque Presente.";

const rewardText = (peg: number, gold: number) =>
  peg || gold ? peg + " PEG · " + money(gold) : "sem recompensas";
export const summaryText = (r: Reward) =>
  r.present ? "Presente · " + rewardText(r.peg, r.gold_cp) : "Ausente";
export const attendanceText = (
  r: Pick<Reservation, "status" | "peg_awarded" | "gold_awarded_cp">,
) =>
  r.status === "attended"
    ? "Presente · " + rewardText(r.peg_awarded, r.gold_awarded_cp)
    : "Ausente";

export function attendanceCount(rewards: Reward[]) {
  const present = rewards.filter((r) => r.present).length,
    absent = rewards.length - present;
  return (
    present +
    " " +
    plural(present, "presente", "presentes") +
    " e " +
    absent +
    " " +
    plural(absent, "ausente", "ausentes")
  );
}

/**
 * O banco antigo ignora `present` e gravaria presença com 0 PEG como ausência, sem
 * volta. Por isso esse caso só é enviado quando o servidor confirma o suporte.
 */
export function attendanceProblem(
  rewards: Reward[],
  support: ServerSupport | undefined,
): string {
  if (support === "ready" || !rewards.some((r) => r.present && r.peg === 0))
    return "";
  return support === "missing"
    ? "O servidor ainda não registra presença com 0 PEG: gravaria ausência. Dê ao menos 1 PEG a quem esteve presente ou encerre depois da atualização. Nada foi gravado."
    : "Não foi possível confirmar se o servidor registra presença com 0 PEG. Tente de novo em instantes. Nada foi gravado.";
}
