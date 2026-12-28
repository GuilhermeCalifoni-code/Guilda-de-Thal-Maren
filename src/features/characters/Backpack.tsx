import { useRef, useState } from "react";
import { Button, ConfirmDialog } from "../../components/ui";
import { formatPastDate } from "../../lib/format";
import { useLanternaAction } from "../../lib/lanternaActions";
import { useItemUses } from "../../lib/queries";
import type { Stats } from "../../lib/stats";
import type { Char, Inventory, Item } from "../../lib/types";
import { GearBackpack } from "./GearBackpack";
/**
 * Mochila. Com "gear" ligado (ciclo 20): Equipado, Na mochila e Usados. Sem ele, a do
 * ciclo 8, em que tudo se usa.
 */
export function Backpack(props: {
  uid: string;
  role: string;
  char: Char;
  inventory: Inventory[];
  items: Item[];
  gear: boolean;
  canUse: boolean;
  stats: Stats | null;
}) {
  return props.gear ? (
    <GearBackpack {...props} />
  ) : (
    <UseOnlyBackpack {...props} />
  );
}
function UseOnlyBackpack({
  uid,
  role,
  char,
  inventory,
  items,
}: {
  uid: string;
  role: string;
  char: Char;
  inventory: Inventory[];
  items: Item[];
}) {
  const uses = useItemUses({ uid, role }, char.id, true),
    { busy, run } = useLanternaAction(uid, role);
  const [asked, setAsked] = useState<Inventory | null>(null),
    [amount, setAmount] = useState("1"),
    region = useRef<HTMLDivElement>(null);
  const nameOf = (id: string) =>
    items.find((item) => item.id === id)?.name || "Item";
  const quantity = Number(amount),
    valid =
      !!asked &&
      Number.isInteger(quantity) &&
      quantity >= 1 &&
      quantity <= asked.quantity;
  return (
    <div ref={region} tabIndex={-1} aria-label="Mochila" role="group">
      {inventory.length ? (
        <ul className="ln-sheet-inventory ln-backpack">
          {inventory.map((entry) => (
            <li key={entry.item_id}>
              <span>
                {nameOf(entry.item_id)} <small>×{entry.quantity}</small>
              </span>
              <Button
                aria-label={"Usar " + nameOf(entry.item_id)}
                disabled={busy}
                reason="Registrando o uso…"
                onClick={() => {
                  setAmount("1");
                  setAsked(entry);
                }}
              >
                Usar
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p>Nenhum item na mochila.</p>
      )}
      {uses.isError ? (
        <p role="alert">
          Não foi possível consultar os itens usados.{" "}
          <button
            type="button"
            className="ln-text-button"
            onClick={() => void uses.refetch()}
          >
            Tentar novamente
          </button>
        </p>
      ) : (
        !!uses.data?.length && (
          <>
            <h4>Itens usados</h4>
            <ul className="ln-item-uses">
              {uses.data.map((use) => (
                <li key={use.id}>
                  <span>
                    {nameOf(use.item_id)} ×{use.quantity}
                  </span>
                  <small>{formatPastDate(use.created_at)}</small>
                </li>
              ))}
            </ul>
          </>
        )
      )}
      {asked && (
        <ConfirmDialog
          title={"Usar " + nameOf(asked.item_id)}
          confirm="Usar"
          onClose={() => setAsked(null)}
          onConfirm={() => {
            if (!valid) return;
            setAsked(null);
            void run(
              "item_use",
              {
                character_id: char.id,
                item_id: asked.item_id,
                quantity,
              },
              {
                message: `${char.name} usou ${nameOf(asked.item_id)} ×${quantity}.`,
              },
              true,
            ).then(() =>
              // O último saiu com o botão que tinha o foco: a mochila o recebe.
              window.setTimeout(() => {
                if (document.activeElement === document.body)
                  region.current?.focus();
              }, 50),
            );
          }}
        >
          <p>
            O item sai da mochila de {char.name} e não volta. O efeito é
            resolvido na mesa, com o mestre.
          </p>
          {asked.quantity > 1 && (
            <label className="ln-use-amount">
              Quantidade
              <input
                type="number"
                inputMode="numeric"
                min={1}
                max={asked.quantity}
                step={1}
                value={amount}
                aria-invalid={!valid || undefined}
                aria-describedby="use-amount-help"
                onChange={(e) => setAmount(e.target.value)}
              />
              <small id="use-amount-help">
                De 1 a {asked.quantity}, o que há na mochila.
              </small>
            </label>
          )}
        </ConfirmDialog>
      )}
    </div>
  );
}
