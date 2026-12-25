import { useParty, useSessionInfo } from "../../lib/queries";
import { callLink } from "../../lib/sessionInfo";
type Props = { uid: string; role: string; missionId: string };
/** Link da chamada e instruções do mestre, só para quem participa. */
export function SessionDetails({ uid, role, missionId }: Props) {
  const query = useSessionInfo({ uid, role }, missionId, true),
    info = query.data,
    call = callLink(info?.call_url);
  return (
    <section className="ln-session-info">
      <h3>Para a sessão</h3>
      {query.isPending ? (
        <p>Consultando as instruções…</p>
      ) : query.isError ? (
        <p role="alert">
          Não foi possível consultar as instruções.{" "}
          <button
            type="button"
            className="ln-text-button"
            onClick={() => void query.refetch()}
          >
            Tentar novamente
          </button>
        </p>
      ) : !call && !info?.instructions ? (
        <p>
          O mestre ainda não deixou o link da chamada nem instruções. Você
          recebe uma mensagem quando ele deixar.
        </p>
      ) : (
        <>
          {info?.instructions && (
            <p className="ln-preserve">{info.instructions}</p>
          )}
          {call && (
            <p>
              <a
                className="ln-session-call"
                href={call.href}
                target="_blank"
                rel="noopener noreferrer"
              >
                Entrar na chamada ↗
              </a>
              <small>Abre {call.host} em outra aba.</small>
            </p>
          )}
        </>
      )}
    </section>
  );
}
/** Quem vai à mesa: personagem, classe e nível. Nunca o nome da conta. */
export function Party({ uid, role, missionId }: Props) {
  const query = useParty({ uid, role }, missionId, true);
  if (query.isError)
    return (
      <p role="alert">
        Não foi possível consultar a companhia.{" "}
        <button
          type="button"
          className="ln-text-button"
          onClick={() => void query.refetch()}
        >
          Tentar novamente
        </button>
      </p>
    );
  if (!query.data?.length) return null;
  return (
    <ul className="ln-party" aria-label="Sua companhia nesta mesa">
      {query.data.map((member, i) => (
        <li key={i}>
          <strong>
            {member.name}
            {member.mine && <span> (você)</span>}
          </strong>
          <small>
            {member.class_name} · Nível {member.level}
          </small>
        </li>
      ))}
    </ul>
  );
}
