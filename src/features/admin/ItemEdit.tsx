import { useState } from "react";
import { ConfirmDialog } from "../../components/ui";
import { Select } from "../../components/portal";
import { money } from "../../lib/format";
import { coins, itemProblem } from "../../lib/manage";
import type { Item } from "../../lib/types";
import { useManageAction } from "../../lib/useManageAction";
import { ManageForm } from "../master/ManageForm";

/** Nome e preço de um item do mercado, com os valores atuais à vista. */
export function ItemEdit({
  uid,
  role,
  items,
}: {
  uid: string;
  role: string;
  items: Item[];
}) {
  const { busy, error, setError, run } = useManageAction(uid, role);
  const [chosen, setChosen] = useState(""),
    // Nulo: os campos mostram o valor atual.
    [typed, setTyped] = useState<{ name: string; price: string } | null>(null),
    // O item guardado é o que a tela mostrava ao abrir o resumo.
    [asking, setAsking] = useState<{
      from: Item;
      name: string;
      price: number;
    } | null>(null);
  const item = items.find((i) => i.id === chosen) ?? items[0];
  if (!item) return null;
  const values = typed ?? {
    name: item.name,
    price: String(item.price_cp / 100),
  };
  const type = (change: Partial<typeof values>) => {
    setChosen(item.id);
    setTyped({ ...values, ...change });
  };
  return (
    <>
      <ManageForm
        title="Nome e preço de um item"
        note="Vale para as próximas compras. Estoque e desconto ficam em “Atualizar oferta e estoque”."
        submit="Conferir mudança"
        busy={busy}
        error={error}
        onEdit={() => setError("")}
        onSubmit={() => {
          const problem = itemProblem(item, values.name, values.price);
          setError(problem);
          if (!problem)
            setAsking({
              from: item,
              name: values.name.trim(),
              price: coins(values.price)!,
            });
        }}
      >
        <label>
          Item
          <Select
            name="edit_item_id"
            value={item.id}
            onChange={(id) => {
              if (busy) return;
              setChosen(id);
              setTyped(null);
              setError("");
            }}
            options={items.map((i) => [i.id, i.name])}
          />
        </label>
        <p className="ln-staff-note">
          Hoje: <strong>{item.name}</strong>, {money(item.price_cp)}.
        </p>
        <label>
          Novo nome
          <input
            required
            maxLength={100}
            value={values.name}
            onChange={(e) => type({ name: e.target.value })}
          />
        </label>
        <label>
          Novo preço (PO)
          <input
            type="number"
            min=".01"
            max={1000000}
            step=".01"
            required
            value={values.price}
            onChange={(e) => type({ price: e.target.value })}
          />
        </label>
      </ManageForm>
      {asking && (
        <ConfirmDialog
          title="Mudar nome e preço"
          confirm="Salvar mudança"
          onClose={() => setAsking(null)}
          onConfirm={() => {
            setAsking(null);
            setChosen(asking.from.id);
            void run(
              "item_edit",
              {
                item_id: asking.from.id,
                name: asking.name,
                price_cp: asking.price,
                expected_name: asking.from.name,
                expected_price_cp: asking.from.price_cp,
              },
              "Item atualizado.",
            ).then((done) => done && setTyped(null));
          }}
        >
          <ul className="ln-staff-summary">
            <li>
              Nome:{" "}
              {asking.name === asking.from.name
                ? asking.name + ", sem mudança"
                : `de ${asking.from.name} para ${asking.name}`}
            </li>
            <li>
              Preço:{" "}
              {asking.price === asking.from.price_cp
                ? money(asking.price) + ", sem mudança"
                : `de ${money(asking.from.price_cp)} para ${money(asking.price)}`}
            </li>
          </ul>
          <p>
            Compras já feitas não mudam: ficam com o nome e o preço do dia. Na
            mochila, o item aparece com o nome novo.
          </p>
        </ConfirmDialog>
      )}
    </>
  );
}
