import { attendanceText } from "./attendance.ts";
import type { Char, Mission, Reservation } from "./types";
export type Played = { mission: Mission; reservation: Reservation };

/** As próprias mesas já encerradas, da mais recente à mais antiga. */
export function playedTables(
  missions: Mission[],
  reservations: Reservation[],
  uid: string,
): Played[] {
  return reservations
    .filter(
      (r) => r.owner_id === uid && ["attended", "absent"].includes(r.status),
    )
    .flatMap((reservation) => {
      const mission = missions.find((m) => m.id === reservation.mission_id);
      return mission ? [{ mission, reservation }] : [];
    })
    .sort(
      (a, b) =>
        Date.parse(b.mission.starts_at) - Date.parse(a.mission.starts_at),
    );
}
export const playedText = (r: Reservation, characters: Char[]) => {
  const name = characters.find((c) => c.id === r.character_id)?.name;
  return (name ? name + " · " : "") + attendanceText(r);
};
