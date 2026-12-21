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
export function HomeScreen({
  uid,
  profile,
  navigate,
}: {
  uid: string;
  profile: Profile;
  navigate: (id: string) => void;
}) {
  const page: string = "home";
  const {
    data,
    loading,
    error,
    filter,
    admin,
    staff,
    refresh,
    char,
    open,
    wallet,
    balance,
    eligible,
    myMissions,
  } = usePortalFeature({ page, uid, profile, navigate });
  if (page === "home")
    return (
      <>
        <section className="hall-scene" aria-label="Salão interativo da Guilda">
          <div className="hall-welcome">
            <span className="kicker">O REFÚGIO DOS AVENTUREIROS</span>
            <h1>Bem-vindo à Guilda.</h1>
            <p>
              {profile.display_name}, escolha um local do salão para explorar.
            </p>
          </div>
          <aside className="hall-journal">
            <div className="journal-top">
              <span className="kicker">SEU AVENTUREIRO</span>
              <BoardSymbol name="shield" />
            </div>
            {char ? (
              <>
                <h2>{char.name}</h2>
                <p>
                  {char.ancestry} · {char.class_name}
                </p>
                <div className="journal-level">
                  Nível {char.level} <span>{char.peg} PEG</span>
                </div>
                <div className="journal-money">
                  <span>Ouro</span>
                  <strong>{money(char.gold_cp)}</strong>
                </div>
              </>
            ) : (
              <>
                <h2>Uma história por escrever</h2>
                <p>Registre seu primeiro aventureiro nos alojamentos.</p>
              </>
            )}
            <div className="journal-money">
              <span>Créditos</span>
              <strong>{loading ? "—" : balance}</strong>
            </div>
            {!loading && !error && (
              <div className="journal-next">
                <span className="kicker">PRÓXIMO PASSO</span>
                {!char ? (
                  <>
                    <p>
                      1. Crie seu personagem. Depois, escolha uma missão no
                      mural.
                    </p>
                    <button
                      className="journal-next-action"
                      onClick={() => navigate("characters")}
                    >
                      Criar meu personagem →
                    </button>
                  </>
                ) : eligible.length ? (
                  <>
                    <p>Seu personagem pode subir de nível.</p>
                    <button
                      className="journal-next-action"
                      onClick={() => navigate("characters")}
                    >
                      Evoluir personagem →
                    </button>
                  </>
                ) : myMissions.length ? (
                  <>
                    <p>Você tem {myMissions.length} reserva(s) ativa(s).</p>
                    <button
                      className="journal-next-action"
                      onClick={() => navigate("missions")}
                    >
                      Consultar contratos →
                    </button>
                  </>
                ) : (
                  <>
                    <p>
                      {wallet?.unlimited || Number(balance) > 0
                        ? "Escolha um contrato compatível com seu nível."
                        : "Explore os contratos. Para reservar, é necessário ter créditos liberados pela administração."}
                    </p>
                    <button
                      className="journal-next-action"
                      onClick={() => navigate("missions")}
                    >
                      Explorar missões →
                    </button>
                  </>
                )}
                {char && (
                  <button
                    className="journal-link"
                    onClick={() => navigate("characters")}
                  >
                    Consultar minha ficha →
                  </button>
                )}
              </div>
            )}
          </aside>
          <div
            className="hall-map-viewport"
            tabIndex={0}
            aria-label="Mapa do salão. Em telas pequenas, deslize horizontalmente para explorar todos os ambientes."
          >
            <div className="hall-locations" aria-label="Explorar ambientes">
              <div className="hall-atmosphere" aria-hidden="true" />
              {[
                {
                  id: "library",
                  name: "Biblioteca",
                  symbol: "scroll",
                  hint: "Consultar história e NPCs",
                },
                {
                  id: "characters",
                  name: "Alojamentos",
                  symbol: "shield",
                  hint: "Criar e editar personagens",
                },
                {
                  id: "missions",
                  name: "Mural de Missões",
                  symbol: "swords",
                  hint: loading
                    ? "Consultando…"
                    : open.length + " missão(ões) · reservar",
                },
                {
                  id: "archive",
                  name: "Arquivo",
                  symbol: "scroll",
                  hint: "Ler aventuras concluídas",
                },
                {
                  id: "market",
                  name: "Mercado",
                  symbol: "compass",
                  hint: "Comprar equipamentos",
                },
                {
                  id: "rumors",
                  name: "Taverna",
                  symbol: "rumor",
                  hint: "Ler e publicar boatos",
                },
              ].map((loc) => (
                <button
                  key={loc.id}
                  className={"hall-location location-" + loc.id}
                  onClick={() => navigate(loc.id)}
                >
                  <span className="location-emblem">
                    <BoardSymbol name={loc.symbol} />
                  </span>
                  <span className="location-label">
                    <strong>{loc.name}</strong>
                    <small>{loc.hint}</small>
                  </span>
                </button>
              ))}
            </div>
          </div>
          <div className="hall-map-hint">
            Deslize o cenário para explorar os ambientes →
          </div>
          <div className="hall-bottom">
            <div className="hall-dispatch">
              <span className="kicker">NOTÍCIAS DA GUILDA</span>
              {loading ? (
                <p>Consultando os registros…</p>
              ) : error ? (
                <p role="alert">
                  Não foi possível consultar os registros.{" "}
                  <button
                    className="journal-link"
                    onClick={() => void refresh()}
                  >
                    Tentar novamente
                  </button>
                </p>
              ) : data.notifications.some((n) => !n.read_at) ? (
                <button onClick={() => navigate("notifications")}>
                  {data.notifications.filter((n) => !n.read_at).length} nova(s)
                  mensagem(ns) →
                </button>
              ) : eligible.length ? (
                <button onClick={() => navigate("characters")}>
                  Um aventureiro está pronto para evoluir →
                </button>
              ) : open.length ? (
                <button onClick={() => navigate("missions")}>
                  Próximo contrato: {open[0].title} →
                </button>
              ) : data.rumors.length ? (
                <button onClick={() => navigate("rumors")}>
                  {data.rumors[0].title} →
                </button>
              ) : (
                <p>Nenhum novo contrato no mural. Explore os ambientes.</p>
              )}
            </div>
            {staff && (
              <div className="hall-staff">
                <button onClick={() => navigate("master")}>
                  Sala dos Mestres
                </button>
                {admin && (
                  <button onClick={() => navigate("admin")}>
                    Administração
                  </button>
                )}
                {profile.role === "super_admin" && (
                  <button onClick={() => navigate("accounts")}>
                    Gestão de acessos
                  </button>
                )}
              </div>
            )}
          </div>
        </section>
      </>
    );
  return <Empty>Área restrita ou indisponível.</Empty>;
}
