import { Link } from "react-router";
import { useActiveCharacter } from "../../lib/activeCharacter";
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
export function MarketScreen({
  uid,
  profile,
  navigate,
}: {
  uid: string;
  profile: Profile;
  navigate: (id: string) => void;
}) {
  const page: string = "market";
  const {
    data,
    loading,
    busy,
    error,
    filter,
    selected,
    setSelected,
    ask,
    act,
    wallet,
    match,
    feedback,
    guide,
    searchbox,
  } = usePortalFeature({ page, uid, profile, navigate });
  const { char } = useActiveCharacter(
    uid,
    data.characters.filter((c) => c.owner_id === uid),
  );
  if (page === "market") {
    const items = data.items.filter(
      (i) =>
        (filter === "Todos" || i.category === filter) &&
        match(i.name + " " + i.description),
    );
    const item = items.find((i) => i.id === selected) || items[0];
    return (
      <>
        <Banner
          title="Mercado de Thal’Maren"
          sub="Escolha um personagem e uma mercadoria. As compras usam o ouro do aventureiro e chegam à sua mochila."
          art={4}
        />
        {feedback}
        {!loading &&
          !error &&
          !char &&
          guide(
            "Sua mochila começa aqui",
            "Crie um personagem para receber ouro das aventuras e adquirir equipamentos.",
            { label: "Criar personagem", page: "characters" },
          )}
        <div className="shop-toolbar">
          <div>
            <strong>{char?.name || "Nenhum personagem ativo"}</strong>
            <br />
            <Link to="/contratos">Alterar personagem ativo em Contratos</Link>
          </div>
          <div className="wallet">
            <span className="kicker">SUA BOLSA</span>
            <strong>{money(char?.gold_cp || 0)}</strong>
          </div>
        </div>
        {searchbox("Buscar equipamento…", categories)}
        <section className="shop-scene" aria-label="Balcão do mercado">
          <div className="shop-room">
            <div className="shop-room-sign">
              <span className="kicker">RUA DOS MERCADORES</span>
              <h2>{filter === "Todos" ? "Bazar da Guilda" : filter}</h2>
              <p>Selecione um equipamento para consultar preço e estoque.</p>
            </div>
            <div className="shop-shelf">
              <div className="shop-shelf-title">
                Mercadorias <small>{items.length} registros</small>
              </div>
              {items.length ? (
                <div className="shop-items">
                  {items.map((i) => (
                    <button
                      className={
                        "shop-item " + (item?.id === i.id ? "chosen" : "")
                      }
                      aria-pressed={item?.id === i.id}
                      key={i.id}
                      onClick={() => setSelected(i.id)}
                    >
                      <ItemGlyph item={i} />
                      <span>{i.name}</span>
                      <small>{money(price(i))}</small>
                      {i.discount > 0 && <em>−{i.discount}%</em>}
                    </button>
                  ))}
                </div>
              ) : (
                <Empty>
                  {loading
                    ? "Consultando mercadorias…"
                    : "Nenhuma mercadoria nesta seleção."}
                </Empty>
              )}
            </div>
          </div>
          {item ? (
            <article className="shop-dossier">
              <span className="paper-kicker">REGISTRO DE MERCADORIA</span>
              <div className="shop-inspect-art">
                <ItemGlyph item={item} />
              </div>
              <h2>{item.name}</h2>
              <div className="shop-item-meta">
                <span>{item.category}</span>
                <span>{item.stock} em estoque</span>
              </div>
              <p className="preserve">
                {item.description || "Sem descrição registrada."}
              </p>
              <div className="shop-price">
                {item.discount > 0 && <del>{money(item.price_cp)}</del>}
                <strong>{money(price(item))}</strong>
              </div>
              <button
                className="dash-action"
                disabled={
                  busy || !char || item.stock < 1 || char.gold_cp < price(item)
                }
                onClick={() => {
                  if (char)
                    ask(
                      "Confirmar aquisição",
                      <p>
                        Adquirir {item.name} para {char.name} por{" "}
                        {money(price(item))}? O ouro será descontado e o item
                        entregue ao inventário.
                      </p>,
                      () =>
                        void act(
                          "buy",
                          {
                            item_id: item.id,
                            character_id: char.id,
                            expected_price_cp: price(item),
                          },
                          "O comerciante entregou seu equipamento.",
                        ),
                    );
                }}
              >
                Comprar equipamento
              </button>
              {!char ? (
                <p className="shop-hint">
                  Registre um aventureiro para comprar.
                </p>
              ) : item.stock < 1 ? (
                <p className="shop-hint">Mercadoria esgotada.</p>
              ) : char.gold_cp < price(item) ? (
                <p className="shop-hint">
                  Faltam {money(price(item) - char.gold_cp)}. Participe de
                  missões para conquistar ouro.{" "}
                  <button
                    type="button"
                    className="guide-link"
                    onClick={() => navigate("missions")}
                  >
                    Ver missões →
                  </button>
                </p>
              ) : null}
            </article>
          ) : (
            <div className="shop-dossier">
              <span className="paper-kicker">MERCADO</span>
              <h2>O balcão está vazio</h2>
              <p>Escolha outra categoria ou altere a busca.</p>
            </div>
          )}
        </section>
        <details className="game-disclosure">
          <summary>Histórico de aquisições</summary>
          <section className="dash-card">
            <h3>Minhas aquisições</h3>
            {data.purchases
              .filter((p) => !char || p.character_id === char.id)
              .map((p) => (
                <div key={p.id} className="portal-news">
                  <strong>
                    {data.items.find((i) => i.id === p.item_id)?.name ||
                      "Equipamento"}{" "}
                    · {money(p.price_cp)}
                  </strong>
                  <small>{fmt(p.created_at)}</small>
                </div>
              ))}
            {!data.purchases.some(
              (p) => !char || p.character_id === char.id,
            ) && <Empty>Nenhuma aquisição registrada.</Empty>}
          </section>
        </details>
        <p className="game-footnote">
          Barganha com comerciantes ainda não disponível. Os preços e estoques
          são validados pela Guilda.
        </p>
      </>
    );
  }
  return <Empty>Área restrita ou indisponível.</Empty>;
}
