export type SessionInfo = {
  mission_id: string;
  call_url: string | null;
  instructions: string | null;
  updated_at: string;
};
/** Endereço da chamada, só quando é https; mostra para onde o link leva. */
export function callLink(url: string | null | undefined) {
  try {
    const link = new URL(url ?? "");
    return link.protocol === "https:" && !link.username && !link.password
      ? { href: link.href, host: link.host }
      : null;
  } catch {
    return null;
  }
}
