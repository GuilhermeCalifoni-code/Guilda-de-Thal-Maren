import { money } from "./format.ts";
import { price } from "./rules.ts";
import type { Item, Lore, Report, Notice } from "./types.ts";
export function normalize(value: string) {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase("pt-BR");
}
export const matchesText = (value: string, search: string) =>
  normalize(value).includes(normalize(search.trim()));
export function marketState(item: Item, gold?: number) {
  if (item.stock < 1) return { kind: "out", label: "Esgotado" } as const;
  if (gold != null && gold < price(item))
    return {
      kind: "poor",
      label: "Faltam " + money(price(item) - gold),
    } as const;
  return { kind: "available", label: item.stock + " em estoque" } as const;
}
export function shortDescription(value: string) {
  const first = value.trim().split(/(?<=[.!?])\s+/)[0] ?? "";
  return first.length > 48 ? first.slice(0, 47).trimEnd() + "…" : first;
}
export function loreLinks(entry: Lore, all: Lore[]) {
  const body = normalize(entry.body);
  return all
    .filter(
      (x) =>
        x.id !== entry.id &&
        x.title.trim() &&
        new RegExp(
          "(^|[^\\p{L}\\p{N}])" +
            normalize(x.title).replace(/[.*+?^${}()|[\]\\]/g, "\\$&") +
            "(?=$|[^\\p{L}\\p{N}])",
          "u",
        ).test(body),
    )
    .slice(0, 6);
}
const monthFormatter = new Intl.DateTimeFormat("pt-BR", {
  timeZone: "America/Sao_Paulo",
  month: "short",
  year: "numeric",
});
export function reportMonth(value: string) {
  const p = monthFormatter.formatToParts(new Date(value));
  const m = p.find((x) => x.type === "month")!.value.replace(/\.$/, "");
  return (
    m[0].toUpperCase() +
    m.slice(1) +
    " " +
    p.find((x) => x.type === "year")!.value
  );
}
export function groupReports(reports: Report[]) {
  const groups = new Map<string, Report[]>();
  for (const r of [...reports].sort(
    (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at),
  )) {
    const key = reportMonth(r.created_at);
    groups.set(key, [...(groups.get(key) || []), r]);
  }
  return [...groups];
}
export function narrativeExcerpt(text: string) {
  const paragraphs = text.trim().split(/\n\s*\n/);
  const first = paragraphs.slice(0, 3).join("\n\n");
  return first.length > 280
    ? first.slice(0, 279).trimEnd() + "…"
    : first + (paragraphs.length > 3 ? "…" : "");
}
export function resultTone(result: string) {
  return result === "Sucesso"
    ? "ok"
    : result === "Sucesso parcial"
      ? "warn"
      : result === "Fracasso"
        ? "danger"
        : "neutral";
}
export const noticeKinds: Record<
  string,
  { icon: string; title: string; contract: boolean }
> = {
  reservation: { icon: "✓", title: "Reserva confirmada", contract: true },
  cancellation: { icon: "×", title: "Contrato cancelado", contract: true },
  vacancy: { icon: "🔔︎", title: "Abriu uma vaga", contract: true },
};
export const noticeKind = (kind: string) =>
  Object.hasOwn(noticeKinds, kind)
    ? noticeKinds[kind]
    : { icon: "◇", title: "Aviso da Guilda", contract: false };
const zoneDate = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Sao_Paulo",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
export function groupNotices(notices: Notice[], now = new Date()) {
  const groups: Record<string, Notice[]> = {
    Hoje: [],
    Ontem: [],
    "Últimos 7 dias": [],
    Antes: [],
  };
  const serial = (date: Date) =>
    Date.parse(zoneDate.format(date) + "T00:00:00Z") / 86400000;
  const today = serial(now);
  for (const note of [...notices].sort(
    (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at),
  )) {
    const days = today - serial(new Date(note.created_at));
    groups[
      days <= 0
        ? "Hoje"
        : days === 1
          ? "Ontem"
          : days <= 7
            ? "Últimos 7 dias"
            : "Antes"
    ].push(note);
  }
  return Object.entries(groups).filter(([, rows]) => rows.length);
}
