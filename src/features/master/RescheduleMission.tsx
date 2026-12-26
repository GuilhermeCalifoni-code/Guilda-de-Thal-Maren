import { useState } from "react";
import { ConfirmDialog } from "../../components/ui";
import { field, formatContractDate } from "../../lib/format";
import { noticeLines, previousDate, rescheduleProblem } from "../../lib/manage";
import { useReservations, useWaitlist } from "../../lib/queries";
import { waitingFor } from "../../lib/roster";
import { sessionStart } from "../../lib/schedule";
import type { Mission, Reservation, Wait } from "../../lib/types";
import { useManageAction } from "../../lib/useManageAction";
import { ManageForm, ReasonField } from "./ManageForm";
import { ScheduleFields } from "./ScheduleFields";

/** Data anterior e motivo da última remarcação; fica mesmo com a função desligada. */
export function RescheduleNote({ mission }: { mission: Mission }) {
  const before = previousDate(mission);
  return before ? (
    <div className="ln-rescheduled">
      <p>{before}</p>
      {mission.reschedule_reason && <p>Motivo: {mission.reschedule_reason}</p>}
    </div>
  ) : null;
}

/** Muda a data de um contrato que ainda não começou e avisa quem está nele. */
export function RescheduleMission({
  uid,
  role,
  mission,
  missions,
  block,
}: {
  uid: string;
  role: string;
  mission: Mission;
  missions: Mission[];
  /** O servidor recusa duas mesas do mestre no mesmo horário. */
  block: boolean;
}) {
  const scope = { uid, role },
    reservations = useReservations(scope).data as Reservation[] | undefined,
    waitlist = useWaitlist(scope).data as Wait[] | undefined,
    { busy, error, setError, run } = useManageAction(uid, role);
  const [reason, setReason] = useState(""),
    // `from` é a data que a tela mostrava ao abrir o resumo.
    [asking, setAsking] = useState<{ from: string; to: string } | null>(null);
  const booked = reservations
    ? reservations.filter(
        (r) => r.mission_id === mission.id && r.status === "reserved",
      ).length
    : null;
  return (
    <>
      <ManageForm
        title={"Remarcar — " + mission.title}
        note={
          <>
            Data atual: <strong>{formatContractDate(mission.starts_at)}</strong>
            . A nova precisa ser daqui a pelo menos 24 horas.
          </>
        }
        submit="Conferir remarcação"
        busy={busy}
        error={error}
        onEdit={() => setError("")}
        onSubmit={(form) => {
          const date = field(form, "starts_at"),
            problem = rescheduleProblem(mission, date, reason);
          setError(problem);
          if (!problem)
            setAsking({ from: mission.starts_at, to: sessionStart(date) });
        }}
      >
        <RescheduleNote mission={mission} />
        <div className="portal-form-grid">
          <ScheduleFields
            missions={missions}
            gmId={mission.gm_id}
            own={mission.gm_id === uid}
            editing={mission}
            block={block}
            only="date"
          />
        </div>
        <ReasonField
          label="Motivo (inscritos e fila leem)"
          value={reason}
          onChange={setReason}
        />
      </ManageForm>
      {asking && (
        <ConfirmDialog
          title="Remarcar contrato"
          confirm="Remarcar e avisar"
          onClose={() => setAsking(null)}
          onConfirm={() => {
            setAsking(null);
            void run(
              "mission_reschedule",
              {
                mission_id: mission.id,
                starts_at: asking.to,
                reason: reason.trim(),
                expected_starts_at: asking.from,
              },
              "Contrato remarcado.",
            ).then((done) => done && setReason(""));
          }}
        >
          <p>{mission.title}</p>
          <p className="ln-date-change">
            <span>{formatContractDate(asking.from)}</span>
            <span aria-hidden="true"> → </span>
            <span className="ln-sr-only">para</span>{" "}
            <strong>{formatContractDate(asking.to)}</strong>
          </p>
          <ul className="ln-staff-summary">
            {noticeLines(
              booked,
              waitlist ? waitingFor(mission.id, waitlist) : null,
            ).map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <p>Motivo: {reason.trim()}</p>
        </ConfirmDialog>
      )}
    </>
  );
}
