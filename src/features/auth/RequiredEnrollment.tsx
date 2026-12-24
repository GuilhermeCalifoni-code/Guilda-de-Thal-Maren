import { useEffect, useRef, useState, type FormEvent } from "react";
import { supabase } from "../../lib/supabase";
import { EnrollmentForm, type Enrollment } from "./EnrollmentForm";
/** Super ADM sem autenticador, com a exigência ligada: só o cadastro abre o portal. */
export function RequiredEnrollment({ onVerified }: { onVerified: () => void }) {
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null),
    [code, setCode] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  // A tela troca sem recarregar: o leitor de tela precisa saber onde está.
  useEffect(() => heading.current?.focus(), []);
  async function run(fn: (db: NonNullable<typeof supabase>) => Promise<void>) {
    if (busy || !supabase) return;
    setBusy(true);
    setError("");
    try {
      await fn(supabase);
    } catch {
      setError(
        "Não foi possível concluir. Verifique a internet e tente de novo.",
      );
    } finally {
      setBusy(false);
    }
  }
  const start = () =>
    run(async ({ auth: { mfa } }) => {
      const enroll = () =>
        mfa.enroll({
          factorType: "totp",
          friendlyName: "Thal’Maren " + Date.now(),
        });
      let result = await enroll();
      if (result.error) {
        // Cadastros abandonados contam no limite de fatores e trancariam a conta.
        const { data } = await mfa.listFactors();
        for (const f of data?.all ?? [])
          if (f.status === "unverified") await mfa.unenroll({ factorId: f.id });
        result = await enroll();
      }
      if (result.error) throw result.error;
      const { id, totp } = result.data;
      setCode("");
      setEnrollment({ id, qr: totp.qr_code, secret: totp.secret });
    });
  const verify = (e: FormEvent) => {
    e.preventDefault();
    void run(async ({ auth: { mfa } }) => {
      if (!enrollment) return;
      const { error } = await mfa.challengeAndVerify({
        factorId: enrollment.id,
        code,
      });
      if (error)
        setError(
          "Código inválido ou expirado. Confira o aplicativo autenticador.",
        );
      else onVerified();
    });
  };
  return (
    <>
      <header>
        <h2 ref={heading} tabIndex={-1}>
          Cadastre o autenticador
        </h2>
        <p>
          A Guilda exige verificação em duas etapas do Super ADM. Cadastre um
          aplicativo autenticador no celular para entrar.
        </p>
      </header>
      {error && (
        <p className="notice error" role="alert">
          {error}
        </p>
      )}
      {enrollment ? (
        <EnrollmentForm
          enrollment={enrollment}
          code={code}
          onCode={setCode}
          onSubmit={verify}
        >
          <button className="primary" disabled={busy}>
            {busy ? "Verificando…" : "Confirmar e entrar"}
          </button>
        </EnrollmentForm>
      ) : (
        <button
          className="primary"
          disabled={busy}
          onClick={() => void start()}
        >
          {busy ? "Preparando…" : "Começar o cadastro"}
        </button>
      )}
    </>
  );
}
