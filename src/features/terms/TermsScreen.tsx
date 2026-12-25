import { useEffect, useRef, useState } from "react";
import { Link, Navigate, useLocation } from "react-router";
import "@fontsource/alegreya/latin-700.css";
import "../../styles/lanterna/guide.css";
import type { Profile } from "../../app/roles";
import { Button, Notice } from "../../components/ui";
import { RecordError } from "../../components/ui/LanternaRecords";
import { formatPastDate } from "../../lib/format";
import { useLanternaAction } from "../../lib/lanternaActions";
import {
  useFeature,
  useTerms,
  useTermsAccess,
  useTermsStatus,
} from "../../lib/queries";
import {
  currentTerms,
  readable,
  termsNames,
  type Terms,
} from "../../lib/terms";
import { RichText } from "./RichText";
import { TermsPublish } from "./TermsPublish";
/** Aceite do que está na tela: caixas sempre desmarcadas, e uma versão nova as limpa. */
function Accept({
  uid,
  role,
  texts,
  onDone,
}: {
  uid: string;
  role: string;
  texts: Terms[];
  onDone: () => void;
}) {
  const { busy, run } = useLanternaAction(uid, role);
  const [agreed, setAgreed] = useState(false),
    [age, setAge] = useState(false);
  const rules = texts.find((t) => t.kind === "regulamento"),
    privacy = texts.find((t) => t.kind === "privacidade");
  return (
    <section
      id="aceite"
      className="ln-terms-accept"
      aria-labelledby="terms-accept"
    >
      <h2 id="terms-accept">Seu aceite</h2>
      <label className="ln-terms-check">
        <input
          type="checkbox"
          checked={agreed}
          onChange={(e) => setAgreed(e.target.checked)}
        />
        <span>
          {rules
            ? `Li e aceito o ${termsNames.regulamento}, versão ${rules.version}, inclusive os blocos em destaque.`
            : `Li a ${termsNames.privacidade}, versão ${privacy?.version}.`}
        </span>
      </label>
      <label className="ln-terms-check">
        <input
          type="checkbox"
          checked={age}
          onChange={(e) => setAge(e.target.checked)}
        />
        <span>Confirmo que tenho a idade mínima exigida pelas regras.</span>
      </label>
      {rules && privacy && (
        <p>
          A {termsNames.privacidade} é informativa. Registramos que a versão{" "}
          {privacy.version} foi apresentada a você junto com o regulamento.
        </p>
      )}
      <p>
        Guardamos a sua conta, a versão, a data e a hora. Você pode reler tudo
        no Perfil.
      </p>
      <Button
        variant="primary"
        disabled={busy || !agreed || !age}
        reason={
          busy ? "Registrando o aceite…" : "Marque as duas caixas para seguir."
        }
        onClick={() =>
          void run(
            "terms_accept",
            {
              age_confirmed: true,
              documents: texts.map(({ id, hash }) => ({ id, hash })),
            },
            { message: "Aceite registrado. Boa jornada!" },
            true,
          ).then((done) => done && onDone())
        }
      >
        Registrar aceite
      </Button>
    </section>
  );
}
export default function TermsScreen({
  uid,
  profile,
}: {
  uid: string;
  profile: Profile;
}) {
  const scope = { uid, role: profile.role },
    on = useTermsAccess(scope),
    required = useFeature(scope, "terms"),
    status = useTermsStatus(scope, on === true),
    terms = useTerms(scope, on === true),
    heading = useRef<HTMLHeadingElement>(null);
  const contract = new URLSearchParams(useLocation().search).get("contrato"),
    [accepted, setAccepted] = useState(false);
  useEffect(() => {
    if (accepted) heading.current?.focus();
  }, [accepted]);
  // Desligado, o endereço só existe para quem prepara os textos.
  if (on === false)
    return <Navigate to="/" replace state={{ routeNotice: "missing" }} />;
  if (status.isError || terms.isError)
    return (
      <RecordError
        error="Não foi possível abrir as regras da Guilda."
        retry={() => {
          void status.refetch();
          void terms.refetch();
        }}
      />
    );
  if (!status.data || !terms.data)
    return (
      <p role="status" className="portal-loading">
        Abrindo as regras…
      </p>
    );
  const current = currentTerms(terms.data.texts),
    pending = readable(status.data.pending, terms.data.texts);
  return (
    <section className="ln-r2 ln-terms">
      <header className="ln-r2-pagehead">
        <div>
          <h1 ref={heading} tabIndex={-1}>
            Regras da Guilda
          </h1>
          <p>
            O que vale entre você e a Guilda, e como cuidamos dos seus dados.
          </p>
        </div>
      </header>
      {accepted && !pending?.length && (
        <Notice>
          <p>Aceite registrado. Você já pode reservar.</p>
          <Link
            to={
              contract
                ? "/contratos/" + encodeURIComponent(contract)
                : "/contratos"
            }
          >
            {contract ? "Voltar ao contrato" : "Ver os contratos"}
          </Link>
        </Notice>
      )}
      {!required && (
        <Notice>
          <p>
            O aceite está desligado. Os jogadores ainda não veem esta página e
            nada é exigido deles.
          </p>
        </Notice>
      )}
      {!current.length && <p>Nenhum texto publicado ainda.</p>}
      {current.length > 0 && (
        <nav aria-label="Documentos" className="ln-guide-index">
          {current.map((t) => (
            <a key={t.id} href={"#" + t.kind}>
              {termsNames[t.kind]}
            </a>
          ))}
          {!!pending?.length && <a href="#aceite">Ir para o aceite</a>}
        </nav>
      )}
      {current.map((t) => {
        const mine = terms.data.accepted.find((a) => a.terms_id === t.id);
        return (
          <article key={t.id} id={t.kind} aria-label={termsNames[t.kind]}>
            <p className="ln-terms-version">
              {termsNames[t.kind]} · versão {t.version} · publicada em{" "}
              {formatPastDate(t.published_at)}
              {mine && " · aceita em " + formatPastDate(mine.accepted_at)}
            </p>
            <RichText source={t.body} />
          </article>
        );
      })}
      {pending === null ? (
        <Notice alert>
          <p>O texto mudou enquanto a página estava aberta.</p>
          <Button
            onClick={() => {
              void status.refetch();
              void terms.refetch();
            }}
          >
            Ler a versão atual
          </Button>
        </Notice>
      ) : (
        pending.length > 0 && (
          <Accept
            key={pending.map((t) => t.hash).join()}
            uid={uid}
            role={profile.role}
            texts={pending}
            onDone={() => setAccepted(true)}
          />
        )
      )}
      {profile.role === "super_admin" && (
        <TermsPublish uid={uid} role={profile.role} current={current} />
      )}
    </section>
  );
}
