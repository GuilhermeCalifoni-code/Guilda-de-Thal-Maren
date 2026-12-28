import { lazy, Suspense } from "react";
import { AuthGate } from "../features/auth/AuthGate";
import "../style.css";
import "../home.css";
import "../login.css";
import "../codex.css";
import "@fontsource/cinzel/latin-500.css";
import "@fontsource/cinzel/latin-600.css";
import "@fontsource/alegreya-sans/latin-400.css";
import "@fontsource/alegreya-sans/latin-500.css";
import "@fontsource/alegreya-sans/latin-700.css";
import "@fontsource/alegreya/latin-400.css";
import "@fontsource/alegreya/latin-400-italic.css";
import "../styles/lanterna/tokens.css";
import "../styles/lanterna/shell.css";
import "../styles/lanterna/login.css";
import "../styles/lanterna/hall.css";
import "../styles/lanterna/ui.css";
import "../styles/lanterna/contracts.css";
import "../styles/lanterna/characters.css";
import "../styles/lanterna/round3.css";
import "../styles/lanterna/round4.css";
import "../styles/lanterna/ledger.css";
import "../styles/lanterna/staff.css";
import "../styles/lanterna/messages.css";
import "../styles/lanterna/promotions.css";
import "../styles/lanterna/music.css";
import "../styles/lanterna/market.css";
// The isolated showcase may be reviewed on Vercel previews; it never mounts
// the mock Supabase client and is omitted from production deployments.
declare const __LANTERNA_PREVIEW__: boolean;
const UiShowcase =
  (import.meta.env.DEV && import.meta.env.VITE_MOCK === "1") ||
  __LANTERNA_PREVIEW__
    ? lazy(() => import("../dev/UiShowcase"))
    : null;
export function App() {
  const params = new URLSearchParams(window.location.search);
  if (
    UiShowcase &&
    (params.get("mock") === "ui" ||
      (params.get("ui") === "1" &&
        ["player", "gm"].includes(params.get("mock") ?? "")))
  ) {
    return (
      <Suspense fallback={null}>
        <UiShowcase />
      </Suspense>
    );
  }
  return <AuthGate />;
}
