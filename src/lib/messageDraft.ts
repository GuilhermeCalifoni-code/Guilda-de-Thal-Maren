/**
 * Rascunho de uma mensagem, guardado só nesta aba: sobrevive a erro, à atualização da
 * página e à troca de tela. Junto fica a chave do último envio tentado.
 */
export type Draft = {
  values: Record<string, string>;
  sent?: { key: string; text: string };
};
const prefix = "thalmaren:mensagem:";
const empty: Draft = { values: {} };
const store = () => {
  try {
    return globalThis.sessionStorage;
  } catch {
    return undefined;
  }
};
export const messageDraftKey = (uid: string, where: string) =>
  prefix + uid + ":" + where;
export function readDraft(key: string): Draft {
  try {
    const saved = JSON.parse(store()?.getItem(key) ?? "null");
    return saved?.values ? saved : empty;
  } catch {
    return empty;
  }
}
export function writeDraft(key: string, draft: Draft) {
  try {
    if (Object.values(draft.values).some(Boolean))
      store()?.setItem(key, JSON.stringify(draft));
    else store()?.removeItem(key);
  } catch {
    // Sem armazenamento, o rascunho vive enquanto a tela estiver aberta.
  }
}
/** Ao sair da conta: o próximo a usar a aba não encontra o que ficou por enviar. */
export function clearDrafts() {
  try {
    const s = store()!;
    for (const key of Object.keys(s))
      if (key.startsWith(prefix)) s.removeItem(key);
  } catch {
    // Nada guardado.
  }
}
/**
 * Repetir o mesmo texto usa a mesma chave: se o primeiro envio chegou e só a resposta se
 * perdeu, o servidor não grava outra. Texto diferente é outra mensagem.
 */
export const withKey = (
  draft: Draft,
  text: string,
  uuid = () => crypto.randomUUID() as string,
): Draft & { sent: { key: string; text: string } } => ({
  ...draft,
  sent: draft.sent?.text === text ? draft.sent : { key: uuid(), text },
});
