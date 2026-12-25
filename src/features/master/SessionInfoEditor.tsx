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
  // Só o campo editado vira rascunho; o outro acompanha o que está gravado.
  const [draft, setDraft] = useState<Partial<typeof saved>>({}),
    // O que estava gravado quando a edição começou.
    [base, setBase] = useState(saved);
  const value = { ...saved, ...draft },
    changed = (["call_url", "instructions"] as const).some(
      (k) => draft[k] !== undefined && base[k] !== saved[k],
    ),
    edit = (change: Partial<typeof saved>) => {
      setBase((old) => ({
        call_url: draft.call_url === undefined ? saved.call_url : old.call_url,
        instructions:
          draft.instructions === undefined
            ? saved.instructions
            : old.instructions,
      }));
      setDraft({ ...draft, ...change });
    },
    link = value.call_url.trim(),
    wrong = !!link && !callLink(link),
    same =
      link === saved.call_url &&
      value.instructions.trim() === saved.instructions;
  // Gravou: o que voltou do servidor passa a valer.
  useEffect(() => {
    if (same) setDraft({});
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
              onChange={(e) => edit({ call_url: e.target.value })}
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
              onChange={(e) => edit({ instructions: e.target.value })}
            />
          </label>
          {changed && !same && (
            <p role="alert">
              Outra pessoa salvou uma mudança aqui enquanto você escrevia.
              Salvar agora troca o texto dela pelo seu.{" "}
              <button
                type="button"
                className="small-action"
                onClick={() => setDraft({})}
              >
                Ver o que foi salvo
              </button>
            </p>
          )}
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
