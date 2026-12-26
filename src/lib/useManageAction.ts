import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { useToast } from "../components/ui";
import { guildRpc, invalidateAction } from "./rpc";

/**
 * Envio dos formulários do ciclo 17: um por vez, com o erro ao lado do botão. Na recusa
 * também relê os dados, porque ela pode ser "o valor mudou enquanto você editava".
 */
export function useManageAction(uid: string, role: string) {
  const client = useQueryClient(),
    toast = useToast(),
    pending = useRef(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function run(
    action: string,
    body: Record<string, unknown>,
    success: string,
  ) {
    if (pending.current) return false;
    pending.current = true;
    setBusy(true);
    setError("");
    try {
      let done = true;
      try {
        await guildRpc(action, body);
        toast({ message: success });
      } catch (e) {
        done = false;
        setError((e as Error).message || "Não foi possível concluir.");
      }
      await invalidateAction(client, uid, role, action);
      return done;
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return { busy, error, setError, run };
}
