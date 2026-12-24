type Failure = { code?: string; message?: string } | null;
type Result<T = unknown> = { data?: T; error: Failure };
/**
 * "missing": o banco ainda não tem a migração do ciclo 4. Crédito automático,
 * presença com 0 PEG e cancelamento de contrato vencido chegam juntos nela.
 */
export type ServerSupport = "ready" | "missing" | "failed";
export const supportOf = ({ error }: Result): ServerSupport =>
  !error ? "ready" : error.code === "PGRST202" ? "missing" : "failed";

/** Gera o crédito do mês e lê o saldo; falhar na geração não esconde o que já existe. */
export async function loadCredits<T>(
  ensure: () => PromiseLike<Result>,
  read: () => PromiseLike<Result<T[] | null>>,
  role: string,
): Promise<Result<T[] | null>> {
  const support = supportOf(await ensure());
  const result = await read();
  // Vazio depois de uma falha não quer dizer "sem créditos". O mestre não usa créditos.
  if (
    support === "failed" &&
    !result.error &&
    !result.data?.length &&
    role !== "gm"
  )
    return {
      error: {
        message: "Não foi possível conferir os créditos do mês. Tente de novo.",
      },
    };
  return result;
}
