import { useEffect, useState, type ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { Navigate, useLocation, useNavigate } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { resourceKey } from "../lib/queries";
import { roleNames, rank, sections, type Profile } from "./roles";
import { Accounts } from "../features/accounts/Accounts";
import { GuildVtt } from "../features/vtt/GuildVtt";
import "../portal.css";
import "../immersion.css";
import "../game.css";
import { paths, screenForPath, FeatureScreen, selectedRouteId } from "./routes";
const icons: Record<string, ReactNode> = {
  home: (
    <>
      <path d="m3 10 9-7 9 7v10h-6v-6H9v6H3Z" />
    </>
  ),
  missions: (
    <>
      <path d="M6 3h14l-2 3v15H4V7l2-4Z" />
      <path d="M8 9h6m-6 4h6m-6 4h4" />
    </>
  ),
  character: (
    <>
      <circle cx="12" cy="8" r="4" />
      <path d="M4 21v-2a8 8 0 0 1 16 0v2" />
    </>
  ),
  market: (
    <>
      <path d="M3 9h18l-2-6H5Z M5 9v12h14V9M9 21v-7h6v7" />
    </>
  ),
  library: (
    <>
      <path d="M3 4h7v16H3ZM14 4h6v16h-6M6 8h1m10 0h1" />
    </>
  ),
  rumors: (
    <>
      <path d="M4 4h16v13H9l-5 4Z" />
      <path d="M8 8h8m-8 4h6" />
    </>
  ),
  archive: (
    <>
      <rect x="3" y="3" width="18" height="5" rx="1" />
      <path d="M5 8v13h14V8m-10 5h6" />
    </>
  ),
  shield: (
    <>
      <path d="m12 3 8 3v6c0 5-4 8-8 10-4-2-8-5-8-10V6Z" />
      <path d="m9 12 2 2 4-4" />
    </>
  ),
  users: (
    <>
      <circle cx="9" cy="8" r="3" />
      <path d="M2 21v-3a7 7 0 0 1 14 0v3m1-16a3 3 0 0 1 0 6m2 4a5 5 0 0 1 3 5" />
    </>
  ),
  logout: (
    <>
      <path d="M10 3H4v18h6m4-14 5 5-5 5m-5-5h10" />
    </>
  ),
  menu: <path d="M3 6h18M3 12h18M3 18h18" />,
  arrow: <path d="M5 12h14m-6-6 6 6-6 6" />,
};
function I({ name }: { name: string }) {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.65"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {icons[name] || icons.home}
    </svg>
  );
}
export function Layout({
  session,
  profile,
  onLogout,
  logoutBusy,
  logoutError,
  onSecurity,
}: {
  session: Session;
  profile: Profile;
  onLogout: () => void;
  logoutBusy: boolean;
  logoutError: string;
  onSecurity: () => void;
}) {
  const [menu, setMenu] = useState(false);
  const router = useNavigate(),
    location = useLocation();
  const client = useQueryClient();
  const tab = screenForPath(location.pathname);
  const vtt = location.pathname.startsWith("/mesa/");
  const permitted = sections.filter((s) => rank[profile.role] >= (s.min ?? 0));
  const current = permitted.find((s) => s.id === tab) || sections[0];
  const navigate = (id: string) => {
    if (permitted.some((s) => s.id === id)) {
      router(paths[id]);
      setMenu(false);
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  };
  useEffect(() => {
    if (!menu) return;
    const close = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenu(false);
    };
    window.addEventListener("keydown", close);
    return () => window.removeEventListener("keydown", close);
  }, [menu]);
  if (!tab || (!vtt && !permitted.some((s) => s.id === tab)))
    return <Navigate to="/" replace />;
  const missionId = selectedRouteId(location.pathname);
  const gmMode =
    vtt &&
    new URLSearchParams(location.search).get("modo") === "gm" &&
    rank[profile.role] >= 1;
  return (
    <div className={"dashboard guild-world game-world room-" + current.id}>
      <header className="game-hud">
        <div className="hud-left">
          {current.id !== "home" ? (
            <button className="hud-back" onClick={() => navigate("home")}>
              <span aria-hidden="true">←</span>
              <span>Voltar ao salão</span>
            </button>
          ) : (
            <span className="hud-realm">
              THAL’MAREN
              <br />
              <small>REFÚGIO DOS AVENTUREIROS</small>
            </span>
          )}
        </div>
        <button
          className="hud-brand"
          onClick={() => navigate("home")}
          aria-label="Voltar ao salão"
        >
          <img src="/assets/guild-mark.webp" alt="Guilda de Thal’Maren" />
        </button>
        <div className="hud-right">
          <button
            className="hud-icon"
            onClick={() => navigate("notifications")}
            title="Mensageiros"
            aria-label="Mensageiros"
          >
            <I name="rumors" />
            <span className="hud-text">Mensagens</span>
          </button>
          <button
            className="hud-icon"
            onClick={() => navigate("characters")}
            title="Personagens"
            aria-label="Meus personagens"
          >
            <I name="character" />
            <span className="hud-text">Personagens</span>
          </button>
          <button
            className="hud-menu-toggle"
            aria-expanded={menu}
            aria-controls="guild-game-menu"
            onClick={() => setMenu(!menu)}
          >
            <I name="menu" />
            <span>Menu</span>
          </button>
        </div>
      </header>
      {current.id !== "home" && (
        <nav className="reader-nav" aria-label="Navegação da Guilda">
          {permitted.map((s) => (
            <button
              key={s.id}
              aria-current={current.id === s.id ? "page" : undefined}
              onClick={() => navigate(s.id)}
            >
              <I name={s.icon} />
              <span>{s.label}</span>
            </button>
          ))}
        </nav>
      )}
      {menu && (
        <>
          <button
            className="game-menu-shade"
            onClick={() => setMenu(false)}
            aria-label="Fechar menu"
          />
          <nav
            className="game-menu"
            id="guild-game-menu"
            aria-label="Locais da Guilda"
          >
            <div className="game-menu-title">
              <div>
                <span className="kicker">GUILDA DE THAL’MAREN</span>
                <h2>Destinos</h2>
              </div>
              <button
                className="hud-icon"
                onClick={() => setMenu(false)}
                aria-label="Fechar menu"
              >
                ×
              </button>
            </div>
            {permitted.map((s) => (
              <button
                key={s.id}
                className={current.id === s.id ? "game-menu-current" : ""}
                aria-current={current.id === s.id ? "page" : undefined}
                onClick={() => navigate(s.id)}
              >
                <I name={s.icon} />
                <span className="menu-destination-label">
                  <strong>{s.label}</strong>
                  <small>{s.desc}</small>
                </span>
              </button>
            ))}
            <div className="game-menu-profile">
              <span className="role-pill">{roleNames[profile.role]}</span>
              <strong>{profile.display_name}</strong>
              <button
                type="button"
                onClick={() => {
                  setMenu(false);
                  onSecurity();
                }}
              >
                <I name="shield" /> Segurança da conta
              </button>
              <button onClick={onLogout} disabled={logoutBusy}>
                <I name="logout" /> Deixar a Guilda
              </button>
              {logoutError && <small role="alert">{logoutError}</small>}
            </div>
          </nav>
        </>
      )}
      <main className="dashboard-main">
        <div className="dash-content">
          <div className="room-stage" key={current.id}>
            {vtt ? (
              <GuildVtt
                missionId={missionId}
                mode={gmMode ? "gm" : "player"}
                onExit={() => {
                  void client.invalidateQueries({
                    queryKey: resourceKey(
                      { uid: session.user.id, role: profile.role },
                      "characters",
                    ),
                  });
                  router(
                    gmMode
                      ? "/mestres"
                      : "/contratos/" + encodeURIComponent(missionId),
                  );
                }}
              />
            ) : current.id === "accounts" && profile.role === "super_admin" ? (
              <Accounts uid={session.user.id} />
            ) : (
              <FeatureScreen
                key={current.id}
                page={current.id}
                uid={session.user.id}
                profile={profile}
                navigate={navigate}
              />
            )}
          </div>
          {current.id !== "home" && (
            <footer className="dash-footer">
              THAL’MAREN · D&D 5e — 2014 · V0.11.0
            </footer>
          )}
        </div>
      </main>
    </div>
  );
}
