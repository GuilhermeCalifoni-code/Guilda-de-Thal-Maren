import { useEffect } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { resourceKey } from "./queries";
const fresh = [
  "notifications",
  "missions",
  "waitlist",
  "reservations",
  "characters",
  "credits",
] as const;
/**
 * Ao voltar para a aba, relê mensagens, contratos, fila, reservas, personagens e créditos.
 * Só os dados mudam: a página não recarrega e o que está sendo escrito continua na tela.
 * Só o que a tela aberta usa é lido na hora; o resto, quando a tela que o usa abrir.
 */
export function useReturnRefresh(uid: string, role: string, enabled: boolean) {
  const client = useQueryClient();
  useEffect(() => {
    if (!enabled) return;
    let last = Date.now();
    const back = () => {
      // Trocar de janela dispara os dois avisos; e idas rápidas não pedem nova leitura.
      if (document.visibilityState !== "visible" || Date.now() - last < 5000)
        return;
      last = Date.now();
      for (const key of fresh)
        void client.invalidateQueries({
          queryKey: resourceKey({ uid, role }, key),
        });
      for (const key of [
        "guild-session-info",
        "guild-party",
        "guild-chat",
        "guild-support-ticket",
        "guild-support-tickets",
        "guild-promotions",
      ])
        void client.invalidateQueries({ queryKey: [key, uid, role] });
    };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    return () => {
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("focus", back);
    };
  }, [client, uid, role, enabled]);
}
