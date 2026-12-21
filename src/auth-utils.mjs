export const validRole = (role) =>
  ["player", "gm", "admin", "super_admin"].includes(role);
export const normalizeEmail = (value) => String(value ?? "").trim();
export function passwordProblem(password, confirm) {
  if (typeof password !== "string" || password.length < 12)
    return "Use pelo menos 12 caracteres.";
  if (new TextEncoder().encode(password).length > 72)
    return "Use no máximo 72 bytes.";
  if (password !== confirm) return "As senhas não coincidem.";
  return "";
}
export function loginError(code) {
  if (
    code === "over_request_rate_limit" ||
    code === "over_email_send_rate_limit"
  )
    return "Muitas tentativas. Aguarde um pouco antes de tentar novamente.";
  if (code === "email_not_confirmed")
    return "Sua conta precisa ser confirmada. Fale com a administração.";
  if (code === "user_banned")
    return "Não foi possível acessar esta conta. Fale com a administração.";
  if (code === "request_timeout" || code === "unexpected_failure")
    return "O serviço não respondeu. Tente novamente.";
  return "E-mail ou senha incorretos. Confira os dados e tente novamente.";
}
// Each tab chooses a store; credentials are never stored by this adapter, only the SDK session.
export function createSessionStorage(local, tab) {
  const memory = new Map();
  const modeKey = "thalmaren-session-mode";
  const read = (s, k) => {
    try {
      return s?.getItem(k) ?? null;
    } catch {
      return null;
    }
  };
  const write = (s, k, v) => {
    try {
      if (!s) return false;
      s.setItem(k, v);
      return true;
    } catch {
      return false;
    }
  };
  const remove = (s, k) => {
    try {
      s?.removeItem(k);
    } catch {}
  };
  let persistent = read(tab, modeKey) !== "tab";
  return {
    choose(remember) {
      persistent = Boolean(remember);
      write(tab, modeKey, persistent ? "persistent" : "tab");
    },
    getItem(k) {
      return read(persistent ? local : tab, k) ?? memory.get(k) ?? null;
    },
    setItem(k, v) {
      if (!write(persistent ? local : tab, k, v)) memory.set(k, v);
      else memory.delete(k);
      remove(persistent ? tab : local, k);
    },
    removeItem(k) {
      memory.delete(k);
      remove(local, k);
      remove(tab, k);
    },
  };
}
