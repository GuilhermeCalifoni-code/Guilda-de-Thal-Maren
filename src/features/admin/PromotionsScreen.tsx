import { useEffect, useRef, useState } from "react";
import { Link, Navigate } from "react-router";
import type { Profile } from "../../app/roles";
import {
  Button,
  Chips,
  ConfirmDialog,
  EmptyState,
  Notice,
  PageHeader,
} from "../../components/ui";
import {
  RecordError,
  RecordLoading,
} from "../../components/ui/LanternaRecords";
import { formatPastDate, money } from "../../lib/format";
import { useLanternaAction } from "../../lib/lanternaActions";
import { isAdminRole } from "../../lib/messages";
import {
  brasiliaIso,
  draftProblem,
  promotionPrice,
  type Promotion,
  type PromotionState,
} from "../../lib/promotions";
import { useFeatureAnswer, useItems } from "../../lib/queries";
import { price } from "../../lib/rules";
import type { Item } from "../../lib/types";
import { usePromotionList } from "../../lib/usePromotions";
type Scope = { uid: string; role: string };
const filters = ["Ativas", "Agendadas", "Encerradas"] as const;
type Filter = (typeof filters)[number];
const stateOf: Record<Filter, PromotionState> = {
  Ativas: "active",
  Agendadas: "scheduled",
  Encerradas: "ended",
};
export default function PromotionsScreen({
  uid,
  profile,
}: {
  uid: string;
  profile: Profile;
}) {
  const scope = { uid, role: profile.role },
    on = useFeatureAnswer(scope, "promotions");
  if (on === undefined)
    return (
      <p role="status" className="portal-loading">
        Abrindo as promoções…
      </p>
    );
  if (!on || !isAdminRole(profile.role))
    return (
      <Navigate
        to="/"
        replace
        state={{ routeNotice: on ? "forbidden" : "missing" }}
      />
    );
  return <Promotions scope={scope} />;
}
function Promotions({ scope }: { scope: Scope }) {
  const [filter, setFilter] = useState<Filter>("Ativas"),
    [writing, setWriting] = useState(false),
    [ending, setEnding] = useState<Promotion | null>(null);
  const state = stateOf[filter],
    { query, promotions, now } = usePromotionList(scope, state),
    itemsQuery = useItems(scope),
    items = (itemsQuery.data ?? []) as Item[],
    { busy, run } = useLanternaAction(scope.uid, scope.role);
  const opener = useRef<HTMLButtonElement>(null),
    heading = useRef<HTMLHeadingElement>(null);
  const closeForm = () => {
    setWriting(false);
    requestAnimationFrame(() => opener.current?.focus());
  };
  return (
    <section className="ln-r2 ln-finish ln-r3 ln-promotions">
      <Link className="ln-r3-link" to="/admin">
        ← Administração
      </Link>
      <PageHeader
        title="Promoções do mercado"
        description="Desconto com começo e fim. Todos os horários são de Brasília."
        action={
          !writing && (
            <Button
              ref={opener}
              variant="primary"
              onClick={() => setWriting(true)}
            >
              Nova promoção
            </Button>
          )
        }
      />
      {writing &&
        (itemsQuery.isError ? (
          <RecordError
            error="Não foi possível consultar os itens do mercado."
            retry={() => void itemsQuery.refetch()}
          />
        ) : itemsQuery.isPending ? (
          <RecordLoading variant="list" />
        ) : (
          <NewPromotion
            items={items}
            now={now}
            busy={busy}
            onClose={closeForm}
            onSave={async (body) => {
              const done = await run(
                "promotion_create",
                body,
                {
                  message: body.starts_at
                    ? "Promoção agendada."
                    : "Promoção no ar.",
                },
                true,
              );
              if (!done) return;
              setFilter(body.starts_at ? "Agendadas" : "Ativas");
              closeForm();
            }}
          />
        ))}
      <Chips
        items={filters}
        value={filter}
        onChange={(value) => setFilter(value as Filter)}
        label="Situação das promoções"
      />
      <div className="ln-promo-section">
        <h2 ref={heading} tabIndex={-1}>
          {filter}
        </h2>
        {query.isError && (
          <RecordError
            error={
              query.data
                ? "Não foi possível atualizar as promoções. A lista pode ter mudado."
                : "Não foi possível consultar as promoções."
            }
            retry={() =>
              void (query.isFetchNextPageError
                ? query.fetchNextPage()
                : query.refetch())
            }
          />
        )}
        {query.isPending ? (
          <RecordLoading variant="list" />
        ) : !query.data ? null : !promotions.length ? (
          <EmptyState
            title={
              {
                Ativas: "Nenhuma promoção no ar",
                Agendadas: "Nenhuma promoção agendada",
                Encerradas: "Nenhuma promoção encerrada",
              }[filter]
            }
            description={
              filter === "Encerradas"
                ? "As que terminarem ficam registradas aqui."
                : "Crie uma em “Nova promoção”."
            }
          />
        ) : (
          <ul className="ln-promo-list">
            {promotions.map((p) => (
              <Row
                key={p.id}
                promotion={p}
                state={state}
                busy={busy}
                onEnd={() => setEnding(p)}
              />
            ))}
          </ul>
        )}
        {query.hasNextPage && (
          <Button
            aria-disabled={query.isFetchingNextPage || undefined}
            onClick={() => {
              if (!query.isFetchingNextPage)
                void query.fetchNextPage().then((r) => {
                  if (!r.hasNextPage) heading.current?.focus();
                });
            }}
          >
            {query.isFetchingNextPage
              ? "Buscando…"
              : "Ver promoções anteriores"}
          </Button>
        )}
      </div>
      {ending && (
        <EndDialog
          promotion={ending}
          state={state}
          item={items.find((i) => i.id === ending.item_id)}
          onClose={() => setEnding(null)}
          onConfirm={() => {
            setEnding(null);
            void run(
              "promotion_end",
              { promotion_id: ending.id },
              { message: "Promoção encerrada: " + ending.item + "." },
              true,
              // O botão sai da lista junto com a promoção.
            ).then((done) => {
              if (done) heading.current?.focus();
            });
          }}
        />
      )}
    </section>
  );
}
function Row({
  promotion: p,
  state,
  busy,
  onEnd,
}: {
  promotion: Promotion;
  state: PromotionState;
  busy: boolean;
  onEnd: () => void;
}) {
  const start = formatPastDate(p.starts_at),
    end = formatPastDate(p.ends_at);
  return (
    <li>
      <div>
        <h3>{p.item}</h3>
        <p className="ln-promo-price">
          <span className="ln-r3-discount">−{p.percent}%</span>
          {/* O preço das encerradas seria o de hoje, e não o da época. */}
          {state !== "ended" && p.applies && (
            <>
              <del>{money(p.full_price_cp)}</del>
              <strong>{money(p.price_cp)}</strong>
            </>
          )}
        </p>
        <small>
          {state === "ended" && Date.parse(p.ends_at) <= Date.parse(p.starts_at)
            ? `Começaria em ${start} · cancelada antes, em ${end}`
            : state === "active"
              ? `Desde ${start}, até ${end}`
              : `De ${start} até ${end}` +
                (p.ended_early ? " · encerrada antes do prazo" : "")}
        </small>
        {state !== "ended" && !p.applies && (
          <p className="ln-promo-weak">
            Não muda o preço: o desconto permanente deste item é de {p.discount}
            %. O preço continua {money(p.price_cp)}.
          </p>
        )}
      </div>
      {state !== "ended" && (
        <Button
          aria-label={`Encerrar a promoção de ${p.item}`}
          aria-disabled={busy || undefined}
          onClick={() => {
            if (!busy) onEnd();
          }}
        >
          Encerrar
        </Button>
      )}
    </li>
  );
}
function EndDialog({
  promotion: p,
  state,
  item,
  onClose,
  onConfirm,
}: {
  promotion: Promotion;
  state: PromotionState;
  item?: Item;
  onClose: () => void;
  onConfirm: () => void;
}) {
  return (
    <ConfirmDialog
      title="Encerrar a promoção"
      confirm="Encerrar"
      onClose={onClose}
      onConfirm={onConfirm}
    >
      <p>
        <strong>{p.item}</strong>, −{p.percent}%, até{" "}
        {formatPastDate(p.ends_at)} (horário de Brasília).
      </p>
      <p>
        {state === "scheduled"
          ? "Ela ainda não começou e não vai mais começar."
          : !p.applies
            ? "O preço não muda, porque o desconto permanente já valia."
            : item
              ? `O preço volta agora para ${money(price(item))}.`
              : "O preço volta agora ao de sempre."}{" "}
        Não dá para reabrir: seria preciso criar outra.
      </p>
    </ConfirmDialog>
  );
}
function NewPromotion({
  items,
  now,
  busy,
  onClose,
  onSave,
}: {
  items: Item[];
  now: () => number | null;
  busy: boolean;
  onClose: () => void;
  onSave: (body: {
    item_id: string;
    percent: number;
    starts_at: string | null;
    ends_at: string;
  }) => void;
}) {
  const [itemId, setItemId] = useState(""),
    [percent, setPercent] = useState(""),
    [scheduled, setScheduled] = useState(false),
    [starts, setStarts] = useState(""),
    [ends, setEnds] = useState("");
  const first = useRef<HTMLSelectElement>(null);
  useEffect(() => first.current?.focus(), []);
  const item = items.find((i) => i.id === itemId),
    problem = draftProblem({ item, percent, starts, scheduled, ends }, now()),
    cut = Number(percent),
    startIso = scheduled ? brasiliaIso(starts) : null,
    endIso = brasiliaIso(ends),
    priced = item && Number.isInteger(cut) && cut >= 1 && cut <= 90;
  return (
    <form
      className="ln-promo-form"
      aria-labelledby="promocao-nova"
      onSubmit={(e) => {
        e.preventDefault();
        // O relógio andou desde o último desenho: confere de novo.
        if (
          busy ||
          !item ||
          !endIso ||
          draftProblem({ item, percent, starts, scheduled, ends }, now())
        )
          return;
        onSave({
          item_id: item.id,
          percent: cut,
          starts_at: startIso,
          ends_at: endIso,
        });
      }}
    >
      <h2 id="promocao-nova">Nova promoção</h2>
      <div className="ln-promo-fields">
        <label>
          Item
          <select
            ref={first}
            value={itemId}
            onChange={(e) => setItemId(e.target.value)}
          >
            <option value="">Escolha o item</option>
            {items.map((i) => (
              <option key={i.id} value={i.id}>
                {i.name} · {money(i.price_cp)}
              </option>
            ))}
          </select>
        </label>
        <label>
          Desconto, de 1 a 90%
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={90}
            step={1}
            value={percent}
            onChange={(e) => setPercent(e.target.value)}
          />
        </label>
      </div>
      <fieldset>
        <legend>Início</legend>
        <label className="ln-promo-choice">
          <input
            type="radio"
            name="inicio"
            checked={!scheduled}
            onChange={() => setScheduled(false)}
          />
          Agora
        </label>
        <label className="ln-promo-choice">
          <input
            type="radio"
            name="inicio"
            checked={scheduled}
            onChange={() => setScheduled(true)}
          />
          Marcar dia e hora
        </label>
      </fieldset>
      <div className="ln-promo-fields">
        {scheduled && (
          <label>
            Começa em (horário de Brasília)
            <input
              type="datetime-local"
              value={starts}
              onChange={(e) => setStarts(e.target.value)}
            />
          </label>
        )}
        <label>
          Termina em (horário de Brasília)
          <input
            type="datetime-local"
            value={ends}
            onChange={(e) => setEnds(e.target.value)}
          />
        </label>
      </div>
      {priced && (
        <section className="ln-promo-preview" aria-label="Prévia do preço">
          <h3>Como fica no mercado</h3>
          <p className="ln-promo-price">
            <span>{item.name}</span>
            <del>{money(item.price_cp)}</del>
            <span className="ln-r3-discount">
              −{Math.max(item.discount, cut)}%
            </span>
            <strong>{money(promotionPrice(item, cut))}</strong>
          </p>
          {cut > item.discount && endIso && (
            <p>
              {startIso ? "De " + formatPastDate(startIso) : "De agora"} até{" "}
              {formatPastDate(endIso)}, horário de Brasília.
            </p>
          )}
        </section>
      )}
      {priced && item.discount >= cut && (
        <Notice>
          Esta promoção não muda o preço: {item.name} já tem {item.discount}% de
          desconto permanente. Vale o maior dos dois, sem somar.
        </Notice>
      )}
      <div className="ln-promo-actions">
        <Button
          type="submit"
          variant="primary"
          aria-disabled={busy || undefined}
          disabled={!busy && !!problem}
          reason={problem}
        >
          {busy ? "Criando…" : "Criar promoção"}
        </Button>
        <Button
          variant="ghost"
          onClick={() => {
            if (!busy) onClose();
          }}
        >
          Fechar
        </Button>
      </div>
    </form>
  );
}
