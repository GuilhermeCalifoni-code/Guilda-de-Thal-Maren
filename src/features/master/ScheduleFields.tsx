import { useEffect, useId, useRef, useState } from "react";
import { formatContractDate, localDate } from "../../lib/format";
import { brasiliaIso } from "../../lib/promotions";
import { blockingClashes, clashes, slotText } from "../../lib/schedule";
import type { Mission } from "../../lib/types";

/** Data (sempre de Brasília) e duração, com aviso quando o mestre já tem outra mesa. */
export function ScheduleFields({
  missions,
  gmId,
  own,
  editing,
  duration = editing?.duration_minutes ?? 240,
  block = false,
  only,
  onReschedule,
}: {
  missions: Mission[];
  /** Mestre do contrato: a administração também edita o de outros. */
  gmId: string;
  own: boolean;
  /** Contrato em edição, que não se choca consigo mesmo. */
  editing?: Mission;
  duration?: number;
  /** O servidor recusa o choque (`gm_no_overlap`); sem isso, é só um aviso. */
  block?: boolean;
  /** Na remarcação, a duração não muda. */
  only?: "date";
  /** Há gente na fila: a data fica fixa e só muda pela remarcação. */
  onReschedule?: () => void;
}) {
  const noteId = useId(),
    dateField = useRef<HTMLInputElement>(null),
    minutesField = useRef<HTMLInputElement>(null),
    [date, setDate] = useState(editing ? localDate(editing.starts_at) : ""),
    [minutes, setMinutes] = useState(String(duration));
  const iso = brasiliaIso(date),
    slot = iso &&
      Number(minutes) > 0 && {
        starts_at: iso,
        duration_minutes: Number(minutes),
      },
    busy = slot ? clashes(missions, gmId, slot, editing?.id) : [],
    refused =
      block && slot ? blockingClashes(missions, gmId, slot, editing) : [];
  const problem = refused.length
    ? `${own ? "Você" : "O mestre deste contrato"} já mestra ${refused[0].title} nesse horário (${slotText(refused[0])}). Escolha outra data ou hora.`
    : "";
  // O próprio navegador segura o envio e leva a pessoa ao campo.
  useEffect(() => {
    (dateField.current ?? minutesField.current)?.setCustomValidity(problem);
  }, [problem]);
  return (
    <>
      {onReschedule ? (
        <div className="ln-fixed-date">
          <p>
            Data: <strong>{iso && formatContractDate(iso)}</strong>. Há gente na
            fila, então ela só muda pela remarcação, que avisa a todos.
          </p>
          <button type="button" className="small-action" onClick={onReschedule}>
            Ir para a remarcação
          </button>
        </div>
      ) : (
        <label>
          {only ? "Nova data e horário" : "Data e horário"} (horário de
          Brasília)
          <input
            ref={dateField}
            type="datetime-local"
            name="starts_at"
            required
            value={date}
            onChange={(e) => setDate(e.target.value)}
            aria-invalid={!!problem || undefined}
            aria-describedby={noteId}
          />
        </label>
      )}
      {!only && (
        <label>
          Duração em minutos
          <input
            ref={minutesField}
            type="number"
            name="duration"
            min={30}
            max={720}
            required
            value={minutes}
            onChange={(e) => setMinutes(e.target.value)}
            aria-describedby={onReschedule && noteId}
          />
        </label>
      )}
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
            <p>
              {problem
                ? "Um mestre não conduz duas mesas ao mesmo tempo. Escolha outra data ou hora."
                : "É só um aviso: você pode continuar."}
            </p>
          </div>
        )}
      </div>
    </>
  );
}
