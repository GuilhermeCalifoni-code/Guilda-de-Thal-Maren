import { useState, useEffect, useRef, type FormEvent } from "react";
import { supabase } from "../../lib/supabase";
import { passwordProblem } from "../../auth-utils.mjs";
export function AccountSecurity({ close }: { close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [factors, setFactors] = useState<
      { id: string; friendly_name?: string }[]
    >([]),
    [factorReady, setFactorReady] = useState(false);
  const [enroll, setEnroll] = useState<{
    id: string;
    qr: string;
    secret: string;
  } | null>(null);
  const [code, setCode] = useState(""),
    [show, setShow] = useState(false);
  useEffect(() => {
    const el = ref.current;
    el?.showModal();
    return () => {
      el?.close();
    };
  }, []);
  async function load() {
    if (!supabase) return;
    const { data, error } = await supabase.auth.mfa.listFactors();
    if (error) {
      setError("Não foi possível consultar o segundo fator.");
      return;
    }
    setFactors(data.totp);
    setFactorReady(true);
  }
  useEffect(() => {
    void load();
  }, []);
  async function run(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await fn();
    } catch {
      setError(
        "Não foi possível concluir. Confira os dados ou tente novamente.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function change(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget,
      d = new FormData(form),
      password = String(d.get("newPassword") || ""),
      confirm = String(d.get("confirmPassword") || "");
    const problem = passwordProblem(password, confirm);
    if (problem) {
      setError(problem);
      return;
    }
    await run(async () => {
      if (!supabase) return;
      const { error } = await supabase.auth.updateUser({ password });
      if (error) {
        setError(
          "A senha não foi alterada. Entre novamente se a sessão não for recente, ou solicite ajuda à administração.",
        );
        return;
      }
      form.reset();
      setNotice(
        "Senha alterada com sucesso. Guarde-a em um gerenciador de senhas.",
      );
    });
  }
  async function start() {
    await run(async () => {
      if (!supabase) return;
      const { data, error } = await supabase.auth.mfa.enroll({
        factorType: "totp",
        friendlyName: "Thal’Maren " + Date.now(),
      });
      if (error || !data) throw error;
      setEnroll({
        id: data.id,
        qr: data.totp.qr_code,
        secret: data.totp.secret,
      });
      setCode("");
    });
  }
  async function verify(e: FormEvent) {
    e.preventDefault();
    await run(async () => {
      if (!supabase || !enroll) return;
      const { error } = await supabase.auth.mfa.challengeAndVerify({
        factorId: enroll.id,
        code: code.trim(),
      });
      if (error) {
        setError(
          "Código inválido ou expirado. Confira o aplicativo autenticador.",
        );
        return;
      }
      setEnroll(null);
      setCode("");
      setNotice(
        "Segundo fator ativado. Ele será solicitado nos próximos acessos.",
      );
      await load();
    });
  }
  async function cancelEnroll() {
    await run(async () => {
      if (!supabase || !enroll) return;
      const { error } = await supabase.auth.mfa.unenroll({
        factorId: enroll.id,
      });
      if (error) throw error;
      setEnroll(null);
      setCode("");
      setNotice("Configuração cancelada.");
    });
  }
  return (
    <dialog
      ref={ref}
      className="account-security-dialog"
      aria-labelledby="account-security-heading"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy && !enroll) close();
      }}
    >
      <header>
        <h2 id="account-security-heading">Segurança da conta</h2>
        <p>Proteja o acesso à Guilda.</p>
      </header>
      <button
        type="button"
        className="security-close"
        onClick={close}
        disabled={busy || !!enroll}
        aria-label="Fechar configurações de segurança"
      >
        ×
      </button>
      {error && (
        <p role="alert" className="notice error">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="notice">
          {notice}
        </p>
      )}
      <section>
        <h3>Alterar senha</h3>
        <p>Escolha uma senha exclusiva, com pelo menos 12 caracteres.</p>
        <form onSubmit={change}>
          <label>
            Nova senha
            <input
              name="newPassword"
              type={show ? "text" : "password"}
              autoComplete="new-password"
              minLength={12}
              maxLength={72}
              required
            />
          </label>
          <label>
            Confirmar nova senha
            <input
              name="confirmPassword"
              type={show ? "text" : "password"}
              autoComplete="new-password"
              required
            />
          </label>
          <label className="auth-check">
            <input
              type="checkbox"
              checked={show}
              onChange={(e) => setShow(e.target.checked)}
            />{" "}
            Mostrar senhas
          </label>
          <button type="submit" className="secondary" disabled={busy}>
            Salvar nova senha
          </button>
        </form>
      </section>
      <section>
        <h3>Autenticação em duas etapas</h3>
        <p>
          {!factorReady
            ? "Consultando proteção…"
            : factors.length
              ? "Seu aplicativo autenticador está vinculado."
              : "Ative um aplicativo autenticador TOTP para proteger futuros acessos."}
        </p>
        {factorReady && !factors.length && !enroll && (
          <button
            type="button"
            className="secondary"
            onClick={() => void start()}
            disabled={busy}
          >
            Configurar segundo fator
          </button>
        )}
        {enroll && (
          <div className="auth-enrollment">
            <p>
              Escaneie o QR com seu aplicativo autenticador. Não compartilhe o
              código de configuração.
            </p>
            {enroll.qr.startsWith("data:image/") && (
              <img
                src={enroll.qr}
                alt="QR de configuração do aplicativo autenticador"
              />
            )}
            <details>
              <summary>Inserir chave manualmente</summary>
              <code>{enroll.secret}</code>
            </details>
            <form onSubmit={verify}>
              <label>
                Código de seis dígitos
                <input
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                  required
                />
              </label>
              <button type="submit" className="secondary" disabled={busy}>
                Confirmar proteção
              </button>
              <button
                type="button"
                className="link"
                disabled={busy}
                onClick={() => void cancelEnroll()}
              >
                Cancelar configuração
              </button>
            </form>
          </div>
        )}
        <p className="safe">
          Perdeu o autenticador? Procure a administração. Não compartilhe senhas
          ou códigos.
        </p>
      </section>
      <section>
        <h3>Outros dispositivos</h3>
        <p>
          Encerre as sessões de outros dispositivos, mantendo este acesso.
          Tokens já emitidos podem continuar válidos até expirar.
        </p>
        <button
          type="button"
          className="secondary"
          disabled={busy}
          onClick={() => {
            if (window.confirm("Encerrar as sessões dos outros dispositivos?"))
              void run(async () => {
                if (!supabase) return;
                const { error } = await supabase.auth.signOut({
                  scope: "others",
                });
                if (error) throw error;
                setNotice("Sessões dos outros dispositivos revogadas.");
              });
          }}
        >
          Encerrar outras sessões
        </button>
      </section>
    </dialog>
  );
}
