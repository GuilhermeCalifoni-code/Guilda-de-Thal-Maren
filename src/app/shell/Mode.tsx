import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import { useLocation, useNavigate } from "react-router";
import {
  isStaff,
  modeForPath,
  readMode,
  saveMode,
  type Mode,
} from "../../lib/account";
import { canLeaveDraft } from "../../lib/draftGuard";
import { useToast } from "../../components/ui";

const ModeContext = createContext<{ mode: Mode; change: (mode: Mode) => void }>(
  { mode: "player", change: () => {} },
);
export const useMode = () => useContext(ModeContext);
export function ModeProvider({
  uid,
  role,
  children,
}: {
  uid: string;
  role: string;
  children: ReactNode;
}) {
  const [mode, setMode] = useState<Mode>(() => readMode(uid, role));
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const toast = useToast();
  const actual = modeForPath(pathname, mode, role);
  const commit = (value: Mode) => {
    setMode(value);
    saveMode(uid, value);
    toast({
      message:
        value === "master" ? "Modo mestre ativado" : "Modo jogador ativado",
    });
  };
  useEffect(() => {
    if (actual !== mode) {
      setMode(actual);
      saveMode(uid, actual);
      toast({
        message:
          actual === "master" ? "Modo mestre ativado" : "Modo jogador ativado",
      });
    }
  }, [actual, mode, uid, toast]);
  const change = (target: Mode) => {
    if (!isStaff(role) || target === actual || !canLeaveDraft()) return;
    if (modeForPath(pathname, target, role) !== target) {
      navigate(target === "master" ? "/mestres" : "/");
      window.scrollTo({ top: 0, behavior: "instant" });
    }
    commit(target);
  };
  return (
    <ModeContext.Provider value={{ mode: actual, change }}>
      {children}
    </ModeContext.Provider>
  );
}
export function ModeSwitch({ className = "" }: { className?: string }) {
  const { mode, change } = useMode();
  return (
    <div
      className={"ln-mode-switch " + className}
      role="group"
      aria-label="Modo de uso"
    >
      <button
        type="button"
        aria-pressed={mode === "player"}
        onClick={() => change("player")}
      >
        Jogador
      </button>
      <button
        type="button"
        aria-pressed={mode === "master"}
        onClick={() => change("master")}
      >
        Mestre
      </button>
    </div>
  );
}
