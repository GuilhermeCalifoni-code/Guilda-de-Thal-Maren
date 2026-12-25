import { useEffect, useRef, useState } from "react";
import { Link } from "react-router";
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
import {
  fmt,
  money,
  field,
  n,
  localDate,
  plural,
  formatContractDate,
} from "../../lib/format";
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
import { useFeature, useServerSupport } from "../../lib/queries";
import { isOverdue } from "../../lib/overdueMission";
import { CloseMission } from "./CloseMission";
import { SessionInfoEditor } from "./SessionInfoEditor";
import { SessionNotHeld } from "./SessionNotHeld";
import { SheetReview } from "./SheetReview";
import { SessionLevelField } from "./SessionLevelField";
import { AbsenceFix } from "./AbsenceFix";
import { hasSessionLevel, levelBody } from "../../lib/sessionLevel";
export function MasterScreen({
  uid,
  profile,
  navigate,
}: {
  uid: string;
  profile: Profile;
  navigate: (id: string) => void;
}) {
  const page: string = "master";
  const feature = usePortalFeature({ page, uid, profile, navigate });
  const {
    data,
    busy,
    selected,
    setSelected,
    editing,
    setEditing,
    ask,
    admin,
    staff,
    act,
    submit,
    setVtt,
  } = feature;
  const sessionInfo = useFeature({ uid, role: profile.role }, "session_info"),
    chat = useFeature({ uid, role: profile.role }, "contract_chat");
  const support = useServerSupport({ uid, role: profile.role }, staff);
  const panel = useRef<HTMLDivElement>(null),
    // Conta os cliques, para que reabrir o mesmo contrato também leve ao painel.
    [reveal, setReveal] = useState(0);
  useEffect(() => {
    if (!reveal || !panel.current) return;
    panel.current.focus({ preventScroll: true });
    panel.current.scrollIntoView({
      block: "start",
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  }, [reveal]);
  if (page === "master" && staff) {
    const managed = data.missions.filter((m) => admin || m.gm_id === uid),
      mission = managed.find((m) => m.id === selected),
      participants = mission
        ? data.reservations.filter(
            (r) => r.mission_id === mission.id && r.status === "reserved",
          )
        : [];
    // Ninguém corrige a própria falta, e o banco anterior ao ciclo 5 não corrige nenhuma.
    const fixable = (m: Mission) =>
      admin && m.status === "closed" && hasSessionLevel(m)
        ? data.reservations.filter(
            (r) =>
              r.mission_id === m.id &&
              r.status === "absent" &&
              r.owner_id !== uid,
          )
        : [];
    const absences = mission ? fixable(mission) : [];
    const overdue = managed.filter((m) => isOverdue(m));
    const manage = (id: string) => {
      setSelected(id);
      setEditing("");
      setReveal((count) => count + 1);
    };
    const waitingCount = data.waitlist.filter(
      (w) => w.mission_id === mission?.id && w.status === "waiting",
    ).length;
    const notStarted =
      !!mission && new Date(mission.starts_at).getTime() > Date.now();
    return (
      <>
        <Banner
          title="Sala dos Mestres"
          sub="Publique um contrato, acompanhe as reservas e encerre a missão com presença, relatório e recompensas."
          art={1}
        />
        <StaffFeedback
          page={page}
          uid={uid}
          role={profile.role}
          feature={feature}
        />
        {overdue.length > 0 && (
          <section className="ln-overdue" aria-labelledby="overdue-title">
            <h2 id="overdue-title">
              {overdue.length}{" "}
              {plural(
                overdue.length,
                "contrato vencido espera desfecho",
                "contratos vencidos esperam desfecho",
              )}
            </h2>
            <p>
              A data passou e o contrato continua aberto. Encerre com presença e
              recompensas
              {admin
                ? " ou registre que a sessão não aconteceu."
                : ". Se a sessão não aconteceu, avise a administração."}
            </p>
            <ul>
              {overdue.map((m) => (
                <li key={m.id}>
                  <span>
                    <strong>{m.title}</strong>
                    <small>
                      {formatContractDate(m.starts_at)} · {m.booked}{" "}
                      {plural(m.booked, "reserva", "reservas")}
                    </small>
                  </span>
                  <button
                    className="small-action"
                    aria-label={"Resolver " + m.title}
                    onClick={() => manage(m.id)}
                  >
                    Resolver
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
        <details className="inline-guide staff-guide">
          <summary>Como conduzir uma missão pela plataforma?</summary>
          <p>
            1. Publique o contrato com data, vagas, níveis e dificuldade. 2.
            Consulte os participantes em Gerenciar contrato e revise suas
            fichas. 3. Após a sessão, registre o resultado, a presença, o PEG e
            o ouro de cada participante. O encerramento distribui as recompensas
            e cria o relatório em Crônicas; não pode ser repetido.
          </p>
        </details>
        <FormBox
          title="Publicar nova missão"
          busy={busy}
          submit="Publicar contrato"
          onSubmit={(e) =>
            submit(
              e,
              "mission_create",
              (d) => ({
                title: field(d, "title"),
                description: field(d, "description"),
                starts_at: new Date(field(d, "starts_at")).toISOString(),
                duration_minutes: n(d, "duration"),
                capacity: n(d, "capacity"),
                ...levelBody(d),
                difficulty: n(d, "difficulty"),
                theme: field(d, "theme"),
                hotmart_url: field(d, "hotmart_url"),
                art: n(d, "art"),
              }),
              "Missão publicada em Contratos.",
            )
          }
        >
          <div className="portal-form-grid">
            <label>
              Título
              <input required name="title" maxLength={120} />
            </label>
            <label>
              Data e horário (fuso do dispositivo)
              <input type="datetime-local" name="starts_at" required />
            </label>
            <SessionLevelField missions={data.missions} />
            <label>
              Dificuldade
              <Select
                name="difficulty"
                options={difficulty
                  .slice(1)
                  .map((d, i) => [String(i + 1), d + " · " + (i + 1) + " PEG"])}
              />
            </label>
            <label>
              Vagas
              <input
                type="number"
                name="capacity"
                min={1}
                max={6}
                defaultValue={6}
                required
              />
            </label>
            <label>
              Duração em minutos
              <input
                type="number"
                name="duration"
                min={30}
                max={720}
                defaultValue={240}
                required
              />
            </label>
            <label>
              Tema
              <input
                name="theme"
                required
                defaultValue="Exploração"
                maxLength={80}
              />
            </label>
            <label>
              Arte
              <Select
                name="art"
                options={[
                  ["0", "Cidade"],
                  ["1", "Fortaleza"],
                  ["2", "Floresta"],
                  ["3", "Biblioteca"],
                  ["4", "Mercado"],
                  ["7", "Crônicas"],
                ]}
                defaultValue="1"
              />
            </label>
            <label>
              Link Hotmart (opcional)
              <input
                type="url"
                name="hotmart_url"
                placeholder="https://pay.hotmart.com/…"
              />
            </label>
          </div>
          <label>
            Sinopse
            <textarea name="description" required rows={4} maxLength={5000} />
          </label>
        </FormBox>
        <section className="dash-card review-desk">
          <h3>Registros de aventureiros para revisão</h3>
          <p>
            Confirme as fichas dos participantes conforme as regras adotadas
            pela Guilda. A aprovação é manual.
          </p>
          {data.characters
            .filter(
              (c) =>
                c.sheet_review !== "approved" &&
                (admin ||
                  data.reservations.some(
                    (r) =>
                      r.character_id === c.id &&
                      ["reserved", "attended"].includes(r.status) &&
                      data.missions.some(
                        (m) => m.id === r.mission_id && m.gm_id === uid,
                      ),
                  )),
            )
            .map((c) => (
              <div className="portal-news" key={c.id}>
                <strong>
                  {c.name} · Nível {c.level}
                </strong>
                <small>{reviewLabel[c.sheet_review]}</small>
                <details>
                  <summary>Consultar ficha de regras</summary>
                  <p>
                    {c.ancestry} · {c.class_name} · {c.subclass} ·{" "}
                    {c.background}
                  </p>
                  <p>
                    {c.abilities
                      .map(
                        (v, i) =>
                          ["FOR", "DES", "CON", "INT", "SAB", "CAR"][i] +
                          ": " +
                          v,
                      )
                      .join(" · ")}
                  </p>
                  {sheetFields.map(([k, l]) => (
                    <p className="preserve" key={k}>
                      <strong>{l}</strong>{" "}
                      {c.sheet_details?.[k] || "Não registrado"}
                    </p>
                  ))}
                  <p className="preserve">{c.sheet_notes}</p>
                </details>
                <SheetReview char={c} busy={busy} ask={ask} act={act} />
              </div>
            ))}
          {!data.characters.some(
            (c) =>
              c.sheet_review !== "approved" &&
              (admin ||
                data.reservations.some(
                  (r) =>
                    r.character_id === c.id &&
                    ["reserved", "attended"].includes(r.status) &&
                    data.missions.some(
                      (m) => m.id === r.mission_id && m.gm_id === uid,
                    ),
                )),
          ) && <Empty>Nenhuma ficha aguardando revisão.</Empty>}
        </section>
        <h2 className="portal-section-title">
          Contratos sob sua responsabilidade
        </h2>
        <div className="portal-grid">
          {managed.map((m) => (
            <MissionCard m={m} key={m.id}>
              {m.status === "open" ? (
                <>
                  <button className="small-action" onClick={() => manage(m.id)}>
                    Gerenciar contrato
                  </button>
                  <button
                    type="button"
                    className="dash-action"
                    onClick={() => setVtt({ id: m.id, mode: "gm" })}
                  >
                    Abrir painel da mesa virtual
                  </button>
                </>
              ) : (
                <>
                  <span className="portal-tag">
                    {m.status === "canceled" ? "Cancelada" : "Encerrada"}
                  </span>
                  {fixable(m).length > 0 && (
                    <button
                      className="small-action"
                      aria-label={"Corrigir falta em " + m.title}
                      onClick={() => manage(m.id)}
                    >
                      Corrigir falta
                    </button>
                  )}
                </>
              )}
              {chat && m.gm_id === uid && (
                <Link
                  className="small-action ln-chat-link"
                  to={"/contratos/" + encodeURIComponent(m.id) + "#conversa"}
                  aria-label={"Abrir a conversa de " + m.title}
                >
                  Abrir a conversa
                </Link>
              )}
            </MissionCard>
          ))}
        </div>
        {mission && absences.length > 0 && (
          <div
            key={mission.id + absences.length}
            ref={panel}
            tabIndex={-1}
            role="region"
            aria-label={"Corrigir falta — " + mission.title}
            style={{ scrollMarginTop: 88 }}
          >
            <AbsenceFix
              mission={mission}
              absences={absences}
              characters={data.characters}
              busy={busy}
              onFix={(reservation_id, reason) =>
                void act(
                  "absence_fix",
                  { reservation_id, reason },
                  "Falta corrigida: a presença está registrada.",
                )
              }
            />
          </div>
        )}
        {mission && mission.status === "open" && (
          <div
            // Outro contrato, formulários novos: o relato de um nunca vai para outro.
            key={mission.id}
            ref={panel}
            tabIndex={-1}
            role="region"
            aria-label={"Gerenciar contrato — " + mission.title}
            style={{ scrollMarginTop: 88 }}
          >
            {notStarted && (
              <section className="dash-card mission-manager">
                <h3>Gerenciar — {mission.title}</h3>
                <p>
                  {waitingCount
                    ? waitingCount +
                      " " +
                      plural(waitingCount, "aventureiro", "aventureiros") +
                      " aguardando vaga."
                    : "Nenhum aventureiro aguardando vaga."}
                </p>
                <p>
                  {mission.booked
                    ? mission.booked +
                      " " +
                      plural(mission.booked, "reserva ativa", "reservas ativas")
                    : "Nenhuma reserva ativa"}
                  .{" "}
                  {mission.booked
                    ? "Datas e condições ficam protegidas enquanto houver reservas."
                    : "Contrato disponível para edição."}
                </p>
                <button
                  className="small-action"
                  disabled={mission.booked > 0}
                  onClick={() =>
                    setEditing(editing === mission.id ? "" : mission.id)
                  }
                >
                  Editar contrato
                </button>
                {editing === mission.id && (
                  <FormBox
                    title="Editar contrato"
                    submit="Salvar alterações"
                    busy={busy}
                    onSubmit={(e) =>
                      submit(e, "mission_edit", (d) => ({
                        id: mission.id,
                        title: field(d, "title"),
                        description: field(d, "description"),
                        starts_at: new Date(
                          field(d, "starts_at"),
                        ).toISOString(),
                        duration_minutes: n(d, "duration"),
                        capacity: n(d, "capacity"),
                        ...levelBody(d, mission.band),
                        difficulty: n(d, "difficulty"),
                        theme: field(d, "theme"),
                        hotmart_url: field(d, "hotmart_url"),
                        art: mission.art,
                      }))
                    }
                  >
                    <div className="portal-form-grid">
                      <label>
                        Título
                        <input
                          name="title"
                          defaultValue={mission.title}
                          required
                          maxLength={120}
                        />
                      </label>
                      <label>
                        Data e hora local
                        <input
                          type="datetime-local"
                          name="starts_at"
                          defaultValue={localDate(mission.starts_at)}
                          required
                        />
                      </label>
                      <label>
                        Vagas
                        <input
                          type="number"
                          name="capacity"
                          min={1}
                          max={6}
                          defaultValue={mission.capacity}
                          required
                        />
                      </label>
                      <label>
                        Duração
                        <input
                          type="number"
                          name="duration"
                          min={30}
                          max={720}
                          defaultValue={mission.duration_minutes}
                          required
                        />
                      </label>
                      <SessionLevelField
                        missions={data.missions}
                        mission={mission}
                      />
                      <label>
                        Dificuldade
                        <Select
                          name="difficulty"
                          options={difficulty
                            .slice(1)
                            .map((d, i) => [String(i + 1), d])}
                          defaultValue={String(mission.difficulty)}
                        />
                      </label>
                      <label>
                        Tema
                        <input
                          name="theme"
                          defaultValue={mission.theme}
                          maxLength={80}
                        />
                      </label>
                      <label>
                        Hotmart
                        <input
                          type="url"
                          name="hotmart_url"
                          defaultValue={mission.hotmart_url || ""}
                        />
                      </label>
                    </div>
                    <label>
                      Sinopse
                      <textarea
                        name="description"
                        defaultValue={mission.description}
                        required
                        maxLength={5000}
                        rows={4}
                      />
                    </label>
                  </FormBox>
                )}
                <FormBox
                  title="Cancelar expedição"
                  submit="Solicitar cancelamento"
                  busy={busy}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const reason = field(
                      new FormData(e.currentTarget),
                      "reason",
                    );
                    ask(
                      "Cancelar contrato",
                      <p>
                        O contrato será cancelado e as reservas liberadas.
                        Créditos gastos do ciclo atual serão restituídos.
                        Motivo: {reason}
                      </p>,
                      () =>
                        void act(
                          "mission_cancel",
                          { id: mission.id, reason },
                          "Contrato cancelado e reservas liberadas.",
                        ),
                    );
                  }}
                >
                  <label>
                    Motivo
                    <textarea name="reason" rows={2} required maxLength={500} />
                  </label>
                </FormBox>
              </section>
            )}
            {sessionInfo && (
              <SessionInfoEditor
                uid={uid}
                role={profile.role}
                mission={mission}
                busy={busy}
                onSave={(body) =>
                  void act(
                    "session_info_set",
                    { mission_id: mission.id, ...body },
                    "Informações da sessão salvas.",
                  )
                }
              />
            )}
            {admin && !notStarted && (
              <SessionNotHeld
                mission={mission}
                reservations={participants}
                busy={busy}
                support={support.data}
                onCancel={(reason) =>
                  void act(
                    "mission_cancel",
                    { id: mission.id, reason },
                    "Contrato cancelado: a sessão não aconteceu.",
                  )
                }
              />
            )}
            <CloseMission
              mission={mission}
              participants={participants}
              characters={data.characters}
              busy={busy}
              support={support.data}
              onRecheck={() => void support.refetch()}
              onClose={(body) =>
                void act(
                  "mission_close",
                  body,
                  "Missão encerrada. Presenças e recompensas registradas.",
                )
              }
            />
          </div>
        )}
      </>
    );
  }
  return <Empty>Área restrita ou indisponível.</Empty>;
}
