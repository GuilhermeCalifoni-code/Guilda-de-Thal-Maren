import { Fragment, useMemo } from "react";
import { parseText, type Block, type Inline } from "../../lib/richText";
const spans = (parts: Inline[]) =>
  parts.map((part, i) =>
    part.bold ? (
      <strong key={i}>{part.text}</strong>
    ) : (
      <Fragment key={i}>{part.text}</Fragment>
    ),
  );
function Blocks({ blocks }: { blocks: Block[] }) {
  return blocks.map((block, i) => {
    if (block.type === "heading") {
      // O título da página é o h1; os do texto descem um degrau.
      const Tag = (["h2", "h3", "h4"] as const)[block.level - 1];
      return <Tag key={i}>{spans(block.text)}</Tag>;
    }
    if (block.type === "rule") return <hr key={i} />;
    if (block.type === "paragraph")
      return (
        <p key={i} className={block.summary ? "ln-terms-summary" : undefined}>
          {block.lines.map((line, n) => (
            <Fragment key={n}>
              {n > 0 && <br />}
              {spans(line)}
            </Fragment>
          ))}
        </p>
      );
    if (block.type === "list") {
      const items = block.items.map((item, n) => (
        <li key={n}>{spans(item)}</li>
      ));
      return block.ordered ? (
        <ol key={i} start={block.start}>
          {items}
        </ol>
      ) : (
        <ul key={i}>{items}</ul>
      );
    }
    if (block.type === "table")
      return (
        <table key={i}>
          <thead>
            <tr>
              {block.head.map((cell, n) => (
                <th key={n} scope="col">
                  {spans(cell)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {block.rows.map((row, n) => (
              <tr key={n}>
                {row.map((cell, c) => (
                  <td key={c}>{spans(cell)}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      );
    return (
      <blockquote
        key={i}
        className={block.highlight ? "ln-terms-highlight" : undefined}
      >
        <Blocks blocks={block.blocks} />
      </blockquote>
    );
  });
}
export function RichText({ source }: { source: string }) {
  const blocks = useMemo(() => parseText(source), [source]);
  return (
    <div className="ln-terms-text">
      <Blocks blocks={blocks} />
    </div>
  );
}
