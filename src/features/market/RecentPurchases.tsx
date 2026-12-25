import { useEffect, useRef, useState } from "react";
import { Button, ConfirmDialog } from "../../components/ui";
import { RecordError } from "../../components/ui/LanternaRecords";
import { formatContractDate, money } from "../../lib/format";
import { useLanternaAction } from "../../lib/lanternaActions";
import { recentPurchases, refundState } from "../../lib/ledger";
import { useFeature, usePurchases } from "../../lib/queries";
import type { Char, Item, Purchase } from "../../lib/types";

/** Compras do personagem, com a devolução quando ligada e dentro do prazo. */
export function RecentPurchases({
  uid,
  role,
  char,
  items,
  heading: Heading,
}: {
  uid: string;
  role: string;
  char: Char;
  items: Item[];
  heading: "h2" | "h4";
}) {
  const query = usePurchases({ uid, role }, true, char.id),
    enabled = useFeature({ uid, role }, "purchase_refund");
  const { busy, run } = useLanternaAction(uid, role);
  const [now, setNow] = useState(Date.now),
    [asked, setAsked] = useState<Purchase | null>(null),
    [sending, setSending] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  // O prazo corre com a tela aberta: o botão some quando ele termina.
  useEffect(() => {
    if (!enabled) return;
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, [enabled]);
  const list = recentPurchases((query.data ?? []) as Purchase[], enabled, now);
  const nameOf = (p: Purchase) =>
    items.find((item) => item.id === p.item_id)?.name || "Item";
  async function refund(p: Purchase) {
    setSending(p.id);
    const done = await run(
      "purchase_refund",
      { purchase_id: p.id },
      {
        message: `Devolução feita: ${char.name} recebeu ${money(p.price_cp)} de volta.`,
      },
      true,
    );
    setSending("");
    // O botão sai da tela com a devolução; o foco fica na lista.
    if (done) heading.current?.focus({ preventScroll: true });
  }
  return (
    <div className="ln-recent-purchases">
      <Heading ref={heading} tabIndex={-1}>
        Compras recentes
      </Heading>
      {query.isPending ? (
        <p>Consultando compras…</p>
      ) : query.isError ? (
        <RecordError
          error="Não foi possível consultar as compras."
          retry={() => void query.refetch()}
        />
      ) : list.length ? (
        <ul>
          {list.map((p) => {
            const state = refundState(p, enabled, now),
              date = formatContractDate(p.created_at);
            return (
              <li key={p.id}>
                <span>
                  <strong>{nameOf(p)}</strong>
                  <small>{date}</small>
                  {state.kind !== "none" && (
                    <small
                      id={"refund-" + p.id}
                      className={"ln-refund-" + state.kind}
                    >
                      {state.text}
                    </small>
                  )}
                </span>
                <span className="ln-purchase-side">
                  {money(p.price_cp)}
                  {state.kind === "open" && (
                    <Button
                      aria-label={
                        sending === p.id
                          ? undefined
                          : `Devolver ${nameOf(p)}, compra de ${date}`
                      }
                      aria-describedby={"refund-" + p.id}
                      aria-disabled={busy || undefined}
                      onClick={() => {
                        if (!busy) setAsked(p);
                      }}
                    >
                      {sending === p.id ? "Devolvendo…" : "Devolver"}
                    </Button>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      ) : (
        <p>Nenhuma compra registrada.</p>
      )}
      {asked && (
        <ConfirmDialog
          title="Devolver a compra"
          confirm="Devolver"
          onClose={() => setAsked(null)}
          onConfirm={() => {
            setAsked(null);
            void refund(asked);
          }}
        >
          <p>
            A bolsa de {char.name} recebe{" "}
            <strong>{money(asked.price_cp)}</strong> de volta, e o item sai da
            mochila: {nameOf(asked)}.
          </p>
          <p>
            A devolução só vale se {char.name} não teve sessão durante ou depois
            da compra.
          </p>
        </ConfirmDialog>
      )}
    </div>
  );
}
