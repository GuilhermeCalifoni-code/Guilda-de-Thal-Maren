import type { Mission } from "./types";
type Session = Pick<Mission, "id" | "title" | "starts_at" | "duration_minutes">;

const utc = (time: number) =>
  new Date(time).toISOString().replace(/[-:]/g, "").replace(/\.\d+/, "");
/** Texto no formato iCalendar: barra, vírgula, ponto e vírgula e quebra de linha. */
export const escapeIcs = (text: string) =>
  text
    .replace(/\\/g, "\\\\")
    .replace(/;/g, "\\;")
    .replace(/,/g, "\\,")
    .replace(/\r\n|\r|\n/g, "\\n");
/** A norma limita a linha a 75 bytes; a continuação começa com um espaço. */
function fold(line: string) {
  const encoder = new TextEncoder(),
    parts: string[] = [];
  let part = "",
    size = 0;
  for (const char of line) {
    const bytes = encoder.encode(char).length;
    if (size + bytes > 75) {
      parts.push(part);
      part = " ";
      size = 1;
    }
    part += char;
    size += bytes;
  }
  return [...parts, part].join("\r\n");
}
export function sessionIcs(m: Session, url: string, now = Date.now()): string {
  const start = Date.parse(m.starts_at);
  return (
    [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//Guilda de Thal'Maren//Contratos//PT-BR",
      "BEGIN:VEVENT",
      // O mesmo contrato baixado de novo atualiza o evento, sem repetir.
      "UID:" + m.id + "@guilda-thalmaren",
      "DTSTAMP:" + utc(now),
      "DTSTART:" + utc(start),
      "DTEND:" + utc(start + m.duration_minutes * 60000),
      "SUMMARY:" + escapeIcs(m.title + " · Guilda de Thal'Maren"),
      "DESCRIPTION:" + escapeIcs("Abra o contrato para entrar na mesa: " + url),
      "URL:" + url,
      "END:VEVENT",
      "END:VCALENDAR",
    ]
      .map(fold)
      .join("\r\n") + "\r\n"
  );
}
export const icsName = (title: string) =>
  (title
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60) || "sessao") + ".ics";
