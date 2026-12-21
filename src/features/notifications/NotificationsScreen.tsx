import type { Profile } from "../../app/roles";
import { usePortalFeature } from "../usePortalFeature";
import {
  Art,
  Banner,
  Empty,
  Select,
  FormBox,
  Stats,
  Dialog,
  Inscription,
  ItemGlyph,
  BoardSymbol,
  BoardTree,
  BoardNode,
  MissionCard,
  type BoardBranch,
} from "../../components/portal";
import {
  peg,
  difficulty,
  bands,
  bandNames,
  categories,
  loreCats,
  sheetFields,
  sheetSections,
  reviewLabel,
  price,
  cycle,
} from "../../lib/rules";
import { fmt, money, field, n, localDate } from "../../lib/format";
import type {
  Char,
  Mission,
  Reservation,
  Item,
  Lore,
  Rumor,
  Report,
  Credit,
  Inventory,
  Member,
  Wait,
  Notice,
  Purchase,
  Event,
  Data,
} from "../../lib/types";
export function NotificationsScreen({
  uid,
  profile,
  navigate,
}: {
  uid: string;
  profile: Profile;
  navigate: (id: string) => void;
}) {
  const page: string = "notifications";
  const { data, loading, busy, notice, filter, refresh, act, feedback } =
    usePortalFeature({ page, uid, profile, navigate });
  if (page === "notifications")
    return (
      <>
        <Banner
          title="Mensageiros da Guilda"
          sub="Contratos, recompensas, vagas abertas e evolução do seu aventureiro."
          art={7}
        />
        {feedback}
        <div className="portal-toolbar">
          <span className="kicker">
            {data.notifications.filter((n) => !n.read_at).length} NÃO LIDAS
          </span>
          <button
            className="small-action"
            disabled={busy || !data.notifications.some((n) => !n.read_at)}
            onClick={() =>
              void act(
                "notifications_read",
                {},
                "Mensagens registradas como lidas.",
              )
            }
          >
            Marcar todas como lidas
          </button>
          <button
            className="small-action"
            onClick={() => void refresh()}
            disabled={loading}
          >
            Atualizar
          </button>
        </div>
        <section className="dash-card">
          {data.notifications.map((n) => (
            <div
              className={"notice-letter " + (!n.read_at ? "unread" : "")}
              key={n.id}
            >
              <span className="letter-seal" aria-hidden="true">
                ◇
              </span>
              <div>
                <strong>{n.message}</strong>
                <small>
                  {fmt(n.created_at)} · {n.read_at ? "Lida" : "Nova mensagem"}
                </small>
              </div>
              <button
                className="small-action"
                onClick={() =>
                  navigate(
                    ["reservation", "cancellation", "vacancy"].includes(n.kind)
                      ? "missions"
                      : "characters",
                  )
                }
              >
                Consultar →
              </button>
            </div>
          ))}
          {!data.notifications.length && !loading && (
            <Empty>Nenhum mensageiro trouxe notícias ainda.</Empty>
          )}
        </section>
      </>
    );
  return <Empty>Área restrita ou indisponível.</Empty>;
}
