import { roleNames, type Role } from "../../app/roles.ts";

export type AuditEntry = {
  id: number;
  actor_id: string;
  target_id: string;
  action: string;
  created_at: string;
  /** Ausentes antes da migração do ciclo 3; nulos em registros antigos. */
  old_role?: string | null;
  new_role?: string | null;
};

const labels: Record<string, string> = {
  create: "Conta criada",
  password_reset: "Senha redefinida",
  role_change: "Cargo alterado",
};
const roleName = (role: string) => roleNames[role as Role] ?? role;

export function auditLabel({ action, old_role, new_role }: AuditEntry): string {
  const label = labels[action] ?? action;
  return old_role && new_role
    ? `${label} de ${roleName(old_role)} para ${roleName(new_role)}`
    : label;
}
