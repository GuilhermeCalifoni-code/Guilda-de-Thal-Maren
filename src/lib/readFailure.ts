type Failure = { code?: string; message?: string } | null | undefined;
const network =
  /failed to fetch|fetch failed|load failed|networkerror|network request failed|err_network/i;
/**
 * O erro de uma leitura, no texto que a tela mostra. O navegador e o banco falam inglês;
 * só passam as mensagens escritas pela Guilda (P0001 no banco, ou sem código no site).
 */
export function readFailure(error: Failure): Error {
  const message = error?.message ?? "";
  if (network.test(message))
    return new Error(
      "Sem conexão com a Guilda. Confira a sua internet e tente de novo.",
    );
  return new Error(
    message && (error?.code === "P0001" || error?.code === undefined)
      ? message
      : "Não foi possível consultar os registros da Guilda. Tente de novo.",
  );
}
