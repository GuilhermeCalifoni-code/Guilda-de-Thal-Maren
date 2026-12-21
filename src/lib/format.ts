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
export const localDate = (s: string) => {
  const d = new Date(s);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
};
