import type { Effects } from "./itemEffects";
export type Char = {
  id: string;
  owner_id: string;
  name: string;
  ancestry: string;
  class_name: string;
  bio: string;
  abilities: number[];
  level: number;
  peg: number;
  gold_cp: number;
  background: string;
  subclass: string;
  sheet_notes: string;
  sheet_details: Record<string, string>;
  sheet_review: "pending" | "approved" | "changes_requested";
  /** Aumentos já somados em abilities, por origem. Ausente no banco antigo. */
  ability_increases?: Record<string, number[]>;
  /** Comentário do revisor enquanto a ficha espera ajustes. */
  review_comment?: string | null;
  /** Ficha montada (ciclo 22). Ausente no banco sem a migração. */
  sheet_build?: Record<string, unknown>;
  /** Espaços gastos e magias preparadas (ciclo 22). */
  sheet_play?: Record<string, unknown>;
};
export type Mission = {
  id: string;
  gm_id: string;
  title: string;
  description: string;
  starts_at: string;
  duration_minutes: number;
  capacity: number;
  booked: number;
  band: number;
  /** Nulo: vale a faixa. Ausente: banco anterior ao ciclo 5. */
  session_level?: number | null;
  difficulty: number;
  theme: string;
  hotmart_url: string | null;
  art: number;
  status: string;
  cancel_reason: string | null;
  /** Última remarcação. Ausentes sem a migração do ciclo 17. */
  rescheduled_at?: string | null;
  rescheduled_from?: string | null;
  reschedule_reason?: string | null;
};
export type Reservation = {
  id: string;
  mission_id: string;
  owner_id: string;
  character_id: string;
  status: string;
  spent?: boolean;
  /** Primeiro dia do mês em que o crédito foi gasto. */
  cycle?: string;
  created_at?: string;
  /** Preenchido: o contrato foi remarcado depois da reserva, e dá para cancelar até o início. */
  rescheduled_at?: string | null;
  peg_awarded: number;
  gold_awarded_cp: number;
};
export type Item = {
  id: string;
  name: string;
  description: string;
  category: string;
  price_cp: number;
  stock: number;
  discount: number;
  art: number;
  /** Ciclo 20. Ausentes num banco sem a migração: valem os padrões. */
  consumable?: boolean;
  rarity?: string;
  magic?: boolean;
  attunement?: boolean;
  effects?: Effects;
  /** Ciclo 21: item trazido do SRD 5.1. */
  srd_id?: string | null;
};
export type Lore = {
  id: string;
  title: string;
  category: string;
  body: string;
  art: number;
};
export type Rumor = {
  id: string;
  author_id: string;
  title: string;
  body: string;
  status: string;
  created_at: string;
};
export type Report = {
  mission_id: string;
  result: string;
  narrative: string;
  created_at: string;
};
export type Credit = {
  owner_id: string;
  cycle: string;
  balance: number;
  unlimited: boolean;
};
export type Inventory = {
  character_id: string;
  item_id: string;
  quantity: number;
  /** Ciclo 20: unidades equipadas e sintonia (0 ou 1). */
  equipped?: number;
  attuned?: number;
};
export type Member = { id: string; display_name: string; role: string };
export type Wait = {
  id: string;
  owner_id: string;
  mission_id: string;
  character_id: string;
  status: string;
};
export type Notice = {
  id: string;
  kind: string;
  message: string;
  target_id: string | null;
  read_at: string | null;
  created_at: string;
};
export type Purchase = {
  id: string;
  character_id: string;
  item_id: string;
  price_cp: number;
  /** Nome do item no dia da compra. Ausente sem a migração do ciclo 17. */
  item_name?: string | null;
  created_at: string;
  /** Ausentes sem a migração do ciclo 6; prazo nulo na compra anterior à regra. */
  refund_until?: string | null;
  refunded_at?: string | null;
  /** Ciclo 21: quando foi vendida ao balcão. Ausente sem a migração. */
  sold_at?: string | null;
};
export type LedgerRow = {
  id: number;
  character_id: string;
  owner_id: string;
  kind: string;
  gold_delta_cp: number;
  gold_balance_cp: number;
  peg_delta: number;
  peg_balance: number;
  /** Contrato em "recompensa" e na correção dela ("ajuste"); compra em "compra" e "devolucao". */
  reference_id: string | null;
  /** Motivo da correção de recompensa. Ausente sem a migração do ciclo 17. */
  note?: string | null;
  created_at: string;
};
export type Event = {
  id: number;
  action: string;
  created_at: string;
  actor_id: string;
  detail?: string | null;
};
export type Data = {
  characters: Char[];
  missions: Mission[];
  reservations: Reservation[];
  items: Item[];
  lore: Lore[];
  rumors: Rumor[];
  reports: Report[];
  credits: Credit[];
  inventory: Inventory[];
  members: Member[];
  events: Event[];
  purchases: Purchase[];
  waitlist: Wait[];
  notifications: Notice[];
};
export type Subscription = {
  owner_id: string;
  plan: "aventureiro" | "explorador" | "veterano" | "lendario" | null;
  status: "active" | "past_due" | "canceled";
  current_period_end: string | null;
  provider: string | null;
  provider_ref: string | null;
  updated_at: string;
};
export type MasterName = { id: string; display_name: string };
