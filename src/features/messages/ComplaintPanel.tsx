import { useEffect, useMemo, useRef, useState } from "react";
import { Button, Notice } from "../../components/ui";
import {
  useComplaintChat,
  useComplaintReads,
  useMessageAction,
} from "../../lib/conversation";
import { formatPastDate } from "../../lib/format";
import {
  authorName,
  complaintMessages,
  readingTime,
  type Complaint,
} from "../../lib/messages";
import { MessageText, Thread, ThreadStatus } from "./Thread";
type Scope = { uid: string; role: string };
/** O que a administração vê num chamado de denúncia. */
export function ComplaintPanel({
  scope,
  ticket,
  complaint,
}: {
  scope: Scope;
  ticket: string;
  complaint: Complaint;
}) {
  return (
    <section className="ln-complaint" aria-labelledby="denuncia">
      <h2 id="denuncia">Conversa denunciada</h2>
      <p>
        Contrato: <strong>{complaint.mission}</strong>.{" "}
        {complaint.message_id === null
          ? "A denúncia é sobre a conversa inteira."
          : "A denúncia aponta uma mensagem."}
      </p>
      {/* Sem acesso, some da tela; se ele voltar, é preciso pedir de novo. */}
      {complaint.can_read && <Reading scope={scope} ticket={ticket} />}
      <Reads scope={scope} ticket={ticket} />
    </section>
  );
}
function Reading({ scope, ticket }: { scope: Scope; ticket: string }) {
  const [reading, setReading] = useState<{ until?: string } | null>(null),
    [expired, setExpired] = useState(false),
    { busy, error, run } = useMessageAction(scope),
    trigger = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!reading) return;
    const timer = setTimeout(() => {
      // O foco pode estar no histórico, que sai da tela.
      if (document.activeElement?.closest(".ln-complaint-chat"))
        trigger.current?.focus({ preventScroll: true });
      setReading(null);
      setExpired(true);
    }, readingTime(reading.until));
    return () => clearTimeout(timer);
  }, [reading]);
  return (
    <>
      <p id="denuncia-registro">
        Ao abrir, a leitura fica registrada com o seu nome, a data e a hora, e
        esse registro não pode ser apagado. Ela vale por até 15 minutos.
      </p>
      <Button
        ref={trigger}
        aria-expanded={!!reading}
        aria-describedby="denuncia-registro"
        aria-disabled={busy || undefined}
        onClick={async () => {
          if (reading) return setReading(null);
          const done = await run("complaint_read", { ticket_id: ticket });
          if (!done) return;
          setExpired(false);
          setReading(done);
        }}
      >
        {busy
          ? "Registrando…"
          : reading
            ? "Fechar a conversa denunciada"
            : "Ler a conversa denunciada"}
      </Button>
      {error && <Notice alert>{error}</Notice>}
      {expired && (
        <Notice>
          O tempo desta leitura acabou e a conversa foi fechada. Para continuar,
          abra de novo: será outra leitura registrada.
        </Notice>
      )}
      {reading && (
        <div className="ln-complaint-chat">
          <Conversation scope={scope} ticket={ticket} />
        </div>
      )}
    </>
  );
}
function Conversation({ scope, ticket }: { scope: Scope; ticket: string }) {
  const query = useComplaintChat(scope, ticket),
    { data } = query,
    messages = useMemo(() => complaintMessages(data?.pages ?? []), [data]),
    reported = data?.pages[0].reported;
  if (!data)
    return (
      <ThreadStatus
        what="a conversa denunciada"
        loaded={false}
        error={query.isFetching ? null : query.error}
        refused={query.refused}
        retry={() => void query.refetch()}
      />
    );
  return (
    <>
      <p role="status">Conversa aberta. A leitura ficou registrada.</p>
      {reported && (
        <figure className="ln-complaint-message">
          <figcaption>
            <span className="ln-thread-role">Mensagem denunciada</span>{" "}
            {authorName(reported)}
            {reported.from_gm && " (mestre)"} ·{" "}
            <time dateTime={reported.created_at}>
              {formatPastDate(reported.created_at)}
            </time>
          </figcaption>
          <MessageText message={reported} />
        </figure>
      )}
      <Thread
        label="Mensagens da conversa denunciada"
        messages={messages}
        empty="Ninguém escreveu nesta conversa."
        hasOlder={query.hasNextPage}
        loadingOlder={query.isFetchingNextPage}
        olderFailed={query.isFetchNextPageError}
        onOlder={() => {
          if (!query.isFetchingNextPage) void query.fetchNextPage();
        }}
      />
    </>
  );
}
function Reads({ scope, ticket }: { scope: Scope; ticket: string }) {
  const query = useComplaintReads(scope, ticket),
    reads = query.data?.pages.flatMap((p) => p.reads) ?? [];
  return (
    <div className="ln-complaint-reads">
      <h3 id="denuncia-leituras">Quem leu a conversa</h3>
      {query.isError && (
        <Notice alert>
          Não foi possível consultar o registro.{" "}
          <button
            type="button"
            className="ln-text-button"
            onClick={() => void query.refetch()}
          >
            Tentar novamente
          </button>
        </Notice>
      )}
      {query.isPending ? (
        <p role="status">Buscando o registro…</p>
      ) : reads.length ? (
        <>
          <p>Cada linha vale por até 15 minutos de leitura.</p>
          <ul aria-labelledby="denuncia-leituras">
            {reads.map((r) => (
              <li key={r.id}>
                <strong>{r.reader}</strong>
                {r.mine && " (você)"}
                {r.reader_email && " · " + r.reader_email} ·{" "}
                <time dateTime={r.read_at}>{formatPastDate(r.read_at)}</time>
              </li>
            ))}
          </ul>
        </>
      ) : (
        query.isSuccess && <p>Ninguém leu esta conversa ainda.</p>
      )}
      {query.hasNextPage && (
        <Button
          aria-disabled={query.isFetchingNextPage || undefined}
          onClick={() => {
            if (!query.isFetchingNextPage) void query.fetchNextPage();
          }}
        >
          {query.isFetchingNextPage ? "Buscando…" : "Ver leituras anteriores"}
        </Button>
      )}
    </div>
  );
}
