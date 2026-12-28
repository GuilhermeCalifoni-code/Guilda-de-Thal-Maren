import { supabase } from "./supabase";
import { resourceKey } from "./queries";
import type { QueryClient } from "@tanstack/react-query";
import type { Data } from "./types";
/** Ações do ciclo 8: cada uma só existe com a função correspondente ligada. */
const playerActions = [
  "withdraw",
  "session_info_set",
  "item_use",
  "terms_accept",
  "terms_publish",
];
/** Ações das conversas e dos chamados (ciclo 9) e da denúncia (ciclo 11). */
const messageActions = [
  "chat_send",
  "chat_delete",
  "chat_complaint",
  "complaint_read",
  "support_open",
  "support_reply",
  "support_close",
  "support_delete",
];
/** Ações do ciclo 10, das promoções do mercado. */
const promotionActions = ["promotion_create", "promotion_end"];
/** Ações do ciclo 17, do mestre e da administração. */
const manageActions = [
  "mission_reschedule",
  "reschedule_cancel",
  "reward_fix",
  "item_edit",
];
/** Ações do ciclo 20, da mochila e das regras de uso dos itens. */
const gearActions = [
  "equip",
  "unequip",
  "attune",
  "unattune",
  "discard",
  "item_rules_edit",
];
/** Ação do ciclo 19: lançamento manual de ouro e PEG pela administração. */
const adjustActions = ["ledger_adjust"];
/** Ações do ciclo 21, do balcão do mercado e da importação do SRD. */
const tradeActions = ["sell", "item_import"];
/** Ações do ciclo 22, da ficha automática. */
const sheetActions = ["build_save", "play_save"];
export async function guildRpc(
  action: string,
  body: Record<string, unknown>,
): Promise<{
  id?: string;
  warning?: string;
  staffed?: boolean;
  until?: string;
  /** Só em "reschedule_cancel": se havia crédito para devolver. */
  refunded?: boolean;
} | null> {
  if (!supabase) throw new Error("Banco indisponível.");
  const { data, error } = await supabase.rpc(
    [
      "sheet_save",
      "sheet_review",
      "wait_join",
      "wait_leave",
      "notifications_read",
    ].includes(action)
      ? "guild_extra"
      : [
            "character_edit",
            "mission_edit",
            "mission_cancel",
            "lore_edit",
            "rumor_edit",
          ].includes(action)
        ? "guild_edit"
        : playerActions.includes(action)
          ? "guild_player"
          : messageActions.includes(action)
            ? "guild_message"
            : promotionActions.includes(action)
              ? "guild_promotion"
              : manageActions.includes(action)
                ? "guild_manage"
                : gearActions.includes(action)
                  ? "guild_gear"
                  : adjustActions.includes(action)
                    ? "guild_adjust"
                    : tradeActions.includes(action)
                      ? "guild_trade"
                      : sheetActions.includes(action)
                        ? "guild_sheet"
                        : "guild_action",
    { a: action, b: body },
  );
  if (error)
    throw new Error(
      error.code === "23514" || error.code === "23502" || error.code === "22P02"
        ? "Verifique os campos e valores informados."
        : error.code === "42501"
          ? "Seu cargo não permite esta operação."
          : error.code === "P0001"
            ? error.message
            : "Não foi possível concluir a operação. Tente novamente.",
    );
  return data as {
    id?: string;
    warning?: string;
    staffed?: boolean;
    until?: string;
    refunded?: boolean;
  } | null;
}
const affected: Record<string, (keyof Data | "ledger")[]> = {
  character_create: ["characters"],
  character_edit: ["characters"],
  sheet_save: ["characters"],
  ability_apply: ["characters"],
  sheet_review: ["characters", "notifications"],
  level_up: ["characters", "notifications"],
  mission_create: ["missions"],
  mission_edit: ["missions"],
  mission_cancel: [
    "missions",
    "reservations",
    "credits",
    "waitlist",
    "notifications",
  ],
  mission_close: [
    "missions",
    "reservations",
    "reports",
    "characters",
    "notifications",
    "waitlist",
    "ledger",
  ],
  absence_fix: ["reservations", "notifications"],
  reserve: ["missions", "reservations", "credits", "waitlist", "notifications"],
  cancel: ["missions", "reservations", "credits", "waitlist", "notifications"],
  withdraw: ["missions", "reservations", "waitlist", "notifications"],
  item_use: ["inventory"],
  wait_join: ["missions", "waitlist"],
  wait_leave: ["waitlist"],
  notifications_read: ["notifications"],
  buy: [
    "characters",
    "inventory",
    "items",
    "purchases",
    "notifications",
    "ledger",
  ],
  purchase_refund: ["purchases", "inventory", "items", "characters", "ledger"],
  item_create: ["items"],
  item_offer: ["items"],
  lore_create: ["lore"],
  lore_edit: ["lore"],
  rumor_create: ["rumors"],
  rumor_edit: ["rumors"],
  rumor_review: ["rumors"],
  credit_set: ["credits", "notifications"],
  subscription_set: ["credits"],
  mission_reschedule: ["missions", "reservations", "notifications"],
  reschedule_cancel: [
    "missions",
    "reservations",
    "credits",
    "waitlist",
    "notifications",
  ],
  reward_fix: ["reservations", "characters", "notifications", "ledger"],
  ledger_adjust: ["characters", "notifications", "ledger", "events"],
  item_edit: ["items"],
  equip: ["inventory"],
  unequip: ["inventory"],
  attune: ["inventory"],
  unattune: ["inventory"],
  discard: ["inventory"],
  item_rules_edit: ["items", "inventory"],
  sell: [
    "characters",
    "inventory",
    "items",
    "purchases",
    "notifications",
    "ledger",
  ],
  item_import: ["items"],
  build_save: ["characters"],
  play_save: ["characters"],
};
/** Leituras fora de `Data` que a ação muda, ou cuja recusa mostra que mudaram. */
const alsoRead: Record<string, string[]> = {
  reserve: ["guild-party", "guild-session-info", "guild-terms-status"],
  wait_join: ["guild-terms-status"],
  cancel: ["guild-party", "guild-session-info"],
  withdraw: ["guild-party", "guild-session-info"],
  session_info_set: ["guild-session-info"],
  item_use: ["guild-item-uses"],
  terms_accept: ["guild-terms", "guild-terms-status"],
  terms_publish: ["guild-terms", "guild-terms-status"],
  buy: ["guild-promotions"],
  item_offer: ["guild-promotions"],
  promotion_create: ["guild-promotions"],
  promotion_end: ["guild-promotions"],
  reschedule_cancel: ["guild-party", "guild-session-info"],
  item_edit: ["guild-promotions"],
  discard: ["guild-item-exits"],
  rumor_create: ["guild-rumor-authors"],
  sell: ["guild-item-exits"],
};
export async function invalidateAction(
  client: QueryClient,
  uid: string,
  role: string,
  action: string,
) {
  const keys = new Set(affected[action] || []);
  if (role === "admin" || role === "super_admin") keys.add("events");
  if (action === "mission_create")
    await client.invalidateQueries({
      queryKey: ["guild-master-names", uid, role],
    });
  if (action === "subscription_set")
    await client.invalidateQueries({
      queryKey: ["guild-subscriptions", uid, role],
    });
  // Recusada porque foi desligada? A tela deixa de oferecer.
  // Reserva recusada por regra que acabou de ligar? A tela passa a explicá-la.
  // Compra recusada porque as promoções acabaram de ligar? O mercado passa a lê-las.
  if (
    ["purchase_refund", "reserve", "wait_join", "buy"].includes(action) ||
    playerActions.includes(action) ||
    promotionActions.includes(action) ||
    manageActions.includes(action) ||
    gearActions.includes(action) ||
    tradeActions.includes(action) ||
    sheetActions.includes(action)
  ) {
    const reading = client.invalidateQueries({
      queryKey: ["guild-features", uid, role],
    });
    // A compra já foi respondida: não espera por uma leitura opcional.
    if (action !== "buy") await reading;
  }
  const others = Promise.all(
    (alsoRead[action] ?? []).map((key) =>
      client.invalidateQueries({ queryKey: [key, uid, role] }),
    ),
  );
  if (action !== "buy") await others;
  await Promise.all(
    [...keys].map((key) =>
      client.invalidateQueries({ queryKey: resourceKey({ uid, role }, key) }),
    ),
  );
}
