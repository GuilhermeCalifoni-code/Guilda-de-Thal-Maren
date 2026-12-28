import { useEffect } from "react";
import type { Session } from "@supabase/supabase-js";
import { Link, Navigate, useLocation, useNavigate } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { resourceKey } from "../lib/queries";
import { useReturnRefresh } from "../lib/useReturnRefresh";
import { openSections, rank, sections, type Profile } from "./roles";
import { Accounts } from "../features/accounts/Accounts";
import { GuildVtt } from "../features/vtt/GuildVtt";
import "../portal.css";
import "../immersion.css";
import "../game.css";
import { paths, screenForPath, FeatureScreen, selectedRouteId } from "./routes";
import { ToastRegion } from "../components/ui";
import { Header } from "./shell/Header";
import { ModeProvider } from "./shell/Mode";
import { RouteNotice, type RouteNoticeKind } from "./RouteNotice";
import { ProfileScreen } from "../features/profile/ProfileScreen";
import { TavernMusic } from "./shell/TavernMusic";
import { duckFactor, tavern } from "../lib/tavernAudio";
const defaultTitle = document.title;
export function Layout({
  session,
  profile,
  onLogout,
  logoutBusy,
  logoutError,
  onProfileName,
  recommendFactor,
}: {
  session: Session;
  profile: Profile;
  onLogout: () => void;
  logoutBusy: boolean;
  logoutError: string;
  onProfileName: (name: string) => void;
  /** Super ADM sem autenticador, com a exigência desligada. */
  recommendFactor?: boolean;
}) {
  const router = useNavigate(),
    location = useLocation(),
    client = useQueryClient();
  const tab = screenForPath(location.pathname);
  const vtt = location.pathname.startsWith("/mesa/");
  const permitted = [...sections, ...openSections].filter(
    (section) => rank[profile.role] >= (section.min ?? 0),
  );
  const current =
    permitted.find((section) => section.id === tab) || sections[0];
  // A mesa virtual tem a própria atualização.
  useReturnRefresh(session.user.id, profile.role, !vtt);
  // Música da taverna: mais baixa na mesa e parada ao sair da conta.
  useEffect(() => {
    tavern().setDuck(duckFactor(location.pathname));
  }, [location.pathname]);
  useEffect(() => () => tavern().pause(), []);
  const navigate = (id: string) => {
    if (permitted.some((section) => section.id === id)) {
      router(paths[id]);
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  };
  const refusal: RouteNoticeKind | null = !tab
    ? "missing"
    : !vtt && !permitted.some((section) => section.id === tab)
      ? "forbidden"
      : null;
  // A mesa e o login ficam com o título original do portal.
  const title = vtt || refusal ? "" : current.label;
  useEffect(() => {
    if (!title) return;
    document.title = title + " · Thal’Maren";
    return () => {
      document.title = defaultTitle;
    };
  }, [title]);
  if (refusal)
    return <Navigate to="/" replace state={{ routeNotice: refusal }} />;
  const missionId = selectedRouteId(location.pathname);
  const gmMode =
    vtt &&
    new URLSearchParams(location.search).get("modo") === "gm" &&
    rank[profile.role] >= 1;
  if (vtt)
    return (
      <div className="dashboard guild-world game-world room-missions ln-vtt-focus">
        <main className="dashboard-main">
          <div className="dash-content">
            <div className="room-stage">
              <GuildVtt
                key={missionId + String(gmMode)}
                missionId={missionId}
                mode={gmMode ? "gm" : "player"}
                onExit={() => {
                  void client.invalidateQueries({
                    queryKey: resourceKey(
                      { uid: session.user.id, role: profile.role },
                      "characters",
                    ),
                  });
                  router("/contratos/" + encodeURIComponent(missionId));
                  window.scrollTo({ top: 0, behavior: "instant" });
                }}
              />
            </div>
          </div>
        </main>
        <TavernMusic variant="table" />
      </div>
    );
  return (
    <ToastRegion>
      <ModeProvider
        key={session.user.id}
        uid={session.user.id}
        role={profile.role}
      >
        <div
          className={
            "dashboard guild-world game-world ln-shell room-" + current.id
          }
        >
          <Header
            uid={session.user.id}
            profile={profile}
            onLogout={onLogout}
            logoutBusy={logoutBusy}
            logoutError={logoutError}
          />
          <main className="dashboard-main">
            <div className="dash-content">
              {recommendFactor &&
                ["admin", "accounts"].includes(current.id) && (
                  <p className="ln-factor-tip">
                    Sua conta administra a Guilda: recomendamos ligar a
                    verificação em duas etapas.{" "}
                    <Link to="/perfil#seguranca">Abrir segurança</Link>
                  </p>
                )}
              <div className="room-stage" key={current.id}>
                {current.id === "profile" ? (
                  <ProfileScreen
                    uid={session.user.id}
                    profile={profile}
                    email={session.user.email ?? ""}
                    onProfileName={onProfileName}
                    onLogout={onLogout}
                    logoutBusy={logoutBusy}
                    logoutError={logoutError}
                  />
                ) : current.id === "accounts" &&
                  profile.role === "super_admin" ? (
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
                  THAL’MAREN · Compatível com a quinta edição · V0.30.0 ·{" "}
                  <Link className="ln-footer-link" to="/como-funciona">
                    Como funciona
                  </Link>{" "}
                  ·{" "}
                  <Link className="ln-footer-link" to="/creditos">
                    Créditos
                  </Link>
                </footer>
              )}
            </div>
          </main>
        </div>
      </ModeProvider>
      {/* Depois do ModeProvider: o aviso de rota prevalece sobre o de modo. */}
      <RouteNotice />
    </ToastRegion>
  );
}
