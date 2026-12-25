import type { Char, Reservation, Wait } from "./types";

/** Um inscrito; `char` é nulo se a ficha ainda não veio do servidor. */
export type Enrolled = { id: string; char: Char | null };

/** Quem tem reserva ativa no contrato, por nome; sem ficha lida, no fim. */
export function enrolledIn(
  missionId: string,
  reservations: Reservation[],
  characters: Char[],
): Enrolled[] {
  return reservations
    .filter((r) => r.mission_id === missionId && r.status === "reserved")
    .map((r) => ({
      id: r.id,
      char: characters.find((c) => c.id === r.character_id) ?? null,
    }))
    .sort((a, b) =>
      a.char && b.char
        ? a.char.name.localeCompare(b.char.name, "pt-BR")
        : Number(!a.char) - Number(!b.char),
    );
}

export const waitingFor = (missionId: string, waitlist: Wait[]) =>
  waitlist.filter((w) => w.mission_id === missionId && w.status === "waiting")
    .length;

/** PV e CA da linha, só com o que está escrito na ficha. */
export function combatLine(c: Pick<Char, "sheet_details">): string {
  const read = (key: string) => String(c.sheet_details?.[key] ?? "").trim(),
    hp = read("hp_current"),
    max = read("hp_max"),
    armor = read("armor_class");
  return [
    hp && max
      ? `PV ${hp} de ${max}`
      : max
        ? `PV máximos ${max}`
        : hp && `PV ${hp}`,
    armor && `CA ${armor}`,
  ]
    .filter(Boolean)
    .join(" · ");
}
