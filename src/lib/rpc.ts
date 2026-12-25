import { supabase } from "./supabase";
import { resourceKey } from "./queries";
import type { QueryClient } from "@tanstack/react-query";
import type { Data } from "./types";
export async function guildRpc(
  action: string,
  body: Record<string, unknown>,
): Promise<{ id?: string } | null> {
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
  return data as { id?: string } | null;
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
  if (action === "purchase_refund")
    await client.invalidateQueries({ queryKey: ["guild-features", uid, role] });
  await Promise.all(
    [...keys].map((key) =>
      client.invalidateQueries({ queryKey: resourceKey({ uid, role }, key) }),
    ),
  );
}
