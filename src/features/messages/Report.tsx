import { useId, useRef, useState } from "react";
import { Link } from "react-router";
import { Button, ConfirmDialog, Notice } from "../../components/ui";
import {
  useCanReport,
  useMessageAction,
  useMessageDraft,
} from "../../lib/conversation";
import { formatPastDate } from "../../lib/format";
import { messageDraftKey } from "../../lib/messageDraft";
import {
  authorName,
  lengthHint,
  limits,
  messageText,
  reportableMissions,
  supportPath,
  type Message,
} from "../../lib/messages";
import { useMissions, useReservations } from "../../lib/queries";
import type { Mission, Reservation } from "../../lib/types";
type Scope = { uid: string; role: string };
type Filed = { id?: string; staffed?: boolean };
export function Unattended() {
  return (
    <Notice>
      Ninguém pode atender esta denúncia agora: toda a administração participa
      deste contrato. Ela fica guardada até haver alguém de fora dele para
      cuidar do caso.
    </Notice>
  );
}
/** `start` abre a denúncia da conversa ou de uma mensagem; `view` vai na tela. */
export function useReport(scope: Scope, missionId: string) {
  const [target, setTarget] = useState<{ message?: Message } | null>(null),
    [filed, setFiled] = useState<Filed | null>(null),
    result = useRef<HTMLDivElement>(null);
  return {
    start: (message?: Message) => setTarget({ message }),
    view: (
      <>
        {filed && (
          <div ref={result} tabIndex={-1} className="ln-report-filed">
            <Notice>
              Denúncia enviada.{" "}
              {filed.id && (
                <Link to={supportPath(scope.role, filed.id)}>
                  Acompanhar no chamado →
                </Link>
              )}
            </Notice>
            {filed.staffed === false && <Unattended />}
          </div>
        )}
        {target && (
          <ReportDialog
            scope={scope}
            missionId={missionId}
            message={target.message}
            onClose={() => setTarget(null)}
            onFiled={(done) => {
              setTarget(null);
              setFiled(done);
              // Depois que a janela devolve o foco ao botão que a abriu.
              requestAnimationFrame(() => result.current?.focus());
            }}
          />
        )}
      </>
    ),
  };
}
function ReportDialog({
  scope,
  missionId,
  message,
  onClose,
  onFiled,
}: {
  scope: Scope;
  missionId: string;
  message?: Message;
  onClose: () => void;
  onFiled: (done: Filed) => void;
}) {
  const draft = useMessageDraft(
      messageDraftKey(
        scope.uid,
        `denuncia:${missionId}:${message?.id ?? "conversa"}`,
      ),
    ),
    { busy, error, run } = useMessageAction(scope),
    hintId = useId();
  const value = draft.values.reason ?? "",
    reason = messageText(value),
    hint = lengthHint(value, limits.support);
  return (
    <ConfirmDialog
      title={message ? "Denunciar a mensagem" : "Denunciar a conversa"}
      confirm={busy ? "Enviando…" : "Enviar denúncia"}
      blocked={
        busy
          ? undefined
          : hint.over
            ? "Encurte o texto para enviar."
            : reason
              ? undefined
              : "Escreva o motivo."
      }
      onClose={() => {
        if (!busy) onClose();
      }}
      onConfirm={async () => {
        const done = await run("chat_complaint", {
          mission_id: missionId,
          message_id: message?.id ?? null,
          reason,
          key: draft.keyFor(reason),
        });
        if (!done) return;
        draft.clear();
        onFiled(done);
      }}
    >
      <div className="ln-report">
        {message && (
          <blockquote>
            <strong>{authorName(message)}</strong>
            <p>{message.body ?? "Mensagem apagada"}</p>
          </blockquote>
        )}
        <label>
          O que aconteceu?
          <textarea
            rows={4}
            value={value}
            readOnly={busy}
            aria-invalid={hint.over || undefined}
            aria-describedby={hintId}
            onChange={(e) => draft.set("reason", e.target.value)}
          />
        </label>
        <small
          id={hintId}
          className={hint.over ? "ln-composer-over" : undefined}
        >
          {hint.text}
        </small>
        <p>
          A administração poderá ler a conversa inteira, inclusive o que foi
          apagado, até o chamado ser encerrado.
        </p>
        <p>
          Só a administração fica sabendo que a denúncia é sua. Quem é da
          administração e participa deste contrato não tem acesso.
        </p>
        {error && <Notice alert>{error}</Notice>}
      </div>
    </ConfirmDialog>
  );
}
/** No contrato, para quem já não lê a conversa. */
export function FormerChat({
  uid,
  role,
  missionId,
}: Scope & { missionId: string }) {
  const scope = { uid, role },
    canReport = useCanReport(scope),
    report = useReport(scope, missionId);
  return (
    <>
      {canReport && (
        <section className="ln-chat" aria-labelledby="conversa">
          <h3 id="conversa">Conversa do contrato</h3>
          <p>
            Você não lê mais esta conversa, mas ainda pode denunciar o que
            aconteceu nela.
          </p>
          <div className="ln-report-entry">
            <Button variant="ghost" onClick={() => report.start()}>
              Denunciar a conversa
            </Button>
          </div>
        </section>
      )}
      {report.view}
    </>
  );
}
/** No suporte: alcança também contratos cancelados e mesas de que a pessoa saiu. */
export function ReportFromSupport({ scope }: { scope: Scope }) {
  const [open, setOpen] = useState(false),
    [chosen, setChosen] = useState(""),
    missions = useMissions(scope, open),
    reservations = useReservations(scope, open),
    report = useReport(scope, chosen);
  const ready = missions.data && reservations.data,
    list = ready
      ? reportableMissions(
          missions.data as Mission[],
          reservations.data as Reservation[],
          scope.uid,
        )
      : [];
  return (
    <div className="ln-report-entry">
      <Button
        variant="ghost"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        Denunciar a conversa de um contrato
      </Button>
      {open &&
        (missions.isError || reservations.isError ? (
          <Notice alert>
            Não foi possível consultar os contratos.{" "}
            <button
              type="button"
              className="ln-text-button"
              onClick={() => {
                void missions.refetch();
                void reservations.refetch();
              }}
            >
              Tentar novamente
            </button>
          </Notice>
        ) : !ready ? (
          <p role="status">Buscando seus contratos…</p>
        ) : !list.length ? (
          <p role="status">Você ainda não participou de nenhum contrato.</p>
        ) : (
          <>
            <label>
              Contrato, mesmo cancelado ou de que você já saiu
              <select
                value={chosen}
                onChange={(e) => setChosen(e.target.value)}
              >
                <option value="">Escolha o contrato</option>
                {list.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.title} · {formatPastDate(m.starts_at)}
                  </option>
                ))}
              </select>
            </label>
            <Button
              disabled={!chosen}
              reason="Escolha o contrato."
              onClick={() => report.start()}
            >
              Continuar
            </Button>
          </>
        ))}
      {report.view}
    </div>
  );
}
