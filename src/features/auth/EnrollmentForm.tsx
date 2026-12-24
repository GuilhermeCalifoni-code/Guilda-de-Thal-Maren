import type { FormEvent, ReactNode } from "react";
export type Enrollment = { id: string; qr: string; secret: string };
/** Cadastro do autenticador: QR, chave manual e o código que confirma. */
export function EnrollmentForm({
  enrollment,
  code,
  onCode,
  onSubmit,
  children,
}: {
  enrollment: Enrollment;
  code: string;
  onCode: (code: string) => void;
  onSubmit: (e: FormEvent) => void;
  children: ReactNode;
}) {
  return (
    <div className="auth-enrollment">
      <p>
        Escaneie o QR com seu aplicativo autenticador. Não compartilhe o código
        de configuração.
      </p>
      {enrollment.qr.startsWith("data:image/") && (
        <img
          src={enrollment.qr}
          alt="QR de configuração do aplicativo autenticador"
        />
      )}
      <details>
        <summary>Inserir chave manualmente</summary>
        <code>{enrollment.secret}</code>
      </details>
      <form onSubmit={onSubmit}>
        <label>
          Código de seis dígitos
          <input
            inputMode="numeric"
            autoComplete="one-time-code"
            pattern="[0-9]{6}"
            maxLength={6}
            value={code}
            onChange={(e) => onCode(e.target.value.replace(/\D/g, ""))}
            required
          />
        </label>
        {children}
      </form>
    </div>
  );
}
