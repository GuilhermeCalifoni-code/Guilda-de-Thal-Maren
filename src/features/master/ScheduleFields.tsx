import { useId, useState } from "react";
import { formatContractDate, localDate } from "../../lib/format";
import { brasiliaIso } from "../../lib/promotions";
import { clashes, slotText } from "../../lib/schedule";
import type { Mission } from "../../lib/types";

/** Data (sempre de Brasília) e duração, com aviso quando o mestre já tem outra mesa. */
export function ScheduleFields({
  missions,
  gmId,
  own,
  editing,
  startsAt = "",
  duration = 240,
}: {
  missions: Mission[];
  /** Mestre do contrato: a administração também edita o de outros. */
  gmId: string;
  own: boolean;
  /** Contrato em edição, que não se choca consigo mesmo. */
  editing?: string;
  startsAt?: string;
  duration?: number;
}) {
  const noteId = useId(),
    [date, setDate] = useState(startsAt && localDate(startsAt)),
    [minutes, setMinutes] = useState(String(duration));
  const iso = brasiliaIso(date),
    busy =
      iso && Number(minutes) > 0
        ? clashes(
            missions,
            gmId,
            { starts_at: iso, duration_minutes: Number(minutes) },
            editing,
          )
        : [];
  return (
    <>
      <label>
        Data e horário (horário de Brasília)
        <input
          type="datetime-local"
          name="starts_at"
          required
          value={date}
          onChange={(e) => setDate(e.target.value)}
          aria-describedby={noteId}
        />
      </label>
      <label>
        Duração em minutos
        <input
          type="number"
          name="duration"
          min={30}
          max={720}
          required
          value={minutes}
          onChange={(e) => setMinutes(e.target.value)}
        />
      </label>
      <div className="ln-schedule-note" id={noteId} role="status">
        <p>
          {iso
            ? "Os jogadores verão: " +
              formatContractDate(iso) +
              ", horário de Brasília."
            : "O horário vale como o de Brasília, mesmo que seu aparelho esteja em outro fuso."}
        </p>
        {busy.length > 0 && (
          <div className="ln-schedule-clash">
            <p>
              {own ? "Você já tem" : "O mestre deste contrato já tem"} outra
              mesa nesse horário:
            </p>
            <ul>
              {busy.map((m) => (
                <li key={m.id}>
                  <strong>{m.title}</strong> · {slotText(m)}
                </li>
              ))}
            </ul>
            <p>É só um aviso: você pode continuar.</p>
          </div>
        )}
      </div>
    </>
  );
}
