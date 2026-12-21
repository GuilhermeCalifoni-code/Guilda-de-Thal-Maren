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
export function App() {
  return <AuthGate />;
}
