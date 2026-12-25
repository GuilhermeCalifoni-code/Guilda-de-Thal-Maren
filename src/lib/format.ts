export const fmt = (s: string) =>
  new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "America/Sao_Paulo",
  }).format(new Date(s));
export const money = (cp: number) =>
  new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 2 }).format(
    cp / 100,
  ) + " PO";
export function plural(n: number, singular: string, plural: string): string {
  return n === 1 ? singular : plural;
}
export const field = (d: FormData, k: string) => String(d.get(k) || "").trim();
export const n = (d: FormData, k: string) => Number(d.get(k));
/** Valor de um campo de data e hora no horário de Brasília; o inverso de `brasiliaIso`. */
export const localDate = (s: string) =>
  new Date(s)
    .toLocaleString("sv-SE", { timeZone: "America/Sao_Paulo" })
    .slice(0, 16)
    .replace(" ", "T");

const contractDateFormatter = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  weekday: "short",
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

/** Short contract schedule; keep minutes when the session is not on the hour. */
export function formatContractDate(value: string): string {
  const parts = contractDateFormatter.formatToParts(new Date(value));
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((item) => item.type === type)?.value ?? "";
  const weekday = part("weekday").replace(/\.$/, "");
  const month = part("month").replace(/\.$/, "");
  const time =
    part("hour") + "h" + (part("minute") === "00" ? "" : part("minute"));
  return (
    weekday.charAt(0).toUpperCase() +
    weekday.slice(1) +
    ", " +
    part("day") +
    " " +
    month +
    " · " +
    time
  );
}

/** Dia curto, sem horário; o ano só aparece quando não é o atual. */
export function formatDay(value: string, now = Date.now()): string {
  const year = (date: Date) =>
    new Intl.DateTimeFormat("en", {
      timeZone: "America/Sao_Paulo",
      year: "numeric",
    }).format(date);
  const day = formatContractDate(value).split(" · ")[0],
    own = year(new Date(value));
  return own === year(new Date(now)) ? day : day + " " + own;
}

/** Data de sessão passada: o ano aparece quando não é o atual. */
export const formatPastDate = (value: string, now = Date.now()): string =>
  formatDay(value, now) + " · " + formatContractDate(value).split(" · ")[1];

const civilDateFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

/** Ordinal calendar day in São Paulo, independent of the elapsed 24h periods. */
export function civilDay(date: Date): number {
  if (!Number.isFinite(date.getTime())) return NaN;
  const parts = civilDateFormatter.formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((item) => item.type === type)?.value);
  return Date.UTC(part("year"), part("month") - 1, part("day")) / 86_400_000;
}

/** Civil days in São Paulo; elapsed hours/minutes only within the same day. */
export function relativeTime(value: string, now: Date = new Date()): string {
  const date = new Date(value);
  const minutes = Math.max(
    0,
    Math.floor((now.getTime() - date.getTime()) / 60_000),
  );
  if (!Number.isFinite(minutes)) return "Data indisponível";
  if (date > now) return "agora";
  const days = civilDay(now) - civilDay(date);
  if (days === 0) {
    if (minutes < 1) return "agora";
    if (minutes < 60) return `há ${minutes} min`;
    const hours = Math.floor(minutes / 60);
    return `há ${hours} ${plural(hours, "hora", "horas")}`;
  }
  if (days === 1) return "ontem";
  if (days < 7) return `há ${days} ${plural(days, "dia", "dias")}`;
  if (days < 30) {
    const weeks = Math.floor(days / 7);
    return `há ${weeks} ${plural(weeks, "semana", "semanas")}`;
  }
  return formatContractDate(value);
}
