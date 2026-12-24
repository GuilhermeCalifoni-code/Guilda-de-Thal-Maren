import { useEffect, useRef } from "react";
import { useLocation, useNavigate } from "react-router";
import { useToast } from "../components/ui";

const messages = {
  missing: "Esta página não existe no portal. Você voltou ao Salão.",
  forbidden: "Seu cargo não dá acesso a essa página. Você voltou ao Salão.",
} as const;
export type RouteNoticeKind = keyof typeof messages;

/** Avisa uma única vez o desvio feito pelo Layout e limpa o estado do histórico. */
export function RouteNotice() {
  const location = useLocation(),
    navigate = useNavigate(),
    toast = useToast();
  const shown = useRef("");
  const kind = (location.state as { routeNotice?: RouteNoticeKind } | null)
    ?.routeNotice;
  useEffect(() => {
    if (!kind || !messages[kind] || shown.current === location.key) return;
    shown.current = location.key;
    toast({ kind: "error", message: messages[kind] });
    navigate(location.pathname + location.search, {
      replace: true,
      state: null,
    });
  }, [kind, location, navigate, toast]);
  return null;
}
