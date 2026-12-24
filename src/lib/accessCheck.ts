import type { Profile } from "../app/roles";

export type Access = {
  uid: string;
  profile: Profile;
  /** Fator pendente: enquanto existir, o portal continua fechado. */
  factor: string | null;
  /**
   * Super ADM sem autenticador. "required": o banco exige, e só o cadastro abre;
   * "recommended": a exigência está desligada.
   */
  enrollment?: "required" | "recommended";
};
export type CheckOutcome =
  | { type: "granted"; access: Access }
  /** Recusa definitiva: sessão inválida, usuário divergente, perfil sem cargo. */
  | { type: "refused"; message: string }
  /** Timeout, rede ou serviço fora do ar: nada se sabe sobre o acesso. */
  | { type: "transient"; message: string };

type Failure = { name?: string; status?: number; code?: string } | null;

/** O PostgREST informa o status na resposta; o Auth, no próprio erro. */
export function failureType(
  error: unknown,
  status?: number,
): "refused" | "transient" {
  const e = error as Failure;
  // PGRST116: a consulta respondeu e não existe linha para este usuário.
  if (e?.code === "PGRST116") return "refused";
  if (e?.name === "AuthRetryableFetchError") return "transient";
  const code = status ?? e?.status;
  if (!code || code >= 500 || code === 408 || code === 429) return "transient";
  return "refused";
}

/**
 * O SDK renova o login quando faltam menos de 90 s; a mesma folga evita que ele
 * vença no meio da verificação.
 */
const TOKEN_MARGIN_MS = 90000;
export const tokenExpired = (expiresAt: number | undefined, now: number) =>
  !!expiresAt && expiresAt * 1000 - now < TOKEN_MARGIN_MS;

export type HeldToken = { token: string; fresh: boolean };
/**
 * Lembra se o token chegou dentro da validade. Um que já chega "vencido" indica
 * relógio local errado: não o renovamos aqui, porque viria outro igual. Em
 * `sessionClock.ts`, o vencimento já é convertido para a hora do aparelho.
 */
export const holdToken = (
  held: HeldToken | null,
  token: string,
  expiresAt: number | undefined,
  now: number,
): HeldToken =>
  held?.token === token
    ? held
    : { token, fresh: !tokenExpired(expiresAt, now) };
export const needsRenewal = (
  held: HeldToken,
  expiresAt: number | undefined,
  now: number,
) => held.fresh && tokenExpired(expiresAt, now);

/** Resposta de `getSession()`, que renova o login vencido antes de devolvê-lo. */
export function renewalResult(
  result: {
    data: { session: { access_token: string; user: { id: string } } | null };
    error: unknown;
  },
  uid: string,
): { token: string } | { failure: "refused" | "transient" } {
  if (result.error) return { failure: failureType(result.error) };
  const session = result.data.session;
  return session?.user.id === uid
    ? { token: session.access_token }
    : { failure: "refused" };
}

/** Sem código a confirmar nem autenticador a cadastrar: o portal pode abrir. */
export const isOpen = (access: Access) =>
  !access.factor && access.enrollment !== "required";
/**
 * Resposta de `guild_mfa_required`. Só a função inexistente (PGRST202) ou um "false"
 * dizem que a exigência está desligada; o resto não prova nada.
 */
export function factorRequirement(result: {
  data: unknown;
  error: { code?: string } | null;
}): Access["enrollment"] | "unknown" {
  if (result.error)
    return result.error.code === "PGRST202" ? "recommended" : "unknown";
  return result.data === true
    ? "required"
    : result.data === false
      ? "recommended"
      : "unknown";
}

/** Só um acesso já validado, do mesmo usuário e sem fator pendente, dispensa espera. */
export const canKeepAccess = (previous: Access | null, uid?: string) =>
  !!uid && previous?.uid === uid && isOpen(previous);

export function settleAccess(
  previous: Access | null,
  uid: string,
  outcome: CheckOutcome,
): { access: Access | null; error: string; revalidate: boolean } {
  if (outcome.type === "granted" && outcome.access.uid === uid)
    return { access: outcome.access, error: "", revalidate: false };
  if (outcome.type === "transient" && canKeepAccess(previous, uid))
    return { access: previous, error: "", revalidate: true };
  return {
    access: null,
    error:
      outcome.type === "granted"
        ? "Sua sessão não pôde ser validada. Entre novamente."
        : outcome.message,
    revalidate: false,
  };
}
