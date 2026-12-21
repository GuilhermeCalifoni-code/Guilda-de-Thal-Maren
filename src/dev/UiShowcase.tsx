import { useState } from "react";
import {
  Button,
  Card,
  EmptyState,
  FilterChips,
  PageHeader,
  Sheet,
  SideNav,
  Skeleton,
  Toast,
  guildEmptyStates,
} from "../components/ui";
import { relativeTime } from "../lib/format";

const categories = [
  { id: "all", label: "Todos", count: 9 },
  { id: "arms", label: "Armas", count: 3 },
  { id: "armor", label: "Armaduras", count: 6 },
  { id: "materials", label: "Materiais", count: 0 },
];
const filters = [
  { id: "all", label: "Todos", count: 9 },
  { id: "rumors", label: "Rumores", count: 3 },
  { id: "confirmed", label: "Confirmados", count: 6 },
  { id: "contested", label: "Contestados", count: 0 },
];
const tabs = [
  { id: "record", label: "Registro", count: 1 },
  { id: "notes", label: "Anotações", count: 0 },
];
const emptyExamples = [
  ["Mercado", guildEmptyStates.market],
  ["Biblioteca", guildEmptyStates.library],
  ["Boatos", guildEmptyStates.rumors],
  ["Crônicas", guildEmptyStates.chronicles],
  ["Mensagens", guildEmptyStates.messages],
] as const;

export default function UiShowcase() {
  const [category, setCategory] = useState("all");
  const [filter, setFilter] = useState("all");
  const [tab, setTab] = useState("record");
  const [sheet, setSheet] = useState(false);
  const [toast, setToast] = useState<"success" | "error" | null>(null);
  const [toastId, setToastId] = useState(0);
  const showToast = (kind: "success" | "error") => {
    setToast(kind);
    setToastId((id) => id + 1);
  };
  const selected = categories.find((item) => item.id === category)!;
  return (
    <main className="ln-r2 ln-finish ln-ui-showcase">
      <PageHeader
        title="Acabamento da Lanterna"
        description="Componentes compartilhados · demonstração com dados fictícios."
        action={
          <Button variant="primary" onClick={() => setSheet(true)}>
            Abrir detalhe
          </Button>
        }
      />
      <section className="ln-showcase-filters" aria-label="Filtros">
        <h2>Filtros e navegação</h2>
        <FilterChips
          items={filters}
          value={filter}
          onChange={setFilter}
          label="Situação dos boatos"
        />
        <small>
          {filters.find((item) => item.id === filter)?.label}:{" "}
          {filters.find((item) => item.id === filter)?.count}
        </small>
      </section>
      <div className="ln-showcase-grid">
        <Card className="ln-showcase-side">
          <h3>Seções</h3>
          <SideNav
            items={categories}
            value={category}
            onChange={setCategory}
            label="Categorias do mercado"
          />
        </Card>
        <div className="ln-showcase-main">
          <Card>
            <h3>{selected.label}</h3>
            {selected.count === 0 ? (
              <EmptyState
                {...guildEmptyStates.market}
                action={
                  <Button onClick={() => setCategory("all")}>
                    Ver todas as categorias
                  </Button>
                }
              />
            ) : (
              <>
                <FilterChips
                  items={tabs}
                  value={tab}
                  onChange={setTab}
                  label="Detalhes do registro"
                  panelId="showcase-record"
                />
                <div
                  role="tabpanel"
                  id="showcase-record"
                  aria-labelledby={"showcase-record-tab-" + tab}
                >
                  {tab === "record" ? (
                    <>
                      <div className="ln-showcase-reading-title">
                        <h3>O caminho da velha ponte</h3>
                        <small>
                          {relativeTime(
                            "2026-12-21T12:55:00Z",
                            new Date("2026-12-21T13:00:00Z"),
                          )}
                        </small>
                      </div>
                      <p className="ln-finish-read">
                        À margem do rio, os viajantes acendem lanternas antes de
                        atravessar. Os registros da Guilda falam de uma estrada
                        que desaparece quando a névoa cobre as pedras.
                      </p>
                      <p className="ln-finish-read">
                        <em>Trecho de um registro da Biblioteca.</em>
                      </p>
                    </>
                  ) : (
                    <EmptyState
                      title="Nenhuma anotação."
                      description="As notas do registro serão exibidas aqui."
                    />
                  )}
                </div>
              </>
            )}
          </Card>
          <Card>
            <h3>Avisos</h3>
            <div className="ln-showcase-actions">
              <Button variant="primary" onClick={() => showToast("success")}>
                Simular sucesso
              </Button>
              <Button onClick={() => showToast("error")}>Simular erro</Button>
            </div>
          </Card>
        </div>
        {sheet ? (
          <Sheet title="Detalhe do item" onClose={() => setSheet(false)}>
            <p>Escudo de viagem</p>
            <p>
              Madeira reforçada com um aro de latão. Proteção para o aventureiro
              na estrada.
            </p>
            <Button
              variant="primary"
              onClick={() => {
                setSheet(false);
                showToast("success");
              }}
            >
              Confirmar demonstração
            </Button>
          </Sheet>
        ) : (
          <Card className="ln-showcase-detail">
            <h3>Folha de detalhe</h3>
            <p>Coluna à direita no desktop; folha inferior no celular.</p>
            <Button onClick={() => setSheet(true)}>Ver escudo</Button>
          </Card>
        )}
      </div>
      <section>
        <h2>Enquanto a consulta carrega</h2>
        <div className="ln-showcase-skeletons">
          <Skeleton variant="card" />
          <Skeleton variant="list" />
          <Skeleton variant="paragraph" />
        </div>
      </section>
      <section>
        <h2>Estados vazios</h2>
        <div className="ln-showcase-empties">
          {emptyExamples.map(([name, example]) => (
            <Card key={name}>
              <h3>{name}</h3>
              <EmptyState
                {...example}
                action={
                  name === "Boatos" ? (
                    <Button variant="primary" onClick={() => setSheet(true)}>
                      Espalhar um boato
                    </Button>
                  ) : undefined
                }
              />
            </Card>
          ))}
        </div>
      </section>
      {toast && (
        <Toast
          key={toastId}
          kind={toast}
          message={
            toast === "success"
              ? "Escudo foi para a mochila de Lysandra."
              : "Item indisponível. Atualize o mercado."
          }
          action={
            toast === "success"
              ? { label: "Ver na mochila", onClick: () => setSheet(true) }
              : undefined
          }
          onDismiss={() => setToast(null)}
        />
      )}
    </main>
  );
}
