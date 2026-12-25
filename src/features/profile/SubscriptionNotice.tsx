import { Link } from "react-router";
import {
  ADMIN_PAYMENT_HELP,
  isStaff,
  subscriptionLabel,
} from "../../lib/account";
import { SupportLink } from "../../components/ui/SupportLink";
import type { Subscription } from "../../lib/types";

export function SubscriptionNotice({
  uid,
  role,
  status,
  ready,
  link = true,
}: {
  uid: string;
  role: string;
  status: Subscription["status"] | null;
  ready: boolean;
  link?: boolean;
}) {
  if (isStaff(role) || !ready || status === "active") return null;
  return (
    <aside
      className="ln-subscription-notice"
      aria-label="Situação da assinatura"
    >
      <strong>{subscriptionLabel(status)}</strong>
      <p>
        Você continua vendo personagens, crônicas e a Biblioteca, mas não pode
        fazer reservas novas. As reservas que você já tem continuam valendo.
      </p>
      <p>{ADMIN_PAYMENT_HELP}</p>
      {link && <Link to="/perfil#assinatura">Ver assinatura</Link>}{" "}
      <SupportLink uid={uid} role={role} />
    </aside>
  );
}
