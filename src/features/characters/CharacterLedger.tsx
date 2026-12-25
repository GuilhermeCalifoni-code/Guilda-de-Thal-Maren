import { useEffect, useRef } from "react";
import { Link } from "react-router";
import { Button, EmptyState } from "../../components/ui";
import { RecordError } from "../../components/ui/LanternaRecords";
import { formatDay, money } from "../../lib/format";
import { goldChange, ledgerTitle, pegChange } from "../../lib/ledger";
import { useLedger, usePurchases } from "../../lib/queries";
import type { Char, Item, LedgerRow, Mission, Purchase } from "../../lib/types";

const tone = (value: number) =>
  value > 0 ? "ln-ledger-gain" : "ln-ledger-loss";

/** Some por inteiro enquanto o banco não tiver o extrato (ou não se souber). */
export function CharacterLedger({
  role,
  char,
  items,
  missions,
}: {
  role: string;
  char: Char;
  items: Item[];
  missions: Mission[];
}) {
  const scope = { uid: char.owner_id, role },
    query = useLedger(scope, char.id),
    purchases = usePurchases(scope, true, char.id);
  const list = useRef<HTMLOListElement>(null),
    firstNew = useRef<number | null>(null);
  const rows = query.data?.pages.flatMap((page) => page.rows) ?? [];
  // "Ver mais" leva o foco à primeira linha nova: o botão pode ter saído da tela.
  useEffect(() => {
    if (firstNew.current === null || rows.length <= firstNew.current) return;
    (list.current?.children[firstNew.current] as HTMLElement).focus();
    firstNew.current = null;
  }, [rows.length]);
  if (query.isPending || query.data?.pages[0].missing) return null;
  const nameOf = (row: LedgerRow) => {
    if (row.kind === "recompensa")
      return missions.find((m) => m.id === row.reference_id)?.title;
    const bought = ((purchases.data ?? []) as Purchase[]).find(
      (p) => p.id === row.reference_id,
    );
    return items.find((i) => i.id === bought?.item_id)?.name;
  };
  function more() {
    if (query.isFetching) return;
    firstNew.current = rows.length;
    void query.fetchNextPage();
  }
  return (
    <section className="ln-ledger" aria-labelledby="ln-ledger-title">
      <h3 id="ln-ledger-title">Extrato de ouro e PEG</h3>
      {rows.length > 0 ? (
        <>
          <p>
            O caminho de cada moeda e de cada ponto, do mais recente ao mais
            antigo.
          </p>
          <ol ref={list}>
            {rows.map((row) => {
              const name = nameOf(row),
                title = ledgerTitle(row.kind, name);
              return (
                <li key={row.id} tabIndex={-1}>
                  <div className="ln-ledger-what">
                    {row.kind === "recompensa" && name && row.reference_id ? (
                      <Link
                        to={
                          "/contratos/" + encodeURIComponent(row.reference_id)
                        }
                      >
                        {title}
                      </Link>
                    ) : (
                      <strong>{title}</strong>
                    )}
                    <small>{formatDay(row.created_at)}</small>
                    {row.kind === "inicial" && (
                      <p>
                        É o que {char.name} já tinha quando a Guilda começou a
                        anotar. O que veio antes não aparece aqui.
                      </p>
                    )}
                  </div>
                  <div className="ln-ledger-change">
                    {row.gold_delta_cp !== 0 && (
                      <strong className={tone(row.gold_delta_cp)}>
                        {goldChange(row.gold_delta_cp)}
                      </strong>
                    )}
                    {row.peg_delta !== 0 && (
                      <strong className={tone(row.peg_delta)}>
                        {pegChange(row.peg_delta)}
                      </strong>
                    )}
                  </div>
                  <small className="ln-ledger-balance">
                    Saldo: {money(row.gold_balance_cp)} · {row.peg_balance} PEG
                  </small>
                </li>
              );
            })}
          </ol>
        </>
      ) : (
        !query.isError && (
          <EmptyState
            title="Nenhuma moeda mudou de mãos ainda."
            description={`As recompensas de contratos e as compras de ${char.name} no Mercado aparecem aqui.`}
            action={<Link to="/contratos">Ver contratos</Link>}
          />
        )
      )}
      {query.isError ? (
        <RecordError
          error="Não foi possível consultar o extrato."
          retry={() =>
            query.isFetchNextPageError ? more() : void query.refetch()
          }
        />
      ) : (
        query.hasNextPage && (
          <Button onClick={more}>
            {query.isFetchingNextPage ? "Abrindo…" : "Ver mais"}
          </Button>
        )
      )}
    </section>
  );
}
