import type { Role } from "../../app/roles";
import { supabase } from "../../lib/supabase";
export type Account = {
  id: string;
  email: string;
  display_name: string;
  role: Role;
  confirmed: boolean;
};
type Reply = {
  accounts?: Account[];
  hasMore?: boolean;
  ok?: boolean;
  audit?: boolean;
  error?: string;
};
/** Chama a Edge Function das contas; a recusa traz a mensagem do servidor. */
export async function request(body: Record<string, unknown>): Promise<Reply> {
  if (!supabase) throw new Error("Serviço indisponível.");
  const { data, error } = await supabase.functions.invoke<Reply>(
    "guild-accounts",
    { body },
  );
  if (error) {
    let msg = "Não foi possível concluir a solicitação.";
    try {
      const e = error as { context?: Response };
      if (e.context) {
        const j = await e.context.json();
        if (typeof j.error === "string") msg = j.error;
      }
    } catch {}
    throw new Error(msg);
  }
  if (!data || data.error) throw new Error(data?.error || "Resposta inválida.");
  return data;
}
