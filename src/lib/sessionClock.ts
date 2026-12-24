/**
 * O servidor informa o vencimento do login na hora dele, e o SDK o compara com
 * a hora do aparelho. Com o relógio errado, todo login chegaria "vencido" e cada
 * consulta pediria outro. Aqui o vencimento é contado a partir da chegada, na
 * hora do aparelho. Isso só decide quando renovar: quem aceita ou recusa o
 * login continua sendo o servidor.
 */

/** O SDK renova quando faltam menos de 90 s (EXPIRY_MARGIN_MS do auth-js). */
const SDK_MARGIN_S = 90;
/** Arredondamentos e pequenos acertos automáticos do relógio. */
const CLOCK_TOLERANCE_S = 60;

/**
 * Duração a informar ao SDK. Um login mais curto que a folga dele nasceria
 * vencido; nesse caso, a renovação fica para 3/4 da validade real. Com menos que
 * isso, um login de 60 s seria renovado em dobro: a verificação periódica do SDK
 * já age quando faltam menos de 120 s.
 */
export const localLifetime = (expiresIn: number) =>
  Math.max(expiresIn, SDK_MARGIN_S + expiresIn * 0.75);

type StoredSession = {
  access_token?: unknown;
  expires_in?: unknown;
  expires_at?: unknown;
} | null;
const lifetimeOf = (session: StoredSession) =>
  typeof session?.access_token === "string" &&
  typeof session.expires_in === "number" &&
  session.expires_in > 0
    ? localLifetime(session.expires_in)
    : null;

/** Ajusta o vencimento nas respostas do Auth que trazem um login novo. */
export function withLocalExpiry(
  send: typeof fetch,
  now: () => number = Date.now,
): typeof fetch {
  return async (input, init) => {
    // Conta desde o envio: o login nunca parece durar mais do que dura.
    const sentAt = now();
    const response = await send(input, init);
    const url = input instanceof Request ? input.url : String(input);
    if (!response.ok || !url.includes("/auth/v1/")) return response;
    const body = await response
      .clone()
      .json()
      .catch(() => null);
    const lifetime = lifetimeOf(body);
    if (lifetime === null) return response;
    return new Response(
      JSON.stringify({
        ...body,
        expires_at: Math.floor(sentAt / 1000 + lifetime),
      }),
      {
        status: response.status,
        statusText: response.statusText,
        headers: response.headers,
      },
    );
  };
}

type SessionStorage = {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
};
/**
 * Se falta mais tempo do que o login dura, o relógio foi atrasado (ou corrigido)
 * depois da chegada. O vencimento guardado não vale mais: pede uma renovação.
 * O mesmo vale para o login que o servidor já recusou por vencimento.
 */
export function withClockGuard<S extends SessionStorage>(
  storage: S,
  now: () => number = Date.now,
  isRefused: (token: string) => boolean = () => false,
): SessionStorage {
  return {
    getItem(key) {
      const raw = storage.getItem(key);
      if (!raw?.includes('"access_token"')) return raw;
      try {
        const session = JSON.parse(raw);
        const lifetime = lifetimeOf(session);
        if (lifetime === null || typeof session.expires_at !== "number")
          return raw;
        if (
          !isRefused(session.access_token) &&
          session.expires_at - now() / 1000 <= lifetime + CLOCK_TOLERANCE_S
        )
          return raw;
        // 1, e não 0: o SDK trata 0 como "sem vencimento".
        return JSON.stringify({ ...session, expires_at: 1 });
      } catch {
        return raw;
      }
    },
    setItem: (key, value) => storage.setItem(key, value),
    removeItem: (key) => storage.removeItem(key),
  };
}

/**
 * A recusa do servidor é a única fonte confiável da hora. Códigos:
 * PostgREST 401 PGRST301 (até a 12) ou PGRST303 (13 em diante), "JWT expired";
 * Auth 403 bad_jwt, "... token is expired". Os mesmos códigos cobrem assinatura
 * inválida e afins, que renovar não resolve: por isso a mensagem também conta.
 */
export function isExpiredLogin(error: unknown): boolean {
  const e = error as {
    code?: unknown;
    error_code?: unknown;
    message?: unknown;
    msg?: unknown;
  } | null;
  return (
    [e?.code, e?.error_code].some((code) =>
      ["PGRST301", "PGRST303", "bad_jwt"].includes(code as string),
    ) && /\bexpired\b/i.test(String(e?.message ?? e?.msg ?? ""))
  );
}

/**
 * Lembra o login recusado por vencimento. Se o serviço recusar também o login
 * novo, o problema é dele: não pede outro até ele voltar a aceitar algum.
 */
export function createRefusals() {
  let refused: string | null = null;
  const waiting = new Set<string>();
  return {
    isRefused: (token: string) => token === refused,
    accept(service: string, token: string) {
      if (token !== refused) waiting.delete(service);
    },
    /** Diz se vale renovar por causa desta recusa. */
    refuse(service: string, token: string) {
      if (token === refused) return true;
      if (waiting.has(service)) return false;
      refused = token;
      waiting.add(service);
      return true;
    },
  };
}

/** Dono do login; a chave pública do site não tem dono. */
function ownerOf(token: string | undefined): string | null {
  try {
    const part = token!.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(part)).sub || null;
  } catch {
    return null;
  }
}

/**
 * Anota as recusas por vencimento e refaz a consulta com o login renovado, uma
 * vez. A recusa vem antes de qualquer execução: repetir não grava em dobro.
 * As do Auth só são anotadas: o SDK pode estar com a trava da sessão, e renovar
 * aqui dentro a esperaria para sempre.
 */
export function withRefusalRenewal(
  send: typeof fetch,
  refusals: ReturnType<typeof createRefusals>,
  renew: () => Promise<string | null>,
): typeof fetch {
  return async (input, init) => {
    const response = await send(input, init);
    const url = input instanceof Request ? input.url : String(input);
    const service = /\/(auth|rest|functions)\/v1\//.exec(url)?.[1];
    const token = new Headers(init?.headers)
      .get("authorization")
      ?.replace(/^Bearer /i, "");
    const owner = ownerOf(token);
    if (!service || !token || !owner) return response;
    const expired = async (r: Response) =>
      (r.status === 401 || r.status === 403) &&
      isExpiredLogin(
        await r
          .clone()
          .json()
          .catch(() => null),
      );
    /** Verdadeiro se o login foi recusado por vencimento e vale renovar. */
    const note = async (r: Response, used: string) => {
      // Um 400 de regra ("sem saldo") também prova que o login foi aceito.
      if (r.status < 500 && r.status !== 401 && r.status !== 403)
        refusals.accept(service, used);
      return (await expired(r)) && refusals.refuse(service, used);
    };
    let retry = await note(response, token);
    if (service === "functions" && response.status === 401) {
      // A função não diz o motivo: pergunta ao Auth sobre o mesmo login.
      const headers = new Headers(init?.headers);
      headers.delete("content-type");
      const check = await send(
        url.replace(/\/functions\/v1\/.*/, "/auth/v1/user"),
        {
          headers,
        },
      ).catch(() => null);
      retry =
        !!check && (await expired(check)) && refusals.refuse(service, token);
    }
    if (!retry || service === "auth") return response;
    const renewed = await renew().catch(() => null);
    // Outra pessoa pode ter entrado nesse meio-tempo: não age em nome dela.
    if (!renewed || renewed === token || ownerOf(renewed) !== owner)
      return response;
    const headers = new Headers(init?.headers);
    headers.set("Authorization", `Bearer ${renewed}`);
    const second = await send(input, { ...init, headers });
    await note(second, renewed);
    return second;
  };
}
