import "../../styles/legacy-admin.css";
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
import { fmt, money, field, n, localDate } from "../../lib/format";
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
  const { data, busy, filter, admin, staff, submit, balance, feedback, guide } =
    usePortalFeature({ page, uid, profile, navigate });
  if (page === "admin" && admin)
    return (
      <>
        <Banner
          title="Administração"
          sub="Controle operacional, créditos do ciclo, catálogo e acompanhamento de atividades."
          art={0}
        />
        {feedback}
        <details className="inline-guide staff-guide">
          <summary>Como administrar os créditos e o mercado?</summary>
          <p>
            Confirme o pagamento antes de liberar créditos. O saldo vale para o
            ciclo mensal atual. Os produtos usam ouro de personagens, não
            créditos; ofertas e estoque podem ser alterados no catálogo. A
            renovação e confirmação de pagamento ainda são manuais.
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
        <div className="portal-admin-grid">
          <FormBox
            title="Definir créditos do ciclo atual"
            submit="Salvar saldo"
            busy={busy || !data.members.length}
            onSubmit={(e) =>
              submit(
                e,
                "credit_set",
                (d) => ({
                  owner_id: field(d, "owner_id"),
                  balance: n(d, "balance"),
                  unlimited: d.get("unlimited") === "on",
                }),
                "Saldo atualizado no ciclo atual.",
              )
            }
          >
            <label>
              Membro
              <Select
                name="owner_id"
                options={data.members.map((m) => [
                  m.id,
                  m.display_name + " · " + m.role,
                ])}
              />
            </label>
            <label>
              Saldo de créditos
              <input
                name="balance"
                type="number"
                min={0}
                max={100}
                defaultValue={2}
                required
              />
            </label>
            <label className="inline-check">
              <input name="unlimited" type="checkbox" /> Plano ilimitado
            </label>
            <p>
              Altera o saldo restante do mês. Confirme manualmente o pagamento
              na Hotmart antes de liberar.
            </p>
          </FormBox>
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
            busy={busy || !data.items.length}
            onSubmit={(e) =>
              submit(e, "item_offer", (d) => ({
                item_id: field(d, "item_id"),
                stock: n(d, "stock"),
                discount: n(d, "discount"),
              }))
            }
          >
            <label>
              Item
              <Select
                name="item_id"
                options={data.items.map((i) => [
                  i.id,
                  i.name + " · estoque " + i.stock + " · " + i.discount + "%",
                ])}
              />
            </label>
            <label>
              Novo estoque
              <input
                name="stock"
                type="number"
                min={0}
                max={1000000}
                required
              />
            </label>
            <label>
              Desconto (0–10%)
              <input
                name="discount"
                type="number"
                min={0}
                max={10}
                required
                defaultValue={0}
              />
            </label>
          </FormBox>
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
                      level_up: "Evolução",
                      buy: "Compra",
                      credit_set: "Créditos atualizados",
                      item_create: "Item criado",
                      item_offer: "Oferta atualizada",
                      lore_create: "Verbete publicado",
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
