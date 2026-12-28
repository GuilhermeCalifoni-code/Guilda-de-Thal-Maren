/**
 * Funções prontas que o servidor mantém desligadas até serem aprovadas. Para uma
 * nova: acrescente a chave aqui e use `useFeature(scope, "chave")` na tela.
 */
export type Feature =
  | "purchase_refund"
  | "late_withdraw"
  | "session_info"
  | "no_overlap"
  | "party"
  | "item_use"
  | "hp_no_review"
  | "terms"
  | "contract_chat"
  | "support"
  | "promotions"
  | "chat_complaints"
  | "reschedule"
  | "reward_fix"
  | "gm_no_overlap"
  | "item_edit"
  | "gear"
  | "sell"
  | "sheet_build"
  | "vtt_rolls";
type Result = { data?: unknown; error: unknown };

/** Só `true` liga. Banco sem a função, erro ou resposta estranha: desligada. */
export const isEnabled = (features: unknown, feature: Feature): boolean =>
  (features as Partial<Record<Feature, unknown>> | null | undefined)?.[
    feature
  ] === true;

/** Nunca falha: função opcional não pode derrubar a tela que pergunta por ela. */
export async function loadFeatures(
  ask: () => PromiseLike<Result>,
): Promise<unknown> {
  try {
    const { data, error } = await ask();
    return error ? {} : (data ?? {});
  } catch {
    return {};
  }
}
