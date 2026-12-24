import { PLANS, isStaff, subscriptionLabel } from "./account.ts";
import { formatDay, plural } from "./format.ts";
import type { ServerSupport } from "./monthlyCredits.ts";
import type { Member, Subscription } from "./types.ts";

export type PlanValue = Pick<
  Subscription,
  "plan" | "status" | "current_period_end"
>;
/** O Lendário de cortesia que sobrou de quem deixou a staff não é plano. */
export const paidPlan = (s?: Subscription): Subscription["plan"] =>
  s && !(s.plan === "lendario" && s.provider === "staff") ? s.plan : null;
export const playersOnly = (members: Member[]) =>
  members.filter((m) => !isStaff(m.role));
export const playersWithoutPlan = (
  members: Member[],
  subscriptions: Subscription[],
) =>
  playersOnly(members).filter(
    (m) => !paidPlan(subscriptions.find((s) => s.owner_id === m.id)),
  );

/** Dia do vencimento no fuso da Guilda, no formato do campo de data. */
export const dayValue = (iso: string | null | undefined) =>
  iso
    ? new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Sao_Paulo",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date(iso))
    : "";
/** Vale até o fim do dia escolhido; sem troca de dia, mantém o horário que já existia. */
export const periodEnd = (day: string, current?: string | null) =>
  !day
    ? null
    : current && dayValue(current) === day
      ? current
      : new Date(day + "T23:59:59-03:00").toISOString();

const expired = (value: PlanValue, now: number) =>
  !!value.current_period_end && Date.parse(value.current_period_end) <= now;
export function planText(value: PlanValue, now = Date.now()) {
  return [
    value.plan ? PLANS[value.plan].name : "Sem plano",
    subscriptionLabel(value.status),
    value.current_period_end
      ? (expired(value, now) ? "venceu em " : "vence em ") +
        formatDay(value.current_period_end, now)
      : "sem vencimento",
  ].join(" · ");
}
/** O que a gravação muda nos créditos do mês, na regra do servidor. */
export function planEffect(
  value: PlanValue,
  monthLaunched: boolean,
  support: ServerSupport | undefined,
  now = Date.now(),
): string {
  if (value.status !== "active")
    return "Fora da situação Ativa, o jogador não faz reserva nova nem recebe o crédito do mês. As reservas e os créditos que já tem continuam.";
  if (!value.plan) return "Sem plano, o jogador não recebe o crédito do mês.";
  if (expired(value, now))
    return "O vencimento já passou: a assinatura não gera crédito até receber uma nova data.";
  if (support === "missing")
    return "O servidor ainda não gera créditos sozinho: defina o saldo do mês à mão, em “Definir créditos do ciclo atual”.";
  if (monthLaunched)
    return "Os créditos deste mês já foram lançados e não mudam. O plano vale a partir do mês seguinte.";
  const credits = PLANS[value.plan].credits;
  return credits === null
    ? "Este mês ainda não tem lançamento: o jogador passa a ter créditos ilimitados."
    : `Este mês ainda não tem lançamento: o jogador recebe ${credits} ${plural(credits, "crédito", "créditos")}.`;
}
