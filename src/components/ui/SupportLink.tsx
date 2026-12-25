import { Link } from "react-router";
import { supportPath } from "../../lib/messages";
import { useFeature } from "../../lib/queries";
/** Acompanha um "fale com a administração". Some com os chamados desligados. */
export function SupportLink({ uid, role }: { uid: string; role: string }) {
  return useFeature({ uid, role }, "support") ? (
    <Link className="ln-support-link" to={supportPath(role)}>
      Abrir um chamado
    </Link>
  ) : null;
}
