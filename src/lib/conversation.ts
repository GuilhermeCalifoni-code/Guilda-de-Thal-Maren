import { useEffect, useRef, useState } from "react";
import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
  type QueryKey,
} from "@tanstack/react-query";
import { supabase } from "./supabase";
import { guildRpc } from "./rpc";
import { useFeature } from "./queries";
import { readDraft, withKey, writeDraft, type Draft } from "./messageDraft";
import {
  markDeleted,
  mergeLatest,
  mergeOlder,
  readLatest,
  type ComplaintPage,
  type ComplaintRead,
  type Conversation,
  type Page,
  type Ticket,
} from "./messages";
type Scope = { uid: string; role: string };
/** De quanto em quanto tempo a conversa aberta procura novidade, com a aba visível. */
const refreshEvery = 15000;
/** O servidor respondeu que não: repetir a pergunta não muda a resposta. */
export class Refused extends Error {}
export async function read<T>(name: string, args: Record<string, unknown>) {
  if (!supabase) throw new Error("Banco indisponível.");
  const { data, error } = await supabase.rpc(name, args);
  if (error?.code === "P0001") throw new Refused(error.message);
  if (error) throw new Error("Não foi possível consultar agora.");
  return data as T;
}
function useConversation<Info>(
  scope: Scope,
  queryKey: QueryKey,
  readPage: (before: number | null) => Promise<Page<Info>>,
) {
  const client = useQueryClient(),
    current = () => client.getQueryData<Conversation<Info>>(queryKey);
  const [loadingOlder, setLoadingOlder] = useState(false),
    [olderFailed, setOlderFailed] = useState(false);
  const query = useQuery<Conversation<Info>, Error>({
    queryKey,
    enabled: !!supabase,
    staleTime: 0,
    queryFn: async () => {
      const page = await readLatest(readPage, current()?.messages);
      // Lido de novo: uma página antiga pode ter chegado durante a espera.
      return mergeLatest(current(), page);
    },
    refetchInterval: (q) =>
      q.state.error instanceof Refused ? false : refreshEvery,
  });
  const refused = query.error instanceof Refused;
  useEffect(() => {
    // Pode ter sido desligada: a tela confere e deixa de oferecer.
    if (refused)
      void client.invalidateQueries({
        queryKey: ["guild-features", scope.uid, scope.role],
      });
  }, [client, refused, scope.uid, scope.role]);
  async function older() {
    const before = query.data?.next;
    if (!before || loadingOlder) return;
    setLoadingOlder(true);
    setOlderFailed(false);
    try {
      const page = await readPage(before);
      client.setQueryData<Conversation<Info>>(
        queryKey,
        (old) => old && mergeOlder(old, page, before),
      );
    } catch {
      setOlderFailed(true);
    } finally {
      setLoadingOlder(false);
    }
  }
  return {
    // Quem perdeu o acesso não continua lendo o que estava guardado.
    data: refused ? undefined : query.data,
    error: query.error,
    refused,
    retry: () => void query.refetch(),
    older: () => void older(),
    loadingOlder,
    olderFailed,
    deleted: (id: number) =>
      client.setQueryData<Conversation<Info>>(
        queryKey,
        (old) => old && markDeleted(old, id),
      ),
  };
}
export const useChat = (scope: Scope, mission: string) =>
  useConversation<"write" | "read">(
    scope,
    ["guild-chat", scope.uid, scope.role, mission],
    async (before) => {
      const { access, ...page } = await read<
        { access: "write" | "read" } & Omit<Page<never>, "info">
      >("guild_chat", { mission, before });
      return { info: access, ...page };
    },
  );
export const useTicket = (scope: Scope, id: string) =>
  useConversation<Ticket>(
    scope,
    ["guild-support-ticket", scope.uid, scope.role, id],
    async (before) => {
      const { ticket, ...page } = await read<
        { ticket: Ticket } & Omit<Page<never>, "info">
      >("guild_support_ticket", { ticket: id, before });
      return { info: ticket, ...page };
    },
  );
export const useTickets = (scope: Scope, state: Ticket["status"] | null) =>
  useInfiniteQuery({
    queryKey: ["guild-support-tickets", scope.uid, scope.role, state],
    enabled: !!supabase,
    staleTime: 0,
    initialPageParam: null as number | null,
    queryFn: ({ pageParam }) =>
      read<{ tickets: Ticket[]; next: number | null }>(
        "guild_support_tickets",
        { state, before: pageParam },
      ),
    getNextPageParam: (page) => page.next,
  });

/** Denunciar depende dos três interruptores, como no servidor. */
export function useCanReport(scope: Scope) {
  const complaints = useFeature(scope, "chat_complaints"),
    chat = useFeature(scope, "contract_chat"),
    support = useFeature(scope, "support");
  return complaints && chat && support;
}
/**
 * Conversa denunciada. Só abre depois de `complaint_read`, que registra a leitura por
 * tempo limitado: nada aqui se repete sozinho, nem fica guardado depois de fechado.
 */
export function useComplaintChat({ uid, role }: Scope, ticket: string) {
  const client = useQueryClient(),
    query = useInfiniteQuery({
      queryKey: ["guild-complaint-chat", uid, role, ticket],
      enabled: !!supabase,
      staleTime: Infinity,
      gcTime: 0,
      refetchOnReconnect: false,
      initialPageParam: null as number | null,
      queryFn: ({ pageParam }) =>
        read<ComplaintPage>("guild_complaint_chat", {
          ticket,
          before: pageParam,
        }),
      getNextPageParam: (page) => page.next,
    });
  const refused = query.error instanceof Refused;
  useEffect(() => {
    // Encerrada ou desligada enquanto era lida: o chamado mostra o motivo.
    if (refused)
      for (const key of ["guild-support-ticket", "guild-features"])
        void client.invalidateQueries({ queryKey: [key, uid, role] });
  }, [client, refused, uid, role]);
  return { ...query, refused, data: refused ? undefined : query.data };
}
export const useComplaintReads = ({ uid, role }: Scope, ticket: string) =>
  useInfiniteQuery({
    queryKey: ["guild-complaint-reads", uid, role, ticket],
    enabled: !!supabase,
    staleTime: 0,
    initialPageParam: null as number | null,
    queryFn: ({ pageParam }) =>
      read<{ reads: ComplaintRead[]; next: number | null }>(
        "guild_complaint_reads",
        { ticket, before: pageParam },
      ),
    getNextPageParam: (page) => page.next,
  });

/** Uma ação por vez, inclusive em clique duplo. O erro fica na tela de quem chamou. */
export function useMessageAction({ uid, role }: Scope) {
  const client = useQueryClient(),
    pending = useRef(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function run(action: string, body: Record<string, unknown>) {
    if (pending.current) return null;
    pending.current = true;
    setBusy(true);
    setError("");
    const refresh = (keys: string[]) => {
      for (const key of keys)
        void client.invalidateQueries({ queryKey: [key, uid, role] });
    };
    const reads =
      action === "chat_send" || action === "chat_delete"
        ? ["guild-chat"]
        : action === "complaint_read"
          ? ["guild-support-ticket", "guild-complaint-reads"]
          : ["guild-support-ticket", "guild-support-tickets"];
    try {
      const result = await guildRpc(action, body);
      refresh(reads);
      return result ?? {};
    } catch (e) {
      setError(e instanceof Error ? e.message : "Não foi possível concluir.");
      // A recusa costuma indicar que algo mudou: contrato encerrado, função desligada.
      refresh([...reads, "guild-features"]);
      return null;
    } finally {
      pending.current = false;
      setBusy(false);
    }
  }
  return { busy, error, run };
}
/** Rascunho guardado nesta aba, com a chave que acompanha cada envio. */
export function useMessageDraft(storageKey: string) {
  const [draft, setDraft] = useState(() => readDraft(storageKey));
  const save = (next: Draft) => {
    writeDraft(storageKey, next);
    setDraft(next);
  };
  return {
    values: draft.values,
    set: (name: string, value: string) =>
      save({ ...draft, values: { ...draft.values, [name]: value } }),
    /** Chave deste texto, gravada antes do envio. */
    keyFor: (text: string) => {
      const next = withKey(draft, text);
      save(next);
      return next.sent.key;
    },
    clear: () => save({ values: {} }),
  };
}
