import {
  useInfiniteQuery,
  useQuery,
  type QueryClient,
} from "@tanstack/react-query";
import { supabase } from "./supabase";
import { allRows, byDate, PAGE_SIZE } from "./allRows";
import { currentCycle } from "./rules";
import { readFailure } from "./readFailure";
import { loadCredits, supportOf } from "./monthlyCredits";
import { isEnabled, loadFeatures, type Feature } from "./features";
import { loadLedgerPage } from "./ledger";
import { cancelHoursOf } from "./reservationRules";
import type { SessionInfo } from "./sessionInfo";
import type { Acceptance, Terms, TermsStatus } from "./terms";
import type { Data, Mission, Reservation } from "./types";
type Resource = keyof Data;
type Scope = { uid: string; role: string };
export const resourceKey = (scope: Scope, key: Resource | "ledger") =>
  ["guild", scope.uid, scope.role, key] as const;
/** Contratos e reservas crescem sem parar: lidos por inteiro, em páginas. */
const everyRow = async <T extends { id: string }>(
  table: string,
  order: (a: T, b: T) => number,
) => {
  const { data, error } = await allRows<T>((after) => {
    const rows = supabase!.from(table).select("*");
    return (after === null ? rows : rows.lt("id", after))
      .order("id", { ascending: false })
      .limit(PAGE_SIZE);
  });
  return { data: data && data.sort(order), error };
};
const query = (
  key: Resource,
  scope: Scope,
  enabled: boolean,
  characterId?: string,
) => {
  const cycle = currentCycle();
  return useQuery({
    queryKey:
      characterId && key === "purchases"
        ? [...resourceKey(scope, key), characterId]
        : key === "credits"
          ? [...resourceKey(scope, key), cycle]
          : resourceKey(scope, key),
    enabled: enabled && !!supabase,
    queryFn: async () => {
      if (!supabase) throw new Error("Banco indisponível.");
      const db = supabase;
      const requests = {
        characters: () =>
          db.from("guild_characters").select("*").order("created_at"),
        missions: () =>
          everyRow<Mission>("guild_missions", byDate("starts_at")),
        reservations: () =>
          everyRow<Reservation>("guild_reservations", byDate("created_at")),
        items: () => db.from("guild_items").select("*").order("name"),
        lore: () =>
          db
            .from("guild_lore")
            .select("*")
            .order("created_at", { ascending: false }),
        rumors: () =>
          db
            .from("guild_rumors")
            .select("*")
            .order("created_at", { ascending: false }),
        reports: () =>
          db
            .from("guild_reports")
            .select("*")
            .order("created_at", { ascending: false }),
        credits: () =>
          loadCredits(
            () => db.rpc("guild_credits_ensure"),
            () => db.from("guild_credits").select("*").eq("cycle", cycle),
            scope.role,
          ),
        inventory: () => db.from("guild_inventory").select("*"),
        members: () => db.rpc("guild_member_list"),
        events: () =>
          db
            .from("guild_events")
            .select("*")
            // O id cresce a cada registro e, ao contrário da data, tem índice.
            .order("id", { ascending: false })
            .limit(30),
        purchases: () => {
          const purchase = db
            .from("guild_purchases")
            .select("*")
            .order("created_at", { ascending: false });
          return characterId
            ? // Todas: o extrato busca aqui o nome dos itens.
              purchase.eq("character_id", characterId).limit(1000)
            : purchase.limit(100);
        },
        waitlist: () => db.from("guild_waitlist").select("*"),
        notifications: () =>
          db
            .from("guild_notifications")
            .select("*")
            .order("created_at", { ascending: false })
            .limit(100),
      };
      const result = await requests[key]();
      if (result.error) throw readFailure(result.error);
      return result.data || [];
    },
  });
};
export const useCharacters = (scope: Scope, enabled = true) =>
  query("characters", scope, enabled);
export const useMissions = (scope: Scope, enabled = true) =>
  query("missions", scope, enabled);
export const useReservations = (scope: Scope, enabled = true) =>
  query("reservations", scope, enabled);
export const useItems = (scope: Scope, enabled = true) =>
  query("items", scope, enabled);
export const useLore = (scope: Scope, enabled = true) =>
  query("lore", scope, enabled);
export const useRumors = (scope: Scope, enabled = true) =>
  query("rumors", scope, enabled);
export const useReports = (scope: Scope, enabled = true) =>
  query("reports", scope, enabled);
/** Quantos relatórios existem, sem baixar nenhum. */
export const useReportCount = (scope: Scope) =>
  useQuery({
    queryKey: [...resourceKey(scope, "reports"), "count"],
    enabled: !!supabase,
    queryFn: async () => {
      if (!supabase) throw new Error("Banco indisponível.");
      const { count, data, error } = await supabase
        .from("guild_reports")
        .select("mission_id", { count: "exact", head: true });
      if (error) throw readFailure(error);
      // O modo de teste ignora a contagem e devolve as linhas.
      const total = count ?? data?.length;
      if (total === undefined)
        throw new Error("Não foi possível contar os relatórios.");
      return total;
    },
  });
export const useCredits = (scope: Scope, enabled = true) =>
  query("credits", scope, enabled);
export const useInventory = (scope: Scope, enabled = true) =>
  query("inventory", scope, enabled);
export const useWaitlist = (scope: Scope, enabled = true) =>
  query("waitlist", scope, enabled);
export const useNotifications = (scope: Scope, enabled = true) =>
  query("notifications", scope, enabled);
export const useMembers = (scope: Scope, enabled = true) =>
  query("members", scope, enabled);
export const useEvents = (scope: Scope, enabled = true) =>
  query("events", scope, enabled);
export const usePurchases = (
  scope: Scope,
  enabled = true,
  characterId?: string,
) => query("purchases", scope, enabled, characterId);
/** Extrato do personagem, do mais novo ao mais antigo, uma página por vez. */
export function useLedger(scope: Scope, characterId: string) {
  return useInfiniteQuery({
    queryKey: [...resourceKey(scope, "ledger"), characterId],
    enabled: !!supabase,
    initialPageParam: null as number | null,
    queryFn: ({ pageParam }) => {
      if (!supabase) throw new Error("Banco indisponível.");
      const rows = supabase
        .from("guild_ledger")
        .select("*")
        .eq("character_id", characterId);
      return loadLedgerPage((limit) =>
        (pageParam === null ? rows : rows.lt("id", pageParam))
          .order("id", { ascending: false })
          .limit(limit),
      );
    },
    getNextPageParam: (page) => page.next,
  });
}
const useFeatures = (scope: Scope, ask = true) =>
  useQuery({
    queryKey: ["guild-features", scope.uid, scope.role],
    enabled: ask && !!supabase,
    queryFn: () => loadFeatures(async () => supabase!.rpc("guild_features")),
  });
/**
 * A função está ligada no servidor? Falso até ele responder que sim. Com `ask` falso, a
 * tela não pergunta nada.
 */
export function useFeature(
  scope: Scope,
  feature: Feature,
  ask = true,
): boolean {
  return isEnabled(useFeatures(scope, ask).data, feature);
}
/** Como `useFeature`, mas indefinido enquanto o servidor não responde. */
export function useFeatureAnswer(scope: Scope, feature: Feature) {
  const { data } = useFeatures(scope);
  return data === undefined ? undefined : isEnabled(data, feature);
}
/**
 * O Super ADM lê e publica os textos antes de a exigência ligar. Indefinido enquanto o
 * servidor não responde; falso se o banco ainda não tem a função.
 */
export function useTermsAccess(scope: Scope) {
  const { data } = useFeatures(scope);
  if (data === undefined) return undefined;
  return (
    isEnabled(data, "terms") ||
    (scope.role === "super_admin" && "terms" in (data as object))
  );
}
/**
 * O ADM cria conta de jogador depois da entrega do ciclo 17. Isso não tem interruptor: a
 * presença das chaves do ciclo mostra que ela chegou ao servidor.
 */
export function useManageDelivered(scope: Scope, ask = true) {
  const { data } = useFeatures(scope, ask);
  return data === undefined ? undefined : "item_edit" in (data as object);
}
/**
 * Lançamento manual de ouro e PEG (ciclo 19). Sem interruptor: a chave `ledger_adjust` só
 * mostra que a migração chegou ao banco.
 */
export function useAdjustDelivered(scope: Scope, ask = true) {
  const { data } = useFeatures(scope, ask);
  return data === undefined ? undefined : "ledger_adjust" in (data as object);
}
/** Nome de quem contou cada boato. Banco sem a função do ciclo 19: lista vazia. */
export function useRumorAuthors(scope: Scope) {
  return useQuery({
    queryKey: ["guild-rumor-authors", scope.uid, scope.role],
    enabled: !!supabase,
    queryFn: async () => {
      if (!supabase) return [];
      const result = await supabase.rpc("guild_rumor_authors");
      if (result.error) return [];
      return (result.data ?? []) as import("./types").MasterName[];
    },
  });
}
/**
 * A migração do ciclo 21 chegou ao servidor: a importação do SRD vale mesmo com a venda
 * desligada, então basta a chave "sell" existir.
 */
export function useTradeDelivered(scope: Scope, ask = true) {
  const { data } = useFeatures(scope, ask);
  return data !== undefined && "sell" in (data as object);
}
/** Horas antes da sessão em que termina o prazo de cancelamento. */
export const useCancelHours = (scope: Scope) =>
  cancelHoursOf(useFeatures(scope).data);
/** Link e instruções da sessão. Nulo: nada publicado, ou a pessoa não participa. */
export function useSessionInfo(
  scope: Scope,
  missionId: string,
  enabled: boolean,
) {
  return useQuery({
    queryKey: ["guild-session-info", scope.uid, scope.role, missionId],
    enabled: enabled && !!supabase,
    queryFn: async () => {
      const { data, error } = await supabase!
        .from("guild_session_info")
        .select("*")
        .eq("mission_id", missionId);
      if (error) throw readFailure(error);
      return (data?.[0] ?? null) as SessionInfo | null;
    },
  });
}
export type PartyMember = {
  name: string;
  class_name: string;
  level: number;
  mine: boolean;
};
export function useParty(scope: Scope, missionId: string, enabled: boolean) {
  return useQuery({
    queryKey: ["guild-party", scope.uid, scope.role, missionId],
    enabled: enabled && !!supabase,
    queryFn: async () => {
      const { data, error } = await supabase!.rpc("guild_party", {
        mission: missionId,
      });
      if (error) throw readFailure(error);
      return (data ?? []) as PartyMember[];
    },
  });
}
export type ItemUse = {
  id: number;
  item_id: string;
  quantity: number;
  created_at: string;
};
export function useItemUses(
  scope: Scope,
  characterId: string,
  enabled: boolean,
) {
  return useQuery({
    queryKey: ["guild-item-uses", scope.uid, scope.role, characterId],
    enabled: enabled && !!supabase,
    queryFn: async () => {
      const { data, error } = await supabase!
        .from("guild_item_uses")
        .select("*")
        .eq("character_id", characterId)
        .order("id", { ascending: false })
        .limit(20);
      if (error) throw readFailure(error);
      return (data ?? []) as ItemUse[];
    },
  });
}
export type ItemExit = {
  id: string;
  item_id: string;
  kind: "descarte" | "venda";
  gold_cp: number;
  created_at: string;
};
/** Descartes (e, depois, vendas) do personagem, para o histórico da mochila. */
export function useItemExits(
  scope: Scope,
  characterId: string,
  enabled: boolean,
) {
  return useQuery({
    queryKey: ["guild-item-exits", scope.uid, scope.role, characterId],
    enabled: enabled && !!supabase,
    queryFn: async () => {
      const { data, error } = await supabase!
        .from("guild_item_exits")
        .select("*")
        .eq("character_id", characterId)
        .order("created_at", { ascending: false })
        .limit(20);
      if (error) throw readFailure(error);
      return (data ?? []) as ItemExit[];
    },
  });
}
/** O que falta aceitar e se isso impede reservar. */
export function useTermsStatus(scope: Scope, enabled: boolean) {
  return useQuery({
    queryKey: ["guild-terms-status", scope.uid, scope.role],
    enabled: enabled && !!supabase,
    queryFn: async () => {
      const { data, error } = await supabase!.rpc("guild_terms_status");
      if (error) throw readFailure(error);
      return data as TermsStatus;
    },
  });
}
/** Todos os textos publicados e os próprios aceites. */
export function useTerms(scope: Scope, enabled: boolean) {
  return useQuery({
    queryKey: ["guild-terms", scope.uid, scope.role],
    enabled: enabled && !!supabase,
    queryFn: async () => {
      const [texts, accepted] = await Promise.all([
        supabase!
          .from("guild_terms")
          .select("*")
          .order("version", { ascending: false }),
        supabase!
          .from("guild_terms_acceptances")
          .select("*")
          .eq("owner_id", scope.uid),
      ]);
      const error = texts.error ?? accepted.error;
      if (error) throw readFailure(error);
      return {
        texts: (texts.data ?? []) as Terms[],
        accepted: (accepted.data ?? []) as Acceptance[],
      };
    },
  });
}
const needs: Record<string, Resource[]> = {
  notifications: ["notifications"],
  home: [
    "reservations",
    "characters",
    "rumors",
    "notifications",
    "credits",
    "missions",
  ],
  characters: ["reservations", "inventory", "characters", "items", "missions"],
  missions: ["reservations", "waitlist", "characters", "credits", "missions"],
  market: ["items", "credits", "characters", "purchases"],
  library: ["lore"],
  rumors: ["missions", "rumors"],
  archive: ["reports", "missions"],
  master: ["waitlist", "reservations", "characters", "missions"],
  admin: ["members", "events", "reservations", "items", "credits", "missions"],
};
export function usePortalData(page: string, uid: string, role: string) {
  const scope = { uid, role },
    admin = role === "admin" || role === "super_admin";
  const enabled = (key: Resource) =>
    (needs[page] || []).includes(key) &&
    (!["members", "events"].includes(key) || admin);
  const queries = {
    characters: useCharacters(scope, enabled("characters")),
    missions: useMissions(scope, enabled("missions")),
    reservations: useReservations(scope, enabled("reservations")),
    items: useItems(scope, enabled("items")),
    lore: useLore(scope, enabled("lore")),
    rumors: useRumors(scope, enabled("rumors")),
    reports: useReports(scope, enabled("reports")),
    credits: useCredits(scope, enabled("credits")),
    inventory: useInventory(scope, enabled("inventory")),
    waitlist: useWaitlist(scope, enabled("waitlist")),
    notifications: useNotifications(scope, enabled("notifications")),
    members: useMembers(scope, enabled("members")),
    events: useEvents(scope, enabled("events")),
    purchases: usePurchases(scope, enabled("purchases")),
  };
  const entries = Object.entries(queries) as [
    Resource,
    (typeof queries)[Resource],
  ][];
  const active = entries.filter(([key]) => enabled(key)).map(([, q]) => q);
  const data = Object.fromEntries(
    entries.map(([key, q]) => [key, enabled(key) ? q.data || [] : []]),
  ) as Data;
  return {
    data,
    loading: active.some((q) => q.isFetching),
    error: !supabase
      ? "Banco indisponível."
      : active.find((q) => q.error)?.error?.message || "",
    refresh: async () => {
      await Promise.all(active.map((q) => q.refetch()));
    },
  };
}

export function useSubscription(scope: Scope, enabled = true) {
  return useQuery({
    queryKey: ["guild-subscription", scope.uid, scope.role],
    enabled: enabled && !!supabase,
    queryFn: async () => {
      if (!supabase) throw new Error("Banco indisponível.");
      const result = await supabase
        .from("guild_subscriptions")
        .select("*")
        .eq("owner_id", scope.uid);
      if (result.error) throw readFailure(result.error);
      return (result.data?.[0] ?? null) as
        import("./types").Subscription | null;
    },
  });
}
/** Planos de todos os membros; a segurança por linha só os entrega à administração. */
export function useSubscriptions(scope: Scope, enabled = true) {
  return useQuery({
    queryKey: ["guild-subscriptions", scope.uid, scope.role],
    enabled: enabled && !!supabase,
    queryFn: async () => {
      if (!supabase) throw new Error("Banco indisponível.");
      const result = await supabase.from("guild_subscriptions").select("*");
      if (result.error) throw readFailure(result.error);
      return (result.data ?? []) as import("./types").Subscription[];
    },
  });
}
/** A migração do ciclo 4 já está no banco? Chamar a função de novo não muda nada. */
export function useServerSupport(scope: Scope, enabled = true) {
  return useQuery({
    queryKey: ["guild-server-support", scope.uid, scope.role],
    enabled: enabled && !!supabase,
    queryFn: async () =>
      supabase
        ? supportOf(await supabase.rpc("guild_credits_ensure"))
        : ("failed" as const),
  });
}
/**
 * O banco já soma o bônus de raça (ciclo 7)? O servidor antigo ignoraria o bônus
 * sem avisar, então o assistente só abre com a coluna confirmada. A consulta à
 * coluna responde mesmo para quem ainda não tem personagem.
 */
export function useAbilitySupport(scope: Scope, enabled = true) {
  return useQuery({
    queryKey: ["guild-ability-support", scope.uid, scope.role],
    enabled: enabled && !!supabase,
    queryFn: async () => {
      if (!supabase) throw new Error("Banco indisponível.");
      const { data, error } = await supabase
        .from("guild_characters")
        .select("ability_increases")
        .limit(1);
      if (error?.code === "42703") return false;
      if (error) throw readFailure(error);
      return !data?.length || "ability_increases" in data[0];
    },
  });
}
/** Com o mural vazio não há contrato que mostre a coluna do nível: pergunta ao banco. */
export function useLevelSupport(enabled: boolean) {
  return useQuery({
    queryKey: ["guild-level-support"],
    enabled: enabled && !!supabase,
    queryFn: async () => {
      if (!supabase) throw new Error("Banco indisponível.");
      const { error } = await supabase
        .from("guild_missions")
        .select("session_level")
        .limit(1);
      // 42703: a coluna não existe, então a migração do ciclo 5 ainda não entrou.
      if (error && error.code !== "42703") throw readFailure(error);
      return !error;
    },
  });
}
export function useMasterNames(scope: Scope) {
  return useQuery({
    queryKey: ["guild-master-names", scope.uid, scope.role],
    enabled: !!supabase,
    queryFn: async () => {
      if (!supabase) throw new Error("Banco indisponível.");
      const result = await supabase.rpc("guild_master_names");
      if (result.error) throw readFailure(result.error);
      return (result.data ?? []) as import("./types").MasterName[];
    },
  });
}
