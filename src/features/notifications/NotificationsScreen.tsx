import { Link } from "react-router";
import type { Profile } from "../../app/roles";
import { Button, PageHeader, guildEmptyStates } from "../../components/ui";
import {
  RecordLoading,
  RecordError,
  RecordEmpty,
} from "../../components/ui/LanternaRecords";
import { useFeature, useNotifications } from "../../lib/queries";
import { noticeTopic, supportPath } from "../../lib/messages";
import { useLanternaAction } from "../../lib/lanternaActions";
import { relativeTime, plural } from "../../lib/format";
import { groupNotices, noticeView } from "../../lib/lanternaRecords";
import type { Notice } from "../../lib/types";
export function NotificationsScreen({
  uid,
  profile,
}: {
  uid: string;
  profile: Profile;
}) {
  const query = useNotifications({ uid, role: profile.role }),
    all = (query.data || []) as Notice[];
  const { busy, run } = useLanternaAction(uid, profile.role),
    unread = all.filter((x) => !x.read_at).length;
  // Só pergunta ao servidor quando há um aviso dessas funções para abrir.
  const topics = new Set(all.map(noticeTopic)),
    scope = { uid, role: profile.role },
    support = useFeature(scope, "support", topics.has("support")),
    chat = useFeature(scope, "contract_chat", topics.has("chat"));
  const now = new Date();
  return (
    <section className="ln-r2 ln-finish ln-r3 ln-messages">
      <PageHeader
        title="Mensagens"
        description={
          unread
            ? unread +
              " " +
              plural(unread, "mensagem não lida", "mensagens não lidas")
            : "Nenhuma mensagem não lida"
        }
        action={
          <Button
            disabled={busy || !unread}
            reason={busy ? "Registrando a leitura…" : "Nenhuma mensagem nova."}
            onClick={() =>
              void run(
                "notifications_read",
                {},
                { message: "Mensagens registradas como lidas." },
              )
            }
          >
            Marcar todas como lidas
          </Button>
        }
      />
      {query.error ? (
        <RecordError
          error={query.error.message}
          retry={() => void query.refetch()}
        />
      ) : query.isPending ? (
        <RecordLoading variant="list" />
      ) : !all.length ? (
        <RecordEmpty
          {...guildEmptyStates.messages}
          action={
            <Link className="ln-r3-link" to="/contratos">
              Ver contratos →
            </Link>
          }
        />
      ) : (
        <div className="ln-r3-message-list">
          {groupNotices(all, now).map(([group, notes]) => (
            <section key={group}>
              <h2>{group}</h2>
              {notes.map((note) => {
                const kind = noticeView(note);
                return (
                  <article
                    key={note.id}
                    className={
                      "ln-r3-message" + (!note.read_at ? " ln-r3-unread" : "")
                    }
                  >
                    <span className="ln-r3-message-icon" aria-hidden="true">
                      {note.kind === "vacancy" ? (
                        <svg
                          width="24"
                          height="24"
                          viewBox="0 0 24 24"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="1.6"
                          strokeLinecap="round"
                        >
                          <path d="M5 17h14l-2-3v-4a5 5 0 0 0-10 0v4zM10 20h4M12 3v2" />
                        </svg>
                      ) : (
                        kind.icon
                      )}
                    </span>
                    <div>
                      <div className="ln-r3-message-title">
                        <strong>{kind.title}</strong>
                        <small>{relativeTime(note.created_at, now)}</small>
                      </div>
                      {!note.read_at && (
                        <span className="ln-sr-only">Não lida</span>
                      )}
                      <p>{note.message}</p>
                      {kind.path && kind.link && note.target_id && (
                        <Link
                          className="ln-r3-link"
                          to={
                            kind.path +
                            encodeURIComponent(note.target_id) +
                            (chat && noticeTopic(note) === "chat"
                              ? "#conversa"
                              : (kind.hash ?? ""))
                          }
                        >
                          {chat && noticeTopic(note) === "chat"
                            ? "Abrir a conversa"
                            : kind.link}{" "}
                          →
                        </Link>
                      )}
                      {support && noticeTopic(note) === "support" && (
                        <Link
                          className="ln-r3-link"
                          to={supportPath(profile.role)}
                        >
                          Abrir o suporte →
                        </Link>
                      )}
                    </div>
                  </article>
                );
              })}
            </section>
          ))}
        </div>
      )}
    </section>
  );
}
