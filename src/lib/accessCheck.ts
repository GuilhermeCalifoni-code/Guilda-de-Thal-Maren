import type { Profile } from "../app/roles";

export type Access = {
  uid: string;
  profile: Profile;
  /** Fator pendente: enquanto existir, o portal continua fechado. */
  factor: string | null;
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

/** Só um acesso já validado, do mesmo usuário e sem fator pendente, dispensa espera. */
export const canKeepAccess = (previous: Access | null, uid?: string) =>
  !!uid && previous?.uid === uid && !previous.factor;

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
