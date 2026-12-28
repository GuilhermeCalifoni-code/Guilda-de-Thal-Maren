import { useEffect, useRef, useState } from "react";
import { effectText, itemTags } from "../../lib/gear";
import { rarities, rarityLabel } from "../../lib/itemEffects";
import {
  equipmentCategories,
  isMagic,
  magicType,
  magicTypes,
  type MarketTab,
} from "../../lib/market";
import { RarityLabel } from "./RarityLabel";
import { SellCounter } from "./SellCounter";
import { useNavigate, Link } from "react-router";
import type { Profile } from "../../app/roles";
import { useActiveCharacter } from "../../lib/activeCharacter";
import { ActiveCharacter } from "../../components/ui/ActiveCharacter";
import {
  Button,
  ConfirmDialog,
  PageHeader,
  FilterChips,
  SideNav,
  Sheet,
  Tabs,
  guildEmptyStates,
} from "../../components/ui";
import {
  RecordLoading,
  RecordError,
  RecordEmpty,
  useDesktop,
} from "../../components/ui/LanternaRecords";
import {
  useCharacters,
  useItems,
  useInventory,
  useFeature,
} from "../../lib/queries";
import { RecentPurchases } from "./RecentPurchases";
import { useLanternaAction } from "../../lib/lanternaActions";
import { formatContractDate, money } from "../../lib/format";
import { useMarketPrices } from "../../lib/usePromotions";
import {
  marketState,
  matchesText,
  shortDescription,
} from "../../lib/lanternaRecords";
import { withKey, type Draft } from "../../lib/messageDraft";
import type { Item, Char, Inventory } from "../../lib/types";

const glyphs: Record<string, string> = {
  Armas: "M7 25L25 7M20 7h5v5M6 19l9 9M5 28l4-4",
  Armaduras: "M16 4l12 5v8c0 7-5 11-12 15C9 28 4 24 4 17V9Z M16 9v14M10 15h12",
  Consumíveis:
    "M12 4h8v5h-8zM13 9v5l-6 8a6 6 0 0 0 5 8h8a6 6 0 0 0 5-8l-6-8V9M8 23h16",
  Equipamentos: "M6 12h20v17H6zM11 12V8a5 5 0 0 1 10 0v4M6 18h20M13 18v5h6v-5",
  "Itens mágicos": "M16 3l3 10 10 3-10 3-3 10-3-10-10-3 10-3z",
  Materiais: "M16 3l12 9-5 16H9L4 12zM4 12h24M9 28l7-16 7 16M16 3v9",
};
const tones: Record<string, string> = {
  Armas: "weapons",
  Armaduras: "armor",
  Consumíveis: "consumables",
  Equipamentos: "gear",
  "Itens mágicos": "magic",
  Materiais: "materials",
};
function ItemMark({ item }: { item: Item }) {
  return (
    <div
      className={
        "ln-r3-item-mark ln-r3-tone-" + (tones[item.category] || "gear")
      }
      aria-hidden="true"
    >
      <svg
        viewBox="0 0 32 32"
        width="42"
        height="42"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d={glyphs[item.category] || glyphs.Materiais} />
      </svg>
    </div>
  );
}
export function MarketScreen({
  uid,
  profile,
}: {
  uid: string;
  profile: Profile;
}) {
  const scope = { uid, role: profile.role },
    navigate = useNavigate(),
    desktop = useDesktop();
  const cq = useCharacters(scope),
    iq = useItems(scope),
    vq = useInventory(scope);
  const chars = ((cq.data || []) as Char[]).filter((c) => c.owner_id === uid);
  const { char, select } = useActiveCharacter(uid, chars);
  const canRefund = useFeature(scope, "purchase_refund"),
    // Ciclo 20: raridade e efeito só com as regras de uso ligadas.
    gear = useFeature(scope, "gear"),
    // Ciclo 21: a raridade sai das marcas e vira um rótulo colorido.
    tagsOf = (i: Item) =>
      gear
        ? itemTags(i).filter(
            // O rótulo colorido já diz a raridade e que o item é mágico.
            (t) =>
              !(isMagic(i) && (t === rarityLabel(i.rarity) || t === "mágico")),
          )
        : [],
    sellOn = useFeature(scope, "sell"),
    prices = useMarketPrices(scope);
  const [tab, setTab] = useState<MarketTab>("Equipamento"),
    [kind, setKind] = useState("Todos"),
    [rarity, setRarity] = useState("Todas"),
    [attuneOnly, setAttuneOnly] = useState(false);
  const tabs: MarketTab[] = [
      "Equipamento",
      "Itens mágicos",
      ...(sellOn ? (["Vender"] as const) : []),
    ],
    shown = tabs.includes(tab) ? tab : "Equipamento",
    magicTab = shown === "Itens mágicos";
  const [category, setCategory] = useState("Todos"),
    [search, setSearch] = useState(""),
    [affordable, setAffordable] = useState(false),
    [selected, setSelected] = useState(""),
    [onSale, setOnSale] = useState(false),
    // O preço que a pessoa viu ao abrir a confirmação; nulo com ela fechada.
    [seen, setSeen] = useState<number | null>(null),
    // O preço novo que ela aceitou, se ele mudou com a confirmação aberta.
    [accepted, setAccepted] = useState<number | null>(null);
  // A chave da compra em curso: repetir depois de uma resposta perdida não compra de novo.
  const intent = useRef<Draft>({ values: {} });
  useEffect(() => {
    intent.current = { values: {} };
  }, [selected, char?.id]);
  const confirm = seen !== null,
    saleOnly = onSale && prices.on;
  const { busy, run } = useLanternaAction(uid, profile.role);
  const buyButton = useRef<HTMLButtonElement>(null);
  const returnPurchaseFocus = useRef<string | null>(null);
  const all = (iq.data || []) as Item[];
  const matching = all.filter(
    (i) =>
      isMagic(i) === magicTab &&
      (!magicTab || rarity === "Todas" || (i.rarity ?? "comum") === rarity) &&
      (!magicTab || !attuneOnly || !!i.attunement) &&
      matchesText(i.name + " " + i.description, search) &&
      (!affordable || !char || prices.offer(i).price <= char.gold_cp) &&
      (!saleOnly || !!prices.offer(i).until),
  );
  // Equipamento: por categoria. Itens mágicos: pelo que o item faz.
  const groupOf = (i: Item) => (magicTab ? magicType(i) : i.category),
    group = magicTab ? kind : category,
    setGroup = magicTab ? setKind : setCategory;
  const options = [
    "Todos",
    ...(magicTab ? magicTypes : equipmentCategories),
  ].map((id) => ({
    id,
    label: id,
    count: matching.filter((i) => id === "Todos" || groupOf(i) === id).length,
  }));
  const list = matching.filter(
    (i) => group === "Todos" || groupOf(i) === group,
  );
  // Raridades à venda nesta aba, com a busca e as marcas aplicadas (menos a própria raridade).
  const rarityOptions = [
    "Todas",
    ...rarities.filter(
      (r) =>
        r === rarity ||
        all.some(
          (i) =>
            isMagic(i) &&
            (i.rarity ?? "comum") === r &&
            (!attuneOnly || i.attunement),
        ),
    ),
  ].map((id) => ({
    id,
    label: id === "Todas" ? "Todas" : rarityLabel(id),
    count: all.filter(
      (i) =>
        isMagic(i) &&
        (!attuneOnly || !!i.attunement) &&
        (id === "Todas" || (i.rarity ?? "comum") === id),
    ).length,
  }));
  const item = all.find((i) => i.id === selected),
    offer = item && prices.offer(item);
  const quantity = (i: Item) =>
    ((vq.data || []) as Inventory[])
      .filter((x) => x.character_id === char?.id && x.item_id === i.id)
      .reduce((sum, x) => sum + x.quantity, 0);
  const error = [cq, iq, vq].find((q) => q.error)?.error?.message;
  const loading =
    [cq, iq, vq].some((q) => q.isPending) || (!prices.known && !prices.failed);
  const reason = offer
    ? !char
      ? cq.data
        ? "Crie um personagem para comprar"
        : "Não foi possível consultar seus personagens."
      : item.stock < 1
        ? "Mercadoria esgotada."
        : !prices.confirmed
          ? prices.failed
            ? "Não foi possível conferir as promoções, e o preço pode ter mudado."
            : "Conferindo as promoções…"
          : char.gold_cp < offer.price
            ? "Faltam " + money(offer.price - char.gold_cp) + "."
            : busy
              ? "Aguarde a confirmação da compra."
              : undefined
    : undefined;
  // Wait for the confirmation dialog to close and for the purchase/refetch
  // to finish, so the final button state (including stock) determines focus.
  useEffect(() => {
    if (confirm || !returnPurchaseFocus.current) return;
    if (returnPurchaseFocus.current !== selected) {
      returnPurchaseFocus.current = null;
      return;
    }
    const button = buyButton.current;
    if (!button) return;
    const title = button
      .closest(".ln-finish-sheet")
      ?.querySelector<HTMLElement>("h2");
    if (busy) {
      title?.focus();
      return;
    }
    returnPurchaseFocus.current = null;
    if (button.disabled) title?.focus();
    else button.focus();
  }, [confirm, busy, selected]);
  const priceChanged = confirm && !!offer && offer.price !== seen,
    blocked =
      reason ??
      (priceChanged && accepted !== offer.price
        ? "Aceite o preço novo para comprar."
        : undefined);
  // O botão focado foi desativado: o foco vai para o que a pessoa pode fazer agora.
  useEffect(() => {
    const dialog = document.querySelector(".ln-market .ln-ui-dialog[open]");
    if (
      confirm &&
      blocked &&
      dialog &&
      !dialog.querySelector(":is(button, input):enabled:focus")
    )
      dialog
        .querySelector<HTMLElement>(":is(button, input):enabled")
        ?.focus({ preventScroll: true });
  }, [confirm, blocked]);
  const closePurchase = () => {
    returnPurchaseFocus.current = selected;
    setSeen(null);
    setAccepted(null);
  };
  const retryPrices = async (button: HTMLElement) => {
    const title = button
      .closest(".ln-finish-sheet")
      ?.querySelector<HTMLElement>("h2");
    // O botão some quando a leitura dá certo; o foco fica no detalhe.
    if (!(await prices.retry()).isError) title?.focus();
  };
  return (
    <section className="ln-r2 ln-finish ln-r3 ln-market">
      <PageHeader
        title="Mercado"
        description="Equipamentos e mercadorias para a próxima expedição."
        action={
          <ActiveCharacter
            mode="gold"
            char={char}
            chars={chars}
            select={select}
            unknown={cq.data ? undefined : cq.isError ? "failed" : "loading"}
          />
        }
      />
      <Tabs
        items={tabs}
        value={shown}
        onChange={(t) => {
          setTab(t as MarketTab);
          setSelected("");
        }}
        label="Seções do mercado"
        panel="ln-market-tabpanel"
      />
      <div
        className={
          "ln-r3-market-grid" + (shown === "Vender" ? " ln-market-selling" : "")
        }
        id="ln-market-tabpanel"
        role="tabpanel"
        aria-label={shown}
      >
        <aside className="ln-r3-market-nav">
          <input
            aria-label={
              shown === "Vender" ? "Buscar na mochila" : "Buscar no mercado"
            }
            placeholder={
              shown === "Vender"
                ? "Buscar na mochila…"
                : magicTab
                  ? "Buscar item mágico…"
                  : "Buscar equipamento…"
            }
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {shown !== "Vender" &&
            (desktop ? (
              <SideNav
                items={options}
                label={
                  magicTab ? "Tipos de item mágico" : "Categorias do mercado"
                }
                value={group}
                onChange={setGroup}
              />
            ) : (
              <FilterChips
                items={options}
                label={
                  magicTab ? "Tipos de item mágico" : "Categorias do mercado"
                }
                value={group}
                onChange={setGroup}
              />
            ))}
          {magicTab && (
            <div className="ln-market-rarity">
              <span className="ln-market-filter-label" aria-hidden="true">
                Raridade
              </span>
              <FilterChips
                items={rarityOptions}
                label="Raridade"
                value={rarity}
                onChange={setRarity}
              />
              <label className="ln-r3-check">
                <input
                  type="checkbox"
                  checked={attuneOnly}
                  onChange={(e) => setAttuneOnly(e.target.checked)}
                />
                Só o que pede sintonia
              </label>
            </div>
          )}
          {shown !== "Vender" && (
            <label className="ln-r3-check">
              <input
                type="checkbox"
                checked={affordable}
                onChange={(e) => setAffordable(e.target.checked)}
                disabled={!char}
              />
              Só o que cabe na bolsa
            </label>
          )}
          {prices.on && shown !== "Vender" && (
            <label className="ln-r3-check">
              <input
                type="checkbox"
                checked={onSale}
                onChange={(e) => setOnSale(e.target.checked)}
              />
              Em promoção
            </label>
          )}
        </aside>
        <div className="ln-r3-market-main">
          {shown === "Vender" ? (
            vq.isError ? (
              <RecordError
                error={
                  vq.error?.message ?? "Não foi possível consultar a mochila."
                }
                retry={() => void vq.refetch()}
              />
            ) : !char || vq.isPending ? (
              cq.isPending || vq.isPending ? (
                <RecordLoading />
              ) : (
                <RecordEmpty
                  title="Nenhum personagem para vender."
                  description="Crie um personagem: o que ele comprar ou ganhar pode voltar ao balcão."
                />
              )
            ) : (
              <SellCounter
                key={char.id}
                uid={uid}
                role={profile.role}
                char={char}
                items={all}
                inventory={(vq.data || []) as Inventory[]}
                search={search}
                refundOn={canRefund}
              />
            )
          ) : (
            <>
              <div className="ln-r3-section-label">
                <h2>
                  {group !== "Todos"
                    ? group
                    : magicTab
                      ? "Itens mágicos"
                      : "Mercadorias"}
                </h2>
                {!error && !loading && prices.known && (
                  <small>
                    {list.length} {list.length === 1 ? "item" : "itens"}
                  </small>
                )}
              </div>
              {!error && !loading && prices.failed && (
                <RecordError
                  error={
                    prices.known
                      ? "Não foi possível conferir as promoções agora. Os preços podem ter mudado, e as compras esperam a próxima leitura."
                      : "Não foi possível consultar as promoções. Sem elas o preço poderia sair errado, então as compras esperam."
                  }
                  retry={() => void prices.retry()}
                />
              )}
              {error ? (
                <RecordError
                  error={error}
                  retry={() => {
                    void cq.refetch();
                    void iq.refetch();
                    void vq.refetch();
                  }}
                />
              ) : loading ? (
                <RecordLoading />
              ) : !prices.known ? null : saleOnly && !list.length ? (
                <RecordEmpty
                  title="Nenhuma promoção por aqui."
                  description="Desmarque “Em promoção” para ver as outras mercadorias."
                />
              ) : !list.length ? (
                <RecordEmpty {...guildEmptyStates.market} />
              ) : (
                <div className="ln-r3-item-grid">
                  {list.map((i) => {
                    const deal = prices.offer(i),
                      state = marketState(i, char?.gold_cp, deal.price);
                    return (
                      <button
                        type="button"
                        key={i.id}
                        className={"ln-r3-item ln-r3-item-" + state.kind}
                        aria-pressed={selected === i.id}
                        onClick={() => setSelected(i.id)}
                      >
                        <ItemMark item={i} />
                        <div className="ln-r3-item-content">
                          <h3>{i.name}</h3>
                          {gear && isMagic(i) && (
                            <RarityLabel rarity={i.rarity} />
                          )}
                          <p>
                            {gear && i.magic && (
                              <span aria-hidden="true">✦ </span>
                            )}
                            {[i.category, ...tagsOf(i)].join(" · ")}
                            {i.description
                              ? " · " + shortDescription(i.description)
                              : ""}
                          </p>
                          <div className="ln-r3-item-price">
                            {deal.discount > 0 && (
                              <>
                                <del>{money(deal.full)}</del>
                                <span className="ln-r3-discount">
                                  −{deal.discount}%
                                </span>
                              </>
                            )}
                            <strong>{money(deal.price)}</strong>
                            {deal.until && (
                              <small className="ln-promo-until">
                                até {formatContractDate(deal.until)}
                              </small>
                            )}
                          </div>
                          <div
                            className={
                              "ln-r3-item-state ln-r3-state-" + state.kind
                            }
                          >
                            {state.label}
                          </div>
                          {quantity(i) > 0 && (
                            <span className="ln-r3-owned">
                              Você tem {quantity(i)}
                            </span>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
              {char && (
                <RecentPurchases
                  key={char.id}
                  uid={uid}
                  role={profile.role}
                  char={char}
                  items={all}
                  heading="h2"
                />
              )}
            </>
          )}
        </div>
        {item && offer ? (
          <Sheet
            title={item.name}
            onClose={() => setSelected("")}
            returnFocusTo=".ln-market input"
          >
            <ItemMark item={item} />
            {gear && isMagic(item) && <RarityLabel rarity={item.rarity} />}
            <p>
              {[item.category, ...tagsOf(item)].join(" · ")} ·{" "}
              {item.stock < 1 ? "Esgotado" : item.stock + " em estoque"}
            </p>
            {(gear ? effectText(item.effects) : []).map((line) => (
              <p key={line} className="ln-r3-item-effect">
                {line}
              </p>
            ))}
            <p className="ln-r3-preserve">
              {item.description || "Sem descrição registrada."}
            </p>
            <dl className="ln-r3-detail-lines">
              <div>
                <dt>Preço</dt>
                <dd>
                  {prices.known ? (
                    <>
                      {offer.until ? (
                        <>
                          <del>{money(offer.full)}</del>{" "}
                          <span className="ln-r3-discount">
                            −{offer.discount}%
                          </span>{" "}
                        </>
                      ) : (
                        offer.discount > 0 && <del>{money(offer.full)} </del>
                      )}
                      <strong>{money(offer.price)}</strong>
                    </>
                  ) : (
                    "—"
                  )}
                </dd>
              </div>
              {offer.until && (
                <div>
                  <dt>Promoção</dt>
                  <dd>
                    até {formatContractDate(offer.until)}
                    <small className="ln-promo-zone">horário de Brasília</small>
                  </dd>
                </div>
              )}
              {char && (
                <div>
                  <dt>Bolsa de {char.name}</dt>
                  <dd>
                    {money(char.gold_cp)} →{" "}
                    <strong>
                      {prices.known && char.gold_cp >= offer.price
                        ? money(char.gold_cp - offer.price)
                        : "—"}
                    </strong>
                  </dd>
                </div>
              )}
              <div>
                <dt>Na mochila</dt>
                <dd>{quantity(item) || "Nenhum"}</dd>
              </div>
            </dl>
            <Button
              ref={buyButton}
              variant="primary"
              disabled={!!reason}
              reason={reason}
              onClick={() => setSeen(offer.price)}
            >
              {busy
                ? "Comprando…"
                : !char
                  ? "Crie um personagem para comprar"
                  : prices.known
                    ? "Comprar por " + money(offer.price)
                    : "Comprar"}
            </Button>
            {prices.failed && (
              <Button onClick={(e) => void retryPrices(e.currentTarget)}>
                Conferir o preço de novo
              </Button>
            )}
            {!char && (
              <Link className="ln-r3-link" to="/personagens">
                Criar personagem
              </Link>
            )}
          </Sheet>
        ) : (
          desktop &&
          shown !== "Vender" && (
            <div className="ln-r3-detail-placeholder">
              <h3>Detalhes da mercadoria</h3>
              <p>
                Selecione uma mercadoria para consultar preço, estoque e sua
                bolsa.
              </p>
            </div>
          )
        )}
      </div>
      {confirm && item && offer && char && (
        <ConfirmDialog
          title="Confirmar aquisição"
          confirm="Comprar"
          blocked={blocked}
          onClose={closePurchase}
          onConfirm={() => {
            // O prazo pode ter virado entre o último desenho e o clique.
            if (blocked || prices.offer(item).price !== offer.price)
              return prices.redraw();
            closePurchase();
            const attempt = withKey(intent.current, item.id + ":" + char.id);
            intent.current = attempt;
            void run(
              "buy",
              {
                item_id: item.id,
                character_id: char.id,
                expected_price_cp: offer.price,
                key: attempt.sent.key,
              },
              {
                message: item.name + " foi para a mochila de " + char.name,
                action: {
                  label: "Ver ficha",
                  onClick: () =>
                    navigate("/personagens/" + encodeURIComponent(char.id)),
                },
              },
              true,
            ).then((done) => {
              // Concluída: comprar outro igual é outra compra.
              if (done && intent.current === attempt)
                intent.current = { values: {} };
            });
          }}
        >
          {priceChanged && (
            <p role="alert" className="ln-promo-changed">
              O preço mudou de {money(seen)} para {money(offer.price)}.
            </p>
          )}
          <p>
            Adquirir {item.name} para {char.name} por {money(offer.price)}? O
            ouro será descontado e o item entregue ao inventário.
          </p>
          {offer.until && (
            <p>
              Preço de promoção: <del>{money(offer.full)}</del> −
              {offer.discount}%, até {formatContractDate(offer.until)} (horário
              de Brasília).
            </p>
          )}
          {canRefund && (
            <p>
              Dá para devolver em até 24 horas, se o personagem não jogar antes.
            </p>
          )}
          {/* Aceitar e comprar são controles diferentes, em lugares diferentes: repetir
              o clique ou a tecla num deles nunca aciona o outro. */}
          {priceChanged && !reason && (
            <label className="ln-r3-check">
              <input
                type="checkbox"
                checked={accepted === offer.price}
                onChange={(e) =>
                  setAccepted(e.target.checked ? offer.price : null)
                }
              />
              Aceito o preço novo, {money(offer.price)}
            </label>
          )}
        </ConfirmDialog>
      )}
    </section>
  );
}
