import { civilDay, money } from "./format.ts";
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
export function marketState(item: Item, gold?: number, cost = price(item)) {
  if (item.stock < 1) return { kind: "out", label: "Esgotado" } as const;
  if (gold != null && gold < cost)
    return {
      kind: "poor",
      label: "Faltam " + money(cost - gold),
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
export const chronicleResults = [
  "Sucesso",
  "Sucesso parcial",
  "Fracasso",
  "Interrompida",
] as const;
export const resultLabel = (result: string) =>
  chronicleResults.find((label) => label === result) ?? result;
type NoticeKind = {
  icon: string;
  title: string;
  contract: boolean;
  link?: string;
  path?: string;
  hash?: string;
};
export const noticeKinds: Record<string, NoticeKind> = {
  reservation: {
    icon: "✓",
    title: "Reserva confirmada",
    contract: true,
    link: "Abrir o contrato",
    path: "/contratos/",
  },
  cancellation: {
    icon: "×",
    title: "Reserva cancelada",
    contract: true,
    link: "Abrir o contrato",
    path: "/contratos/",
  },
  vacancy: {
    icon: "🔔︎",
    title: "Abriu uma vaga",
    contract: true,
    link: "Abrir o contrato",
    path: "/contratos/",
  },
  reward: {
    icon: "◇",
    title: "Recompensa recebida",
    contract: false,
    link: "Ver personagem",
    path: "/personagens/",
  },
  level: {
    icon: "↑",
    title: "Nível disponível",
    contract: false,
    link: "Evoluir personagem",
    path: "/personagens/",
  },
  purchase: {
    icon: "◇",
    title: "Compra entregue",
    contract: false,
    link: "Ver mochila",
    path: "/personagens/",
  },
  sheet: {
    icon: "✓",
    title: "Ficha revisada",
    contract: false,
    link: "Ver ficha",
    path: "/personagens/",
  },
  // O servidor só preenche target_id de um aviso com o contrato de que ele trata.
  notice: {
    icon: "◇",
    title: "Aviso da Guilda",
    contract: true,
    link: "Abrir o contrato",
    path: "/contratos/",
  },
};
/** Tipo que este front não conhece: sem link, porque não se sabe para onde aponta. */
const unknownNotice: NoticeKind = {
  icon: "◇",
  title: "Aviso da Guilda",
  contract: false,
};
export const noticeKind = (kind: string): NoticeKind =>
  Object.hasOwn(noticeKinds, kind) ? noticeKinds[kind] : unknownNotice;
/**
 * O servidor usa os tipos que já existiam para a remarcação e a correção de recompensa; quem
 * as distingue é o texto fixo, conferido com o tipo e com a data ou o valor que vem depois.
 */
export function noticeView(note: Notice): NoticeKind {
  const kind = noticeKind(note.kind);
  if (
    note.kind === "notice" &&
    /^O (seu )?contrato .+ foi remarcado de \d{2}\/\d{2}\/\d{4}/s.test(
      note.message,
    )
  )
    return { ...kind, title: "Contrato remarcado" };
  if (
    note.kind === "reward" &&
    /^A recompensa de .+ foi corrigida de \d+ PEG/s.test(note.message)
  )
    return {
      ...kind,
      title: "Recompensa corrigida",
      link: "Ver o extrato",
      hash: "#extrato",
    };
  return kind;
}
export function groupNotices(notices: Notice[], now = new Date()) {
  const groups: Record<string, Notice[]> = {
    Hoje: [],
    Ontem: [],
    "Últimos 7 dias": [],
    Antes: [],
  };
  const today = civilDay(now);
  for (const note of [...notices].sort(
    (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at),
  )) {
    const days = today - civilDay(new Date(note.created_at));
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
