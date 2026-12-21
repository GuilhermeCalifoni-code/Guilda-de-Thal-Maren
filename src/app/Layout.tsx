import type { Session } from "@supabase/supabase-js";
import { Navigate, useLocation, useNavigate } from "react-router";
import { useQueryClient } from "@tanstack/react-query";
import { resourceKey } from "../lib/queries";
import { rank, sections, type Profile } from "./roles";
import { Accounts } from "../features/accounts/Accounts";
import { GuildVtt } from "../features/vtt/GuildVtt";
import "../portal.css";
import "../immersion.css";
import "../game.css";
import { paths, screenForPath, FeatureScreen, selectedRouteId } from "./routes";
import { ToastRegion } from "../components/ui";
import { Header } from "./shell/Header";
import { ModeProvider } from "./shell/Mode";
import { ProfileScreen } from "../features/profile/ProfileScreen";
export function Layout({
  session,
  profile,
  onLogout,
  logoutBusy,
  logoutError,
  onProfileName,
}: {
  session: Session;
  profile: Profile;
  onLogout: () => void;
  logoutBusy: boolean;
  logoutError: string;
  onProfileName: (name: string) => void;
}) {
  const router = useNavigate(),
    location = useLocation(),
    client = useQueryClient();
  const tab = screenForPath(location.pathname);
  const vtt = location.pathname.startsWith("/mesa/");
  const permitted = sections.filter(
    (section) => rank[profile.role] >= (section.min ?? 0),
  );
  const current =
    permitted.find((section) => section.id === tab) || sections[0];
  const navigate = (id: string) => {
    if (permitted.some((section) => section.id === id)) {
      router(paths[id]);
      window.scrollTo({ top: 0, behavior: "instant" });
    }
  };
  if (!tab || (!vtt && !permitted.some((section) => section.id === tab)))
    return <Navigate to="/" replace />;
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
                  THAL’MAREN · D&D 5e — 2014 · V0.12.0
                </footer>
              )}
            </div>
          </main>
        </div>
      </ModeProvider>
    </ToastRegion>
  );
}
