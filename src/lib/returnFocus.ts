/**
 * Devolve o foco a quem abriu uma janela já fechada, sem tirá-lo de outro
 * elemento. Se o botão estiver desativado durante o envio, espera reativar.
 */
export function returnFocus(opener: Element | null) {
  if (!(opener instanceof HTMLElement) || opener === document.body) return;
  const settled = () => {
    const active = document.activeElement;
    if (active && active !== document.body && active !== opener) return true;
    if (!opener.isConnected) return true;
    if (opener.matches(":disabled")) return false;
    opener.focus({ preventScroll: true });
    return true;
  };
  if (settled()) return;
  const stop = () => {
    observer.disconnect();
    document.removeEventListener("focusin", stop);
  };
  const observer = new MutationObserver(() => {
    if (settled()) stop();
  });
  observer.observe(opener, { attributeFilter: ["disabled"] });
  document.addEventListener("focusin", stop);
}
