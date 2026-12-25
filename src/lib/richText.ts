/**
 * Formatador mínimo dos textos publicados: títulos, listas, tabelas, negrito, linha e
 * bloco de destaque. Devolve só dados; quem desenha usa texto puro, então qualquer HTML
 * no texto aparece escrito, sem virar página.
 */
export type Inline = { text: string; bold: boolean };
export type Block =
  | { type: "heading"; level: 1 | 2 | 3; text: Inline[] }
  | { type: "paragraph"; lines: Inline[][]; summary: boolean }
  | { type: "list"; ordered: boolean; start: number; items: Inline[][] }
  | { type: "table"; head: Inline[][]; rows: Inline[][][] }
  | { type: "quote"; highlight: boolean; blocks: Block[] }
  | { type: "rule" };

export const inline = (text: string): Inline[] =>
  text
    .split(/\*\*(.+?)\*\*/)
    .map((part, i) => ({ text: part, bold: i % 2 === 1 }))
    .filter((part) => part.text);
const plain = (parts: Inline[]) => parts.map((p) => p.text).join("");
const cells = (line: string) =>
  line
    .trim()
    .replace(/^\||\|$/g, "")
    .split("|")
    .map((cell) => inline(cell.trim()));
const isRow = (line = "") => line.trim().startsWith("|");
const isDivider = (line = "") =>
  /^\|?(\s*:?-+:?\s*\|)+\s*(:?-+:?\s*)?$/.test(line.trim());
const bullet = /^[-*]\s+(.*)$/,
  number = /^(\d{1,4})\.\s+(.*)$/;
const startsBlock = (line: string, next?: string) =>
  /^(#{1,3}\s|>)/.test(line) ||
  /^(-{3,}|\*{3,})$/.test(line) ||
  bullet.test(line) ||
  number.test(line) ||
  (isRow(line) && isDivider(next));

export function parseText(source: string, depth = 0): Block[] {
  const lines = source.replace(/\r\n?/g, "\n").split("\n"),
    blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i].trim();
    if (!line) {
      i++;
      continue;
    }
    const heading = /^(#{1,3})\s+(.*)$/.exec(line);
    if (heading) {
      blocks.push({
        type: "heading",
        level: heading[1].length as 1 | 2 | 3,
        text: inline(heading[2]),
      });
      i++;
      continue;
    }
    if (/^(-{3,}|\*{3,})$/.test(line)) {
      blocks.push({ type: "rule" });
      i++;
      continue;
    }
    if (line.startsWith(">") && depth < 3) {
      const inner: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith(">"))
        inner.push(lines[i++].trim().replace(/^>\s?/, ""));
      const quoted = parseText(inner.join("\n"), depth + 1),
        first = quoted[0];
      blocks.push({
        type: "quote",
        highlight:
          first?.type === "paragraph" &&
          plain(first.lines[0]).startsWith("DESTAQUE"),
        blocks: quoted,
      });
      continue;
    }
    if (isRow(line) && isDivider(lines[i + 1])) {
      const head = cells(line),
        rows: Inline[][][] = [];
      i += 2;
      while (i < lines.length && isRow(lines[i])) {
        const row = cells(lines[i++]);
        rows.push(head.map((_, column) => row[column] ?? []));
      }
      blocks.push({ type: "table", head, rows });
      continue;
    }
    const kind = bullet.test(line) ? bullet : number.test(line) ? number : null;
    if (kind) {
      const items: Inline[][] = [],
        start = kind === number ? Number(number.exec(line)![1]) : 1;
      while (i < lines.length) {
        const item = kind.exec(lines[i].trim());
        if (!item) break;
        items.push(inline(item[item.length - 1]));
        i++;
      }
      blocks.push({ type: "list", ordered: kind === number, start, items });
      continue;
    }
    // Sempre consome ao menos uma linha: texto estranho vira parágrafo.
    const text = [inline(line)];
    i++;
    while (
      i < lines.length &&
      lines[i].trim() &&
      !startsBlock(lines[i].trim(), lines[i + 1])
    )
      text.push(inline(lines[i++].trim()));
    blocks.push({
      type: "paragraph",
      lines: text,
      summary: /^(Em resumo|O principal):/.test(plain(text[0])),
    });
  }
  return blocks;
}
/** Marcas de rascunho que não podem ir ao ar. */
export function draftMarks(source: string): string[] {
  return [
    ...new Set(
      source.match(/<!--|\[(?:PREENCHER|DECIDIR)[^\]\n]{0,60}/g) ?? [],
    ),
  ].map((mark) =>
    mark === "<!--"
      ? "Nota interna entre <!-- e -->"
      : mark + (mark.length > 60 ? "…]" : "]"),
  );
}
