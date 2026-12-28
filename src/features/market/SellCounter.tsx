import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router";
import { Button, ConfirmDialog } from "../../components/ui";
import {
  RecordEmpty,
  RecordError,
  RecordLoading,
} from "../../components/ui/LanternaRecords";
import { gearEntries, type GearEntry } from "../../lib/gear";
import { formatContractDate, money, plural } from "../../lib/format";
import { useLanternaAction } from "../../lib/lanternaActions";
import { matchesText } from "../../lib/lanternaRecords";
import {
  SELL_PERCENT,
  isMagic,
  sellQuote,
  type SellQuote,
} from "../../lib/market";
import { usePurchases } from "../../lib/queries";
import type { Char, Inventory, Item, Purchase } from "../../lib/types";
import { RarityLabel } from "./RarityLabel";

type Asked = { entry: GearEntry; quote: SellQuote };

/**
 * O balcão (ciclo 21): o que está guardado na mochila do personagem, com a oferta do
 * comerciante. Compra ainda no prazo de devolução mostra "Devolver", que paga o valor cheio.
 */
export function SellCounter({
  uid,
  role,
  char,
  items,
  inventory,
  search,
  refundOn,
}: {
  uid: string;
  role: string;
  char: Char;
  items: Item[];
  inventory: Inventory[];
  search: string;
  refundOn: boolean;
}) {
  const purchases = usePurchases({ uid, role }, true, char.id);
  const { busy, run } = useLanternaAction(uid, role),
    navigate = useNavigate();
  const [now, setNow] = useState(Date.now),
    [asked, setAsked] = useState<Asked | null>(null),
    [sending, setSending] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  // O prazo de devolução corre com a tela aberta: "Devolver" vira "Vender" quando ele termina.
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const bought = (purchases.data ?? []) as Purchase[];
  const entries = gearEntries(
    inventory.filter((x) => x.character_id === char.id),
    items,
  )
    .filter((e) => e.item && matchesText(e.name, search))
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  const quoteOf = (e: GearEntry) =>
    sellQuote(e.item!, e, bought, refundOn, now);
  // A oferta pode mudar com a confirmação aberta (o prazo terminou, outra aba vendeu).
  const current =
    asked && entries.find((e) => e.item_id === asked.entry.item_id);
  const live = current ? quoteOf(current) : null;
  const changed =
    !!asked &&
    (!live ||
      live.kind !== asked.quote.kind ||
      (live.kind === "sell" &&
        asked.quote.kind === "sell" &&
        live.price !== asked.quote.price));

  async function act(e: GearEntry, quote: SellQuote) {
    setSending(e.item_id);
    const done =
      quote.kind === "sell"
        ? await run(
            "sell",
            {
              character_id: char.id,
              item_id: e.item_id,
              expected_gold_cp: quote.price,
            },
            {
              message: `${char.name} vendeu ${e.name} por ${money(quote.price)}.`,
              action: {
                label: "Ver extrato",
                onClick: () =>
                  navigate(
                    "/personagens/" + encodeURIComponent(char.id) + "#extrato",
                  ),
              },
            },
            true,
          )
        : quote.kind === "refund"
          ? await run(
              "purchase_refund",
              { purchase_id: quote.purchase.id },
              {
                message: `Devolução feita: ${char.name} recebeu ${money(quote.purchase.price_cp)} de volta.`,
              },
              true,
            )
          : false;
    setSending("");
    // A linha pode sumir com a venda: o foco fica no título da lista.
    if (done) heading.current?.focus({ preventScroll: true });
  }

  return (
    <div className="ln-sell">
      <div className="ln-r3-section-label">
        <h2 ref={heading} tabIndex={-1}>
          Balcão do comerciante
        </h2>
        {!purchases.isPending && !purchases.isError && (
          <small>
            {entries.length} {plural(entries.length, "item", "itens")}
          </small>
        )}
      </div>
      <p className="ln-sell-note">
        O comerciante paga {SELL_PERCENT}% do que {char.name} pagou na compra
        mais antiga do item, ou do preço de catálogo se ele veio de presente. O
        que está no corpo não vai ao balcão, e compra ainda no prazo volta pelo
        valor cheio em “Devolver”.
      </p>
      {purchases.isPending ? (
        <RecordLoading />
      ) : purchases.isError ? (
        <RecordError
          error="Não foi possível consultar as compras, e sem elas a oferta poderia sair errada."
          retry={() => void purchases.refetch()}
        />
      ) : !entries.length ? (
        <RecordEmpty
          title={
            search ? "Nada na mochila com esse nome." : "A mochila está vazia."
          }
          description={
            search
              ? "Limpe a busca para ver tudo o que dá para vender."
              : "O que " + char.name + " comprar ou ganhar aparece aqui."
          }
        />
      ) : (
        <ul className="ln-sell-list">
          {entries.map((e) => {
            const quote = quoteOf(e),
              item = e.item!,
              id = "sell-" + e.item_id;
            return (
              <li key={e.item_id}>
                <span className="ln-sell-name">
                  <strong>{e.name}</strong>
                  <small id={id}>
                    {isMagic(item) && (
                      <>
                        <RarityLabel rarity={item.rarity} />
                        {" · "}
                      </>
                    )}
                    {e.quantity} na mochila
                    {e.equipped > 0 && ` · ${e.equipped} no corpo`}
                  </small>
                </span>
                <span className="ln-sell-side">
                  {quote.kind === "equipped" ? (
                    <small className="ln-sell-blocked">
                      Desequipe antes de vender.{" "}
                      <Link
                        className="ln-r3-link"
                        to={"/personagens/" + encodeURIComponent(char.id)}
                      >
                        Abrir a ficha
                      </Link>
                    </small>
                  ) : (
                    <Button
                      variant={quote.kind === "refund" ? "primary" : undefined}
                      aria-describedby={id}
                      aria-disabled={busy || undefined}
                      onClick={() => {
                        if (!busy) setAsked({ entry: e, quote });
                      }}
                    >
                      {sending === e.item_id
                        ? quote.kind === "refund"
                          ? "Devolvendo…"
                          : "Vendendo…"
                        : quote.kind === "refund"
                          ? "Devolver por " + money(quote.purchase.price_cp)
                          : "Vender por " + money(quote.price)}
                    </Button>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}
      {asked && (
        <ConfirmDialog
          title={
            asked.quote.kind === "refund"
              ? "Devolver a compra"
              : "Vender ao balcão"
          }
          confirm={asked.quote.kind === "refund" ? "Devolver" : "Vender"}
          blocked={
            changed
              ? "A oferta mudou. Volte e confira o valor novo."
              : undefined
          }
          onClose={() => setAsked(null)}
          onConfirm={() => {
            if (changed) return;
            const { entry, quote } = asked;
            setAsked(null);
            void act(entry, quote);
          }}
        >
          {asked.quote.kind === "refund" ? (
            <>
              <p>
                A bolsa de {char.name} recebe{" "}
                <strong>{money(asked.quote.purchase.price_cp)}</strong> de
                volta, o valor cheio, e o item sai da mochila:{" "}
                {asked.entry.name}.
              </p>
              <p>
                Comprado em{" "}
                {formatContractDate(asked.quote.purchase.created_at)}. A
                devolução só vale se {char.name} não teve sessão durante ou
                depois da compra; vendido ao balcão, valeria {SELL_PERCENT}%.
              </p>
            </>
          ) : asked.quote.kind === "sell" ? (
            <>
              <p>
                O comerciante paga <strong>{money(asked.quote.price)}</strong>{" "}
                por uma unidade de {asked.entry.name}: {SELL_PERCENT}% de{" "}
                {money(asked.quote.base)}
                {asked.quote.purchase
                  ? ", o que " +
                    char.name +
                    " pagou em " +
                    formatContractDate(asked.quote.purchase.created_at)
                  : ", o preço de catálogo"}
                .
              </p>
              <p>
                Bolsa de {char.name}: {money(char.gold_cp)} →{" "}
                <strong>{money(char.gold_cp + asked.quote.price)}</strong>. A
                unidade sai da mochila e a venda não se desfaz.
              </p>
              {asked.entry.item &&
                asked.entry.attuned > 0 &&
                asked.entry.quantity === 1 && (
                  <p>A sintonia com {asked.entry.name} se desfaz.</p>
                )}
            </>
          ) : null}
          {changed && (
            <p role="alert" className="ln-promo-changed">
              {live?.kind === "sell"
                ? "O comerciante agora paga " + money(live.price) + "."
                : live?.kind === "refund"
                  ? "Esta compra agora volta pelo valor cheio em “Devolver”."
                  : "O item não está mais disponível para venda."}
            </p>
          )}
        </ConfirmDialog>
      )}
    </div>
  );
}
