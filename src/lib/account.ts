import type { Subscription, Credit } from "./types.ts";
export const PLANS = {
  aventureiro: { name: "Aventureiro", credits: 2, price: 59.9, numeral: "II" },
  explorador: { name: "Explorador", credits: 4, price: 109.9, numeral: "IV" },
  veterano: { name: "Veterano", credits: 6, price: 149.9, numeral: "VI" },
  lendario: { name: "Lendário", credits: null, price: 199.9, numeral: "∞" },
} as const;
export const isStaff = (role: string) =>
  ["gm", "admin", "super_admin"].includes(role);
export type Mode = "player" | "master";
export function modeForPath(path: string, mode: Mode, role: string): Mode {
  if (!isStaff(role)) return "player";
  const segment = path.split("/")[1];
  if (["mestres", "admin", "acessos"].includes(segment)) return "master";
  if (["", "contratos", "personagens", "mercado"].includes(segment))
    return "player";
  return mode;
}
export function readMode(uid: string, role: string): Mode {
  if (!isStaff(role)) return "player";
  try {
    return localStorage.getItem("thal-maren:modo:" + uid) === "master"
      ? "master"
      : "player";
  } catch {
    return "player";
  }
}
export function saveMode(uid: string, mode: Mode) {
  try {
    localStorage.setItem("thal-maren:modo:" + uid, mode);
  } catch {
    /* Mode remains usable in memory. */
  }
}
export const subscriptionStatus = (
  role: string,
  subscription?: Subscription,
) => (isStaff(role) ? "active" : (subscription?.status ?? null));
/** Na regra do crédito do mês: plano definido, em dia e sem vencimento passado. */
export const hasPlan = (s: Subscription | undefined, now: number) =>
  s?.status === "active" &&
  !!s.plan &&
  (!s.current_period_end || Date.parse(s.current_period_end) > now);
export const subscriptionLabel = (status: Subscription["status"] | null) =>
  status === "active"
    ? "Ativa"
    : status === "past_due"
      ? "Pagamento em atraso"
      : status === "canceled"
        ? "Cancelada"
        : "Assinatura inativa";
export const effectiveWallet = (
  role: string,
  wallet: Credit | undefined,
  uid: string,
): Credit | undefined =>
  isStaff(role)
    ? {
        owner_id: uid,
        cycle: wallet?.cycle ?? "",
        balance: wallet?.balance ?? 0,
        unlimited: true,
      }
    : wallet;
export const ADMIN_PAYMENT_HELP =
  "Para mudar de plano ou regularizar o pagamento, fale com a administração.";
