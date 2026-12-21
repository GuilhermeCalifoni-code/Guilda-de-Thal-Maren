import { useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { guildRpc, invalidateAction } from "./rpc";
import { useToast, type ToastMessage } from "../components/ui/LanternaFinish";

/** Keep the exact RPC contract; mutations never overlap, including rapid clicks. */
export function useLanternaAction(uid: string, role: string) {
  const client = useQueryClient(),
    toast = useToast();
  const pending = useRef(false);
  const [busy, setBusy] = useState(false);
  async function run(
    action: string,
    body: Record<string, unknown>,
    success: ToastMessage,
    refreshOnError = false,
  ) {
    if (pending.current) return false;
    pending.current = true;
    setBusy(true);
    try {
      await guildRpc(action, body);
      await invalidateAction(client, uid, role, action);
      toast(success);
      return true;
    } catch (error) {
      toast({
        kind: "error",
        message:
          error instanceof Error ? error.message : "Não foi possível concluir.",
      });
      if (refreshOnError) await invalidateAction(client, uid, role, action);
      return false;
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return { busy, run };
}
