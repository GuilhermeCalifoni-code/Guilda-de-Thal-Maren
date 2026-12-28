import { useRef, useState } from "react";
import { Link } from "react-router";
import "../../styles/legacy-admin.css";
import { ConfirmDialog } from "../../components/ui";
import { useQueryClient } from "@tanstack/react-query";
import {
  resourceKey,
  useAdjustDelivered,
  useCredits,
  useFeature,
  useTradeDelivered,
  useManageDelivered,
} from "../../lib/queries";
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
  StaffFeedback,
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
import { fmt, money, field, n, localDate, plural } from "../../lib/format";
import { isOverdue } from "../../lib/overdueMission";
import { ItemEdit } from "./ItemEdit";
import { ItemRulesEdit } from "./ItemRules";
import { ItemImport } from "./ItemImport";
import { MemberPlan } from "./MemberPlan";
import { LedgerAdjust } from "./LedgerAdjust";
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
type CreditValue = Pick<Credit, "balance" | "unlimited">;
/** Texto do saldo de um membro no ciclo; sem linha no banco, não há lançamento. */
export function creditText(credit?: CreditValue): string {
  if (!credit) return "nenhum crédito lançado neste ciclo";
  const amount =
    credit.balance + " " + plural(credit.balance, "crédito", "créditos");
  return credit.unlimited
    ? "plano ilimitado (saldo registrado: " + amount + ")"
    : amount;
}
export function AdminScreen({
  uid,
  profile,
  navigate,
}: {
  uid: string;
  profile: Profile;
  navigate: (id: string) => void;
}) {
  const page: string = "admin";
  const feature = usePortalFeature({ page, uid, profile, navigate });
  const { data, busy, admin, submit, act } = feature;
  const [ownerId, setOwnerId] = useState(""),
    [itemId, setItemId] = useState(""),
    // `seen` é o que a tela mostrava ao abrir a confirmação, não o valor mais novo.
    [draft, setDraft] = useState<
      (CreditValue & { owner_id: string; seen?: CreditValue }) | null
    >(null);
  const opener = useRef<HTMLElement | null>(null);
  // Sem a resposta desta consulta, "sem linha" não significa "sem créditos".
  const credits = useCredits({ uid, role: profile.role }, admin);
  const support = useFeature({ uid, role: profile.role }, "support", admin),
    promotions = useFeature({ uid, role: profile.role }, "promotions", admin),
    itemEdit = useFeature({ uid, role: profile.role }, "item_edit", admin),
    gear = useFeature({ uid, role: profile.role }, "gear", admin),
    adjust = useAdjustDelivered({ uid, role: profile.role }, admin),
    trade = useTradeDelivered({ uid, role: profile.role }, admin),
    // O Super ADM cria contas na Gestão de acessos.
    newPlayer =
      useManageDelivered({ uid, role: profile.role }, admin) &&
      profile.role === "admin";
  const client = useQueryClient();
  /** O act() só recarrega quando dá certo; na recusa, busca aqui o valor atual. */
  const send = async (
    key: "credits" | "items",
    ...args: Parameters<typeof act>
  ) => {
    const started = Date.now();
    await act(...args);
    void client.refetchQueries({
      queryKey: resourceKey({ uid, role: profile.role }, key),
      predicate: (q) => q.state.dataUpdatedAt < started,
    });
  };
  const creditOf = (id?: string) => data.credits.find((c) => c.owner_id === id);
  const owner = data.members.find((m) => m.id === ownerId) ?? data.members[0],
    credit = creditOf(owner?.id),
    item = data.items.find((i) => i.id === itemId) ?? data.items[0];
  const overdue = data.missions.filter((m) => isOverdue(m)).length;
  if (page === "admin" && admin)
    return (
      <>
        <Banner
          title="Administração"
          sub="Controle operacional, créditos do ciclo, catálogo e acompanhamento de atividades."
          art={0}
        />
        <StaffFeedback
          page={page}
          uid={uid}
          role={profile.role}
          feature={feature}
        />
        {draft && (
          <ConfirmDialog
            title="Confirmar créditos do ciclo"
            confirm="Salvar saldo"
            onClose={() => {
              setDraft(null);
              requestAnimationFrame(() => opener.current?.focus());
            }}
            onConfirm={() => {
              setDraft(null);
              // O botão fica desativado durante o envio; o foco volta depois.
              // Servidor sem a migração do ciclo 2 ignora os campos expected_*.
              // null quer dizer "a tela não mostrava lançamento neste ciclo".
              void send(
                "credits",
                "credit_set",
                {
                  owner_id: draft.owner_id,
                  balance: draft.balance,
                  unlimited: draft.unlimited,
                  expected_balance: draft.seen?.balance ?? null,
                  expected_unlimited: draft.seen?.unlimited ?? null,
                },
                "Saldo atualizado no ciclo atual.",
              ).finally(() =>
                requestAnimationFrame(() => opener.current?.focus()),
              );
            }}
          >
            <p>
              {data.members.find((m) => m.id === draft.owner_id)
                ?.display_name || "Membro"}
              : de <strong>{creditText(draft.seen)}</strong> para{" "}
              <strong>{creditText(draft)}</strong>.
            </p>
          </ConfirmDialog>
        )}
        <details className="inline-guide staff-guide">
          <summary>Como administrar os créditos e o mercado?</summary>
          <p>
            Confirme o pagamento antes de registrar o plano do jogador. O saldo
            de créditos vale para o mês atual, e o ajuste manual serve para
            exceções. Os produtos usam ouro de personagens, não créditos;
            ofertas e estoque podem ser alterados no catálogo. A renovação e a
            confirmação de pagamento ainda são manuais.
          </p>
        </details>
        <Stats
          items={[
            ["MEMBROS", data.members.length, "Perfis consultados"],
            ["CONTRATOS", data.missions.length, "Total registrado"],
            [
              "RESERVAS ATIVAS",
              data.reservations.filter((r) => r.status === "reserved").length,
              "Vagas confirmadas",
            ],
            ["CATÁLOGO", data.items.length, "Produtos disponíveis"],
          ]}
        />
        {overdue > 0 && (
          <section className="ln-overdue" aria-labelledby="overdue-title">
            <ul>
              <li>
                <span>
                  <strong id="overdue-title">
                    {overdue}{" "}
                    {plural(
                      overdue,
                      "contrato vencido espera desfecho",
                      "contratos vencidos esperam desfecho",
                    )}
                  </strong>
                  <small>Encerre ou registre que a sessão não aconteceu.</small>
                </span>
                <button
                  className="small-action"
                  onClick={() => navigate("master")}
                >
                  Ver na Sala dos Mestres
                </button>
              </li>
            </ul>
          </section>
        )}
        {support && (
          <section className="ln-overdue" aria-labelledby="support-title">
            <ul>
              <li>
                <span>
                  <strong id="support-title">Chamados de suporte</strong>
                  <small>
                    Leia, responda e encerre os pedidos dos membros.
                  </small>
                </span>
                <Link className="small-action ln-chat-link" to="/admin/suporte">
                  Abrir os chamados
                </Link>
              </li>
            </ul>
          </section>
        )}
        {promotions && (
          <section className="ln-overdue" aria-labelledby="promotions-title">
            <ul>
              <li>
                <span>
                  <strong id="promotions-title">Promoções do mercado</strong>
                  <small>Dê desconto a um item, com começo e fim.</small>
                </span>
                <Link
                  className="small-action ln-chat-link"
                  to="/admin/promocoes"
                >
                  Abrir as promoções
                </Link>
              </li>
            </ul>
          </section>
        )}
        {newPlayer && (
          <section className="ln-overdue" aria-labelledby="new-player-title">
            <ul>
              <li>
                <span>
                  <strong id="new-player-title">Contas de jogador</strong>
                  <small>Crie o acesso de quem acabou de entrar.</small>
                </span>
                <Link
                  className="small-action ln-chat-link"
                  to="/admin/novo-jogador"
                >
                  Criar conta de jogador
                </Link>
              </li>
            </ul>
          </section>
        )}
        <div className="portal-admin-grid">
          <MemberPlan
            uid={uid}
            role={profile.role}
            members={data.members}
            credits={credits.isSuccess ? data.credits : undefined}
            busy={busy}
            onSave={(body) =>
              void act("subscription_set", body, "Plano do jogador atualizado.")
            }
          />
          <FormBox
            title="Definir créditos do ciclo atual"
            submit="Salvar saldo"
            busy={busy}
            blocked={
              credits.isError
                ? "Não foi possível consultar os créditos atuais. Recarregue a página."
                : !credits.isSuccess
                  ? "Consultando os créditos atuais…"
                  : !owner
                    ? "Nenhum membro disponível."
                    : undefined
            }
            onSubmit={(e) => {
              e.preventDefault();
              const d = new FormData(e.currentTarget);
              opener.current = (e.nativeEvent as SubmitEvent).submitter;
              setDraft({
                owner_id: field(d, "owner_id"),
                balance: n(d, "balance"),
                unlimited: d.get("unlimited") === "on",
                seen: credit,
              });
            }}
          >
            <label>
              Membro
              <Select
                name="owner_id"
                value={owner?.id ?? ""}
                onChange={setOwnerId}
                options={data.members.map((m) => [
                  m.id,
                  m.display_name + " · " + m.role,
                ])}
              />
            </label>
            {credits.isSuccess && owner && (
              <p>
                Situação atual: <strong>{creditText(credit)}</strong>.
              </p>
            )}
            <label>
              Saldo de créditos
              <input
                key={owner?.id + ":" + credit?.balance}
                name="balance"
                type="number"
                min={0}
                max={100}
                defaultValue={credit?.balance}
                required
              />
            </label>
            <label className="inline-check">
              <input
                key={owner?.id + ":" + credit?.unlimited}
                name="unlimited"
                type="checkbox"
                defaultChecked={credit?.unlimited}
              />{" "}
              Plano ilimitado
            </label>
            <p>
              Ajuste manual: vale só para este mês e prevalece sobre o crédito
              do plano.
            </p>
          </FormBox>
          {adjust && (
            <LedgerAdjust
              uid={uid}
              role={profile.role}
              members={data.members}
            />
          )}
          <FormBox
            title="Cadastrar item de mercado"
            submit="Adicionar ao catálogo"
            busy={busy}
            onSubmit={(e) =>
              submit(e, "item_create", (d) => ({
                name: field(d, "name"),
                description: field(d, "description"),
                category: field(d, "category"),
                price_cp: Math.round(n(d, "price") * 100),
                stock: n(d, "stock"),
                discount: n(d, "discount"),
              }))
            }
          >
            <label>
              Nome
              <input name="name" required maxLength={100} />
            </label>
            <label>
              Categoria
              <Select name="category" options={categories.map((x) => [x, x])} />
            </label>
            <label>
              Descrição
              <textarea name="description" rows={2} />
            </label>
            <div className="portal-form-grid">
              <label>
                Preço (PO)
                <input
                  name="price"
                  type="number"
                  min=".01"
                  max={1000000}
                  step=".01"
                  required
                />
              </label>
              <label>
                Estoque
                <input
                  name="stock"
                  type="number"
                  min={0}
                  max={1000000}
                  required
                  defaultValue={5}
                />
              </label>
              <label>
                Desconto %
                <input
                  name="discount"
                  type="number"
                  min={0}
                  max={10}
                  defaultValue={0}
                  required
                />
              </label>
            </div>
          </FormBox>
          <FormBox
            title="Atualizar oferta e estoque"
            submit="Salvar oferta"
            busy={busy}
            blocked={item ? undefined : "Nenhum item no catálogo."}
            onSubmit={(e) => {
              // Sem form.reset(): o item escolhido continua selecionado.
              e.preventDefault();
              const d = new FormData(e.currentTarget);
              void send("items", "item_offer", {
                item_id: field(d, "item_id"),
                stock: n(d, "stock"),
                discount: n(d, "discount"),
                expected_stock: item?.stock,
              });
            }}
          >
            <label>
              Item
              <Select
                name="item_id"
                value={item?.id ?? ""}
                onChange={setItemId}
                options={data.items.map((i) => [
                  i.id,
                  i.name + " · estoque " + i.stock + " · " + i.discount + "%",
                ])}
              />
            </label>
            <label>
              Novo estoque
              <input
                key={item?.id + ":" + item?.stock}
                name="stock"
                type="number"
                min={0}
                max={1000000}
                defaultValue={item?.stock}
                required
              />
            </label>
            <label>
              Desconto (0–10%)
              <input
                key={item?.id + ":" + item?.discount}
                name="discount"
                type="number"
                min={0}
                max={10}
                required
                defaultValue={item?.discount}
              />
            </label>
          </FormBox>
          {itemEdit && (
            <ItemEdit uid={uid} role={profile.role} items={data.items} />
          )}
          {gear && (
            <ItemRulesEdit uid={uid} role={profile.role} items={data.items} />
          )}
          {trade && (
            <ItemImport uid={uid} role={profile.role} items={data.items} />
          )}
          <section className="dash-card">
            <h3>Atividades recentes</h3>
            {data.events.map((e) => (
              <div className="portal-news" key={e.id}>
                <strong>
                  {(
                    {
                      character_create: "Personagem criado",
                      mission_create: "Contrato publicado",
                      reserve: "Reserva",
                      cancel: "Cancelamento",
                      mission_close: "Missão encerrada",
                      absence_fix: "Falta corrigida",
                      mission_reschedule: "Contrato remarcado",
                      reschedule_cancel: "Reserva cancelada após remarcação",
                      reward_fix: "Recompensa corrigida",
                      ledger_adjust: "Lançamento manual de ouro e PEG",
                      item_edit: "Nome ou preço alterado",
                      item_rules_edit: "Regras de item alteradas",
                      equip: "Item equipado",
                      unequip: "Item guardado",
                      attune: "Sintonia",
                      unattune: "Sintonia desfeita",
                      discard: "Item descartado",
                      level_up: "Evolução",
                      buy: "Compra",
                      purchase_refund: "Compra devolvida",
                      mission_cancel: "Contrato cancelado",
                      credit_set: "Créditos atualizados",
                      subscription_set: "Plano atualizado",
                      item_create: "Item criado",
                      item_offer: "Oferta atualizada",
                      item_import: "Item importado do SRD",
                      sell: "Venda ao balcão",
                      promotion_create: "Promoção criada",
                      promotion_end: "Promoção encerrada",
                      lore_create: "Verbete publicado",
                      lore_edit: "Verbete editado",
                      rumor_create: "Boato publicado",
                      rumor_review: "Boato revisado",
                    } as Record<string, string>
                  )[e.action] || e.action}
                </strong>
                <small>
                  {data.members.find((m) => m.id === e.actor_id)
                    ?.display_name || "Membro"}{" "}
                  · {fmt(e.created_at)}
                </small>
              </div>
            ))}
            {!data.events.length && <Empty>Nenhuma operação registrada.</Empty>}
          </section>
        </div>
      </>
    );
  return <Empty>Área restrita ou indisponível.</Empty>;
}
