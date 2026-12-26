import { formatContractDate, localDate } from "./format.ts";
import { missionEnd } from "./overdueMission.ts";
import { brasiliaIso } from "./promotions.ts";
import type { Mission } from "./types.ts";

/** Data e hora do formulário, lidas como Brasília em qualquer aparelho. */
export function sessionStart(value: string): string {
  const iso = brasiliaIso(value);
  if (!iso) throw new Error("Informe a data e o horário da sessão.");
  return iso;
}

type Slot = Pick<Mission, "starts_at" | "duration_minutes">;
/** Outras mesas abertas do mestre que cruzam o horário; encostar uma na outra não conta. */
export function clashes<
  M extends Slot & Pick<Mission, "id" | "gm_id" | "status">,
>(missions: M[], gmId: string, slot: Slot, ownId?: string): M[] {
  const start = Date.parse(slot.starts_at),
    end = missionEnd(slot);
  return missions
    .filter(
      (m) =>
        m.id !== ownId &&
        m.gm_id === gmId &&
        m.status === "open" &&
        start < missionEnd(m) &&
        Date.parse(m.starts_at) < end,
    )
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
}

/**
 * As mesas que fazem o servidor recusar o horário (`private.guild_mission_schedule`).
 * Um horário contido no que o contrato já tinha não cria choque novo.
 */
export function blockingClashes<
  M extends Slot & Pick<Mission, "id" | "gm_id" | "status">,
>(missions: M[], gmId: string, slot: Slot, old?: Slot & { id: string }): M[] {
  return old &&
    Date.parse(slot.starts_at) >= Date.parse(old.starts_at) &&
    missionEnd(slot) <= missionEnd(old)
    ? []
    : clashes(missions, gmId, slot, old?.id);
}

/** "Sex, 25 dez · 18h às 21h"; a data do fim aparece quando a sessão vira o dia. */
export function slotText(slot: Slot): string {
  const end = new Date(missionEnd(slot)).toISOString(),
    sameDay =
      localDate(slot.starts_at).slice(0, 10) === localDate(end).slice(0, 10),
    until = formatContractDate(end);
  return (
    formatContractDate(slot.starts_at) +
    (sameDay ? " às " + until.split(" · ")[1] : " até " + until)
  );
}
