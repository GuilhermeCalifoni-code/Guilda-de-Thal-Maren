import {
  useEffect,
  useState,
  useRef,
  type FormEvent,
  type ReactNode,
} from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase, chooseSessionPersistence } from "../../lib/supabase";
import { clearDrafts } from "../../lib/messageDraft";
import { clearCloseDrafts } from "../../lib/closeDraft";
import { validRole, normalizeEmail, loginError } from "../../auth-utils.mjs";
import { Layout } from "../../app/Layout";
import type { Profile } from "../../app/roles";
import {
  canKeepAccess,
  factorRequirement,
  failureType,
  holdToken,
  isOpen,
  needsRenewal,
  renewalResult,
  settleAccess,
  type Access,
  type CheckOutcome,
  type HeldToken,
} from "../../lib/accessCheck";
import { isExpiredLogin } from "../../lib/sessionClock";
import { RequiredEnrollment } from "./RequiredEnrollment";
function Icon({ name }: { name: string }) {
  const paths: Record<string, ReactNode> = {
    mail: (
      <>
        <rect x="3" y="5" width="18" height="14" rx="2" />
        <path d="m3 7 9 6 9-6" />
      </>
    ),
    lock: (
      <>
        <rect x="5" y="10" width="14" height="11" rx="2" />
        <path d="M8 10V7a4 4 0 0 1 8 0v3" />
      </>
    ),
    eye: (
      <>
        <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z" />
        <circle cx="12" cy="12" r="3" />
      </>
    ),
    people: (
      <>
        <circle cx="9" cy="8" r="3" />
        <path d="M3 20v-3a6 6 0 0 1 12 0v3M16 5a3 3 0 0 1 0 6m2 3a5 5 0 0 1 3 5" />
      </>
    ),
    swords: (
      <>
        <path d="m3 3 6 1 12 12-5 5L4 9 3 3Zm10 4 5-4 3 0-1 6-5 5M3 21l6-6m-7 2 5 5" />
      </>
    ),
    book: (
      <>
        <path d="m3 6 9-4 9 4v14l-9-4-9 4V6Zm9-4v14" />
      </>
    ),
  };
  return (
    <svg
      width="21"
      height="21"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {paths[name]}
    </svg>
  );
}

class CheckFailure extends Error {
  constructor(
    message: string,
    readonly type: "refused" | "transient",
  ) {
    super(message);
  }
}
const REVALIDATE_MS = 30000;
export function AuthGate() {
  const [session, setSession] = useState<Session | null>(null),
    [ready, setReady] = useState(!supabase);
  const [access, setAccess] = useState<Access | null>(null),
    [profileError, setProfileError] = useState(""),
    [checking, setChecking] = useState(false),
    [retry, setRetry] = useState(0);
  const [show, setShow] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [caps, setCaps] = useState(false),
    [remember, setRemember] = useState(true),
    [help, setHelp] = useState(false),
    [code, setCode] = useState("");
  const helpRef = useRef<HTMLDialogElement>(null),
    held = useRef<HeldToken | null>(null);
  useEffect(() => {
    if (!supabase) return;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      setReady(true);
    });
    const timer = setTimeout(() => setReady(true), 12000);
    return () => {
      clearTimeout(timer);
      subscription.unsubscribe();
    };
  }, []);
  useEffect(() => {
    if (help) {
      helpRef.current?.showModal();
      return () => helpRef.current?.close();
    }
  }, [help]);
  const uid = session?.user.id,
    token = session?.access_token,
    expiresAt = session?.expires_at;
  useEffect(() => {
    if (!uid || !token || !supabase) {
      setAccess(null);
      setProfileError("");
      setChecking(false);
      return;
    }
    const db = supabase;
    held.current = holdToken(held.current, token, expiresAt, Date.now());
    const renew = needsRenewal(held.current, expiresAt, Date.now());
    let live = true;
    let again: ReturnType<typeof setTimeout> | undefined;
    // Renovar o token do mesmo usuário não desmonta a tela: a revalidação
    // corre em segundo plano e só uma recusa definitiva fecha o portal.
    let previous = canKeepAccess(access, uid) ? access : null;
    const block = () => {
      previous = null;
      setAccess(null);
      setChecking(true);
    };
    setProfileError("");
    if (previous) setChecking(false);
    else block();
    const settle = (outcome: CheckOutcome) => {
      if (!live) return;
      live = false;
      clearTimeout(timer);
      const next = settleAccess(previous, uid, outcome);
      // Mantido: não regrava, para preservar um nome alterado nesse meio-tempo.
      if (!next.revalidate) setAccess(next.access);
      setProfileError(next.error);
      setChecking(false);
      if (next.revalidate)
        again = setTimeout(() => setRetry((n) => n + 1), REVALIDATE_MS);
    };
    const timer = setTimeout(
      () =>
        settle({
          type: "transient",
          message:
            "O serviço demorou para validar seu acesso. Tente novamente.",
        }),
      15000,
    );
    void (async () => {
      try {
        let current = token;
        const renewLogin = async () => {
          const renewed = renewalResult(await db.auth.getSession(), uid);
          if ("failure" in renewed)
            throw new CheckFailure(
              "Sua sessão não pôde ser renovada. Entre novamente ou procure a administração.",
              renewed.failure,
            );
          return renewed.token;
        };
        // Login vencido durante uma queda de conexão: o servidor o recusaria
        // mesmo com a sessão válida. Quem decide é a renovação.
        if (renew) current = await renewLogin();
        if (!live) return;
        let user = await db.auth.getUser(current);
        if (live && isExpiredLogin(user.error)) {
          // Venceu na hora do servidor, com o relógio daqui dizendo que não: a
          // recusa já foi anotada, e a renovação decide. Uma vez só.
          const renewed = await renewLogin();
          if (!live) return;
          if (renewed !== current) user = await db.auth.getUser(renewed);
        }
        if (
          user.error ||
          user.data.user?.id !== uid ||
          !user.data.user.email_confirmed_at
        )
          throw new CheckFailure(
            "Sua sessão não pôde ser validada. Entre novamente ou procure a administração.",
            user.error ? failureType(user.error) : "refused",
          );
        const p = await db
          .from("profiles")
          .select("display_name,role,created_at")
          .eq("id", uid)
          .single();
        if (p.error || !p.data || !validRole(p.data.role))
          throw new CheckFailure(
            "Não foi possível validar seu perfil. Tente novamente ou fale com a administração.",
            p.error ? failureType(p.error, p.status) : "refused",
          );
        const aal = await db.auth.mfa.getAuthenticatorAssuranceLevel();
        if (aal.error || !aal.data)
          throw new CheckFailure(
            "Não foi possível verificar a segurança da sessão. Tente novamente.",
            aal.error ? failureType(aal.error) : "refused",
          );
        let factor: string | null = null;
        const mfaRequired =
          aal.data.nextLevel === "aal2" ||
          !!user.data.user.factors?.some((f) => f.status === "verified");
        if (mfaRequired && aal.data.currentLevel !== "aal2") {
          // Já se sabe que falta o segundo fator: fecha antes de consultá-lo,
          // para que nem uma falha de rede mantenha a tela aberta.
          if (live) block();
          const f = await db.auth.mfa.listFactors();
          if (f.error || !f.data?.totp[0])
            throw new CheckFailure(
              "Não foi possível consultar o autenticador. Procure a administração.",
              "refused",
            );
          factor = f.data.totp[0].id;
        }
        let enrollment: Access["enrollment"];
        if (p.data.role === "super_admin" && !mfaRequired) {
          const answer = await db.rpc("guild_mfa_required");
          const requirement = factorRequirement(answer);
          if (requirement === "unknown")
            throw new CheckFailure(
              "Não foi possível verificar a exigência do segundo fator. Tente novamente.",
              answer.error
                ? failureType(answer.error, answer.status)
                : "transient",
            );
          enrollment = requirement;
        }
        settle({
          type: "granted",
          access: { uid, profile: p.data as Profile, factor, enrollment },
        });
      } catch (e) {
        settle(
          e instanceof CheckFailure
            ? { type: e.type, message: e.message }
            : {
                type: "transient",
                message:
                  "Não foi possível validar seu acesso. Verifique a internet e tente novamente.",
              },
        );
      }
    })();
    return () => {
      live = false;
      clearTimeout(timer);
      clearTimeout(again);
    };
    // `access` e `expiresAt` são lidos só no início de cada verificação.
  }, [uid, token, retry]);
  const checked = uid && access?.uid === uid ? access : null;
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (busy || !supabase) return;
    setBusy(true);
    setError("");
    const data = new FormData(e.currentTarget);
    chooseSessionPersistence(remember);
    try {
      const { error } = await supabase.auth.signInWithPassword({
        email: normalizeEmail(data.get("email")),
        password: String(data.get("password") || ""),
      });
      if (error) setError(loginError(error.code));
      else {
        setShow(false);
        setCaps(false);
      }
    } catch {
      setError(
        "Não foi possível conectar. Verifique a internet e tente novamente.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function logout() {
    if (!supabase) return;
    setBusy(true);
    setError("");
    try {
      const { error } = await supabase.auth.signOut({ scope: "local" });
      if (error) throw error;
      clearDrafts();
      clearCloseDrafts();
      setShow(false);
      setCode("");
    } catch {
      setError("Não foi possível sair. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }
  async function verify(e: FormEvent) {
    e.preventDefault();
    if (busy || !checked?.factor || !supabase) return;
    setBusy(true);
    setError("");
    try {
      const { error } = await supabase.auth.mfa.challengeAndVerify({
        factorId: checked.factor,
        code: code.trim(),
      });
      if (error)
        setError(
          "Código inválido ou expirado. Confira o aplicativo autenticador.",
        );
      else {
        setCode("");
        setRetry((n) => n + 1);
      }
    } catch {
      setError("Não foi possível verificar o código. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }
  if (ready && session && checked && isOpen(checked))
    return (
      <>
        <Layout
          key={session.user.id}
          session={session}
          profile={checked.profile}
          onLogout={logout}
          logoutBusy={busy}
          logoutError={error}
          recommendFactor={checked.enrollment === "recommended"}
          onProfileName={(display_name) =>
            setAccess((a) =>
              a && a.uid === session.user.id
                ? { ...a, profile: { ...a.profile, display_name } }
                : a,
            )
          }
        />
      </>
    );
  return (
    <main className="ln-login">
      <section className="ln-login-form" aria-label="Entrada da Guilda">
        <img
          className="ln-login-crest"
          src="/assets/guild-mark.webp"
          alt="Guilda de Thal’Maren"
          width="200"
          fetchPriority="high"
        />
        <div className="ln-login-content">
          {!ready || (session && ((!checked && !profileError) || checking)) ? (
            <div className="login-progress" role="status">
              <span className="login-spinner" aria-hidden="true" />
              <h2>Validando seu acesso</h2>
              <p>Consultando os registros da Guilda…</p>
            </div>
          ) : session ? (
            checked?.enrollment === "required" ? (
              <>
                <RequiredEnrollment onVerified={() => setRetry((n) => n + 1)} />
                <button
                  className="secondary"
                  onClick={() => void logout()}
                  disabled={busy}
                >
                  Sair da conta
                </button>
              </>
            ) : checked?.factor ? (
              <>
                <header>
                  <h2>Segundo fator</h2>
                  <p>Digite o código do seu aplicativo autenticador.</p>
                </header>
                <form onSubmit={verify}>
                  <label>
                    Código de seis dígitos
                    <input
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      pattern="[0-9]{6}"
                      maxLength={6}
                      value={code}
                      onChange={(e) =>
                        setCode(e.target.value.replace(/\D/g, ""))
                      }
                      required
                    />
                  </label>
                  <button className="primary" disabled={busy}>
                    {busy ? "Verificando…" : "Verificar código"}
                  </button>
                </form>
                <button
                  className="link auth-back"
                  onClick={() => setHelp(true)}
                >
                  Perdi meu autenticador
                </button>
                <button
                  className="secondary"
                  onClick={() => void logout()}
                  disabled={busy}
                >
                  Sair da conta
                </button>
              </>
            ) : (
              <>
                <header>
                  <h2>Acesso não validado</h2>
                  <p>
                    {profileError || "Confirme seu acesso com a administração."}
                  </p>
                </header>
                <button
                  className="primary"
                  onClick={() => setRetry((n) => n + 1)}
                  disabled={checking}
                >
                  Tentar novamente
                </button>
                <button
                  className="secondary auth-back"
                  onClick={() => void logout()}
                  disabled={busy}
                >
                  Sair da conta
                </button>
                <button
                  className="link auth-back"
                  onClick={() => setHelp(true)}
                >
                  Preciso de ajuda
                </button>
              </>
            )
          ) : (
            <>
              <header>
                <h1>Bem-vindo de volta, aventureiro.</h1>
                <p>Seus contratos, sua ficha e sua mesa esperam no salão.</p>
              </header>
              <form onSubmit={submit} aria-busy={busy}>
                <label htmlFor="guild-email">
                  E-mail
                  <div className="field">
                    <Icon name="mail" />
                    <input
                      id="guild-email"
                      name="email"
                      type="email"
                      placeholder="Seu e-mail"
                      autoComplete="username"
                      autoCapitalize="none"
                      spellCheck={false}
                      required
                      disabled={busy}
                    />
                  </div>
                </label>
                <label htmlFor="guild-password">
                  Senha
                  <div className="field">
                    <Icon name="lock" />
                    <input
                      id="guild-password"
                      name="password"
                      type={show ? "text" : "password"}
                      placeholder="Sua senha"
                      autoComplete="current-password"
                      aria-describedby={caps ? "caps-warning" : undefined}
                      onKeyDown={(e) => setCaps(e.getModifierState("CapsLock"))}
                      onKeyUp={(e) => setCaps(e.getModifierState("CapsLock"))}
                      onBlur={() => setCaps(false)}
                      required
                      disabled={busy}
                    />
                    <button
                      className="icon"
                      type="button"
                      aria-label={show ? "Ocultar senha" : "Mostrar senha"}
                      aria-pressed={show}
                      onClick={() => setShow(!show)}
                    >
                      <Icon name="eye" />
                    </button>
                  </div>
                </label>
                {caps && (
                  <p id="caps-warning" role="status" className="caps-warning">
                    Caps Lock ativado.
                  </p>
                )}
                {error && (
                  <p className="notice error login-error" role="alert">
                    {error}
                  </p>
                )}
                <div className="options">
                  <label className="auth-check">
                    <input
                      type="checkbox"
                      checked={remember}
                      onChange={(e) => setRemember(e.target.checked)}
                      disabled={busy}
                    />{" "}
                    Manter-me conectado
                  </label>
                  <button
                    type="button"
                    className="link"
                    onClick={() => setHelp(true)}
                  >
                    Esqueci a senha
                  </button>
                </div>
                <button
                  className="primary"
                  disabled={busy || !supabase}
                  type="submit"
                >
                  {busy ? (
                    <>
                      <span className="login-spinner" aria-hidden="true" />{" "}
                      Entrando…
                    </>
                  ) : (
                    <>Entrar no salão</>
                  )}
                </button>
              </form>
            </>
          )}
          {session && error && (
            <p className="notice error" role="alert">
              {error}
            </p>
          )}
          {!supabase && (
            <p className="notice error" role="alert">
              Serviço de autenticação indisponível.
            </p>
          )}

          <footer className="ln-login-footer">
            Acesso só para membros.{" "}
            <button
              className="link"
              type="button"
              onClick={() => setHelp(true)}
            >
              Fale com a administração.
            </button>
          </footer>
        </div>
      </section>
      <div className="ln-login-painting" aria-hidden="true" />
      {help && (
        <dialog
          ref={helpRef}
          className="account-security-dialog login-help"
          onCancel={(e) => {
            e.preventDefault();
            setHelp(false);
          }}
          aria-labelledby="help-heading"
        >
          <header>
            <h2 id="help-heading">Recuperar acesso</h2>
            <p>O acesso é administrado pela Guilda.</p>
          </header>
          <section>
            <p>
              Solicite ao Super ADM uma nova senha informando apenas seu e-mail
              cadastrado. Para perda do autenticador, solicite uma verificação
              de identidade pela administração. Nunca envie sua senha atual ou
              códigos de autenticação.
            </p>
            <p>
              Não há cadastro público nem recuperação automática por e-mail
              neste momento.
            </p>
          </section>
          <button className="secondary" onClick={() => setHelp(false)}>
            Voltar
          </button>
        </dialog>
      )}
    </main>
  );
}
