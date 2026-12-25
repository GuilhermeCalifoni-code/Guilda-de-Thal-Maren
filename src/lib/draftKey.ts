/** Onde fica o rascunho do assistente de criação, por conta. */
export const draftKey = (uid: string) => "thalmaren:novo-personagem:" + uid;
export function hasDraft(uid: string) {
  try {
    return !!window.localStorage.getItem(draftKey(uid));
  } catch {
    return false;
  }
}
