import { useState, useEffect, type FormEvent } from "react";
import { supabase } from "../../lib/supabase";
import { passwordProblem } from "../../auth-utils.mjs";
import { isExpiredLogin } from "../../lib/sessionClock";
import { Button } from "../../components/ui";
export function AccountSecurity() {
  const [passwordOpen, setPasswordOpen] = useState(false);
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
  async function load() {
    if (!supabase) return;
    let { data, error } = await supabase.auth.mfa.listFactors();
    // Anotada a recusa por vencimento, a segunda consulta renova o login.
    if (isExpiredLogin(error))
      ({ data, error } = await supabase.auth.mfa.listFactors());
    if (error || !data) {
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
      setPasswordOpen(false);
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
    <div className="ln-profile-security">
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
        <div className="ln-profile-security-row">
          <span>Senha</span>
          <Button
            aria-expanded={passwordOpen}
            onClick={() => setPasswordOpen(!passwordOpen)}
            disabled={busy}
          >
            {" "}
            {passwordOpen ? "Cancelar" : "Trocar senha"}{" "}
          </Button>
        </div>
        {passwordOpen && (
          <form onSubmit={change}>
            <p>Escolha uma senha exclusiva, com pelo menos 12 caracteres.</p>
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
            <Button type="submit" variant="primary" disabled={busy}>
              Salvar nova senha
            </Button>
          </form>
        )}
      </section>
      <section>
        <div className="ln-profile-security-row">
          <div>
            <span>Verificação em duas etapas</span>{" "}
            <span
              className={
                "ln-profile-status " +
                (factors.length ? "ln-profile-status-ok" : "")
              }
            >
              {!factorReady
                ? "Consultando…"
                : factors.length
                  ? "Ligada"
                  : "Desligada"}
            </span>
            <p>Pede um código do app autenticador a cada entrada.</p>
          </div>
          {factorReady && !factors.length && !enroll && (
            <Button onClick={() => void start()} disabled={busy}>
              Ligar
            </Button>
          )}
        </div>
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
              <Button type="submit" variant="primary" disabled={busy}>
                Confirmar proteção
              </Button>
              <Button disabled={busy} onClick={() => void cancelEnroll()}>
                Cancelar configuração
              </Button>
            </form>
          </div>
        )}
        <details className="ln-profile-security-help">
          <summary>Perdeu o autenticador?</summary>
          <p>Procure a administração. Não compartilhe senhas ou códigos.</p>
        </details>
      </section>
      <section>
        <details className="ln-profile-security-help">
          <summary>Outros dispositivos</summary>
          <p>
            Encerre as sessões de outros dispositivos, mantendo este acesso.
            Tokens já emitidos podem continuar válidos até expirar.
          </p>
          <Button
            disabled={busy}
            onClick={() => {
              if (
                window.confirm("Encerrar as sessões dos outros dispositivos?")
              )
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
          </Button>
        </details>
      </section>
    </div>
  );
}
