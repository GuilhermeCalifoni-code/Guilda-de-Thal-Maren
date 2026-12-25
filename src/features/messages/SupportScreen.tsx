import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useLocation, useNavigate } from "react-router";
import type { Profile } from "../../app/roles";
import { selectedRouteId } from "../../app/routes";
import {
  Button,
  Chips,
  EmptyState,
  Notice,
  PageHeader,
} from "../../components/ui";
import {
  RecordError,
  RecordLoading,
} from "../../components/ui/LanternaRecords";
import {
  useCanReport,
  useMessageAction,
  useMessageDraft,
  useTickets,
} from "../../lib/conversation";
import { relativeTime } from "../../lib/format";
import { messageDraftKey, readDraft } from "../../lib/messageDraft";
import {
  isAdminRole,
  lengthHint,
  messageText,
  limits,
  supportPath,
  ticketState,
  type Ticket,
} from "../../lib/messages";
import { useFeature, useFeatureAnswer } from "../../lib/queries";
import { ReportFromSupport } from "./Report";
import { TicketView } from "./TicketView";
type Scope = { uid: string; role: string };
const filters = ["Abertos", "Encerrados", "Todos"] as const;
const stateOf: Record<string, Ticket["status"] | null> = {
  Abertos: "open",
  Encerrados: "closed",
  Todos: null,
};
export default function SupportScreen({
  uid,
  profile,
}: {
  uid: string;
  profile: Profile;
}) {
  const { role } = profile,
    scope = { uid, role },
    on = useFeatureAnswer(scope, "support"),
    path = useLocation().pathname,
    id = selectedRouteId(path),
    admin = isAdminRole(role),
    area = path.startsWith("/admin");
  if (on === undefined)
    return (
      <p role="status" className="portal-loading">
        Abrindo o suporte…
      </p>
    );
  if (!on || (area && !admin))
    return (
      <Navigate
        to="/"
        replace
        state={{ routeNotice: on ? "forbidden" : "missing" }}
      />
    );
  if (admin && !area) return <Navigate to={supportPath(role, id)} replace />;
  return id ? (
    <TicketView key={id} scope={scope} id={id} />
  ) : (
    <TicketList scope={scope} />
  );
}
function TicketList({ scope }: { scope: Scope }) {
  const staff = isAdminRole(scope.role),
    canReport = useCanReport(scope),
    complaints = useFeature(scope, "chat_complaints"),
    draftKey = messageDraftKey(scope.uid, "chamado-novo");
  const [filter, setFilter] = useState<string>(staff ? "Abertos" : "Todos"),
    // Um rascunho esperando volta a aparecer aberto.
    [writing, setWriting] = useState(
      () => !!Object.keys(readDraft(draftKey).values).length,
    );
  const query = useTickets(scope, stateOf[filter]),
    tickets = query.data?.pages.flatMap((p) => p.tickets) ?? [],
    list = useRef<HTMLUListElement>(null),
    opener = useRef<HTMLButtonElement>(null),
    from = (useLocation().state as { ticket?: string } | null)?.ticket;
  const now = new Date();
  useEffect(() => {
    if (from && query.isSuccess)
      document.getElementById("chamado-" + from)?.focus();
  }, [from, query.isSuccess]);
  return (
    <section className="ln-r2 ln-finish ln-r3 ln-support">
      <PageHeader
        title={staff ? "Chamados de suporte" : "Suporte"}
        description={
          staff
            ? "Pedidos dos membros e as respostas da administração."
            : "Dúvida, problema ou pedido? Fale com a administração. Só você e ela leem seus chamados."
        }
        action={
          !writing && (
            <Button
              ref={opener}
              variant={staff ? "secondary" : "primary"}
              onClick={() => setWriting(true)}
            >
              Abrir chamado
            </Button>
          )
        }
      />
      {writing && (
        <NewTicket
          scope={scope}
          draftKey={draftKey}
          onClose={() => {
            setWriting(false);
            requestAnimationFrame(() => opener.current?.focus());
          }}
        />
      )}
      {canReport && <ReportFromSupport scope={scope} />}
      <Chips
        items={filters}
        value={filter}
        onChange={setFilter}
        label="Situação dos chamados"
      />
      {query.isError && !query.data ? (
        <RecordError
          error="Não foi possível consultar os chamados."
          retry={() => void query.refetch()}
        />
      ) : query.isPending ? (
        <RecordLoading variant="list" />
      ) : !tickets.length ? (
        <EmptyState
          title={
            filter === "Todos"
              ? "Nenhum chamado por aqui"
              : filter === "Abertos"
                ? "Nenhum chamado aberto"
                : "Nenhum chamado encerrado"
          }
          description={
            staff
              ? "Quando um membro pedir ajuda, o chamado aparece aqui."
              : "Quando precisar de ajuda, abra um chamado e acompanhe a resposta aqui."
          }
        />
      ) : (
        <>
          <ul
            className="ln-ticket-list"
            ref={list}
            tabIndex={-1}
            aria-label="Chamados"
          >
            {tickets.map((t) => (
              <li key={t.id}>
                <Link id={"chamado-" + t.id} to={supportPath(scope.role, t.id)}>
                  <strong>{t.subject}</strong>
                  <span
                    className={
                      "ln-ticket-state ln-ticket-" +
                      (t.status === "closed"
                        ? "closed"
                        : t.answered
                          ? "answered"
                          : "waiting")
                    }
                  >
                    {ticketState(t, staff)}
                  </span>
                  <small>
                    {complaints && t.complaint && (
                      <>
                        <b className="ln-ticket-complaint">Denúncia</b>
                        {" · "}
                      </>
                    )}
                    Nº {t.number}
                    {staff &&
                      " · " + (t.mine ? "Seu chamado" : t.author || "Membro")}
                    {" · atualizado " + relativeTime(t.updated_at, now)}
                  </small>
                </Link>
              </li>
            ))}
          </ul>
          {query.isFetchNextPageError && (
            <Notice alert>Não foi possível buscar mais chamados.</Notice>
          )}
          {query.hasNextPage && (
            <Button
              aria-disabled={query.isFetchingNextPage || undefined}
              onClick={() => {
                if (!query.isFetchingNextPage)
                  void query.fetchNextPage().then((r) => {
                    if (!r.hasNextPage) list.current?.focus();
                  });
              }}
            >
              {query.isFetchingNextPage
                ? "Buscando…"
                : "Ver chamados anteriores"}
            </Button>
          )}
        </>
      )}
    </section>
  );
}
function NewTicket({
  scope,
  draftKey,
  onClose,
}: {
  scope: Scope;
  draftKey: string;
  onClose: () => void;
}) {
  const draft = useMessageDraft(draftKey),
    { busy, error, run } = useMessageAction(scope),
    navigate = useNavigate(),
    first = useRef<HTMLInputElement>(null);
  const subject = draft.values.subject ?? "",
    body = draft.values.body ?? "",
    title = lengthHint(subject, limits.subject),
    text = lengthHint(body, limits.support),
    sent = { subject: messageText(subject), body: messageText(body) },
    ready = !!sent.subject && !!sent.body && !title.over && !text.over;
  useEffect(() => first.current?.focus(), []);
  return (
    <form
      className="ln-composer ln-ticket-new"
      aria-labelledby="chamado-novo"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy || !ready) return;
        const key = draft.keyFor(JSON.stringify([sent.subject, sent.body])),
          done = await run("support_open", { ...sent, key });
        if (!done) return;
        draft.clear();
        if (done.id) navigate(supportPath(scope.role, done.id));
      }}
    >
      <h2 id="chamado-novo">Novo chamado</h2>
      <label>
        Assunto
        <input
          ref={first}
          value={subject}
          readOnly={busy}
          aria-invalid={title.over || undefined}
          aria-describedby="chamado-assunto"
          onChange={(e) => draft.set("subject", e.target.value)}
        />
      </label>
      <small
        id="chamado-assunto"
        className={title.over ? "ln-composer-over" : undefined}
      >
        {title.text}
      </small>
      <label>
        O que aconteceu?
        <textarea
          rows={6}
          value={body}
          readOnly={busy}
          aria-invalid={text.over || undefined}
          aria-describedby="chamado-texto"
          onChange={(e) => draft.set("body", e.target.value)}
        />
      </label>
      <small
        id="chamado-texto"
        className={text.over ? "ln-composer-over" : undefined}
      >
        {text.text || "Não escreva senhas nem dados de pagamento."}
      </small>
      {error && <Notice alert>{error}</Notice>}
      <div className="ln-ticket-actions">
        <Button
          type="submit"
          variant="primary"
          aria-disabled={busy || undefined}
          disabled={!busy && !ready}
          reason={
            title.over || text.over
              ? "Encurte o texto para enviar."
              : "Preencha o assunto e o texto."
          }
        >
          {busy ? "Enviando…" : "Enviar chamado"}
        </Button>
        <Button
          variant="ghost"
          onClick={() => {
            if (busy) return;
            onClose();
          }}
        >
          Fechar
        </Button>
      </div>
    </form>
  );
}
