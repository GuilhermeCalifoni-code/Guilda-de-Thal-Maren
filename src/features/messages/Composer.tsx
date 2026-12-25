import { useId, useRef } from "react";
import { Button, Notice } from "../../components/ui";
import { useMessageDraft } from "../../lib/conversation";
import { lengthHint, messageText } from "../../lib/messages";
/** Campo de escrever. O texto só sai daqui quando o servidor confirma que gravou. */
export function Composer({
  draftKey,
  label,
  max,
  submit,
  busy,
  error,
  onSend,
}: {
  draftKey: string;
  label: string;
  max: number;
  submit: string;
  busy: boolean;
  error: string;
  onSend: (body: string, key: string) => Promise<boolean>;
}) {
  const draft = useMessageDraft(draftKey),
    form = useRef<HTMLFormElement>(null),
    field = useRef<HTMLTextAreaElement>(null),
    hintId = useId();
  const value = draft.values.body ?? "",
    text = messageText(value),
    hint = lengthHint(value, max);
  return (
    <form
      ref={form}
      className="ln-composer"
      onSubmit={async (e) => {
        e.preventDefault();
        if (busy || !text || hint.over) return;
        if (!(await onSend(text, draft.keyFor(text)))) return;
        draft.clear();
        const active = document.activeElement;
        if (active === document.body || form.current?.contains(active))
          field.current?.focus({ preventScroll: true });
      }}
    >
      <label>
        {label}
        <textarea
          ref={field}
          rows={3}
          value={value}
          readOnly={busy}
          aria-invalid={hint.over || undefined}
          aria-describedby={hintId}
          onChange={(e) => draft.set("body", e.target.value)}
        />
      </label>
      <small id={hintId} className={hint.over ? "ln-composer-over" : undefined}>
        {hint.text}
      </small>
      {error && <Notice alert>{error}</Notice>}
      <Button
        type="submit"
        variant="primary"
        // Durante o envio o botão segue com o foco; quem impede o segundo clique é a ação.
        aria-disabled={busy || undefined}
        disabled={!busy && (!text || hint.over)}
        reason={hint.over ? "Encurte o texto para enviar." : "Escreva algo."}
      >
        {busy ? "Enviando…" : submit}
      </Button>
    </form>
  );
}
