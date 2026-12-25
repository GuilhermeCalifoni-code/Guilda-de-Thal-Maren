import { useEffect, useState } from "react";
import { ConfirmDialog } from "../../components/ui";
import { FormBox, Select } from "../../components/portal";
import { field } from "../../lib/format";
import type { Char, Mission, Reservation } from "../../lib/types";

/** Só para a administração: transforma uma falta registrada em presença. */
export function AbsenceFix({
  mission,
  absences,
  characters,
  busy,
  onFix,
}: {
  mission: Mission;
  /** Faltas deste contrato que quem está na tela pode corrigir. */
  absences: Reservation[];
  characters: Char[];
  busy: boolean;
  onFix: (reservationId: string, reason: string) => void;
}) {
  const [asking, setAsking] = useState<{ id: string; reason: string } | null>(
      null,
    ),
    [empty, setEmpty] = useState(false);
  // Corrigida a falta, o painel some: o foco vai para o título, e não para o nada.
  useEffect(
    () => () => {
      setTimeout(() => {
        const title = document.querySelector<HTMLElement>("main h1");
        if (!title || document.activeElement !== document.body) return;
        title.tabIndex = -1;
        title.focus();
      });
    },
    [],
  );
  const name = (id?: string) =>
    characters.find(
      (c) => c.id === absences.find((r) => r.id === id)?.character_id,
    )?.name || "Aventureiro";
  return (
    <>
      <FormBox
        title={"Corrigir falta — " + mission.title}
        submit="Corrigir falta"
        busy={busy}
        onSubmit={(e) => {
          e.preventDefault();
          const form = new FormData(e.currentTarget),
            reason = field(form, "reason");
          setEmpty(!reason);
          if (reason) setAsking({ id: field(form, "reservation_id"), reason });
        }}
      >
        <p className="ln-staff-note">
          Use quando o jogador esteve na sessão e foi marcado como ausente.
        </p>
        <label>
          Quem esteve presente
          <Select
            name="reservation_id"
            options={absences.map((r) => [r.id, name(r.id)])}
          />
        </label>
        <label>
          Motivo (só a administração lê)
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
            Informe o motivo da correção.
          </p>
        )}
      </FormBox>
      {asking && (
        <ConfirmDialog
          title="Corrigir falta"
          confirm="Registrar presença"
          onClose={() => setAsking(null)}
          onConfirm={() => {
            setAsking(null);
            onFix(asking.id, asking.reason);
          }}
        >
          <p>
            A falta de {name(asking.id)} em {mission.title} passa a ser presença
            sem recompensa: nenhum PEG, ouro ou crédito muda. O jogador recebe
            um aviso. Não dá para desfazer.
          </p>
          <p>Motivo: {asking.reason}</p>
        </ConfirmDialog>
      )}
    </>
  );
}
