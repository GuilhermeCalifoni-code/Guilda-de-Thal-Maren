import { useRef, useState } from "react";
import { Button, ConfirmDialog } from "../../components/ui";
import { formatPastDate, money } from "../../lib/format";
import {
  ATTUNE_LIMIT,
  attackText,
  effectText,
  equippable,
  gearEntries,
  itemTags,
  slotTaken,
  statsFor,
  type GearEntry,
} from "../../lib/gear";
import { useLanternaAction } from "../../lib/lanternaActions";
import { useItemExits, useItemUses } from "../../lib/queries";
import { acText, type Stats } from "../../lib/stats";
import type { Char, Inventory, Item } from "../../lib/types";

type Ask =
  | { kind: "use"; entry: GearEntry }
  | { kind: "discard"; entry: GearEntry }
  | null;

/** Mochila do ciclo 20: o que está no corpo, o que está guardado e o que já saiu. */
export function GearBackpack({
  uid,
  role,
  char,
  inventory,
  items,
  canUse,
  stats,
}: {
  uid: string;
  role: string;
  char: Char;
  inventory: Inventory[];
  items: Item[];
  canUse: boolean;
  stats: Stats | null;
}) {
  const uses = useItemUses({ uid, role }, char.id, true),
    exits = useItemExits({ uid, role }, char.id, true),
    { busy, run } = useLanternaAction(uid, role);
  const [asked, setAsked] = useState<Ask>(null),
    [amount, setAmount] = useState("1"),
    region = useRef<HTMLDivElement>(null);
  const entries = gearEntries(inventory, items),
    sheet = stats ?? statsFor(char, entries),
    worn = entries.filter((e) => e.equipped > 0),
    stored = entries.filter((e) => e.stored > 0),
    attuned = entries.filter((e) => e.attuned > 0).length,
    needsAttunement = entries.some((e) => e.item?.attunement);
  const nameOf = (id: string) =>
    items.find((item) => item.id === id)?.name || "Item";
  // Depois da ação, o item muda de seção e o botão some: a mochila recebe o foco.
  const keepFocus = () =>
    window.setTimeout(() => {
      if (document.activeElement === document.body) region.current?.focus();
    }, 50);
  const act = (
    action: string,
    entry: GearEntry,
    message: string,
    extra: Record<string, unknown> = {},
  ) =>
    void run(
      action,
      { character_id: char.id, item_id: entry.item_id, ...extra },
      { message },
      true,
    ).then(keepFocus);

  const attuneButton = (e: GearEntry) =>
    e.item?.attunement &&
    (e.attuned > 0 ? (
      <Button
        aria-label={"Desfazer a sintonia com " + e.name}
        disabled={busy}
        reason="Aguarde a conclusão da operação."
        onClick={() =>
          act("unattune", e, `${char.name} desfez a sintonia com ${e.name}.`)
        }
      >
        Desfazer sintonia
      </Button>
    ) : (
      <Button
        aria-label={"Sintonizar " + e.name}
        disabled={busy || attuned >= ATTUNE_LIMIT}
        reason={
          busy
            ? "Aguarde a conclusão da operação."
            : `Já há ${ATTUNE_LIMIT} itens sintonizados. Desfaça uma sintonia antes.`
        }
        onClick={() =>
          act("attune", e, `${char.name} se sintonizou com ${e.name}.`)
        }
      >
        Sintonizar
      </Button>
    ));

  const heading = (e: GearEntry, count: number) => {
    const tags = itemTags(e.item);
    return (
      <span className="ln-gear-name">
        <strong>
          {e.item?.magic && (
            <span className="ln-gear-magic" aria-hidden="true">
              ✦{" "}
            </span>
          )}
          {e.name}
        </strong>
        {count > 1 && <small> ×{count}</small>}
        {(tags.length > 0 || e.attuned > 0) && (
          <small className="ln-gear-tags">
            {[...tags, ...(e.attuned > 0 ? ["sintonizado"] : [])].join(" · ")}
          </small>
        )}
      </span>
    );
  };

  return (
    <div
      ref={region}
      tabIndex={-1}
      aria-label="Mochila"
      role="group"
      className="ln-gear"
    >
      <section aria-labelledby={"gear-worn-" + char.id}>
        <h4 id={"gear-worn-" + char.id}>Equipado</h4>
        {needsAttunement && (
          <p className="ln-gear-attuned">
            {attuned} de {ATTUNE_LIMIT} sintonizados
          </p>
        )}
        {worn.length ? (
          <ul className="ln-gear-list">
            {worn.map((e) => {
              const attacks = sheet.attacks.filter((a) => a.name === e.name);
              const lines = attacks.length
                ? attacks.map(attackText)
                : effectText(e.item?.effects);
              return (
                <li key={e.item_id}>
                  {heading(e, e.equipped)}
                  {lines.map((line) => (
                    <small key={line} className="ln-gear-effect">
                      {line}
                    </small>
                  ))}
                  <div className="ln-gear-actions">
                    <Button
                      aria-label={"Guardar " + e.name}
                      disabled={busy}
                      reason="Aguarde a conclusão da operação."
                      onClick={() =>
                        act("unequip", e, `${char.name} guardou ${e.name}.`)
                      }
                    >
                      Desequipar
                    </Button>
                    {attuneButton(e)}
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p>
            Nada equipado. Armas, armaduras e itens mágicos se equipam pela
            mochila.
          </p>
        )}
        <p className="ln-gear-ac">{acText(sheet)}</p>
        {sheet.warnings.length > 0 && (
          <ul className="ln-gear-warnings" aria-label="Avisos do equipamento">
            {sheet.warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby={"gear-stored-" + char.id}>
        <h4 id={"gear-stored-" + char.id}>Na mochila</h4>
        {stored.length ? (
          <ul className="ln-gear-list">
            {stored.map((e) => {
              const taken = slotTaken(entries, e);
              return (
                <li key={e.item_id}>
                  {heading(e, e.stored)}
                  {effectText(e.item?.effects).map((line) => (
                    <small key={line} className="ln-gear-effect">
                      {line}
                    </small>
                  ))}
                  <div className="ln-gear-actions">
                    {e.item?.consumable
                      ? canUse && (
                          <Button
                            aria-label={"Usar " + e.name}
                            disabled={busy}
                            reason="Registrando o uso…"
                            onClick={() => {
                              setAmount("1");
                              setAsked({ kind: "use", entry: e });
                            }}
                          >
                            Usar
                          </Button>
                        )
                      : equippable(e.item) && (
                          <Button
                            aria-label={"Equipar " + e.name}
                            disabled={busy || !!taken}
                            reason={
                              busy
                                ? "Aguarde a conclusão da operação."
                                : `Guarde ${taken?.name} antes de equipar outro.`
                            }
                            onClick={() =>
                              act("equip", e, `${char.name} equipou ${e.name}.`)
                            }
                          >
                            Equipar
                          </Button>
                        )}
                    {e.equipped === 0 && attuneButton(e)}
                    <Button
                      variant="ghost"
                      aria-label={"Descartar " + e.name}
                      disabled={busy}
                      reason="Aguarde a conclusão da operação."
                      onClick={() => setAsked({ kind: "discard", entry: e })}
                    >
                      Descartar
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p>Nada guardado na mochila.</p>
        )}
      </section>

      <History
        uses={uses}
        exits={exits}
        nameOf={nameOf}
        id={"gear-used-" + char.id}
      />

      {asked?.kind === "discard" && (
        <ConfirmDialog
          title={"Descartar " + asked.entry.name}
          confirm="Descartar"
          onClose={() => setAsked(null)}
          onConfirm={() => {
            const e = asked.entry;
            setAsked(null);
            act("discard", e, `${char.name} descartou ${e.name}.`, {
              expected_quantity: e.quantity,
            });
          }}
        >
          <p>O item some da mochila e o ouro não volta.</p>
          {asked.entry.quantity > 1 && (
            <p>
              Sai uma unidade: ficam {asked.entry.quantity - 1} com {char.name}.
            </p>
          )}
          {asked.entry.attuned > 0 && asked.entry.quantity === 1 && (
            <p>A sintonia com o item também se desfaz.</p>
          )}
        </ConfirmDialog>
      )}
      {asked?.kind === "use" && (
        <UseDialog
          char={char}
          entry={asked.entry}
          amount={amount}
          setAmount={setAmount}
          onClose={() => setAsked(null)}
          onUse={(quantity) => {
            const e = asked.entry;
            setAsked(null);
            act("item_use", e, `${char.name} usou ${e.name} ×${quantity}.`, {
              quantity,
            });
          }}
        />
      )}
    </div>
  );
}

function UseDialog({
  char,
  entry,
  amount,
  setAmount,
  onClose,
  onUse,
}: {
  char: Char;
  entry: GearEntry;
  amount: string;
  setAmount: (v: string) => void;
  onClose: () => void;
  onUse: (quantity: number) => void;
}) {
  const quantity = Number(amount),
    valid =
      Number.isInteger(quantity) && quantity >= 1 && quantity <= entry.stored;
  return (
    <ConfirmDialog
      title={"Usar " + entry.name}
      confirm="Usar"
      blocked={valid ? undefined : `Informe de 1 a ${entry.stored}.`}
      onClose={onClose}
      onConfirm={() => valid && onUse(quantity)}
    >
      <p>
        O item sai da mochila de {char.name} e não volta. O efeito é resolvido
        na mesa, com o mestre.
      </p>
      {entry.stored > 1 && (
        <label className="ln-use-amount">
          Quantidade
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={entry.stored}
            step={1}
            value={amount}
            aria-invalid={!valid || undefined}
            aria-describedby="gear-use-amount-help"
            onChange={(e) => setAmount(e.target.value)}
          />
          <small id="gear-use-amount-help">
            De 1 a {entry.stored}, o que há na mochila.
          </small>
        </label>
      )}
    </ConfirmDialog>
  );
}

function History({
  uses,
  exits,
  nameOf,
  id,
}: {
  uses: ReturnType<typeof useItemUses>;
  exits: ReturnType<typeof useItemExits>;
  nameOf: (id: string) => string;
  id: string;
}) {
  const list = [
    ...(uses.data ?? []).map((u) => ({
      key: "u" + u.id,
      text: nameOf(u.item_id) + " ×" + u.quantity,
      note: "usado",
      at: u.created_at,
    })),
    // Banco sem a tabela de saídas: o histórico mostra só os usos.
    ...(exits.data ?? []).map((x) => ({
      key: "x" + x.id,
      text: nameOf(x.item_id),
      note:
        x.kind === "venda" ? "vendido por " + money(x.gold_cp) : "descartado",
      at: x.created_at,
    })),
  ].sort((a, b) => b.at.localeCompare(a.at));
  if (uses.isError)
    return (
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
    );
  if (!list.length) return null;
  return (
    <section aria-labelledby={id}>
      <h4 id={id}>Usados</h4>
      <ul className="ln-item-uses">
        {list.map((x) => (
          <li key={x.key}>
            <span>
              {x.text} <small>· {x.note}</small>
            </span>
            <small>{formatPastDate(x.at)}</small>
          </li>
        ))}
      </ul>
    </section>
  );
}
