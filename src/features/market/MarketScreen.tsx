import { useEffect, useRef, useState } from "react";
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
import { categories, price } from "../../lib/rules";
import { money } from "../../lib/format";
import {
  marketState,
  matchesText,
  shortDescription,
} from "../../lib/lanternaRecords";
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
  const canRefund = useFeature(scope, "purchase_refund");
  const [category, setCategory] = useState("Todos"),
    [search, setSearch] = useState(""),
    [affordable, setAffordable] = useState(false),
    [selected, setSelected] = useState(""),
    [confirm, setConfirm] = useState(false);
  const { busy, run } = useLanternaAction(uid, profile.role);
  const buyButton = useRef<HTMLButtonElement>(null);
  const returnPurchaseFocus = useRef<string | null>(null);
  const all = (iq.data || []) as Item[];
  const matching = all.filter(
    (i) =>
      matchesText(i.name + " " + i.description, search) &&
      (!affordable || !char || price(i) <= char.gold_cp),
  );
  const options = ["Todos", ...categories].map((id) => ({
    id,
    label: id,
    count: matching.filter((i) => id === "Todos" || i.category === id).length,
  }));
  const list = matching.filter(
    (i) => category === "Todos" || i.category === category,
  );
  const item = all.find((i) => i.id === selected);
  const quantity = (i: Item) =>
    ((vq.data || []) as Inventory[])
      .filter((x) => x.character_id === char?.id && x.item_id === i.id)
      .reduce((sum, x) => sum + x.quantity, 0);
  const error = [cq, iq, vq].find((q) => q.error)?.error?.message;
  const loading = [cq, iq, vq].some((q) => q.isPending);
  const reason = item
    ? !char
      ? "Crie um personagem para comprar"
      : item.stock < 1
        ? "Mercadoria esgotada."
        : char.gold_cp < price(item)
          ? "Faltam " + money(price(item) - char.gold_cp) + "."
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
  const closePurchase = () => {
    returnPurchaseFocus.current = selected;
    setConfirm(false);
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
          />
        }
      />
      <div className="ln-r3-market-grid">
        <aside className="ln-r3-market-nav">
          <input
            aria-label="Buscar equipamento"
            placeholder="Buscar equipamento…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
          {desktop ? (
            <SideNav
              items={options}
              label="Categorias do mercado"
              value={category}
              onChange={setCategory}
            />
          ) : (
            <FilterChips
              items={options}
              label="Categorias do mercado"
              value={category}
              onChange={setCategory}
            />
          )}
          <label className="ln-r3-check">
            <input
              type="checkbox"
              checked={affordable}
              onChange={(e) => setAffordable(e.target.checked)}
              disabled={!char}
            />
            Só o que cabe na bolsa
          </label>
        </aside>
        <div className="ln-r3-market-main">
          <div className="ln-r3-section-label">
            <h2>{category === "Todos" ? "Mercadorias" : category}</h2>
            <small>
              {list.length} {list.length === 1 ? "item" : "itens"}
            </small>
          </div>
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
          ) : !list.length ? (
            <RecordEmpty {...guildEmptyStates.market} />
          ) : (
            <div className="ln-r3-item-grid">
              {list.map((i) => {
                const state = marketState(i, char?.gold_cp);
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
                      <p>
                        {i.category}
                        {i.description
                          ? " · " + shortDescription(i.description)
                          : ""}
                      </p>
                      <div className="ln-r3-item-price">
                        {i.discount > 0 && (
                          <>
                            <del>{money(i.price_cp)}</del>
                            <span className="ln-r3-discount">
                              −{i.discount}%
                            </span>
                          </>
                        )}
                        <strong>{money(price(i))}</strong>
                      </div>
                      <div
                        className={"ln-r3-item-state ln-r3-state-" + state.kind}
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
        </div>
        {item ? (
          <Sheet
            title={item.name}
            onClose={() => setSelected("")}
            returnFocusTo=".ln-market input"
          >
            <ItemMark item={item} />
            <p>
              {item.category} ·{" "}
              {item.stock < 1 ? "Esgotado" : item.stock + " em estoque"}
            </p>
            <p className="ln-r3-preserve">
              {item.description || "Sem descrição registrada."}
            </p>
            <dl className="ln-r3-detail-lines">
              <div>
                <dt>Preço</dt>
                <dd>
                  {item.discount > 0 && <del>{money(item.price_cp)} </del>}
                  <strong>{money(price(item))}</strong>
                </dd>
              </div>
              {char && (
                <div>
                  <dt>Bolsa de {char.name}</dt>
                  <dd>
                    {money(char.gold_cp)} →{" "}
                    <strong>
                      {char.gold_cp >= price(item)
                        ? money(char.gold_cp - price(item))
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
              onClick={() => setConfirm(true)}
            >
              {busy
                ? "Comprando…"
                : !char
                  ? "Crie um personagem para comprar"
                  : "Comprar por " + money(price(item))}
            </Button>
            {!char && (
              <Link className="ln-r3-link" to="/personagens">
                Criar personagem
              </Link>
            )}
          </Sheet>
        ) : (
          desktop && (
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
      {confirm && item && char && (
        <ConfirmDialog
          title="Confirmar aquisição"
          confirm="Comprar"
          onClose={closePurchase}
          onConfirm={() => {
            closePurchase();
            if (reason) return;
            void run(
              "buy",
              {
                item_id: item.id,
                character_id: char.id,
                expected_price_cp: price(item),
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
            );
          }}
        >
          <p>
            Adquirir {item.name} para {char.name} por {money(price(item))}? O
            ouro será descontado e o item entregue ao inventário.
          </p>
          {canRefund && (
            <p>
              Dá para devolver em até 24 horas, se o personagem não jogar antes.
            </p>
          )}
        </ConfirmDialog>
      )}
    </section>
  );
}
