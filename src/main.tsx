import {
  useEffect,
  useState,
  useRef,
  type FormEvent,
  type ReactNode,
} from "react";
import { createRoot } from "react-dom/client";
import type { Session } from "@supabase/supabase-js";
import { supabase, chooseSessionPersistence } from "./supabase";
import { validRole, normalizeEmail, loginError } from "./auth-utils.mjs";
import { Home, type Profile } from "./Home";
import { AccountSecurity } from "./AccountSecurity";
import "./style.css";
import "./home.css";
import "./login.css";
import "./codex.css";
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

type Access = {
  uid: string;
  token: string;
  profile: Profile;
  factor: string | null;
};
function App() {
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
    [security, setSecurity] = useState(false),
    [code, setCode] = useState("");
  const helpRef = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!supabase) return;
    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      setReady(true);
      if (!next) setSecurity(false);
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
    token = session?.access_token;
  useEffect(() => {
    let live = true;
    setAccess(null);
    setProfileError("");
    setChecking(!!uid);
    if (!uid || !token || !supabase) {
      setChecking(false);
      return;
    }
    const db = supabase;
    const timer = setTimeout(() => {
      if (live) {
        live = false;
        setChecking(false);
        setProfileError(
          "O serviço demorou para validar seu acesso. Tente novamente.",
        );
      }
    }, 15000);
    void (async () => {
      try {
        const user = await db.auth.getUser(token);
        if (
          user.error ||
          user.data.user?.id !== uid ||
          !user.data.user.email_confirmed_at
        )
          throw new Error(
            "Sua sessão não pôde ser validada. Entre novamente ou procure a administração.",
          );
        const p = await db
          .from("profiles")
          .select("display_name,role")
          .eq("id", uid)
          .single();
        if (p.error || !p.data || !validRole(p.data.role))
          throw new Error(
            "Não foi possível validar seu perfil. Tente novamente ou fale com a administração.",
          );
        const aal = await db.auth.mfa.getAuthenticatorAssuranceLevel();
        if (aal.error || !aal.data)
          throw new Error(
            "Não foi possível verificar a segurança da sessão. Tente novamente.",
          );
        let factor: string | null = null;
        if (aal.data.nextLevel === "aal2" && aal.data.currentLevel !== "aal2") {
          const f = await db.auth.mfa.listFactors();
          if (f.error || !f.data?.totp[0])
            throw new Error(
              "Não foi possível consultar o autenticador. Procure a administração.",
            );
          factor = f.data.totp[0].id;
        }
        if (live) setAccess({ uid, token, profile: p.data as Profile, factor });
      } catch (e) {
        if (live)
          setProfileError(
            e instanceof Error
              ? e.message
              : "Não foi possível validar seu acesso.",
          );
      } finally {
        clearTimeout(timer);
        if (live) setChecking(false);
      }
    })();
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [uid, token, retry]);
  const checked =
    access?.uid === uid && access?.token === token ? access : null;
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
      setShow(false);
      setCode("");
      setSecurity(false);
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
  if (ready && session && checked && !checked.factor)
    return (
      <>
        <Home
          key={session.user.id}
          session={session}
          profile={checked.profile}
          onLogout={logout}
          logoutBusy={busy}
          logoutError={error}
          onSecurity={() => setSecurity(true)}
        />
        {security && <AccountSecurity close={() => setSecurity(false)} />}
      </>
    );
  return (
    <main className="shell login-shell login-standard">
      <div className="standard-ambient" aria-hidden="true" />
      <section
        className="access standard-access"
        aria-label="Entrada da Guilda"
      >
        <div className="standard-hanging">
          <div className="standard-hardware" aria-hidden="true">
            <i className="standard-rod" />
            <i className="standard-loop loop-left" />
            <i className="standard-loop loop-right" />
            <i className="standard-tassel tassel-left" />
            <i className="standard-tassel tassel-right" />
          </div>
          <div className="standard-fabric" aria-hidden="true" />
          <div className="standard-trim" aria-hidden="true" />
          <div className="standard-embroidery" aria-hidden="true">
            <svg viewBox="0 0 120 64" fill="none">
              <path
                d="M60 3Q69 23 92 31Q70 35 60 58Q50 35 28 31Q51 23 60 3Z M60 17L75 31 60 45 45 31Z M6 11Q29 11 49 40M114 11Q91 11 71 40M12 22Q32 21 39 33M108 22Q88 21 81 33"
                stroke="currentColor"
                strokeWidth="1.6"
              />
              <circle cx="60" cy="31" r="3" fill="currentColor" />
            </svg>
          </div>
          <div className="panel">
            <div className="standard-crest">
              <img
                src="/assets/guild-mark.webp"
                alt="Guilda de Thal’Maren"
                width="370"
                height="259"
                fetchPriority="high"
              />
            </div>
            <div className="demo">
              <span /> PORTAL PRIVADO <span />
            </div>
            {!ready ||
            (session && ((!checked && !profileError) || checking)) ? (
              <div className="login-progress" role="status">
                <span className="login-spinner" aria-hidden="true" />
                <h2>Validando seu acesso</h2>
                <p>Consultando os registros da Guilda…</p>
              </div>
            ) : session ? (
              checked?.factor ? (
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
                      {profileError ||
                        "Confirme seu acesso com a administração."}
                    </p>
                  </header>
                  <div className="ornament small">
                    <span />◇<span />
                  </div>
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
                  <h2>Portal da Guilda</h2>
                  <p>Entre e continue sua jornada.</p>
                </header>
                <div className="ornament small">
                  <span />◇<span />
                </div>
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
                        onKeyDown={(e) =>
                          setCaps(e.getModifierState("CapsLock"))
                        }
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
                      <>
                        Entrar na Guilda <span aria-hidden="true">→</span>
                      </>
                    )}
                  </button>
                </form>
                <div className="ornament small">
                  <span />◇<span />
                </div>
                <div className="closed-access">
                  <button
                    className="link"
                    type="button"
                    onClick={() => setHelp(true)}
                  >
                    Precisa de acesso? Fale com a administração.
                  </button>
                </div>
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
            <p className="safe">
              <Icon name="lock" /> Acesso exclusivo aos membros · V0.10.1
            </p>
          </div>
        </div>
      </section>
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
createRoot(document.getElementById("root")!).render(<App />);
