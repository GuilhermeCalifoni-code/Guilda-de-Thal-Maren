import { useState, type ReactNode } from "react";
import type { Char } from "../../lib/types";
/** Aprovar ou pedir ajustes, com um comentário opcional para o dono da ficha. */
export function SheetReview({
  char,
  busy,
  ask,
  act,
}: {
  char: Char;
  busy: boolean;
  ask: (title: string, content: ReactNode, action: () => void) => void;
  act: (
    action: string,
    body: Record<string, unknown>,
    message: string,
  ) => Promise<void>;
}) {
  const [comment, setComment] = useState("");
  // Sem a coluna, o banco antigo descartaria o comentário sem avisar.
  const accepts = "review_comment" in char,
    text = comment.trim();
  const send = (status: string, message: string) =>
    void act(
      "sheet_review",
      { id: char.id, status, ...(accepts && text ? { comment: text } : {}) },
      message,
    );
  return (
    <>
      {accepts && (
        <label>
          Comentário para o jogador (opcional)
          <textarea
            className="ln-review-comment"
            rows={2}
            maxLength={500}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
          />
        </label>
      )}
      <div className="row-actions">
        <button
          className="small-action"
          disabled={busy}
          onClick={() =>
            ask(
              "Aprovar ficha",
              <>
                <p>Confirma a revisão de {char.name}?</p>
                {accepts && text && <p>Comentário: {text}</p>}
              </>,
              () => send("approved", "Ficha aprovada."),
            )
          }
        >
          Aprovar
        </button>
        <button
          className="small-action"
          disabled={busy}
          onClick={() => send("changes_requested", "Revisão solicitada.")}
        >
          Solicitar revisão
        </button>
      </div>
    </>
  );
}
