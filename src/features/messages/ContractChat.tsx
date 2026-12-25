import { useEffect, useRef } from "react";
import { useLocation } from "react-router";
import { useChat, useMessageAction } from "../../lib/conversation";
import { limits } from "../../lib/messages";
import { messageDraftKey } from "../../lib/messageDraft";
import { Notice } from "../../components/ui";
import { Composer } from "./Composer";
import { Thread, ThreadStatus } from "./Thread";
/** Conversa entre o mestre e quem tem reserva. Use `key` com o contrato. */
export function ContractChat({
  uid,
  role,
  missionId,
}: {
  uid: string;
  role: string;
  missionId: string;
}) {
  const scope = { uid, role },
    chat = useChat(scope, missionId),
    sending = useMessageAction(scope),
    deleting = useMessageAction(scope),
    heading = useRef<HTMLHeadingElement>(null),
    { hash, key } = useLocation();
  const { data } = chat,
    ready = !!data || !!chat.error;
  useEffect(() => {
    if (!ready || hash !== "#conversa") return;
    heading.current?.scrollIntoView({ block: "start", behavior: "instant" });
    heading.current?.focus({ preventScroll: true });
  }, [ready, hash, key]);
  return (
    <section className="ln-chat" aria-labelledby="conversa">
      <h3 id="conversa" ref={heading} tabIndex={-1}>
        Conversa do contrato
      </h3>
      <p>
        Só o mestre e quem tem reserva neste contrato leem esta conversa,
        inclusive quem entrar depois.
      </p>
      <ThreadStatus what="a conversa" loaded={!!data} {...chat} />
      {data && (
        <>
          <Thread
            label="Mensagens da conversa"
            messages={data.messages}
            empty={
              data.info === "write"
                ? "Ninguém escreveu ainda. Combine aqui os detalhes da sessão."
                : "Ninguém escreveu nesta conversa."
            }
            hasOlder={data.next !== null}
            loadingOlder={chat.loadingOlder}
            olderFailed={chat.olderFailed}
            onOlder={chat.older}
            onDelete={
              data.info === "write"
                ? async (id) => {
                    const done = !!(await deleting.run("chat_delete", { id }));
                    if (done) chat.deleted(id);
                    return done;
                  }
                : undefined
            }
          />
          {deleting.error && <Notice alert>{deleting.error}</Notice>}
          {data.info === "write" ? (
            <Composer
              draftKey={messageDraftKey(uid, "contrato:" + missionId)}
              label="Escreva na conversa"
              max={limits.chat}
              submit="Enviar"
              busy={sending.busy}
              error={sending.error}
              onSend={async (body, key) =>
                !!(await sending.run("chat_send", {
                  mission_id: missionId,
                  body,
                  key,
                }))
              }
            />
          ) : (
            <p>Este contrato terminou: a conversa fica só para leitura.</p>
          )}
        </>
      )}
    </section>
  );
}
