import { useEffect, useState, type ReactNode } from "react";
import { Art } from "../portal";
import { Button, EmptyState, LoadingArea, Notice, Skeleton } from "./index";

export function useDesktop() {
  const [desktop, setDesktop] = useState(
    () => matchMedia("(min-width: 1024px)").matches,
  );
  useEffect(() => {
    const q = matchMedia("(min-width: 1024px)");
    const update = () => setDesktop(q.matches);
    q.addEventListener("change", update);
    return () => q.removeEventListener("change", update);
  }, []);
  return desktop;
}
export function RecordLoading({
  variant = "card",
}: {
  variant?: "card" | "list" | "paragraph";
}) {
  return (
    <LoadingArea>
      <div className="ln-r3-loading">
        <Skeleton variant={variant} />
        <Skeleton variant={variant} />
        <Skeleton variant={variant} />
      </div>
    </LoadingArea>
  );
}
export function RecordError({
  error,
  retry,
}: {
  error: string;
  retry: () => void;
}) {
  return (
    <Notice alert>
      {error}
      <Button onClick={retry}>Tentar novamente</Button>
    </Notice>
  );
}
export function RecordEmpty({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
}) {
  return <EmptyState title={title} description={description} action={action} />;
}
export function ReadingRecord({
  title,
  meta,
  art,
  body,
  children,
}: {
  title: string;
  meta: string;
  art: number;
  body: string;
  children?: ReactNode;
}) {
  const blocks = body.split(/\n\s*\n/).flatMap((block) => {
    const parts: { quote: boolean; text: string }[] = [];
    for (const line of block.split("\n")) {
      const quote = line.startsWith("> "),
        text = quote ? line.slice(2) : line;
      if (parts.length && parts.at(-1)!.quote === quote)
        parts.at(-1)!.text += "\n" + text;
      else parts.push({ quote, text });
    }
    return parts;
  });
  return (
    <article className="ln-r3-record">
      <div className="ln-r3-record-hero">
        <Art index={art} />
        <div>
          <span>{meta}</span>
          <h2>{title}</h2>
        </div>
      </div>
      <div className="ln-r3-reading">
        {blocks.map(({ quote, text }, i) =>
          quote ? (
            <blockquote key={i}>{text}</blockquote>
          ) : (
            <p
              key={i}
              className={
                i === 0 && /^\p{L}/u.test(text) ? "ln-r3-capitular" : undefined
              }
            >
              {text}
            </p>
          ),
        )}
      </div>
      {children}
    </article>
  );
}
