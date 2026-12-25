import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import { Button, ConfirmDialog, Notice, useToast } from "../../components/ui";
import { useMessageAction, useTicket } from "../../lib/conversation";
import { formatPastDate } from "../../lib/format";
import { messageDraftKey } from "../../lib/messageDraft";
import {
  isAdminRole,
  limits,
  supportPath,
  ticketState,
} from "../../lib/messages";
import { Composer } from "./Composer";
import { Thread, ThreadStatus } from "./Thread";
/** Um chamado e as respostas. Use `key` com o identificador. */
export function TicketView({
  scope,
  id,
}: {
  scope: { uid: string; role: string };
  id: string;
}) {
  const staff = isAdminRole(scope.role),
    query = useTicket(scope, id),
    sending = useMessageAction(scope),
    changing = useMessageAction(scope),
    toast = useToast(),
    heading = useRef<HTMLHeadingElement>(null),
    [closing, setClosing] = useState(false);
  const { data } = query,
    ticket = data?.info,
    loaded = !!ticket;
  useEffect(() => {
    if (!loaded) return;
    window.scrollTo({ top: 0, behavior: "instant" });
    heading.current?.focus({ preventScroll: true });
  }, [loaded]);
  return (
    <section
      className="ln-r2 ln-finish ln-r3 ln-support"
      aria-label="Chamado de suporte"
    >
      <Link
        className="ln-r3-link"
        to={supportPath(scope.role)}
        state={{ ticket: id }}
      >
        ← {staff ? "Chamados de suporte" : "Suporte"}
      </Link>
      <ThreadStatus what="o chamado" loaded={loaded} {...query} />
      {data && ticket && (
        <>
          <header className="ln-ticket-heading">
            <h1 ref={heading} tabIndex={-1}>
              {ticket.subject}
            </h1>
            <p>
              Chamado nº {ticket.number}
              {staff &&
                " · " +
                  (ticket.mine
                    ? "Seu chamado"
                    : "De " + (ticket.author || "membro"))}
              {" · aberto em " + formatPastDate(ticket.created_at)} ·{" "}
              <strong>{ticketState(ticket, staff)}</strong>
            </p>
            <p>
              {staff && !ticket.mine
                ? "Quem abriu lê a sua resposta como “Administração”, sem o seu nome."
                : "Só você e a administração leem este chamado."}
            </p>
          </header>
          <Thread
            label="Mensagens do chamado"
            messages={data.messages}
            empty="Nenhuma mensagem neste chamado."
            hasOlder={data.next !== null}
            loadingOlder={query.loadingOlder}
            olderFailed={query.olderFailed}
            onOlder={query.older}
            onDelete={async (message) => {
              const done = !!(await changing.run("support_delete", {
                id: message,
              }));
              if (done) query.deleted(message);
              return done;
            }}
          />
          {changing.error && <Notice alert>{changing.error}</Notice>}
          {ticket.status === "closed" && (
            <p>
              {ticket.mine
                ? "Este chamado foi encerrado. Se responder, ele reabre."
                : "Este chamado foi encerrado. Só quem abriu pode reabrir, respondendo nele."}
            </p>
          )}
          {(ticket.mine || ticket.status === "open") && (
            <Composer
              draftKey={messageDraftKey(scope.uid, "chamado:" + id)}
              label={
                staff && !ticket.mine
                  ? "Resposta da administração"
                  : "Sua resposta"
              }
              max={limits.support}
              submit={
                ticket.status === "closed" ? "Reabrir e enviar" : "Enviar"
              }
              busy={sending.busy}
              error={sending.error}
              onSend={async (body, key) =>
                !!(await sending.run("support_reply", {
                  ticket_id: id,
                  body,
                  key,
                }))
              }
            />
          )}
          {ticket.status === "open" && (
            <div className="ln-ticket-close">
              <Button onClick={() => setClosing(true)}>Encerrar chamado</Button>
            </div>
          )}
          {closing && (
            <ConfirmDialog
              title={"Encerrar o chamado nº " + ticket.number}
              confirm="Encerrar chamado"
              onClose={() => setClosing(false)}
              onConfirm={() => {
                setClosing(false);
                void changing
                  .run("support_close", { ticket_id: id })
                  .then((done) => {
                    if (!done) return;
                    heading.current?.focus({ preventScroll: true });
                    toast({ message: "Chamado encerrado." });
                  });
              }}
            >
              <p>
                {ticket.mine
                  ? "Encerre quando estiver resolvido. Se precisar, responda nele para reabrir."
                  : "Quem abriu recebe um aviso e pode reabrir respondendo no chamado."}
              </p>
            </ConfirmDialog>
          )}
        </>
      )}
    </section>
  );
}
