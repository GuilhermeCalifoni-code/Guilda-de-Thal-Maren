import { useEffect, useState } from "react";
import { useSessionInfo } from "../../lib/queries";
import { callLink } from "../../lib/sessionInfo";
import type { Mission } from "../../lib/types";
/** Link da chamada e instruções. Grava os dois juntos, então só abre com a leitura feita. */
export function SessionInfoEditor({
  uid,
  role,
  mission,
  busy,
  onSave,
}: {
  uid: string;
  role: string;
  mission: Mission;
  busy: boolean;
  onSave: (body: { call_url: string; instructions: string }) => void;
}) {
  const query = useSessionInfo({ uid, role }, mission.id, true),
    saved = {
      call_url: query.data?.call_url ?? "",
      instructions: query.data?.instructions ?? "",
    };
  // Nulo: sem rascunho, o campo acompanha o que está gravado.
  const [draft, setDraft] = useState<typeof saved | null>(null);
  const value = draft ?? saved,
    link = value.call_url.trim(),
    wrong = !!link && !callLink(link),
    same =
      link === saved.call_url &&
      value.instructions.trim() === saved.instructions;
  // Gravou: o que voltou do servidor passa a valer.
  useEffect(() => {
    if (draft && same) setDraft(null);
  }, [saved.call_url, saved.instructions]);
  return (
    <section className="dash-card ln-session-editor">
      <h3>Para a sessão</h3>
      <p>
        Só quem tem reserva neste contrato vê. Ao salvar, os inscritos recebem
        uma mensagem.
      </p>
      {query.isPending ? (
        <p role="status">Consultando o que já foi escrito…</p>
      ) : query.isError ? (
        <p role="alert">
          Não foi possível consultar o que já foi escrito.{" "}
          <button
            type="button"
            className="small-action"
            onClick={() => void query.refetch()}
          >
            Tentar novamente
          </button>
        </p>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!wrong && !same)
              onSave({
                call_url: link,
                instructions: value.instructions.trim(),
              });
          }}
        >
          <label>
            Link da chamada (opcional)
            <input
              type="url"
              value={value.call_url}
              maxLength={500}
              placeholder="https://"
              aria-invalid={wrong || undefined}
              aria-describedby="session-call-help"
              onChange={(e) => setDraft({ ...value, call_url: e.target.value })}
            />
          </label>
          <small id="session-call-help">
            {wrong
              ? "Use o endereço completo, começando com https://"
              : "Endereço completo, começando com https://"}
          </small>
          <label>
            Instruções (opcional)
            <textarea
              rows={5}
              maxLength={4000}
              value={value.instructions}
              onChange={(e) =>
                setDraft({ ...value, instructions: e.target.value })
              }
            />
          </label>
          <button
            type="submit"
            className="dash-action"
            disabled={busy || wrong || same}
          >
            {busy ? "Processando…" : "Salvar para os inscritos"}
          </button>
        </form>
      )}
    </section>
  );
}
