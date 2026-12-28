import { useId, type ReactNode } from "react";
import { REASON_LIMIT } from "../../lib/manage";

/** Formulário da staff separado por linha, com o erro junto do botão. */
export function ManageForm({
  title,
  note,
  submit,
  busy,
  error,
  onEdit,
  onSubmit,
  children,
}: {
  title: string;
  note: ReactNode;
  submit: string;
  busy: boolean;
  error: string;
  /** Qualquer campo mudou: o erro anterior não vale mais. */
  onEdit: () => void;
  onSubmit: (form: FormData) => void;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section className="portal-form ln-manage" aria-labelledby={id}>
      <h3 id={id}>{title}</h3>
      <form
        onChange={onEdit}
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) onSubmit(new FormData(e.currentTarget));
        }}
      >
        <p className="ln-staff-note">{note}</p>
        {children}
        {error && (
          <p role="alert" className="ln-staff-alert">
            {error}
          </p>
        )}
        {/* aria-disabled mantém o foco no botão durante o envio. */}
        <button
          type="submit"
          className="dash-action"
          aria-disabled={busy || undefined}
        >
          {busy ? "Enviando…" : submit}
        </button>
      </form>
    </section>
  );
}

export function ReasonField({
  label,
  value,
  onChange,
  max = REASON_LIMIT,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  /** Limite do servidor para este motivo. */
  max?: number;
}) {
  const id = useId();
  return (
    <div className="ln-reason">
      <label>
        {label}
        <textarea
          rows={3}
          required
          maxLength={max}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          aria-describedby={id}
        />
      </label>
      <small id={id}>
        {value.length} de {max} caracteres
      </small>
    </div>
  );
}
