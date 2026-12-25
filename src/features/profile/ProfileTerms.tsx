import { Link } from "react-router";
import { formatPastDate } from "../../lib/format";
import { useTerms, useTermsStatus } from "../../lib/queries";
import { currentTerms, termsNames } from "../../lib/terms";
/** Versão em vigor de cada texto e a data do próprio aceite. */
export function ProfileTerms({ uid, role }: { uid: string; role: string }) {
  const scope = { uid, role },
    terms = useTerms(scope, true),
    status = useTermsStatus(scope, true);
  if (terms.isError)
    return (
      <p role="alert">
        Não foi possível consultar as regras.{" "}
        <button
          type="button"
          className="ln-text-button"
          onClick={() => void terms.refetch()}
        >
          Tentar novamente
        </button>
      </p>
    );
  if (!terms.data) return <p role="status">Consultando as regras…</p>;
  const current = currentTerms(terms.data.texts);
  return (
    <>
      {!current.length && <p>Nenhum texto publicado ainda.</p>}
      {current.length > 0 && (
        <ul className="ln-profile-terms">
          {current.map((t) => {
            const mine = terms.data.accepted.find((a) => a.terms_id === t.id);
            return (
              <li key={t.id}>
                <strong>{termsNames[t.kind]}</strong>
                <span>
                  Versão {t.version} ·{" "}
                  {mine
                    ? "aceita em " + formatPastDate(mine.accepted_at)
                    : "aceite pendente"}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      <Link className="ln-r3-link" to="/regras">
        {role === "super_admin"
          ? "Ler e publicar as regras →"
          : status.data?.pending.length
            ? "Ler e aceitar →"
            : "Reler as regras →"}
      </Link>
    </>
  );
}
