import { useEffect, useReducer } from "react";
import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { read, Refused } from "./conversation";
import {
  nextTurn,
  offerOf,
  serverTime,
  type PromotionPage,
  type PromotionReading,
  type PromotionState,
} from "./promotions";
import { useFeatureAnswer } from "./queries";
import { supabase } from "./supabase";
import type { Item } from "./types";
type Scope = { uid: string; role: string };
/** Com a tela aberta, procura promoção que começou, foi encerrada antes ou desligada. */
const refreshEvery = 60000;
const readPromotions = async (
  state: PromotionState,
  before: string | null = null,
): Promise<PromotionReading> => {
  const page = await read<PromotionPage>("guild_promotions", { state, before });
  return { ...page, at: performance.now() };
};
/** Recusada: pode ter sido desligada. A tela confere e deixa de oferecer. */
function useSwitchCheck({ uid, role }: Scope, error: unknown) {
  const client = useQueryClient(),
    refused = error instanceof Refused;
  useEffect(() => {
    if (refused)
      void client.invalidateQueries({
        queryKey: ["guild-features", uid, role],
      });
  }, [client, refused, uid, role]);
}
/** Redesenha e lê de novo quando um prazo vira, pela hora do servidor. */
function useTurn(reading: PromotionReading | undefined, reread: () => unknown) {
  const [turns, redraw] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    if (!reading) return;
    const now = serverTime(reading),
      turn = nextTurn(reading.promotions, now);
    if (turn === null) return;
    const timer = window.setTimeout(
      () => {
        redraw();
        if (serverTime(reading) >= turn) void reread();
      },
      // setTimeout não aceita esperas acima de 24 dias.
      Math.min(Math.ceil(turn - now) + 20, 2 ** 31 - 1),
    );
    return () => window.clearTimeout(timer);
  }, [reading, turns]);
  return redraw;
}
/**
 * Preços do mercado. Desligada ou sem a migração, vale o desconto permanente e nada mais é
 * lido. Enquanto o servidor não responde, também: ninguém espera para ver o mercado, e ele
 * recusa um valor diferente do que cobra. Se a leitura falha, a compra espera outra.
 */
export function useMarketPrices(scope: Scope) {
  const on = useFeatureAnswer(scope, "promotions"),
    query = useQuery({
      queryKey: ["guild-promotions", scope.uid, scope.role, "market"],
      enabled: on === true && !!supabase,
      staleTime: 0,
      refetchInterval: refreshEvery,
      queryFn: () => readPromotions("active"),
    });
  useSwitchCheck(scope, query.error);
  const reading = on ? query.data : undefined,
    redraw = useTurn(reading, query.refetch),
    // Nova tentativa depois de uma falha: ainda não há preço em que confiar.
    known =
      on !== true || !!reading || (query.isPending && !query.errorUpdateCount);
  return {
    on: on === true,
    /** Há preço para mostrar. */
    known,
    /** Dá para comprar pelo preço mostrado. */
    confirmed: known && !(on && query.isError),
    failed: on === true && query.isError,
    offer: (item: Item) =>
      offerOf(item, reading, reading ? serverTime(reading) : 0),
    redraw,
    retry: () => query.refetch(),
  };
}
/** Listas da administração. Só as encerradas vêm em páginas. */
export function usePromotionList(scope: Scope, state: PromotionState) {
  const query = useInfiniteQuery({
    queryKey: ["guild-promotions", scope.uid, scope.role, state],
    enabled: !!supabase,
    staleTime: 0,
    refetchInterval: state === "ended" ? false : refreshEvery,
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) => readPromotions(state, pageParam),
    getNextPageParam: (page) => page.next,
  });
  useSwitchCheck(scope, query.error);
  const reading = query.data?.pages.at(-1);
  useTurn(state === "ended" ? undefined : reading, query.refetch);
  return {
    query,
    promotions: query.data?.pages.flatMap((p) => p.promotions) ?? [],
    now: () => (reading ? serverTime(reading) : null),
  };
}
