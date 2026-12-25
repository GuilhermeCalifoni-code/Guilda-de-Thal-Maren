import { useLayoutEffect, useRef, useState } from "react";
import { ConfirmDialog, Notice } from "../../components/ui";
import { formatPastDate, plural } from "../../lib/format";
import {
  announcement,
  authorName,
  byDay,
  type Message,
} from "../../lib/messages";
/**
 * Histórico de uma conversa. Acompanha as novidades só de quem está no fim; quem lê o
 * passado fica onde está, e o leitor de tela ouve apenas o que chegou.
 */
export function Thread({
  label,
  messages,
  empty,
  hasOlder,
  loadingOlder,
  olderFailed,
  onOlder,
  onDelete,
  onReport,
}: {
  label: string;
  messages: Message[];
  empty: string;
  hasOlder: boolean;
  loadingOlder: boolean;
  olderFailed: boolean;
  onOlder: () => void;
  /** Ausente quando nada pode ser apagado. */
  onDelete?: (id: number) => Promise<boolean>;
  /** Presente quando dá para denunciar as mensagens dos outros. */
  onReport?: (message: Message) => void;
}) {
  const log = useRef<HTMLDivElement>(null),
    // A mensagem no alto da vista e a distância dela até a borda.
    anchor = useRef<{ item: HTMLElement; offset: number } | null>(null),
    atEnd = useRef(true),
    range = useRef<{ first: number; last: number } | null>(null);
  const [unseen, setUnseen] = useState(0),
    [spoken, setSpoken] = useState({ id: 0, text: "" }),
    [confirm, setConfirm] = useState<Message | null>(null);
  const say = (text: string) =>
    text && setSpoken((old) => ({ id: old.id + 1, text }));
  const remember = () => {
    const box = log.current!;
    atEnd.current = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
    const item = [...box.querySelectorAll<HTMLElement>("[data-message]")].find(
      (el) => el.offsetTop + el.offsetHeight > box.scrollTop,
    );
    anchor.current = item
      ? { item, offset: item.offsetTop - box.scrollTop }
      : null;
  };
  const toEnd = () => {
    const box = log.current!;
    box.scrollTop = box.scrollHeight;
    setUnseen(0);
  };
  useLayoutEffect(() => {
    const box = log.current!,
      before = range.current,
      first = messages[0]?.id ?? 0,
      last = messages.at(-1)?.id ?? 0,
      arrived = before ? messages.filter((m) => m.id > before.last) : [];
    range.current = { first, last: Math.max(last, before?.last ?? 0) };
    if (!before || atEnd.current || arrived.some((m) => m.mine)) toEnd();
    else {
      if (anchor.current?.item.isConnected)
        box.scrollTop = anchor.current.item.offsetTop - anchor.current.offset;
      const others = arrived.filter((m) => !m.mine).length;
      if (others) setUnseen((n) => n + others);
    }
    if (before?.first && first < before.first) {
      const n = messages.filter((m) => m.id < before.first).length;
      say(
        n +
          " " +
          plural(n, "mensagem anterior aberta", "mensagens anteriores abertas"),
      );
      // O botão some na última página: o foco segue no histórico.
      if (!hasOlder && document.activeElement === document.body)
        box.focus({ preventScroll: true });
    } else say(announcement(arrived));
    remember();
  }, [messages]);
  return (
    <div className="ln-thread">
      <div
        ref={log}
        className="ln-thread-log"
        role="region"
        aria-label={label}
        tabIndex={0}
        onScroll={() => {
          remember();
          if (atEnd.current) setUnseen(0);
        }}
      >
        {hasOlder && (
          <button
            type="button"
            className="ln-text-button ln-thread-older"
            aria-disabled={loadingOlder}
            onClick={onOlder}
          >
            {loadingOlder ? "Buscando…" : "Ver mensagens anteriores"}
          </button>
        )}
        {olderFailed && (
          <p role="alert">Não foi possível buscar as mensagens anteriores.</p>
        )}
        {!messages.length && <p className="ln-thread-empty">{empty}</p>}
        {byDay(messages).map(({ day, messages: list }) => (
          <div key={day}>
            <p className="ln-thread-day">{day}</p>
            <ol aria-label={day}>
              {list.map((m) => (
                <li
                  key={m.id}
                  data-message={m.id}
                  className={
                    m.reported
                      ? "ln-thread-reported"
                      : m.mine
                        ? "ln-thread-mine"
                        : undefined
                  }
                >
                  <div className="ln-thread-head">
                    <strong>{authorName(m)}</strong>
                    {m.mine && <span>(você)</span>}
                    {m.from_gm && (
                      <span className="ln-thread-role">Mestre</span>
                    )}
                    {m.from_staff && m.author !== "Administração" && (
                      <span className="ln-thread-role">Administração</span>
                    )}
                    {m.reported && (
                      <span className="ln-thread-role">
                        Mensagem denunciada
                      </span>
                    )}
                    <time dateTime={m.created_at}>{m.time}</time>
                    {onDelete && m.mine && m.body !== null && (
                      <button
                        type="button"
                        className="ln-text-button"
                        onClick={() => setConfirm(m)}
                      >
                        Apagar
                        <span className="ln-sr-only">
                          {" "}
                          a mensagem das {m.time}
                        </span>
                      </button>
                    )}
                    {onReport && !m.mine && (
                      <button
                        type="button"
                        className="ln-text-button"
                        onClick={() => onReport(m)}
                      >
                        Denunciar
                        <span className="ln-sr-only">
                          {" "}
                          a mensagem de {authorName(m)} das {m.time}
                        </span>
                      </button>
                    )}
                  </div>
                  <MessageText message={m} />
                </li>
              ))}
            </ol>
          </div>
        ))}
      </div>
      {unseen > 0 && (
        <button
          type="button"
          className="ln-thread-new"
          onClick={() => {
            toEnd();
            log.current?.focus({ preventScroll: true });
          }}
        >
          {unseen} {plural(unseen, "mensagem nova", "mensagens novas")} ↓
        </button>
      )}
      <p className="ln-sr-only" role="status">
        <span key={spoken.id}>{spoken.text}</span>
      </p>
      {confirm && (
        <ConfirmDialog
          title="Apagar mensagem"
          confirm="Apagar"
          onClose={() => setConfirm(null)}
          onConfirm={() => {
            const { id } = confirm;
            setConfirm(null);
            void onDelete?.(id).then((done) => {
              if (!done) return;
              // O botão que abriu a janela deixa de existir.
              log.current?.focus({ preventScroll: true });
              say("Mensagem apagada.");
            });
          }}
        >
          <p>
            O texto some para todos e não volta. No lugar fica “Mensagem
            apagada”.
          </p>
          {onReport && (
            <p>
              Uma cópia continua guardada: a administração só pode lê-la se
              alguém denunciar a conversa.
            </p>
          )}
        </ConfirmDialog>
      )}
    </div>
  );
}
/** Conta e texto. Numa denúncia, a mensagem apagada vem marcada e com o texto. */
export function MessageText({ message: m }: { message: Message }) {
  return (
    <>
      {m.account && (
        <p className="ln-thread-account">
          Conta: {m.account}
          {m.account_email && " · " + m.account_email}
        </p>
      )}
      {(m.body === null || m.deleted_at) && (
        <p className="ln-thread-gone">
          Mensagem apagada
          {m.body !== null && m.deleted_at && (
            <> em {formatPastDate(m.deleted_at)}. O texto era:</>
          )}
        </p>
      )}
      {m.body !== null && <p className="ln-thread-body">{m.body}</p>}
    </>
  );
}
/** Consulta em andamento, recusada ou sem conexão. Nada quando está tudo bem. */
export function ThreadStatus({
  what,
  loaded,
  error,
  refused,
  retry,
}: {
  what: string;
  loaded: boolean;
  error: Error | null;
  refused: boolean;
  retry: () => void;
}) {
  if (!error) return loaded ? null : <p role="status">Abrindo {what}…</p>;
  if (refused) return <Notice alert>{error.message}.</Notice>;
  return (
    <p role="status" className="ln-thread-offline">
      {loaded
        ? "Sem conexão com a Guilda: pode haver mensagem nova que não aparece aqui."
        : `Não foi possível abrir ${what}.`}{" "}
      <button type="button" className="ln-text-button" onClick={retry}>
        Tentar novamente
      </button>
    </p>
  );
}
