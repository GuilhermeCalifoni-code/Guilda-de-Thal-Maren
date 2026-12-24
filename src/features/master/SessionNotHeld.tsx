import { useState } from "react";
import { ConfirmDialog } from "../../components/ui";
import { FormBox } from "../../components/portal";
import { field, formatContractDate } from "../../lib/format";
import { currentCycle } from "../../lib/rules";
import { isOverdue, missionEnd, refundLines } from "../../lib/overdueMission";
import type { ServerSupport } from "../../lib/monthlyCredits";
import type { Mission, Reservation } from "../../lib/types";

/** Só para a administração: contrato já iniciado que não teve sessão. */
export function SessionNotHeld({
  mission,
  reservations,
  busy,
  support,
  onCancel,
}: {
  mission: Mission;
  /** Reservas ativas do contrato. */
  reservations: Reservation[];
  busy: boolean;
  support: ServerSupport | undefined;
  onCancel: (reason: string) => void;
}) {
  const [reason, setReason] = useState<string | null>(null),
    [empty, setEmpty] = useState(false);
  const credits = refundLines(reservations, currentCycle());
  return (
    <>
      <FormBox
        title="A sessão não aconteceu"
        submit="Cancelar contrato vencido"
        busy={busy}
        blocked={
          !isOverdue(mission)
            ? "A sessão ainda pode estar em andamento. Disponível a partir de " +
              formatContractDate(new Date(missionEnd(mission)).toISOString()) +
              "."
            : support === "missing"
              ? "O servidor ainda não aceita cancelar contratos vencidos. Disponível depois da atualização."
              : undefined
        }
        onSubmit={(e) => {
          e.preventDefault();
          const text = field(new FormData(e.currentTarget), "reason");
          setEmpty(!text);
          if (text) setReason(text);
        }}
      >
        <p className="ln-staff-note">
          Use só quando ninguém jogou. O contrato é cancelado sem crônica e sem
          recompensas. Se houve sessão, use o encerramento.
        </p>
        <label>
          Motivo (aparece no contrato para todos os membros)
          <textarea
            name="reason"
            rows={2}
            required
            maxLength={500}
            onChange={() => setEmpty(false)}
          />
        </label>
        {empty && (
          <p role="alert" className="ln-staff-alert">
            Informe o motivo do cancelamento.
          </p>
        )}
      </FormBox>
      {reason && (
        <ConfirmDialog
          title="Registrar que a sessão não aconteceu"
          confirm="Cancelar contrato"
          onClose={() => setReason(null)}
          onConfirm={() => {
            setReason(null);
            onCancel(reason);
          }}
        >
          <p>
            {mission.title}, de {formatContractDate(mission.starts_at)}, será
            cancelado. Não dá para desfazer.
          </p>
          <ul className="ln-staff-summary">
            {credits.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <p>Motivo: {reason}</p>
        </ConfirmDialog>
      )}
    </>
  );
}
