// Development-only fixture: no real network requests, credentials or member data.
import { currentCycle, peg as pegByLevel } from "../lib/rules.ts";
import { PLANS } from "../lib/account.ts";
import { messageText as visibleText } from "../lib/messages.ts";
import { rulesProblem, slotOf } from "../lib/itemEffects.ts";
import { srdEffects } from "../lib/srd/items.ts";
import { SELL_PERCENT } from "../lib/market.ts";
import { buildProblem, playProblem } from "../lib/sheetBuild.ts";
import { createTableRolls, type TableChar } from "./mockVttRolls.ts";
export function createMockSupabase() {
  const marker = "THAL_MAREN_DEV_FIXTURE";
  type Row = Record<string, any>;
  const params = new URLSearchParams(location.search);
  const scenario =
    params.get("mock") || sessionStorage.getItem(marker) || "player";
  let role =
    scenario === "gm" ||
    scenario === "r3_gm" ||
    scenario === "c4_gm" ||
    scenario === "c5_gm" ||
    scenario === "c7_gm" ||
    scenario === "c8_gm" ||
    scenario === "c9_gm" ||
    scenario === "c11_gm" ||
    scenario === "c16_gm" ||
    scenario === "c17_gm" ||
    scenario === "c23_gm" ||
    ["r4_gm", "r4_gm_reward", "r4_gm_no_credits", "r4_gm_past_due"].includes(
      scenario,
    )
      ? "gm"
      : [
            "admin",
            "admin_conflict",
            "c4_admin",
            "c5_admin",
            "c5_absence_fix",
            "c5_absences_on_admin",
            "c6_admin",
            "c9_admin",
            "c10_admin",
            "c11_admin",
            "c11_admin_party",
            "prod_admin",
            "c17_admin",
            "c20_admin",
            "c19_admin",
            "c19_no_migration",
            "c21_admin",
          ].includes(scenario)
        ? "admin"
        : scenario === "super_admin" ||
            scenario === "r3_super_admin" ||
            scenario === "c8_super_admin" ||
            scenario === "c17_super_admin" ||
            scenario === "c19_super_admin" ||
            scenario.startsWith("c4_super")
          ? "super_admin"
          : "player";
  const isStaffScenario = role !== "player";
  // Mirrors private.guild_absence_limit(): off by default, as delivered.
  const absenceLimit = scenario.startsWith("c5_absences_on") ? 3 : null;
  let logged = scenario !== "login";
  // c4_super_*: banco com a migração do segundo fator obrigatório já aplicada.
  const mfaEnforced = scenario.startsWith("c4_super");
  let enrolled = scenario === "mfa" || scenario === "c4_super_mfa",
    verified = false,
    enrolling = false;
  const mockFactor = {
    id: "mock-factor",
    friendly_name: "Autenticador de teste",
    factor_type: "totp",
    status: "verified",
  };
  const extended = scenario.startsWith("r3") || params.get("r3") === "1";
  const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 350));
  sessionStorage.setItem(marker, scenario);
  const uid = "mock-player",
    gm = "mock-gm";
  const today = new Date();
  const date = (days: number) =>
    new Date(
      Date.UTC(
        today.getUTCFullYear(),
        today.getUTCMonth(),
        today.getUTCDate() + days,
        21,
      ),
    ).toISOString();
  const mockRequests: string[] = [];
  const mockActions: Row[] = [];
  Object.defineProperty(window, "__guildMockActions", {
    value: mockActions,
    configurable: true,
  });
  Object.defineProperty(window, "__guildMockRequests", {
    value: mockRequests,
    configurable: true,
  });
  const details = {
    hp_current: "18",
    hp_max: "22",
    armor_class: "15",
    initiative: "+2",
    speed: "9 m",
    skills: "Percepção, Atletismo",
    equipment: "Espada longa, mochila",
  };
  const character = (
    id: string,
    name: string,
    level: number,
    review: string,
    owner_id = uid,
  ): Row => ({
    id,
    owner_id,
    name,
    level,
    ancestry: "Humano",
    class_name: "Guerreiro",
    bio: "Viaja pelas estradas antigas em busca de respostas.",
    abilities: [15, 14, 13, 12, 10, 8],
    peg: level === 2 ? 8 : 0,
    gold_cp: 12500,
    background: "Soldado",
    subclass: "",
    sheet_notes: "",
    sheet_details: { ...details },
    sheet_review: review,
    // Banco ainda sem a migração do ciclo 7: as colunas não existem.
    ...(scenario === "c7_no_migration"
      ? {}
      : { ability_increases: {}, review_comment: null }),
    created_at: date(-10),
  });
  const characters = [
    character("mock-char-1", "Aldric Vale", 2, "approved"),
    character("mock-char-2", "Lyra Brumavento", 1, "pending"),
  ];
  const mission = (
    id: string,
    title: string,
    difficulty: number,
    days: number,
    booked: number,
    status = "open",
  ): Row => ({
    id,
    gm_id: gm,
    title,
    description:
      "Investigue os sinais estranhos na estrada e conduza os viajantes em segurança até o abrigo.",
    starts_at: date(days),
    duration_minutes: 180,
    capacity: 4,
    booked,
    band: 1,
    session_level: null,
    difficulty,
    theme: "Exploração",
    hotmart_url: null,
    art: difficulty,
    status,
    cancel_reason: null,
  });
  const missions = [
    mission("mock-mission-1", "A Ponte das Sombras", 1, 2, 1),
    mission("mock-mission-2", "Ecos da Floresta", 2, 4, 2),
    mission("mock-mission-3", "Ruínas de Pedra Negra", 3, 5, 4),
    mission("mock-mission-4", "O Juramento do Abismo", 4, 6, 0),
    mission("mock-mission-5", "A Patrulha Perdida", 1, -4, 3, "closed"),
    mission("mock-mission-6", "O Farol Esquecido", 2, -1, 0),
  ];
  if (scenario.startsWith("r2")) {
    characters.push({
      ...character("mock-char-3", "Serena da Névoa", 5, "changes_requested"),
      ancestry: "Elfa",
      class_name: "Patrulheira",
      sheet_details: {
        ...details,
        skills:
          "ACROBACIA; Furtividade (especialista); trilha antiga +4, vantagem em ruínas",
        saving_throws: "DESTREZA, SAB; resistência a gelo",
        features: "Visão no escuro. Conhecimento das trilhas.",
      },
    });
    missions[0].starts_at = new Date(
      today.getTime() + (scenario === "r2_ongoing" ? -3600000 : 24 * 3600000),
    ).toISOString();
    missions.push(
      mission("mock-mission-7", "Guardas do Portão", 2, 5, 4),
      mission("mock-mission-8", "A Torre Vigia", 1, 6, 1),
      {
        ...mission("mock-mission-9", "O Último Fôlego", 3, 1, 1),
        starts_at: new Date(today.getTime() + 24 * 3600000).toISOString(),
      },
      {
        ...mission("mock-mission-10", "O Vale Silencioso", 2, 3, 0, "canceled"),
        cancel_reason: "O mestre precisou remarcar a expedição.",
      },
      {
        ...mission("mock-mission-11", "O Santuário de Cristal", 3, 5, 2),
        band: 5,
      },
      mission("mock-mission-12", "As Cinzas do Forte", 2, -1, 2),
    );
    characters[0].sheet_details = {
      ...details,
      saving_throws: "Força, Constituição",
      skills: "Percepção, Atletismo, Furtividade (especialista), História",
      features: "Segundo Fôlego, estilo de luta: defesa.",
      languages: "Comum, Élfico",
      proficiencies: "Armas marciais, armaduras pesadas",
      spells: "",
      personality: "Leal à sua companhia.",
    };
  }
  const items = [
    "Espada longa",
    "Escudo de carvalho",
    "Poção de cura",
    "Mochila de viagem",
    "Amuleto da aurora",
    "Minério de prata",
  ].map((name, i) => ({
    id: "mock-item-" + i,
    name,
    category: [
      "Armas",
      "Armaduras",
      "Consumíveis",
      "Equipamentos",
      "Itens mágicos",
      "Materiais",
    ][i],
    description: "Mercadoria registrada pelos comerciantes da Guilda.",
    price_cp: (i + 1) * 500,
    stock: 5 + i,
    discount: i === 2 ? 10 : 0,
    art: i,
  }));
  const members = [
    { id: uid, display_name: "Guilherme", role: "player" },
    { id: gm, display_name: "Mestre Eridan", role: "gm" },
  ];
  const staffRole = (name: string) =>
    ["gm", "admin", "super_admin"].includes(name);
  const newSubscription = (owner_id: string, ownerRole = "player"): Row => ({
    owner_id,
    plan: staffRole(ownerRole) ? "lendario" : null,
    status: "active",
    current_period_end: null,
    provider: staffRole(ownerRole) ? "staff" : null,
    provider_ref: null,
    updated_at: today.toISOString(),
  });
  const rows: Record<string, Row[]> = {
    profiles: [
      {
        id: uid,
        display_name: "Guilherme",
        role: scenario === "invalid_profile" ? "invalid" : role,
        created_at: date(-10),
      },
      members[1],
    ],
    guild_subscriptions: members.map((member) =>
      newSubscription(member.id, member.id === uid ? role : member.role),
    ),
    guild_characters: characters,
    guild_missions: missions,
    guild_reservations: [
      {
        id: "mock-res-1",
        mission_id: missions[0].id,
        owner_id: uid,
        character_id: characters[0].id,
        status: "reserved",
        peg_awarded: 0,
        gold_awarded_cp: 0,
      },
    ],
    guild_items: items,
    guild_lore: [
      "A Fortaleza de Thal’Maren",
      "Eridan, o Vigia",
      "A Ordem da Lanterna",
    ].map((title, i) => ({
      id: "mock-lore-" + i,
      title,
      category: ["Locais", "NPCs", "Facções"][i],
      body: "Registro mantido pelos escribas da Guilda desde as primeiras expedições ao norte.",
      art: i,
      created_at: date(-i),
    })),
    guild_rumors: [
      {
        id: "mock-rumor-1",
        author_id: uid,
        title: "Luzes na colina",
        body: "Mercadores viram pequenas luzes ao cair da noite.",
        status: "Rumor",
        created_at: date(-1),
      },
      {
        id: "mock-rumor-2",
        author_id: gm,
        title: "Estrada reaberta",
        body: "A patrulha confirmou a segurança da estrada.",
        status: "Confirmado",
        created_at: date(-2),
      },
    ],
    guild_reports: [
      {
        mission_id: missions[4].id,
        result: "Sucesso",
        narrative: "A patrulha retornou em segurança.",
        created_at: date(-4),
      },
    ],
    guild_credits: [
      {
        owner_id: uid,
        cycle: currentCycle(),
        balance: 20,
        unlimited: false,
      },
    ],
    guild_inventory: [
      { character_id: characters[0].id, item_id: items[0].id, quantity: 1 },
    ],
    guild_events: [],
    guild_purchases: [],
    guild_ledger: [],
    guild_waitlist: [],
    guild_notifications: [
      {
        id: "mock-note-1",
        kind: "reservation",
        message: "Sua reserva em A Ponte das Sombras foi confirmada.",
        target_id: missions[0].id,
        read_at: null,
        created_at: date(-1),
      },
      {
        id: "mock-note-2",
        kind: "reward",
        message: "Sua ficha foi aprovada pelo mestre.",
        target_id: characters[0].id,
        read_at: null,
        created_at: date(-2),
      },
    ],
    account_admin_audit: [],
  };
  if (scenario.startsWith("r2")) {
    for (const [id, status, peg_awarded] of [
      ["5", "attended", 1],
      ["8", "reserved", 0],
      ["9", "reserved", 0],
      ["12", "reserved", 0],
    ] as const) {
      rows.guild_reservations.push({
        id: "mock-res-" + id,
        mission_id: "mock-mission-" + id,
        owner_id: uid,
        character_id: characters[0].id,
        status,
        peg_awarded,
        gold_awarded_cp: status === "attended" ? 5000 : 0,
      });
    }
    rows.guild_waitlist.push({
      id: "mock-wait-7",
      owner_id: uid,
      mission_id: "mock-mission-7",
      character_id: characters[0].id,
      status: "waiting",
    });
    // A seat opened for someone in the queue, whose character can level up.
    if (scenario === "r2_vacancy") {
      missions.find((m) => m.id === "mock-mission-7")!.booked = 3;
      characters[0].peg = 14;
    }
    if (scenario === "r2_no_credits") rows.guild_credits[0].balance = 0;
    if (scenario === "r2_no_character") {
      rows.guild_characters = [];
      rows.guild_reservations = [];
      rows.guild_waitlist = [];
    }
  }
  if (extended) {
    items[0].description =
      "Espada de aço com empunhadura de couro. Uma lâmina robusta para jornadas nas estradas.";
    items[1].description =
      "Escudo de carvalho reforçado em ferro. Proteção para a linha de frente.";
    items[2].description =
      "Frasco de poção revitalizante. Ideal para longas expedições.";
    items[3].stock = 0;
    if (scenario === "r3_last_stock") items[0].stock = 1;
    items[4].price_cp = 25000;
    items[5].description = "Fragmento de minério para artesãos e ferreiros.";
    rows.guild_lore[0].body =
      "A fortaleza guarda os caminhos do norte há gerações. ERIDAN, O VIGIA observa as muralhas, enquanto A Ordem da Lanterna mantém os portões.\n\n> Toda estrada começa com uma luz.\n\nOs escribas guardam os relatos de cada estação e recebemos viajantes de terras distantes.";
    rows.guild_lore.push(
      {
        id: "mock-lore-3",
        title: "A ponte antiga",
        category: "Locais",
        body: "A ponte liga a velha estrada à fortaleza.",
        art: 2,
        created_at: date(-3),
      },
      {
        id: "mock-lore-4",
        title: "Corvos das ruínas",
        category: "Bestiário",
        body: "Aves que espreitam as ruínas ao amanhecer.",
        art: 2,
        created_at: date(-4),
      },
    );
    rows.guild_rumors.push({
      id: "mock-rumor-3",
      author_id: gm,
      title: "O mapa desaparecido",
      body: "Diziam que o mapa revelava um atalho sob a montanha. A investigação não encontrou evidências.",
      status: "Contestado",
      created_at: date(-3),
    });
    const past = [
      mission("mock-r3-partial", "A travessia do vale", 2, -12, 3, "closed"),
      mission("mock-r3-fail", "As ruínas esquecidas", 3, -37, 4, "closed"),
      mission("mock-r3-other", "A noite sem estrelas", 1, -39, 2, "closed"),
    ];
    missions.push(...past);
    rows.guild_reports.push(
      {
        mission_id: past[0].id,
        result: "Sucesso parcial",
        narrative:
          "A companhia atravessou o vale ao anoitecer.\n\nAinda assim, parte dos suprimentos ficou para trás e a estrada precisará ser patrulhada novamente.",
        created_at: date(-12),
      },
      {
        mission_id: past[1].id,
        result: "Fracasso",
        narrative:
          "A expedição retornou sem recuperar o artefato.\n\nO mestre registrou uma nova investigação para a Guilda.",
        created_at: date(-37),
      },
      {
        mission_id: past[2].id,
        result: "Outro",
        narrative: "A expedição foi registrada pelos escribas.",
        created_at: date(-39),
      },
    );
    rows.guild_notifications.push(
      {
        id: "mock-note-3",
        kind: "vacancy",
        message: "Abriu uma vaga em Ecos da Floresta.",
        target_id: missions[1].id,
        read_at: null,
        created_at: new Date().toISOString(),
      },
      {
        id: "mock-note-4",
        kind: "cancellation",
        message: "O contrato foi cancelado pelo mestre.",
        target_id: missions[2].id,
        read_at: date(-2),
        created_at: date(-2),
      },
      {
        id: "mock-note-5",
        kind: "reward",
        message: "Uma nova recompensa foi registrada.",
        target_id: null,
        read_at: date(-12),
        created_at: date(-12),
      },
    );
    if (scenario === "r3_art") {
      rows.guild_reports = Array.from({ length: 8 }, (_, i) => {
        const entry: Row = {
          ...mission("mock-r3-art-" + i, "Arte " + i, 1, -i, 1, "closed"),
          art: i,
        };
        missions.push(entry);
        return {
          mission_id: entry.id,
          result: "Sucesso",
          narrative:
            "Expedição registrada para verificar o recorte do quadro " +
            i +
            ".",
          created_at: date(-i),
        };
      });
    }
    if (scenario === "r3_empty")
      for (const key of [
        "guild_items",
        "guild_lore",
        "guild_rumors",
        "guild_reports",
        "guild_notifications",
      ])
        rows[key] = [];
    if (scenario === "r3_no_character") rows.guild_characters = [];
  }
  if (scenario.startsWith("r4")) {
    const isGM = role === "gm";
    const displayName = isGM ? "Gus Califoni" : "Mira Solano";
    Object.assign(rows.profiles[0], { display_name: displayName });
    Object.assign(members[0], { display_name: displayName, role });
    Object.assign(rows.guild_subscriptions[0], {
      plan: isGM ? "lendario" : "explorador",
      current_period_end: isGM
        ? null
        : date(scenario === "r4_past_due" ? -6 : 25),
      status: ["r4_past_due", "r4_gm_past_due"].includes(scenario)
        ? "past_due"
        : scenario === "r4_canceled"
          ? "canceled"
          : "active",
    });
    rows.guild_credits[0].balance = 3;
    if (scenario === "r4_gm_no_credits") rows.guild_credits = [];
    // Keep the historical reservation independently cancellable (>48 hours).
    missions[0].starts_at = new Date(
      today.getTime() + 5 * 86400000,
    ).toISOString();
    if (isGM) {
      missions[3].gm_id = uid;
      missions[3].title = "A Torre Afundada";
    }
    if (scenario === "r4_gm_reward") {
      // Deliberately inconsistent historical fixture for the server rejection check.
      missions[3].starts_at = date(-1);
      missions[3].booked = 1;
      rows.guild_reservations.push({
        id: "mock-r4-own-old",
        owner_id: uid,
        character_id: characters[0].id,
        mission_id: missions[3].id,
        status: "reserved",
        peg_awarded: 0,
        gold_awarded_cp: 0,
      });
    }
    if (scenario === "r4_notices") {
      rows.guild_notifications = [
        [
          "reservation",
          "Sua reserva em A Ponte das Sombras foi confirmada.",
          missions[0].id,
        ],
        ["cancellation", "Sua reserva foi cancelada.", missions[1].id],
        ["vacancy", "Abriu uma vaga em Ruínas de Pedra Negra.", missions[2].id],
        ["reward", "Sua recompensa foi registrada.", characters[0].id],
        ["level", "Seu personagem pode subir de nível.", characters[0].id],
        ["purchase", "O escudo foi entregue na mochila.", characters[0].id],
        ["sheet", "O mestre revisou a ficha.", characters[0].id],
        ["unknown", "A Guilda tem um aviso.", null],
      ].map(([kind, message, target_id], i) => ({
        id: "r4-notice-" + i,
        kind,
        message,
        target_id,
        read_at: i < 3 ? null : date(-i),
        created_at: date(-i),
      }));
      rows.guild_purchases = Array.from({ length: 12 }, (_, i) => ({
        id: "r4-purchase-" + i,
        character_id: characters[0].id,
        item_id: items[i % items.length].id,
        price_cp: items[i % items.length].price_cp,
        created_at: date(-i),
      }));
      rows.guild_purchases.push({
        id: "r4-purchase-other",
        character_id: characters[1].id,
        item_id: items[0].id,
        price_cp: 9999,
        created_at: date(0),
      });
      const interrupted = mission(
        "r4-interrupted",
        "A travessia interrompida",
        2,
        -5,
        3,
        "closed",
      );
      missions.push(interrupted);
      rows.guild_reports.push({
        mission_id: interrupted.id,
        result: "Interrompida",
        narrative: "A companhia interrompeu a expedição e retornou à Guilda.",
        created_at: date(-5),
      });
    }
    if (scenario === "r4_missing_subscription")
      rows.guild_subscriptions = rows.guild_subscriptions.filter(
        (row) => row.owner_id !== uid,
      );
  }
  // Ciclo 4, crédito do mês: assinante sem lançamento, e os casos que não geram.
  if (scenario.startsWith("c4_month")) {
    const kind = scenario.slice("c4_month_".length);
    Object.assign(rows.guild_subscriptions[0], {
      plan:
        kind === "no_plan"
          ? null
          : kind === "unlimited"
            ? "lendario"
            : "explorador",
      status: ["past_due", "canceled"].includes(kind) ? kind : "active",
      current_period_end: date(kind === "expired" ? -2 : 25),
    });
    rows.guild_credits = [];
    if (kind === "manual_zero")
      rows.guild_credits.push({
        owner_id: uid,
        cycle: currentCycle(),
        balance: 0,
        unlimited: false,
      });
  }
  // Ciclo 4, staff: contratos vencidos com reservas de outros jogadores.
  if (scenario === "c4_gm" || scenario === "c4_admin") {
    const lastMonth = currentCycle(
      Date.parse(currentCycle() + "T12:00:00Z") - 5 * 86400000,
    );
    for (const [id, display_name, plan] of [
      ["mock-c4-ayla", "Ayla Ventobravo", "explorador"],
      ["mock-c4-bento", "Bento Rocha", "aventureiro"],
    ]) {
      const member = { id, display_name, role: "player" };
      members.push(member);
      rows.profiles.push({ ...member, created_at: date(-20) });
      rows.guild_subscriptions.push({ ...newSubscription(id), plan });
      rows.guild_characters.push(
        character(id + "-char", display_name.split(" ")[0], 2, "approved", id),
      );
    }
    const past: Row[] = [
      // Terminou ontem.
      {
        ...mission("mock-c4-past", "A Vigília que Não Houve", 2, -1, 2),
        starts_at: new Date(today.getTime() - 24 * 3600000).toISOString(),
      },
      // Começou há uma hora e dura três.
      {
        ...mission("mock-c4-ongoing", "O Cerco em Curso", 2, 0, 1),
        starts_at: new Date(today.getTime() - 3600000).toISOString(),
      },
    ];
    if (scenario === "c4_gm") for (const m of past) m.gm_id = uid;
    missions.push(...past);
    const booking = (
      id: string,
      mission_id: string,
      owner_id: string,
      cycle: string,
    ) =>
      rows.guild_reservations.push({
        id,
        mission_id,
        owner_id,
        character_id: owner_id + "-char",
        cycle,
        spent: true,
        status: "reserved",
        peg_awarded: 0,
        gold_awarded_cp: 0,
      });
    booking("mock-c4-res-1", "mock-c4-past", "mock-c4-ayla", currentCycle());
    // Reservou no mês anterior: o crédito não volta.
    booking("mock-c4-res-2", "mock-c4-past", "mock-c4-bento", lastMonth);
    booking("mock-c4-res-3", "mock-c4-ongoing", "mock-c4-bento", lastMonth);
    // Ayla já gastou 1 dos 4 do mês; Bento ainda não tem lançamento.
    rows.guild_credits.push({
      owner_id: "mock-c4-ayla",
      cycle: currentCycle(),
      balance: 3,
      unlimited: false,
    });
  }
  // Ciclo 5, mural: nível da sessão, ficha pronta e faltas do mês.
  if (scenario.startsWith("c5_")) {
    // Now, but never before the turn of the month: always a session of this month.
    const thisMonth = new Date(
      Math.max(
        today.getTime() - 3 * 3600000,
        Date.parse(currentCycle() + "T03:00:00Z"),
      ),
    ).toISOString();
    const absence = (owner_id: string, character_id: string, n: number) => {
      const past: Row = {
        ...mission("mock-c5-missed-" + n, "Mesa Perdida " + n, 1, 0, 1),
        starts_at: thisMonth,
        status: "closed",
      };
      missions.push(past);
      rows.guild_reservations.push({
        id: "mock-c5-absent-" + n,
        mission_id: past.id,
        owner_id,
        character_id,
        status: "absent",
        absent_at: today.toISOString(),
        peg_awarded: 0,
        gold_awarded_cp: 0,
      });
    };
    if (isStaffScenario) {
      // Fila com um personagem de cada nível; Ayla já faltou duas vezes neste mês.
      const queued: Row = {
        ...mission("mock-c5-queue", "O Pacto das Cinzas", 2, 5, 0),
        band: 1,
        session_level: 3,
      };
      const closing: Row = {
        ...mission("mock-c5-closing", "A Última Vigília", 2, 0, 1),
        starts_at: thisMonth,
      };
      if (role === "gm") queued.gm_id = closing.gm_id = uid;
      missions.push(queued, closing);
      for (const [id, display_name, level] of [
        ["mock-c5-ayla", "Ayla Ventobravo", 2],
        ["mock-c5-bento", "Bento Rocha", 4],
      ] as const) {
        const member = { id, display_name, role: "player" };
        members.push(member);
        rows.profiles.push({ ...member, created_at: date(-20) });
        rows.guild_subscriptions.push({
          ...newSubscription(id),
          plan: "explorador",
        });
        rows.guild_characters.push(
          character(
            id + "-char",
            display_name.split(" ")[0],
            level,
            "pending",
            id,
          ),
        );
        rows.guild_waitlist.push({
          id: id + "-wait",
          owner_id: id,
          mission_id: queued.id,
          character_id: id + "-char",
          status: "waiting",
        });
      }
      rows.guild_reservations.push({
        id: "mock-c5-res-closing",
        mission_id: closing.id,
        owner_id: "mock-c5-ayla",
        character_id: "mock-c5-ayla-char",
        status: "reserved",
        peg_awarded: 0,
        gold_awarded_cp: 0,
      });
      absence("mock-c5-ayla", "mock-c5-ayla-char", 1);
      absence("mock-c5-ayla", "mock-c5-ayla-char", 2);
      // A própria falta do ADM, que ele não pode corrigir.
      if (scenario === "c5_absence_fix") absence(uid, characters[0].id, 3);
    } else {
      // Aldric é nível 2: cabe no 2 e na fila do 3, não no 5. Lyra não tem ficha pronta.
      missions[1].session_level = 2;
      missions[2].session_level = 3;
      Object.assign(missions[3], { session_level: 5, band: 5 });
      characters[1].sheet_details = {};
      if (scenario === "c5_sheet")
        characters[0].sheet_details = { ...details, hp_current: "" };
      const absences =
        scenario === "c5_absences_on"
          ? 3
          : Number(
              scenario.match(/^c5_(?:absent|absences_on)_(\d)$/)?.[1] ?? 0,
            );
      for (let n = 1; n <= absences; n++) absence(uid, characters[0].id, n);
      if (absenceLimit && absences >= absenceLimit - 1)
        rows.guild_notifications.push({
          id: "mock-c5-notice",
          owner_id: uid,
          kind: "notice",
          message:
            absences === 2
              ? "Falta registrada em Mesa Perdida 2. É a 2ª neste mês: com mais uma, novas reservas ficam bloqueadas até o mês que vem."
              : "Falta registrada em Mesa Perdida 3. É a 3ª neste mês: novas reservas voltam no mês que vem. As que você já tem continuam valendo.",
          target_id: "mock-c5-missed-" + absences,
          read_at: null,
          created_at: today.toISOString(),
        });
      // Reserva ainda cancelável, para conferir que o bloqueio não a afeta.
      missions[0].starts_at = date(5);
    }
  }
  // Ciclo 7, personagem: aumentos de atributo e comentário da revisão.
  if (scenario === "c7_abilities")
    // Nível 8 com o aumento do 4 aplicado; faltam a raça e o do 8.
    Object.assign(characters[0], {
      level: 8,
      peg: 84,
      abilities: [17, 14, 13, 12, 10, 8],
      ability_increases: { "4": [2, 0, 0, 0, 0, 0] },
    });
  if (scenario === "c7_review") {
    Object.assign(characters[0], {
      sheet_review: "changes_requested",
      review_comment: "Confira a classe de armadura com o escudo.",
    });
    rows.guild_notifications.push({
      id: "mock-c7-sheet",
      owner_id: uid,
      kind: "sheet",
      message:
        "Seu mestre solicitou uma revisão da ficha. Comentário: Confira a classe de armadura com o escudo.",
      target_id: characters[0].id,
      read_at: null,
      created_at: today.toISOString(),
    });
  }
  if (scenario === "c7_absent")
    rows.guild_notifications.push({
      id: "mock-c7-absent",
      owner_id: uid,
      kind: "notice",
      message:
        "Falta registrada em A Patrulha Perdida. O crédito desta reserva não volta. Se foi engano, fale com a administração da Guilda.",
      target_id: missions[4].id,
      read_at: null,
      created_at: today.toISOString(),
    });
  if (scenario === "c7_gm") {
    const ayla = {
      id: "mock-c7-ayla",
      display_name: "Ayla Ventobravo",
      role: "player",
    };
    members.push(ayla);
    rows.profiles.push({ ...ayla, created_at: date(-20) });
    rows.guild_subscriptions.push({
      ...newSubscription(ayla.id),
      plan: "explorador",
    });
    rows.guild_characters.push({
      ...character("mock-c7-ayla-char", "Ayla", 2, "pending", ayla.id),
      abilities: [17, 14, 14, 12, 10, 8],
      ability_increases: { race: [2, 0, 1, 0, 0, 0] },
    });
    // Sessão já iniciada: serve para revisar a ficha e para registrar a falta.
    Object.assign(missions[5], { gm_id: uid, booked: 1 });
    rows.guild_reservations.push({
      id: "mock-c7-res",
      mission_id: missions[5].id,
      owner_id: ayla.id,
      character_id: "mock-c7-ayla-char",
      status: "reserved",
      peg_awarded: 0,
      gold_awarded_cp: 0,
    });
  }
  // Ciclo 16: inscritos do mestre, com ficha completa, incompleta e fila de espera.
  if (scenario === "c16_gm") {
    Object.assign(missions[0], { gm_id: uid, booked: 3, capacity: 3 });
    Object.assign(missions[1], { gm_id: uid, booked: 0 });
    rows.guild_reservations = [];
    const enroll = (n: number, name: string, review: string, extra: Row) => {
      const owner_id = "mock-c16-" + n;
      members.push({
        id: owner_id,
        display_name: "Jogador " + n,
        role: "player",
      });
      rows.guild_characters.push({
        ...character(owner_id + "-char", name, 2, review, owner_id),
        ...extra,
      });
      return { owner_id, character_id: owner_id + "-char" };
    };
    const booked = [
      enroll(1, "Ayla Ventobravo", "approved", {
        ancestry: "Meio-elfa",
        class_name: "Maga",
        subclass: "Escola de Evocação",
        background: "Sábia",
        abilities: [8, 14, 13, 17, 12, 10],
        sheet_details: {
          ...details,
          hp_current: "9",
          hp_max: "14",
          armor_class: "12",
          saving_throws: "Inteligência, Sabedoria",
          skills: "Arcanismo (especialista), História, Percepção",
          spells:
            "Truques: Luz, Raio de Fogo\n1º nível: Mísseis Mágicos, Escudo Arcano",
          spell_slots: "1º nível: 3",
          equipment: "Grimório, bordão, bolsa de componentes",
          features: "Recuperação Arcana\nVisão no escuro",
          languages: "Comum, Élfico, Dracônico",
        },
      }),
      enroll(2, "Bento", "pending", {
        sheet_details: { equipment: "Machado e escudo" },
      }),
      enroll(3, "Caetana das Colinas de Pedra Negra", "changes_requested", {
        ancestry: "Anã",
        class_name: "Clériga",
        review_comment: "Confira a CA.",
      }),
    ];
    booked.forEach((row, i) =>
      rows.guild_reservations.push({
        id: "mock-c16-res-" + i,
        mission_id: missions[0].id,
        ...row,
        status: "reserved",
        peg_awarded: 0,
        gold_awarded_cp: 0,
      }),
    );
    for (const [n, name] of [
      [4, "Dario"],
      [5, "Elora"],
    ] as const)
      rows.guild_waitlist.push({
        id: "mock-c16-wait-" + n,
        mission_id: missions[0].id,
        ...enroll(n, name, "approved", {}),
        status: "waiting",
        created_at: date(-1),
      });
  }
  // Ciclo 17: contratos com inscritos e fila, um encerrado com recompensa e a reserva remarcada
  // do jogador, paga com crédito do mês passado.
  if (scenario.startsWith("c17_")) {
    const lastMonth = currentCycle(
      Date.parse(currentCycle() + "T12:00:00Z") - 5 * 86400000,
    );
    const enroll = (n: number, name: string, extra: Row = {}) => {
      const owner_id = "mock-c17-" + n,
        member = { id: owner_id, display_name: "Jogador " + n, role: "player" };
      members.push(member);
      rows.profiles.push({ ...member, created_at: date(-20) });
      rows.guild_subscriptions.push(newSubscription(owner_id));
      rows.guild_characters.push({
        ...character(owner_id + "-char", name, 2, "approved", owner_id),
        ...extra,
      });
      return { owner_id, character_id: owner_id + "-char" };
    };
    const booking = (id: string, mission_id: string, who: Row, extra: Row) =>
      rows.guild_reservations.push({
        id,
        mission_id,
        ...who,
        cycle: currentCycle(),
        spent: true,
        status: "reserved",
        peg_awarded: 0,
        gold_awarded_cp: 0,
        ...extra,
      });
    const gm_id = role === "gm" ? uid : missions[0].gm_id;
    const booked: Row = {
      ...mission("mock-c17-booked", "O Farol sem Chama", 2, 3, 2),
      gm_id,
      capacity: 2,
      booked: 2,
    };
    const other: Row = {
      ...mission("mock-c17-other", "A Ponte dos Ossos", 2, 6, 2),
      gm_id,
      booked: 0,
    };
    const closed: Row = {
      ...mission("mock-c17-closed", "O Selo Partido", 2, -3, 2),
      gm_id,
      booked: 3,
      status: "closed",
    };
    missions.push(booked, other, closed);
    const ayla = enroll(1, "Ayla", { level: 2, peg: 7, gold_cp: 6000 }),
      bento = enroll(2, "Bento", { level: 1, peg: 5, gold_cp: 1000 }),
      caetana = enroll(3, "Caetana");
    booking("mock-c17-res-1", booked.id, ayla, {});
    booking("mock-c17-res-2", booked.id, bento, { cycle: lastMonth });
    rows.guild_waitlist.push({
      id: "mock-c17-wait",
      mission_id: booked.id,
      ...caetana,
      status: "waiting",
      created_at: date(-1),
    });
    const attended = { status: "attended", peg_awarded: 2 };
    booking("mock-c17-done-1", closed.id, ayla, {
      ...attended,
      gold_awarded_cp: 5000,
    });
    booking("mock-c17-done-2", closed.id, bento, {
      ...attended,
      gold_awarded_cp: 5000,
    });
    booking("mock-c17-done-3", closed.id, caetana, {
      status: "absent",
      absent_at: date(-3),
    });
    rows.guild_reports.push({
      mission_id: closed.id,
      result: "Sucesso",
      narrative: "O selo foi recomposto antes do amanhecer.",
      author_id: gm_id,
      created_at: date(-3),
    });
    if (scenario === "c17_player") {
      const moved: Row = {
        ...mission("mock-c17-moved", "A Maré Remarcada", 2, 1, 2),
        starts_at: new Date(today.getTime() + 5 * 3600000).toISOString(),
        booked: 1,
        rescheduled_at: date(-1),
        rescheduled_from: date(-1),
        reschedule_reason: "O mestre precisou viajar.",
      };
      missions.push(moved);
      booking(
        "mock-c17-res-moved",
        moved.id,
        { owner_id: uid, character_id: characters[0].id },
        { cycle: lastMonth, rescheduled_at: date(-1) },
      );
    }
  }
  // Ciclo 6: mirrors the balance triggers. Every change of gold or PEG goes through here.
  let ledgerId = 0;
  const changeBalance = (
    c: Row,
    kind: string,
    gold: number,
    points = 0,
    reference_id: string | null = null,
    created_at = new Date().toISOString(),
    note: string | null = null,
  ) => {
    if (!gold && !points) return;
    c.gold_cp += gold;
    c.peg += points;
    rows.guild_ledger.push({
      id: ++ledgerId,
      character_id: c.id,
      owner_id: c.owner_id,
      kind,
      gold_delta_cp: gold,
      gold_balance_cp: c.gold_cp,
      peg_delta: points,
      peg_balance: c.peg,
      reference_id,
      note,
      created_at,
    });
  };
  const hoursAgo = (hours: number) =>
    new Date(today.getTime() - hours * 3600000).toISOString();
  // Banco ainda sem a migração do ciclo 6: sem extrato, prazo ou devolução.
  const noLedger = scenario === "c6_no_migration";
  // prod e prod_admin: os interruptores de produção com a V0.22.0, conversa e denúncia ligadas.
  const production = scenario === "prod" || scenario === "prod_admin";
  const productionOn = [
    "cancel_24h",
    "session_info",
    "no_overlap",
    "party",
    "item_use",
    "hp_no_review",
    "refund",
    "promotions",
    "support",
    "chat",
  ];
  // Mirrors private.guild_features: off by default, as delivered.
  // c8_<nome> liga só essa função; c8_all liga todas, com os textos já aceitos.
  const featureOn = (name: string, ...also: string[]) =>
    ["c8_" + name, "c8_all", ...also].includes(scenario) ||
    (production && productionOn.includes(name));
  // Banco ainda sem a migração do ciclo 8.
  const noPlayer = scenario === "c8_no_migration";
  // Banco ainda sem a migração do ciclo 9. c9_chat e c9_support ligam uma função; c9_all,
  // c9_gm e c9_admin ligam as duas. c9_ex_gm: conversa ligada e mestre que perdeu o cargo.
  const noMessages = noLedger || noPlayer || scenario === "c9_no_migration";
  const messagesOn = (name: string) =>
    [name, "c9_all", "c9_gm", "c9_admin"].includes(scenario) ||
    scenario.startsWith("c11_") ||
    (name === "c9_chat" && scenario === "c9_ex_gm") ||
    (production && productionOn.includes(name.slice(3)));
  // Banco ainda sem a migração do ciclo 10. c10_player e c10_admin ligam as promoções.
  const noPromotions = noMessages || scenario === "c10_no_migration";
  const promotionsOn =
    scenario === "c10_player" || scenario === "c10_admin" || production;
  // Banco ainda sem a migração do ciclo 11. Nos demais c11_*, conversa, chamados e denúncia
  // ligados. c11_admin_party: o ADM tem reserva na conversa denunciada.
  const noComplaints = noPromotions || scenario === "c11_no_migration";
  // Banco ainda sem a migração do ciclo 17. Nos demais c17_*, os quatro interruptores ligados.
  const noManage = noComplaints || scenario === "c17_no_migration";
  const manageOn = scenario.startsWith("c17_");
  // Banco ainda sem a migração do ciclo 19: sem lançamento manual nem autores do mural, e a
  // Biblioteca aceita a ADM como antes.
  const noAdjust = noManage || scenario === "c19_no_migration";
  // Banco ainda sem a migração do ciclo 20. Nos demais c20_*, a mochila nova ligada, como a
  // migração entrega; c20_off: migração aplicada e "gear" desligado.
  const noGear = noAdjust || scenario === "c20_no_migration";
  const gearScenario =
    (scenario.startsWith("c20_") ||
      scenario.startsWith("c21_") ||
      scenario.startsWith("c22_") ||
      scenario.startsWith("c23_")) &&
    !noGear;
  // Banco ainda sem a migração do ciclo 21 (c21_no_migration, com o ciclo 20). Nos demais c21_*,
  // a venda ligada, como a migração entrega, e a devolução também, para o balcão mostrar as duas.
  const noTrade = noGear || scenario === "c21_no_migration";
  const tradeScenario = scenario.startsWith("c21_") && !noTrade;
  const gearOn = (gearScenario && scenario !== "c20_off") || production;
  // Banco ainda sem a migração do ciclo 22 (c22_no_migration, com o ciclo 21). Nos demais c22_*,
  // a ficha automática ligada, como a migração entrega: c22_player (conjuradores) e
  // c22_martial (guerreiro com espada, escudo e cota de malha).
  const noSheet = noTrade || scenario === "c22_no_migration";
  const sheetScenario = scenario.startsWith("c22_") && !noSheet;
  // Banco ainda sem a migração do ciclo 23 (c23_no_migration, com o ciclo 22). Nos demais c23_*,
  // as rolagens pela ficha ligadas, como a migração entrega: c23_table (o jogador com o clérigo,
  // ao lado de uma guerreira e de um ladino de ficha antiga) e c23_gm (o mestre da mesma mesa).
  const noRolls = noSheet || scenario === "c23_no_migration";
  const rollsScenario = scenario.startsWith("c23_") && !noRolls;
  const features: Record<string, boolean> = {
    purchase_refund:
      scenario.startsWith("c6_refund_on") ||
      promotionsOn ||
      tradeScenario ||
      featureOn("refund", "c8_item_use"),
    ...(noPlayer
      ? {}
      : {
          cancel_24h: featureOn("cancel_24h"),
          late_withdraw: featureOn("late_withdraw"),
          session_info: featureOn("session_info", "c8_gm"),
          no_overlap: featureOn("no_overlap", "c8_gm"),
          party: featureOn("party"),
          item_use: featureOn("item_use") || gearScenario,
          hp_no_review: featureOn("hp_no_review"),
          terms: featureOn("terms", "c8_super_admin"),
        }),
    ...(noMessages
      ? {}
      : {
          contract_chat: messagesOn("c9_chat"),
          support: messagesOn("c9_support"),
        }),
    ...(noPromotions ? {} : { promotions: promotionsOn }),
    ...(noComplaints
      ? {}
      : { chat_complaints: scenario.startsWith("c11_") || production }),
    ...(noManage
      ? {}
      : {
          reschedule: manageOn,
          reward_fix: manageOn,
          gm_no_overlap: manageOn,
          item_edit: manageOn,
        }),
    ...(noGear ? {} : { gear: gearOn }),
    // Só marca a entrega: o servidor não consulta.
    ...(noAdjust ? {} : { ledger_adjust: true }),
    ...(noTrade ? {} : { sell: tradeScenario || production }),
    ...(noSheet ? {} : { sheet_build: sheetScenario || production }),
    ...(noRolls ? {} : { vtt_rolls: rollsScenario }),
  };
  const cancelHours = features.cancel_24h ? 24 : 48;
  // Ciclo 19: personagens de outros jogadores, para o lançamento manual da administração.
  if (scenario.startsWith("c19_")) {
    const others = [
      {
        owner: "mock-c19-ayla",
        who: "Ayla",
        name: "Ayla Corvoterra",
        level: 1,
        peg: 0,
        gold_cp: 4000,
      },
      {
        owner: "mock-c19-bento",
        who: "Bento",
        name: "Bento Pedrafunda",
        level: 2,
        peg: 7,
        gold_cp: 150,
      },
    ];
    for (const { owner, who, name, level, ...balance } of others) {
      const member = { id: owner, display_name: who, role: "player" };
      members.push(member);
      rows.profiles.push(member);
      const id = "mock-c19-char-" + who.toLowerCase();
      characters.push({
        ...character(id, name, level, "approved", owner),
        ...balance,
      });
    }
  }
  if (scenario.startsWith("c6_")) {
    const [aldric, lyra] = characters;
    const purchase = (
      id: string,
      item: Row,
      hours: number,
      extra: Row = {},
    ) => {
      rows.guild_purchases.push({
        id,
        owner_id: uid,
        character_id: aldric.id,
        item_id: item.id,
        price_cp: item.price_cp,
        created_at: hoursAgo(hours),
        ...(noLedger
          ? {}
          : {
              refund_until: features.purchase_refund
                ? hoursAgo(hours - 24)
                : null,
              refunded_at: null,
            }),
        ...extra,
      });
      return id;
    };
    purchase(
      "mock-c6-old",
      items[3],
      25 * 24,
      noLedger ? {} : { refund_until: null },
    );
    // Lyra nunca teve ouro nem PEG: extrato vazio.
    Object.assign(lyra, { gold_cp: 0, peg: 0 });
    if (!noLedger) {
      Object.assign(aldric, { gold_cp: 0, peg: 0 });
      changeBalance(aldric, "inicial", 9000, 3, null, hoursAgo(20 * 24));
      // Histórico longo, para a leitura por páginas.
      for (let n = 1; n <= 40; n++) {
        const hours = 19 * 24 - n * 8;
        if (n % 2)
          changeBalance(
            aldric,
            "recompensa",
            1500,
            n < 10 ? 1 : 0,
            missions[4].id,
            hoursAgo(hours),
          );
        else {
          const item = items[(n / 2) % 3];
          changeBalance(
            aldric,
            "compra",
            -item.price_cp,
            0,
            purchase("mock-c6-past-" + n, item, hours),
            hoursAgo(hours),
          );
        }
      }
      changeBalance(aldric, "ajuste", -250, 0, null, hoursAgo(40));
      const buy = (id: string, item: Row, hours: number, extra?: Row) =>
        changeBalance(
          aldric,
          "compra",
          -item.price_cp,
          0,
          purchase(id, item, hours, extra),
          hoursAgo(hours),
        );
      buy("mock-c6-expired", items[4], 30);
      if (features.purchase_refund) {
        buy("mock-c6-returned", items[5], 10, { refunded_at: hoursAgo(9) });
        changeBalance(
          aldric,
          "devolucao",
          items[5].price_cp,
          0,
          "mock-c6-returned",
          hoursAgo(9),
        );
      }
      buy("mock-c6-fresh", items[1], 5);
      rows.guild_inventory.push(
        { character_id: aldric.id, item_id: items[4].id, quantity: 1 },
        { character_id: aldric.id, item_id: items[1].id, quantity: 2 },
      );
      if (scenario === "c6_refund_on_missing_item")
        rows.guild_inventory = rows.guild_inventory.filter(
          (x) => x.item_id !== items[1].id,
        );
      if (scenario === "c6_refund_on_session") {
        Object.assign(missions[5], { starts_at: hoursAgo(3), booked: 1 });
        rows.guild_reservations.push({
          id: "mock-c6-res",
          mission_id: missions[5].id,
          owner_id: uid,
          character_id: aldric.id,
          status: "reserved",
          peg_awarded: 0,
          gold_awarded_cp: 0,
        });
      }
      if (scenario === "c6_admin") {
        const other = character(
          "mock-c6-ayla-char",
          "Ayla",
          2,
          "approved",
          "mock-c6-ayla",
        );
        members.push({
          id: "mock-c6-ayla",
          display_name: "Ayla Ventobravo",
          role: "player",
        });
        rows.profiles.push({
          id: "mock-c6-ayla",
          display_name: "Ayla Ventobravo",
          role: "player",
          created_at: date(-20),
        });
        rows.guild_subscriptions.push({
          ...newSubscription("mock-c6-ayla"),
          plan: "explorador",
        });
        rows.guild_characters.push(other);
        const { gold_cp, peg } = other;
        Object.assign(other, { gold_cp: 0, peg: 0 });
        changeBalance(other, "inicial", gold_cp, peg, null, hoursAgo(20 * 24));
      }
    }
  } else
    // Os outros cenários começam como no dia da migração: só o saldo inicial.
    for (const c of rows.guild_characters) {
      const { gold_cp, peg } = c;
      Object.assign(c, { gold_cp: 0, peg: 0 });
      changeBalance(c, "inicial", gold_cp, peg);
    }
  if (!noPlayer)
    Object.assign(rows, {
      guild_session_info: [],
      guild_item_uses: [],
      guild_terms: [],
      guild_terms_acceptances: [],
    });
  // Ciclo 20: mirrors the columns, the backfill and private.guild_item_defaults.
  const itemDefaults = (item: Row) => {
    const magic = item.category === "Itens mágicos",
      consumable = item.category === "Consumíveis";
    return {
      consumable,
      rarity: magic ? "incomum" : "comum",
      magic,
      attunement: false,
      effects: consumable ? {} : (srdEffects(item.name, item.category) ?? {}),
    };
  };
  if (!noGear) {
    for (const item of items) Object.assign(item, itemDefaults(item));
    // O amuleto da vitrine: mágico, raro, pede sintonia e dá +1 na CA.
    Object.assign(items[4], {
      rarity: "raro",
      attunement: true,
      effects: { v: 1, magic: { ac: 1 } },
    });
    for (const row of rows.guild_inventory)
      Object.assign(row, { equipped: 0, attuned: 0 });
    rows.guild_item_exits = [];
  }
  if (gearScenario) {
    const more = [
      ["Cota de malha", "Armaduras", 7500],
      ["Adaga", "Armas", 200],
      ["Anel de proteção", "Itens mágicos", 350000],
    ].map(([name, category, price_cp], i) => {
      const item: Row = {
        id: "mock-item-c20-" + i,
        name,
        category,
        description: "Mercadoria registrada pelos comerciantes da Guilda.",
        price_cp,
        stock: 3,
        discount: 0,
        art: [1, 0, 4][i],
      };
      return Object.assign(item, itemDefaults(item));
    });
    Object.assign(more[2], {
      rarity: "raro",
      attunement: true,
      effects: { v: 1, magic: { ac: 1, saves: 1 } },
    });
    items.push(...(more as unknown as typeof items));
    const hero = characters[0].id;
    rows.guild_inventory = [
      [items[0], 1, 1, 0],
      [items[1], 1, 1, 0],
      [more[0], 1, 1, 0],
      [items[2], 3, 0, 0],
      [more[1], 2, 0, 0],
      [items[4], 1, 1, 1],
      [more[2], 1, 0, 0],
      [items[3], 1, 0, 0],
    ].map(([item, quantity, equipped, attuned]) => ({
      character_id: hero,
      item_id: (item as Row).id,
      quantity,
      equipped,
      attuned,
    }));
    rows.guild_item_uses.push({
      id: 9001,
      character_id: hero,
      owner_id: uid,
      item_id: items[2].id,
      quantity: 1,
      created_at: hoursAgo(20),
    });
    rows.guild_item_exits.push({
      id: "mock-exit-1",
      character_id: hero,
      owner_id: uid,
      item_id: items[5].id,
      kind: "descarte",
      purchase_id: null,
      gold_cp: 0,
      created_at: hoursAgo(30),
    });
  }
  // Ciclo 21: the srd_id and sold_at columns, magic items of every rarity, and purchases that
  // show each case of the counter (oldest first, still refundable, gift, equipped).
  if (!noTrade) {
    for (const item of items) (item as Row).srd_id = null;
    for (const p of rows.guild_purchases) p.sold_at = null;
  }
  if (tradeScenario) {
    const magic = (
      [
        ["Poção de cura", "Consumíveis", 5000, "comum", false, true, {}],
        [
          "Bolsa de guardar",
          "Itens mágicos",
          40000,
          "incomum",
          false,
          false,
          {},
        ],
        [
          "Manto de proteção",
          "Itens mágicos",
          50000,
          "incomum",
          true,
          false,
          { v: 1, magic: { ac: 1, saves: 1 } },
        ],
        [
          "Espada longa +1",
          "Itens mágicos",
          51500,
          "incomum",
          false,
          false,
          {
            v: 1,
            srd_id: "longsword",
            weapon: {
              group: "marciais",
              kind: "corpo",
              dice: "1d8",
              type: "cortante",
              props: ["versatil"],
              versatile: "1d10",
            },
            magic: { attack: 1, damage: 1 },
          },
        ],
        [
          "Varinha de bolas de fogo",
          "Itens mágicos",
          450000,
          "raro",
          true,
          false,
          {},
        ],
        [
          "Cajado do poder",
          "Itens mágicos",
          4500000,
          "muito raro",
          true,
          false,
          {
            v: 1,
            srd_id: "quarterstaff",
            weapon: {
              group: "simples",
              kind: "corpo",
              dice: "1d6",
              type: "concussão",
              props: ["versatil"],
              versatile: "1d8",
            },
            magic: { attack: 2, damage: 2, ac: 2, saves: 2 },
          },
        ],
        [
          "Espada vorpal",
          "Itens mágicos",
          10000000,
          "lendário",
          true,
          false,
          {
            v: 1,
            srd_id: "longsword",
            weapon: {
              group: "marciais",
              kind: "corpo",
              dice: "1d8",
              type: "cortante",
              props: ["versatil"],
              versatile: "1d10",
            },
            magic: { attack: 3, damage: 3 },
          },
        ],
        [
          "Coroa de Thal'Maren",
          "Itens mágicos",
          99000000,
          "artefato",
          true,
          false,
          {},
        ],
      ] as const
    ).map(
      (
        [name, category, price_cp, rarity, attunement, consumable, effects],
        i,
      ) => ({
        id: "mock-item-c21-" + i,
        name,
        category,
        description: "Item do SRD 5.1 trazido pela administração.",
        price_cp,
        stock: 2,
        discount: 0,
        art: 4,
        consumable,
        rarity,
        magic: true,
        attunement,
        effects: structuredClone(effects),
        srd_id: i === 7 ? null : "mock-srd-" + i,
      }),
    );
    items.push(...(magic as unknown as typeof items));
    const hero = characters[0].id,
      dagger = "mock-item-c20-1",
      ring = "mock-item-c20-2",
      purchase = (
        id: string,
        item: string,
        price_cp: number,
        hours: number,
      ) => ({
        id,
        owner_id: uid,
        character_id: hero,
        item_id: item,
        price_cp,
        item_name: items.find((x) => x.id === item)!.name,
        client_key: null,
        created_at: hoursAgo(hours),
        refund_until: hoursAgo(hours - 24),
        refunded_at: null,
        sold_at: null,
      });
    // Adaga: uma compra antiga (vende pela metade dela) e outra ainda no prazo.
    // Anel: só a compra no prazo, então o balcão oferece "Devolver".
    rows.guild_purchases.push(
      purchase("mock-purchase-c21-1", dagger, 300, 72),
      purchase("mock-purchase-c21-2", dagger, 200, 2),
      purchase("mock-purchase-c21-3", ring, 350000, 1),
    );
    rows.guild_inventory.push({
      character_id: hero,
      item_id: magic[2].id,
      quantity: 1,
      equipped: 0,
      attuned: 0,
    });
  }
  /** Mirrors private.guild_inventory_clamp: quantity changes never break the checks. */
  const clampGear = (row: Row) => {
    if ("equipped" in row) row.equipped = Math.min(row.equipped, row.quantity);
    if ("attuned" in row) row.attuned = Math.min(row.attuned, row.quantity);
  };
  if (scenario.startsWith("c8_")) {
    const hours = (n: number) =>
      new Date(today.getTime() + n * 3600000).toISOString();
    // Reserva a 30 horas: fora do prazo de 48 e dentro do de 24.
    Object.assign(missions[0], { starts_at: hours(30), booked: 3 });
    // Mesmo horário que a reserva, com vaga; o outro começa quando ela termina.
    Object.assign(missions[1], { starts_at: hours(31) });
    Object.assign(missions[3], { starts_at: hours(33) });
    // Lotado e no mesmo horário: a fila só avisa.
    Object.assign(missions[2], { starts_at: hours(32) });
    if (role === "gm") {
      // O mestre conduz a primeira mesa e não tem reserva.
      missions[0].gm_id = uid;
      missions[0].booked = 2;
      rows.guild_reservations = [];
    }
    for (const [id, name, class_name, level] of [
      ["mock-c8-ayla", "Ayla", "Ladina", 3],
      ["mock-c8-bento", "Bento", "Clérigo", 1],
    ] as const) {
      members.push({ id, display_name: "Conta de " + name, role: "player" });
      rows.guild_characters.push({
        ...character(id + "-char", name, level, "approved", id),
        class_name,
        gold_cp: 0,
        peg: 0,
      });
      rows.guild_reservations.push({
        id: id + "-res",
        mission_id: missions[0].id,
        owner_id: id,
        character_id: id + "-char",
        status: "reserved",
        peg_awarded: 0,
        gold_awarded_cp: 0,
      });
    }
    if (!noPlayer) {
      rows.guild_session_info.push(
        {
          mission_id: missions[0].id,
          call_url: "https://chamada.example/mesa-1",
          instructions: "Entre 10 minutos antes e deixe a ficha aberta.",
          updated_at: hours(-2),
        },
        // Sem reserva nesta: o jogador não pode ler.
        {
          mission_id: missions[1].id,
          call_url: "https://chamada.example/mesa-2",
          instructions: null,
          updated_at: hours(-2),
        },
      );
      if (features.terms && scenario !== "c8_super_admin")
        rows.guild_terms.push(
          {
            id: "mock-terms-regulamento-1",
            kind: "regulamento",
            version: 1,
            body: "TEXTO DE TESTE. Regras da Guilda usadas só no modo de teste; não é o texto aprovado.",
            hash: "efc72861034833bca09472775de71f3aaebfceb7dfb8c738861af25b159aaa4a",
            published_at: hours(-48),
          },
          {
            id: "mock-terms-privacidade-1",
            kind: "privacidade",
            version: 1,
            body: "TEXTO DE TESTE. Política de privacidade usada só no modo de teste; não é o texto aprovado.",
            hash: "29c93ac6ffa035d0c0648959dd2263deb0259c41bba5ecf8de8ca3d67761d161",
            published_at: hours(-48),
          },
        );
      if (scenario === "c8_all")
        rows.guild_terms_acceptances = rows.guild_terms.map((t, i) => ({
          id: i + 1,
          owner_id: uid,
          terms_id: t.id,
          kind: t.kind,
          version: t.version,
          hash: t.hash,
          age_confirmed: true,
          accepted_at: hours(-24),
        }));
    }
    characters[0].sheet_review = "approved";
  }
  // Fora de "rows": como no servidor, ninguém lê estas tabelas direto.
  const chat: Row[] = [],
    tickets: Row[] = [],
    ticketMessages: Row[] = [],
    complaints: Row[] = [],
    complaintReads: Row[] = [];
  let messageId = 0;
  const post = (list: Row[], values: Row, minutesAgo = 0): Row => {
    const row = {
      id: ++messageId,
      client_key: "mock-key-" + messageId,
      deleted_at: null,
      created_at: new Date(Date.now() - minutesAgo * 60000).toISOString(),
      ...values,
    };
    list.push(row);
    return row;
  };
  if (scenario.startsWith("c9_") || scenario.startsWith("c11_")) {
    const [ponte, , , , patrulha] = missions;
    const ayla = "mock-c9-ayla";
    members.push(
      { id: ayla, display_name: "Conta de Ayla", role: "player" },
      { id: "mock-c9-admin", display_name: "Conta da Bruna", role: "admin" },
    );
    rows.guild_characters.push({
      ...character(ayla + "-char", "Ayla", 3, "approved", ayla),
      class_name: "Ladina",
    });
    if (role !== "player") rows.guild_reservations = [];
    if (role === "gm") ponte.gm_id = patrulha.gm_id = uid;
    if (scenario === "c9_ex_gm")
      for (const x of [members[1], rows.profiles[1]]) x.role = "player";
    for (const [m, status] of [
      [ponte, "reserved"],
      [patrulha, "attended"],
    ] as const) {
      if (role === "player" && m === patrulha)
        rows.guild_reservations.push({
          id: "mock-c9-res",
          mission_id: m.id,
          owner_id: uid,
          character_id: characters[0].id,
          status,
          peg_awarded: 1,
          gold_awarded_cp: 0,
        });
      rows.guild_reservations.push({
        id: ayla + "-res-" + m.id,
        mission_id: m.id,
        owner_id: ayla,
        character_id: ayla + "-char",
        status,
        peg_awarded: 0,
        gold_awarded_cp: 0,
      });
      const fromAyla = { author_id: ayla, character_id: ayla + "-char" };
      const fromGm = { author_id: m.gm_id, character_id: null };
      // Conversa longa na primeira mesa, para a leitura por páginas.
      if (m === ponte)
        for (let n = 1; n <= 34; n++)
          post(
            chat,
            {
              mission_id: m.id,
              ...(n % 3 ? fromAyla : fromGm),
              body: `Combinado ${n} para a sessão.`,
            },
            3000 - n * 60,
          );
      post(
        chat,
        { mission_id: m.id, ...fromGm, body: "Tragam tochas e corda." },
        50,
      );
      post(
        chat,
        {
          mission_id: m.id,
          ...fromAyla,
          body: "Texto apagado que ninguém deve ver.",
          deleted_at: new Date(Date.now() - 30 * 60000).toISOString(),
        },
        40,
      );
      post(
        chat,
        {
          mission_id: m.id,
          ...fromAyla,
          body: "Levo a corda.\nAlguém leva as tochas?",
        },
        20,
      );
    }
    ponte.booked = role === "player" ? 2 : 1;
    for (const [owner_id, subject, status, body, reply] of [
      [uid, "Troca de plano", "closed", "Quero trocar de plano.", "Feito!"],
      [ayla, "Nome da conta", "open", "Meu nome está errado.", ""],
      [uid, "Crédito do mês", "open", "Meu crédito não entrou.", "Vou ver."],
    ] as const) {
      const number = tickets.length + 1;
      const created_at = hoursAgo(80 - number * 20);
      const id = "mock-ticket-" + number;
      tickets.push({
        id,
        number,
        owner_id,
        subject,
        status,
        created_at,
        updated_at: created_at,
      });
      post(
        ticketMessages,
        { ticket_id: id, author_id: owner_id, from_staff: false, body },
        (80 - number * 20) * 60,
      );
      if (reply)
        post(
          ticketMessages,
          {
            ticket_id: id,
            author_id: "mock-c9-admin",
            from_staff: true,
            body: reply,
          },
          (79 - number * 20) * 60,
        );
    }
    if (scenario === "c11_player")
      // Já saiu desta mesa: não lê a conversa, mas pode denunciar.
      rows.guild_reservations.push({
        id: "mock-c11-left",
        mission_id: missions[3].id,
        owner_id: uid,
        character_id: characters[0].id,
        status: "canceled",
        peg_awarded: 0,
        gold_awarded_cp: 0,
      });
    if (scenario === "c11_admin_party") {
      rows.guild_reservations.push({
        id: "mock-c11-party",
        mission_id: ponte.id,
        owner_id: uid,
        character_id: characters[0].id,
        status: "reserved",
        peg_awarded: 0,
        gold_awarded_cp: 0,
      });
      ponte.booked++;
    }
    if (scenario.startsWith("c11_") && !noComplaints)
      for (const [m, owner_id, status, body] of [
        [
          ponte,
          role === "player" ? uid : ponte.gm_id,
          "open",
          "A mensagem apagada passou do limite.",
        ],
        [patrulha, ayla, "closed", "Discussão fora do combinado."],
      ] as const) {
        const number = tickets.length + 1,
          id = "mock-ticket-" + number,
          created_at = hoursAgo(1 / number);
        tickets.push({
          id,
          number,
          owner_id,
          subject: "Denúncia na conversa de " + m.title,
          status,
          created_at,
          updated_at: created_at,
        });
        post(
          ticketMessages,
          { ticket_id: id, author_id: owner_id, from_staff: false, body },
          60 / number,
        );
        complaints.push({
          ticket_id: id,
          mission_id: m.id,
          message_id:
            m === ponte
              ? chat.find((x) => x.mission_id === m.id && x.deleted_at)!.id
              : null,
          created_at,
        });
        complaintReads.push({
          id: complaintReads.length + 1,
          ticket_id: id,
          reader_id: "mock-c9-admin",
          period: -1,
          read_at: hoursAgo(0.5 / number),
        });
      }
  }
  // Também fora de "rows". Em c10_off há uma promoção gravada, que não pode aparecer.
  const promotions: Row[] = [];
  if (scenario.startsWith("c10_") && !noPromotions) {
    const hour = 3600000;
    // Item, desconto, início e fim em horas a partir de agora, e hora do encerramento.
    for (const [item, percent, start, end, ended] of [
      [0, 30, -24, 48],
      // Menor que o desconto permanente de 10 % deste item: não muda o preço.
      [2, 5, -2, 24],
      [4, 90, -1, 2],
      [1, 25, 24, 72],
      [0, 15, 72, 96],
      [3, 40, -240, -216],
      [5, 50, -72, 72, -48],
    ])
      promotions.push({
        id: "mock-promo-" + (promotions.length + 1),
        item_id: items[item].id,
        percent,
        starts_at: new Date(Date.now() + start * hour).toISOString(),
        ends_at: new Date(Date.now() + end * hour).toISOString(),
        ended_at:
          ended === undefined
            ? null
            : new Date(Date.now() + ended * hour).toISOString(),
      });
  }
  if (scenario === "empty") {
    rows.guild_characters = [];
    rows.guild_ledger = [];
    rows.guild_reservations = [];
    rows.guild_reports = [];
    rows.guild_rumors = [];
  }
  // Older seeded reservations predate the explicit credit fields.
  for (const r of rows.guild_reservations) {
    r.spent ??= true;
    r.cycle ??= currentCycle();
    if (!noPlayer) r.withdrawn_at ??= null;
    if (!noManage) r.rescheduled_at ??= null;
  }
  if (!noManage) {
    for (const m of missions) {
      m.rescheduled_at ??= null;
      m.rescheduled_from ??= null;
      m.reschedule_reason ??= null;
    }
    for (const p of rows.guild_purchases)
      p.item_name ??=
        rows.guild_items.find((i) => i.id === p.item_id)?.name ?? null;
  }
  const room = {
    open: scenario !== "closed",
    title: missions[0].title,
    tokens: [
      {
        id: characters[0].id,
        name: characters[0].name,
        x: 3,
        y: 4,
        mine: true,
        conditions: [] as string[],
      },
      {
        id: "mock-token-2",
        name: "Mira",
        x: 5,
        y: 4,
        mine: false,
        conditions: [] as string[],
      },
      {
        id: "mock-token-3",
        name: "Guarda",
        x: 8,
        y: 5,
        mine: false,
        conditions: [] as string[],
      },
    ],
    rolls: [] as Row[],
    chat: [] as Row[],
    // Sem a migração do ciclo 18, a mesa não traz este campo.
    ...(noManage ? {} : { marks: [] as Row[] }),
    // Sem a migração do ciclo 23 (ou com "vtt_rolls" desligado), nem este.
    ...(rollsScenario ? { effects: [] as Row[] } : {}),
  };
  // Ciclo 23: as fichas da mesa, com o que está equipado e a ficha montada.
  if (rollsScenario)
    Object.assign(characters[0], {
      class_name: "Clérigo",
      subclass: "Domínio da Vida",
      level: 3,
      abilities: [14, 10, 14, 10, 16, 12],
    });
  const fx = (name: string, category: string) => srdEffects(name, category);
  const tableChars: TableChar[] = [
    {
      id: characters[0].id,
      name: characters[0].name,
      mine: true,
      class_name: "Clérigo",
      subclass: "Domínio da Vida",
      level: 3,
      abilities: [14, 10, 14, 10, 16, 12],
      review: "approved",
      build: {
        saves: [4, 5],
        skills: { Intuição: "proficient", Medicina: "proficient" },
        half_prof: false,
        weapon_prof: ["simples"],
        armor_prof: ["leve", "media", "escudo"],
        ac_formula: "armadura",
        fighting_style: null,
        spell_ability: 4,
        spells_known: [
          "sacred-flame",
          "guidance",
          "resistance",
          "bless",
          "cure-wounds",
          "guiding-bolt",
          "shield-of-faith",
          "inflict-wounds",
        ],
        bonus: { initiative: 0, ac: 0 },
      },
      play: {
        slots_used: [0, 0, 0, 0, 0, 0, 0, 0, 0],
        prepared: ["guiding-bolt", "shield-of-faith"],
      },
      items: [
        { id: "mock-c23-mace", name: "Maça", effects: fx("Maça", "Armas"), equipped: 1 },
        { id: "mock-c23-scale", name: "Cota de escamas", effects: fx("Cota de escamas", "Armaduras"), equipped: 1 },
        { id: "mock-c23-shield", name: "Escudo", effects: fx("Escudo", "Armaduras"), equipped: 1 },
      ],
    },
    {
      id: "mock-token-2",
      name: "Mira",
      mine: false,
      class_name: "Guerreiro",
      subclass: "",
      level: 3,
      abilities: [16, 14, 14, 10, 12, 8],
      review: "approved",
      build: {
        saves: [0, 2],
        skills: { Atletismo: "proficient", Percepção: "proficient" },
        half_prof: false,
        weapon_prof: ["simples", "marciais"],
        armor_prof: ["leve", "media", "pesada", "escudo"],
        ac_formula: "armadura",
        fighting_style: "duelismo",
        spell_ability: null,
        spells_known: [],
        bonus: { initiative: 0, ac: 0 },
      },
      play: {},
      items: [
        { id: "mock-c23-longsword", name: "Espada longa", effects: fx("Espada longa", "Armas"), equipped: 1 },
        { id: "mock-c23-chain", name: "Cota de malha", effects: fx("Cota de malha", "Armaduras"), equipped: 1 },
      ],
    },
    {
      id: "mock-token-3",
      name: "Guarda",
      mine: false,
      class_name: "Ladino",
      subclass: "",
      level: 2,
      abilities: [10, 16, 12, 12, 10, 14],
      review: "pending",
      build: {},
      play: {},
      items: [],
    },
  ];
  const tableRolls = createTableRolls(tableChars);
  const tableQuick = (c: TableChar) => ({
    id: c.id,
    name: c.name,
    level: c.level,
    class_name: c.class_name,
    ancestry: "Humano",
    hp_current: "18",
    hp_max: "22",
    armor_class: null,
    initiative: null,
    speed: "9 m",
  });
  // Ciclo 22: colunas da ficha montada e os personagens dos cenários c22_*.
  if (!noSheet)
    for (const c of rows.guild_characters)
      Object.assign(c, {
        sheet_build: c.sheet_build ?? {},
        sheet_play: c.sheet_play ?? {},
      });
  if (sheetScenario) {
    const [hero, second] = rows.guild_characters;
    if (scenario === "c22_martial") {
      Object.assign(hero, {
        class_name: "Guerreiro",
        abilities: [16, 12, 15, 10, 13, 8],
        sheet_build: {
          saves: [0, 2],
          skills: { Atletismo: "proficient", Percepção: "proficient" },
          half_prof: false,
          weapon_prof: ["simples", "marciais"],
          armor_prof: ["leve", "media", "pesada", "escudo"],
          ac_formula: "armadura",
          fighting_style: "defesa",
          spell_ability: null,
          spells_known: [],
          bonus: { initiative: 0, ac: 0 },
        },
      });
    } else {
      // Mago de nível 3 com a ficha montada; Lyra, clériga, ainda com a ficha antiga.
      Object.assign(hero, {
        name: "Aldric Vale",
        level: 3,
        peg: 14,
        ancestry: "Alto Elfo",
        class_name: "Mago",
        subclass: "",
        abilities: [8, 15, 13, 16, 12, 10],
        sheet_build: {
          saves: [3, 4],
          skills: { Arcanismo: "proficient", História: "proficient" },
          half_prof: false,
          weapon_prof: [
            "dagger",
            "dart",
            "sling",
            "quarterstaff",
            "light-crossbow",
            "longsword",
            "shortsword",
            "shortbow",
            "longbow",
          ],
          armor_prof: [],
          ac_formula: "armadura",
          fighting_style: null,
          spell_ability: 3,
          spells_known: [
            "fire-bolt",
            "mage-hand",
            "light",
            "magic-missile",
            "shield",
            "sleep",
            "burning-hands",
            "detect-magic",
            "mage-armor",
            "misty-step",
            "scorching-ray",
          ],
          bonus: { initiative: 0, ac: 0 },
        },
        sheet_play: {
          slots_used: [1, 0, 0, 0, 0, 0, 0, 0, 0],
          prepared: ["magic-missile", "shield", "burning-hands", "misty-step"],
        },
      });
      Object.assign(second, {
        ancestry: "Anão da Colina",
        class_name: "Clérigo",
        subclass: "Domínio da Vida",
        abilities: [14, 8, 15, 10, 16, 12],
        sheet_details: {
          ...second.sheet_details,
          skills: "Intuição, Religião, Medicina",
          saving_throws: "Sabedoria, Carisma",
          spells:
            "Chama Sagrada, Orientação, Taumaturgia, Bênção, Curar Ferimentos",
          equipment: "Maça, cota de escamas, escudo, símbolo sagrado",
        },
      });
      // O mago só leva a adaga no corpo.
      for (const row of rows.guild_inventory)
        if (row.character_id === hero.id)
          row.equipped = row.item_id === "mock-item-c20-1" ? 1 : 0;
    }
  }
  const ok = (data: any = null) => ({ data, error: null });
  const reject = (message: string, code = "P0001") => ({
    data: null,
    error: { code, message },
  });
  const isAdmin = () => role === "admin" || role === "super_admin";
  const isStaff = () => staffRole(role);
  const missingFactor = () =>
    mfaEnforced && role === "super_admin" && !enrolled;
  const authorized = () =>
    logged &&
    (!enrolled || verified) &&
    !missingFactor() &&
    scenario !== "invalid_profile";
  const ownSubscriptionActive = () =>
    rows.guild_subscriptions.some(
      (row) => row.owner_id === uid && row.status === "active",
    );
  const subscriptionDenied =
    "Assinatura inativa: regularize para fazer novas reservas";
  const adminOnly = "Acesso administrativo necessário";
  const loreWriter =
    "Só o Super ADM escreve na Biblioteca. A administração continua lendo todos os verbetes.";
  const changed = (what: string) =>
    `O ${what} mudou enquanto você editava. Confira o valor atual e tente de novo.`;
  const invalid = () => reject("Valor fora do limite", "23514");
  const text = (value: unknown, max: number) => {
    const length = String(value ?? "").trim().length;
    return length >= 1 && length <= max;
  };
  const int = (value: unknown, min: number, max: number) =>
    value != null &&
    Number.isInteger(Number(value)) &&
    Number(value) >= min &&
    Number(value) <= max;
  const itemCategories = [
    "Armas",
    "Armaduras",
    "Consumíveis",
    "Equipamentos",
    "Itens mágicos",
    "Materiais",
  ];
  const loreCategories = ["Locais", "NPCs", "Facções", "Bestiário", "História"];
  // Ciclo 5: mirrors private.guild_level_*, guild_sheet_missing and guild_absence_*.
  const badLevel = "O nível da sessão vai de 1 a 20";
  const validLevel = (b: Row) =>
    b.session_level == null ||
    (typeof b.session_level === "number" && int(b.session_level, 1, 20));
  const levelBand = (level: number) => Math.floor((level - 1) / 4) * 4 + 1;
  const levelRange = (m: Row): [number, number] =>
    m.session_level == null
      ? [m.band, m.band + 3]
      : [Math.max(1, m.session_level - 1), Math.min(20, m.session_level + 1)];
  const levelFits = (m: Row, level: number) => {
    const [min, max] = levelRange(m);
    return level >= min && level <= max;
  };
  const sheetMissing = (c: Row) => {
    const read = (key: string) => {
      const value = String(c.sheet_details?.[key] ?? "");
      return /^[0-9]{1,4}$/.test(value) ? Number(value) : null;
    };
    const max = read("hp_max"),
      hp = read("hp_current");
    return [
      !max && "PV máximos",
      hp === null
        ? "PV atuais"
        : max && hp > max && `PV atuais (no máximo ${max})`,
    ]
      .filter(Boolean)
      .join(" e ");
  };
  const monthOf = (value: unknown) => currentCycle(Date.parse(String(value)));
  const absenceCount = (owner: string) =>
    rows.profiles.find((p) => p.id === owner)?.role !== "player"
      ? 0
      : rows.guild_reservations.filter(
          (r) =>
            r.owner_id === owner &&
            r.status === "absent" &&
            r.absent_at &&
            missions.some(
              (m) =>
                m.id === r.mission_id &&
                monthOf(m.starts_at) === currentCycle(),
            ),
        ).length;
  const overLimit = (owner: string) =>
    absenceLimit !== null && absenceCount(owner) >= absenceLimit;
  const absenceRelease = () => {
    const [year, month] = currentCycle().split("-").map(Number);
    return new Date(Date.UTC(year, month, 1)).toISOString().slice(0, 10);
  };
  const releaseText = () => absenceRelease().split("-").reverse().join("/");
  // Ciclo 8: mirrors private.guild_overlap, guild_session_member, guild_terms_* and guild_only_hp.
  const notAvailable = "Esta função ainda não está disponível";
  const overlap = (m: Row, who = uid) => {
    const span = (x: Row) => {
      const start = Date.parse(x.starts_at);
      return [start, start + x.duration_minutes * 60000];
    };
    const [start, end] = span(m);
    const other = missions
      .filter((o) => {
        const [from, to] = span(o);
        return (
          o.id !== m.id &&
          o.status === "open" &&
          from < end &&
          start < to &&
          (o.gm_id === who ||
            rows.guild_reservations.some(
              (r) =>
                r.mission_id === o.id &&
                r.owner_id === who &&
                r.status === "reserved",
            ))
        );
      })
      .sort((x, y) => Date.parse(x.starts_at) - Date.parse(y.starts_at))[0];
    if (!other) return null;
    const when = new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo",
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .format(new Date(other.starts_at))
      .replace(/,? /, " às ");
    return `${other.gm_id === who ? "Você mestra" : "Você já tem reserva em"} ${other.title} nesse horário (${when})`;
  };
  const activeBooking = (mission_id: string) =>
    rows.guild_reservations.some(
      (r) =>
        r.mission_id === mission_id &&
        r.owner_id === uid &&
        r.status === "reserved",
    );
  const sessionMember = (mission_id: string) =>
    isAdmin() ||
    (role === "gm" &&
      missions.some((m) => m.id === mission_id && m.gm_id === uid)) ||
    activeBooking(mission_id);
  /** The published version in force of each text that this account has not accepted. */
  const currentTerms = () =>
    ["regulamento", "privacidade"].flatMap(
      (kind) =>
        rows.guild_terms
          .filter((t) => t.kind === kind)
          .sort((x, y) => y.version - x.version)[0] ?? [],
    );
  const pendingTerms = () =>
    features.terms
      ? currentTerms().filter(
          (t) =>
            !rows.guild_terms_acceptances.some(
              (x) => x.owner_id === uid && x.terms_id === t.id,
            ),
        )
      : [];
  const onlyHp = (before: Row, after: Row) => {
    const rest = ({ hp_current: _, ...others }: Row) =>
      JSON.stringify(Object.entries(others).sort());
    return (
      rest(before) === rest(after) &&
      before.hp_current !== after.hp_current &&
      /^[0-9]{1,4}$/.test(String(after.hp_current ?? ""))
    );
  };
  // Ciclo 7: mirrors private.guild_ability_bonus, guild_sheet_check and guild_clip.
  const noAbilities = scenario === "c7_no_migration";
  const abilityBonusError = (source: string, bonus: unknown) => {
    if (
      !Array.isArray(bonus) ||
      bonus.length !== 6 ||
      bonus.some((x) => x !== 0 && x !== 1 && x !== 2)
    )
      return "Informe o bônus dos seis atributos, de 0 a 2 em cada um";
    const total = bonus.reduce((sum, x) => sum + x, 0);
    if (source !== "race")
      return total === 2 ? "" : "O aumento de nível soma exatamente 2 pontos";
    return bonus.every((x) => x === 1) || (total >= 1 && total <= 4)
      ? ""
      : "O bônus de raça soma até 4 pontos, ou 1 em cada atributo";
  };
  const sheetFields =
    "hp_current hp_max armor_class initiative speed saving_throws skills proficiencies languages features feats spells spell_slots equipment alignment appearance personality ideals bonds flaws".split(
      " ",
    );
  const sheetError = (details: unknown) =>
    !details ||
    typeof details !== "object" ||
    Array.isArray(details) ||
    new TextEncoder().encode(JSON.stringify(details)).length > 32000
      ? "Ficha inválida"
      : Object.entries(details).some(
            ([key, value]) =>
              !sheetFields.includes(key) || String(value ?? "").length > 4000,
          )
        ? "Campo de ficha inválido"
        : "";
  /** Back to review; the comment only lives while changes are requested. */
  const reopenSheet = (c: Row) => {
    c.sheet_review = "pending";
    if (!noAbilities) c.review_comment = null;
  };
  const clip = (message: string) =>
    message.length > 300 ? message.slice(0, 299) + "…" : message;
  const missionFields = (b: Row): Row => ({
    title: String(b.title ?? "").trim(),
    description: String(b.description ?? "").trim(),
    starts_at: new Date(b.starts_at).toISOString(),
    duration_minutes: Number(b.duration_minutes),
    capacity: Number(b.capacity),
    band: b.session_level == null ? Number(b.band) : levelBand(b.session_level),
    session_level: b.session_level ?? null,
    difficulty: Number(b.difficulty),
    theme: String(b.theme ?? "Exploração").slice(0, 80),
    hotmart_url: String(b.hotmart_url ?? "").trim() || null,
    art: Number(b.art ?? 1),
  });
  const validMission = (m: Row) =>
    text(m.title, 120) &&
    text(m.description, 5000) &&
    int(m.duration_minutes, 30, 720) &&
    int(m.capacity, 1, 6) &&
    [1, 5, 9, 13, 17].includes(m.band) &&
    int(m.difficulty, 1, 4) &&
    int(m.art, 0, 7) &&
    (!m.hotmart_url ||
      /^https:\/\/(pay|go|hotmart)\.hotmart\.com\//.test(m.hotmart_url));
  const future = (value: unknown) => Date.parse(String(value)) > Date.now();
  const leaveQueue = (mission_id: string, status: string, owner?: string) => {
    for (const w of rows.guild_waitlist)
      if (
        w.mission_id === mission_id &&
        w.status === "waiting" &&
        (!owner || w.owner_id === owner)
      )
        w.status = status;
  };
  /** Mirrors private.guild_mission_notice when the contract is canceled or closed. */
  const endQueue = (m: Row) => {
    for (const w of rows.guild_waitlist)
      if (w.mission_id === m.id && w.status === "waiting")
        notify(
          w.owner_id,
          "notice",
          clip(
            m.status === "canceled"
              ? `O contrato ${m.title}, em que você esperava uma vaga, foi cancelado. Motivo: ${m.cancel_reason}`
              : `O contrato ${m.title} foi encerrado, e a lista de espera em que você estava terminou.`,
          ),
          m.id,
        );
    leaveQueue(m.id, "left");
  };
  /** One seat freed: one unread notice per person and contract. */
  const freeSeat = (m: Row) => {
    const wasFull = m.booked === m.capacity;
    m.booked--;
    if (!wasFull) return;
    for (const w of rows.guild_waitlist)
      if (
        w.mission_id === m.id &&
        w.status === "waiting" &&
        !rows.guild_notifications.some(
          (n) =>
            n.owner_id === w.owner_id &&
            n.kind === "vacancy" &&
            n.target_id === m.id &&
            !n.read_at,
        )
      ) {
        const clash = features.no_overlap ? overlap(m, w.owner_id) : null;
        notify(
          w.owner_id,
          "vacancy",
          `Uma vaga abriu em ${m.title}. ${clash ? `${clash}, e por isso não dá para reservar esta.` : "Consulte o mural para reservar."}`.slice(
            0,
            300,
          ),
          m.id,
        );
      }
  };
  /** Mirrors private.guild_daily_limit. */
  const createdToday = (list: Row[], owner: string) =>
    list.filter(
      (x) =>
        x[owner] === uid && Date.parse(x.created_at) > Date.now() - 86400000,
    ).length;
  const creditText = (row?: Row) =>
    row?.unlimited
      ? "créditos ilimitados"
      : !row?.balance
        ? "nenhum crédito"
        : row.balance === 1
          ? "1 crédito"
          : row.balance + " créditos";
  /** Players only: the staff does not depend on plan or credit. */
  const accountNotice = (id: string, message: string) => {
    if (rows.profiles.find((p) => p.id === id)?.role === "player")
      notify(id, "notice", message, null);
  };
  const ownCredits = () =>
    rows.guild_credits.find(
      (row) => row.owner_id === uid && row.cycle === currentCycle(),
    );
  /** Creates the month's credits from the plan; what already exists never changes. */
  const grantCredits = (owner?: string) => {
    const cycle = currentCycle();
    for (const s of rows.guild_subscriptions) {
      const plan = PLANS[s.plan as keyof typeof PLANS];
      if (
        (owner && s.owner_id !== owner) ||
        rows.profiles.find((p) => p.id === s.owner_id)?.role !== "player" ||
        s.status !== "active" ||
        !plan ||
        (s.current_period_end && !future(s.current_period_end)) ||
        // Courtesy left over from a former staff member is not a paid plan.
        (s.plan === "lendario" && s.provider === "staff") ||
        rows.guild_credits.some(
          (c) =>
            c.owner_id === s.owner_id && c.cycle === cycle && !c.refund_only,
        )
      )
        continue;
      // A row born from a refund does not replace the plan's credits: they add up.
      const returned = rows.guild_credits.find(
        (c) => c.owner_id === s.owner_id && c.cycle === cycle,
      );
      if (returned) {
        returned.balance += plan.credits ?? 0;
        returned.unlimited = plan.credits === null;
        returned.refund_only = false;
        continue;
      }
      rows.guild_credits.push({
        owner_id: s.owner_id,
        cycle,
        balance: plan.credits ?? 0,
        unlimited: plan.credits === null,
      });
    }
  };
  const notify = (
    owner_id: string,
    kind: string,
    message: string,
    target_id: string | null,
  ) =>
    rows.guild_notifications.push({
      id: "mock-note-" + ++sequence,
      owner_id,
      kind,
      message,
      target_id,
      read_at: null,
      created_at: new Date().toISOString(),
    });
  // admin_conflict: someone reserves or buys right before the first save.
  const raced = new Set<string>();
  const race = (action: string, change: () => void) => {
    if (scenario !== "admin_conflict" || raced.has(action)) return;
    raced.add(action);
    change();
  };
  /** Gives back the credit only when it was spent in the current cycle. */
  const refund = (r: Row) => {
    const credits = rows.guild_credits.find(
      (row) => row.owner_id === r.owner_id && row.cycle === r.cycle,
    );
    if (credits && r.spent && r.cycle === currentCycle()) credits.balance++;
  };
  /** Mirrors guild_reservation_rescheduled: a credit from another month comes back in this one. */
  const refundRescheduled = (r: Row) => {
    if (!r.rescheduled_at || !r.spent || r.cycle === currentCycle()) return;
    grantCredits(r.owner_id);
    const cycle = currentCycle(),
      credits = rows.guild_credits.find(
        (row) => row.owner_id === r.owner_id && row.cycle === cycle,
      );
    if (!credits)
      rows.guild_credits.push({
        owner_id: r.owner_id,
        cycle,
        balance: 1,
        unlimited: false,
        refund_only: true,
      });
    else if (!credits.unlimited) credits.balance++;
  };
  const shortTitle = (title: string) =>
    title.length > 60 ? title.slice(0, 59) + "…" : title;
  const whenText = (value: unknown) =>
    new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo",
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    })
      .format(new Date(String(value)))
      .replace(/,? /, " às ");
  const goldText = (cp: number) => (cp / 100).toLocaleString("pt-BR") + " PO";
  /** Mirrors private.guild_mission_schedule; `old` is the contract before the change. */
  const scheduleError = (m: Row, old?: Row, rescheduling = false) => {
    const start = Date.parse(m.starts_at),
      end = start + m.duration_minutes * 60000,
      from = old ? Date.parse(old.starts_at) : NaN,
      to = old ? from + old.duration_minutes * 60000 : NaN;
    if (
      old &&
      !rescheduling &&
      start !== from &&
      features.reschedule &&
      [
        ...rows.guild_reservations.filter((r) => r.status === "reserved"),
        ...rows.guild_waitlist.filter((w) => w.status === "waiting"),
      ].some((x) => x.mission_id === old.id)
    )
      return "Este contrato tem inscritos ou gente na fila. Para mudar a data, use a remarcação, que avisa a todos.";
    if (!features.gm_no_overlap || (start >= from && end <= to)) return null;
    const other = missions
      .filter(
        (x) =>
          x.id !== old?.id &&
          x.gm_id === m.gm_id &&
          x.status === "open" &&
          Date.parse(x.starts_at) < end &&
          start < Date.parse(x.starts_at) + x.duration_minutes * 60000,
      )
      .sort((x, y) => Date.parse(x.starts_at) - Date.parse(y.starts_at))[0];
    return other
      ? `${m.gm_id === uid ? "Você" : "O mestre deste contrato"} já mestra ${other.title} nesse horário (${whenText(other.starts_at)}). Escolha outra data ou hora.`
      : null;
  };
  const notFound = "Registro não encontrado ou acesso não autorizado";
  const ownCharacter = (id: unknown) =>
    rows.guild_characters.find((c) => c.id === id && c.owner_id === uid);
  // Which public function answers each action, as in the server.
  const actionsOf: Record<string, string[]> = {
    guild_action: [
      "character_create",
      ...(noAbilities ? [] : ["ability_apply"]),
      "mission_create",
      "credit_set",
      "subscription_set",
      "reserve",
      "cancel",
      "mission_close",
      "absence_fix",
      "level_up",
      "item_create",
      "item_offer",
      "buy",
      ...(noLedger ? [] : ["purchase_refund"]),
      "lore_create",
      "rumor_create",
      "rumor_review",
    ],
    guild_edit: [
      "character_edit",
      "mission_edit",
      "mission_cancel",
      "lore_edit",
      "rumor_edit",
    ],
    guild_extra: [
      "sheet_save",
      "sheet_review",
      "wait_join",
      "wait_leave",
      "notifications_read",
    ],
  };
  if (!noPlayer)
    actionsOf.guild_player = [
      "withdraw",
      "session_info_set",
      "item_use",
      "terms_accept",
      "terms_publish",
    ];
  if (!noMessages)
    actionsOf.guild_message = [
      "chat_send",
      "chat_delete",
      "support_open",
      "support_reply",
      "support_close",
      "support_delete",
      ...(noComplaints ? [] : ["chat_complaint", "complaint_read"]),
    ];
  if (!noPromotions)
    actionsOf.guild_promotion = ["promotion_create", "promotion_end"];
  if (!noAdjust) actionsOf.guild_adjust = ["ledger_adjust"];
  if (!noManage)
    actionsOf.guild_manage = [
      "mission_reschedule",
      "reschedule_cancel",
      "reward_fix",
      "item_edit",
    ];
  if (!noTrade) actionsOf.guild_trade = ["sell", "item_import"];
  if (!noSheet) actionsOf.guild_sheet = ["build_save", "play_save"];
  if (!noGear)
    actionsOf.guild_gear = [
      "equip",
      "unequip",
      "attune",
      "unattune",
      "discard",
      "item_rules_edit",
    ];
  const clone = (data: any) => structuredClone(data);
  /** jsonb compara sem a ordem das chaves. */
  const sortKeys = (v: any): any =>
    Array.isArray(v)
      ? v.map(sortKeys)
      : v && typeof v === "object"
        ? Object.fromEntries(
            Object.keys(v)
              .sort()
              .map((k) => [k, sortKeys(v[k])]),
          )
        : v;
  // Ciclo 10: mirrors private.guild_promotion_percent and the price of "buy".
  const closesAt = (x: Row) => Date.parse(x.ended_at ?? x.ends_at);
  const promotionState = (x: Row, now = Date.now()) =>
    closesAt(x) <= now
      ? "ended"
      : Date.parse(x.starts_at) <= now
        ? "active"
        : "scheduled";
  const withDiscount = (price_cp: unknown, discount: number) =>
    Math.ceil((Number(price_cp) * (100 - discount)) / 100);
  const promotionPercent = (item_id: string): number =>
    (features.promotions &&
      promotions.find(
        (x) => x.item_id === item_id && promotionState(x) === "active",
      )?.percent) ||
    0;
  // Ciclo 9: mirrors private.guild_chat_access, guild_support_access, guild_message_text and guild_message_notice.
  const chatDenied = "Só quem participa deste contrato vê a conversa",
    chatOver = "Este contrato terminou: a conversa fica só para leitura",
    ticketMissing = "Chamado não encontrado",
    messageMissing = "Mensagem não encontrada",
    keyReused = "Esta chave de envio já foi usada em outra mensagem",
    tooFast =
      "Muitas mensagens em pouco tempo. Espere um minuto e tente de novo.";
  const chatAccess = (mission_id: unknown) => {
    const m = missions.find((x) => x.id === mission_id);
    if (!m) return null;
    const master = m.gm_id === uid && isStaff();
    const booked = rows.guild_reservations.find(
      (r) =>
        r.mission_id === m.id &&
        r.owner_id === uid &&
        ["reserved", "attended", "absent"].includes(r.status),
    )?.status;
    if (m.status === "open" && (master || booked === "reserved"))
      return "write";
    return master || booked ? "read" : null;
  };
  // Ciclo 11: mirrors private.guild_complaint_party, guild_complaint_conflict,
  // guild_ticket_staff, guild_complaint_staffed and guild_complaint_message.
  const complaintParty = (mission_id: unknown, account: string) =>
    missions.some((m) => m.id === mission_id && m.gm_id === account) ||
    rows.guild_reservations.some(
      (r) => r.mission_id === mission_id && r.owner_id === account,
    );
  const complaintOf = (ticket_id: unknown) =>
    complaints.find((x) => x.ticket_id === ticket_id);
  const complaintConflict = (ticket_id: unknown, account: string) => {
    const x = complaintOf(ticket_id);
    return !!x && complaintParty(x.mission_id, account);
  };
  const ticketStaff = (ticket_id: unknown) =>
    isAdmin() && !complaintConflict(ticket_id, uid);
  const complaintStaffed = (ticket_id: unknown) =>
    members.some(
      (x) =>
        ["admin", "super_admin"].includes(x.id === uid ? role : x.role) &&
        !complaintConflict(ticket_id, x.id),
    );
  const accountEmail = (id: unknown) => id + "@example.test";
  const complaintMessage = (x: Row, reported: unknown) => ({
    id: x.id,
    author:
      rows.guild_characters.find((c) => c.id === x.character_id)?.name ??
      accountName(x.author_id),
    account: accountName(x.author_id),
    account_email: accountEmail(x.author_id),
    from_gm: x.character_id === null,
    mine: false,
    body: x.body,
    created_at: x.created_at,
    deleted_at: x.deleted_at,
    reported: x.id === reported,
  });
  /** Until when the caller's registered read lets the conversation open. */
  const readUntil = (ticket_id: unknown) => {
    const last = complaintReads
      .filter((x) => x.ticket_id === ticket_id && x.reader_id === uid)
      .map((x) => Date.parse(x.read_at));
    return last.length
      ? new Date(Math.max(...last) + 900000).toISOString()
      : null;
  };
  /** Mirrors private.guild_complaint_open. */
  const openComplaint = (
    id: unknown,
  ): { ticket?: Row; complaint?: Row; error?: string } => {
    const ticket = tickets.find((x) => x.id === id && ticketStaff(x.id));
    if (!ticket) return { error: ticketMissing };
    const complaint = complaintOf(ticket.id);
    if (!complaint) return { error: "Este chamado não é uma denúncia" };
    return ticket.status === "open"
      ? { ticket, complaint }
      : {
          error:
            "Esta denúncia foi encerrada: a conversa não pode mais ser lida",
        };
  };
  const ownTicket = (id: unknown) =>
    tickets.find((t) => t.id === id && (ticketStaff(id) || t.owner_id === uid));
  const messageText = (value: unknown, max: number, label: string) => {
    const body =
      typeof value === "string"
        ? value.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, "")
        : "";
    if (!visibleText(body)) return { error: "Escreva " + label };
    // O banco conta caracteres, e não unidades UTF-16.
    return [...body].length > max
      ? { error: `O limite é de ${max} caracteres` }
      : { body };
  };
  const recent = (list: Row[], owner: string, minutes: number) =>
    list.filter(
      (x) =>
        x[owner] === uid &&
        Date.parse(x.created_at) > Date.now() - minutes * 60000,
    ).length;
  /** Someone who has not read the same notice gets no other. */
  const notifyOnce = (
    owner_id: string,
    message: string,
    target_id: string | null,
  ) => {
    const note = clip(message);
    if (
      !rows.guild_notifications.some(
        (n) =>
          n.owner_id === owner_id &&
          n.message === note &&
          n.target_id === target_id &&
          !n.read_at,
      )
    )
      notify(owner_id, "notice", note, target_id);
  };
  const accountName = (id: unknown) =>
    members.find((x) => x.id === id)?.display_name;
  const messagePage = (list: Row[], by: string, before: unknown) => {
    const rest = list
      .filter((x) => before == null || x[by] < Number(before))
      .sort((x, y) => y[by] - x[by]);
    const page = rest.slice(0, 30);
    return { page, next: rest.length > 30 ? page[29][by] : null };
  };
  /** Only on the newest page: every deleted id, for the older pages already open. */
  const deletedIds = (list: Row[], before: unknown) =>
    before == null ? list.filter((x) => x.deleted_at).map((x) => x.id) : [];
  const ticketItem = (t: Row) => ({
    id: t.id,
    number: t.number,
    subject: t.subject,
    status: t.status,
    mine: t.owner_id === uid,
    author: ticketStaff(t.id) ? (accountName(t.owner_id) ?? null) : null,
    answered:
      ticketMessages.filter((x) => x.ticket_id === t.id && !x.deleted_at).at(-1)
        ?.from_staff ?? false,
    created_at: t.created_at,
    updated_at: t.updated_at,
    ...(noComplaints
      ? {}
      : {
          author_email: ticketStaff(t.id) ? accountEmail(t.owner_id) : null,
          complaint: complaintItem(t),
        }),
  });
  const complaintItem = (t: Row) => {
    const x = complaintOf(t.id);
    return x
      ? {
          mission_id: x.mission_id,
          mission: missions.find((m) => m.id === x.mission_id)!.title,
          message_id: x.message_id,
          staffed: complaintStaffed(t.id),
          can_read:
            t.status === "open" &&
            features.chat_complaints &&
            ticketStaff(t.id),
        }
      : null;
  };
  const messageItem = (x: Row, author: Row) => ({
    id: x.id,
    ...author,
    mine: x.author_id === uid,
    body: x.deleted_at ? null : x.body,
    created_at: x.created_at,
    deleted_at: x.deleted_at,
  });
  const getRoom = (gmMode = false) => ({
    ...room,
    characters: characters
      .slice(0, 1)
      .map((c) => ({ ...c, ...c.sheet_details }))
      .concat(
        rollsScenario && gmMode ? tableChars.slice(1).map(tableQuick) : [],
      ),
    ...(rollsScenario ? tableRolls.view(room) : {}),
  });
  const session = () =>
    logged
      ? {
          access_token: "mock-token",
          refresh_token: "mock-refresh",
          token_type: "bearer",
          expires_in: 3600,
          user: {
            id: uid,
            email: "aventureiro@example.test",
            email_confirmed_at: date(-10),
            aud: "authenticated",
            app_metadata: {},
            user_metadata: {},
            created_at: date(-10),
          },
        }
      : null;
  const listeners = new Set<(event: string, value: any) => void>();
  const emit = (event: string) =>
    listeners.forEach((fn) => fn(event, session()));
  let sequence = 0;
  return {
    auth: {
      onAuthStateChange(fn: (event: string, value: any) => void) {
        listeners.add(fn);
        queueMicrotask(() => fn("INITIAL_SESSION", session()));
        return {
          data: { subscription: { unsubscribe: () => listeners.delete(fn) } },
        };
      },
      getUser: async () => ok({ user: session()?.user ?? null }),
      mfa: {
        getAuthenticatorAssuranceLevel: async () =>
          ok({
            currentLevel: verified ? "aal2" : "aal1",
            nextLevel: enrolled ? "aal2" : "aal1",
          }),
        listFactors: async () =>
          ok({
            all: enrolled ? [mockFactor] : [],
            totp: enrolled ? [mockFactor] : [],
            phone: [],
          }),
        enroll: async () => {
          enrolling = true;
          return ok({
            id: mockFactor.id,
            totp: { qr_code: "", secret: "TESTE-SEM-AUTENTICADOR-REAL" },
          });
        },
        unenroll: async () => {
          enrolling = false;
          return ok();
        },
        challengeAndVerify: async ({
          factorId,
          code,
        }: {
          factorId: string;
          code: string;
        }) => {
          await pause();
          if (
            factorId !== mockFactor.id ||
            code !== "123456" ||
            (!enrolled && !enrolling)
          )
            return {
              data: null,
              error: {
                code: "invalid_credentials",
                message: "Código inválido (mock)",
              },
            };
          enrolled = true;
          verified = true;
          enrolling = false;
          return ok();
        },
      },
      updateUser: async () => ok({ user: session()?.user }),
      async signInWithPassword(input: { email: string; password: string }) {
        await pause();
        if (input.email.startsWith("invalid") || input.password === "invalid")
          return {
            data: null,
            error: {
              code: "invalid_credentials",
              message: "Credenciais inválidas (mock)",
            },
          };
        enrolled = enrolled || input.email.startsWith("mfa");
        verified = false;
        role = input.email.startsWith("gm") ? "gm" : "player";
        rows.profiles[0].role = role;
        logged = true;
        sessionStorage.setItem(marker, role);
        emit("SIGNED_IN");
        return ok({ session: session() });
      },
      async signOut(options?: { scope?: string }) {
        if (options?.scope === "others") return ok();
        logged = false;
        verified = false;
        sessionStorage.setItem(marker, "login");
        emit("SIGNED_OUT");
        return ok();
      },
    },
    from(table: string) {
      mockRequests.push(table);
      let result = clone(rows[table] || []) as Row[];
      if (table === "guild_subscriptions")
        result = authorized()
          ? result.filter((row) => isAdmin() || row.owner_id === uid)
          : [];
      if (["guild_credits", "guild_ledger"].includes(table) && !isAdmin())
        result = result.filter((row) => row.owner_id === uid);
      // Mirrors reservations_read, waitlist_read and characters_read: own rows, everything for
      // the administration and, for a GM, only what belongs to their contracts.
      if (!isAdmin()) {
        const mine = (missionId: string) =>
          role === "gm" &&
          rows.guild_missions.some(
            (m) => m.id === missionId && m.gm_id === uid,
          );
        if (["guild_reservations", "guild_waitlist"].includes(table))
          result = result.filter(
            (row) => row.owner_id === uid || mine(row.mission_id),
          );
        if (table === "guild_characters")
          result = result.filter(
            (row) =>
              row.owner_id === uid ||
              // The waitlist does not open the sheet; a reservation does.
              rows.guild_reservations.some(
                (r) => r.character_id === row.id && mine(r.mission_id),
              ),
          );
      }
      // Super ADM without a verified factor reads nothing but the own profile.
      if (table !== "profiles" && missingFactor()) result = [];
      if (table === "guild_session_info")
        result = result.filter(
          (row) => features.session_info && sessionMember(row.mission_id),
        );
      if (table === "guild_item_uses")
        result = result.filter((row) => row.owner_id === uid);
      if (table === "guild_item_exits" && !isAdmin())
        result = result.filter((row) => row.owner_id === uid);
      if (table === "guild_terms" && !features.terms && role !== "super_admin")
        result = [];
      if (table === "guild_terms_acceptances" && !isAdmin())
        result = result.filter((row) => row.owner_id === uid);
      let single = false;
      let writeError = false;
      let readError =
        (noLedger && table === "guild_ledger") ||
        (noPlayer &&
          [
            "guild_session_info",
            "guild_item_uses",
            "guild_terms",
            "guild_terms_acceptances",
          ].includes(table)) ||
        (noGear && table === "guild_item_exits")
          ? reject(
              `Could not find the table 'public.${table}' in the schema cache`,
              "PGRST205",
            )
          : [
                "guild_chat_messages",
                "guild_support_tickets",
                "guild_support_messages",
                "guild_complaints",
                "guild_complaint_reads",
                "guild_promotions",
              ].includes(table)
            ? reject(`permission denied for table ${table}`, "42501")
            : null;
      let profileUpdate: string | undefined;
      let ownProfileFilter = false;
      const q = {
        select: (columns: string) => {
          if (noLedger && /refund_until|refunded_at/.test(columns))
            readError = reject(
              "column guild_purchases.refund_until does not exist",
              "42703",
            );
          if (noAbilities && /ability_increases|review_comment/.test(columns))
            readError = reject(
              "column guild_characters.ability_increases does not exist",
              "42703",
            );
          return q;
        },
        // Only own display_name has direct UPDATE permission; subscriptions remain read-only.
        insert: (_values: unknown) => {
          writeError = true;
          return q;
        },
        update: (values: unknown) => {
          const v = values as Row;
          if (
            table === "profiles" &&
            authorized() &&
            Object.keys(v).length === 1 &&
            typeof v.display_name === "string" &&
            v.display_name.trim().length >= 1 &&
            v.display_name.trim().length <= 80
          )
            profileUpdate = v.display_name.trim();
          else writeError = true;
          return q;
        },
        delete: () => {
          writeError = true;
          return q;
        },
        eq: (key: string, value: unknown) => {
          if (key === "id" && value === uid) ownProfileFilter = true;
          result = result.filter((r) => r[key] === value);
          return q;
        },
        lt: (key: string, value: number | string) => {
          result = result.filter((r) => r[key] < value);
          return q;
        },
        order: (key: string, options?: { ascending?: boolean }) => {
          result.sort(
            (a, b) =>
              (typeof a[key] === "number" && typeof b[key] === "number"
                ? a[key] - b[key]
                : String(a[key] ?? "").localeCompare(String(b[key] ?? ""))) *
              (options?.ascending === false ? -1 : 1),
          );
          return q;
        },
        limit: (n: number) => {
          result = result.slice(0, n);
          return q;
        },
        single: () => {
          if (
            table === "guild_characters" &&
            (scenario === "r2_conflict" || scenario === "r2_merge")
          ) {
            const c = rows.guild_characters.find((x) => x.id === result[0]?.id);
            if (c) {
              c.sheet_details.hp_current = "15";
              result = [clone(c)];
            }
          }
          single = true;
          return q;
        },
        then: (resolve: (r: any) => void) => {
          if (profileUpdate !== undefined) {
            if (!ownProfileFilter) writeError = true;
            else {
              const profile = rows.profiles.find((p) => p.id === uid);
              if (profile) {
                profile.display_name = profileUpdate;
                members[0].display_name = profileUpdate;
                result = [clone(profile)];
              }
            }
          }
          return Promise.resolve(
            readError
              ? readError
              : writeError
                ? reject("Permissão insuficiente", "42501")
                : ok(single ? result[0] || null : result),
          ).then(resolve);
        },
      };
      return q;
    },
    async rpc(name: string, args?: { a: string; b: Row }) {
      mockRequests.push(name);
      if (name === "guild_mfa_required")
        return mfaEnforced
          ? ok(true)
          : reject(
              "Could not find the function public.guild_mfa_required",
              "PGRST202",
            );
      if (name === "guild_features") {
        if (noLedger)
          return reject(
            "Could not find the function public.guild_features",
            "PGRST202",
          );
        if (!authorized()) return reject("Acesso não autorizado");
        return ok({
          ...features,
          ...(noPlayer ? {} : { cancel_hours: cancelHours }),
        });
      }
      if (["guild_party", "guild_terms_status"].includes(name)) {
        if (noPlayer)
          return reject(
            `Could not find the function public.${name}`,
            "PGRST202",
          );
        if (!authorized()) return reject("Acesso não autorizado");
        if (name === "guild_terms_status") {
          const pending = pendingTerms().map(({ body: _, ...t }) => t);
          return ok(
            clone({ pending, blocks: !isStaff() && pending.length > 0 }),
          );
        }
        const mission_id = (args as Row | undefined)?.mission;
        if (!features.party) return reject(notAvailable);
        if (!sessionMember(mission_id))
          return reject("Só quem tem reserva neste contrato vê a companhia");
        return ok(
          rows.guild_reservations
            .filter(
              (r) => r.mission_id === mission_id && r.status === "reserved",
            )
            .map((r) => {
              const c = rows.guild_characters.find(
                (x) => x.id === r.character_id,
              )!;
              return {
                name: c.name,
                class_name: c.class_name,
                level: c.level,
                mine: r.owner_id === uid,
              };
            })
            .sort((x, y) => x.name.localeCompare(y.name)),
        );
      }
      if (
        [
          "guild_chat",
          "guild_support_tickets",
          "guild_support_ticket",
        ].includes(name)
      ) {
        if (noMessages)
          return reject(
            `Could not find the function public.${name}`,
            "PGRST202",
          );
        if (!authorized()) return reject("Acesso não autorizado");
        const p = (args ?? {}) as Row;
        if (!features[name === "guild_chat" ? "contract_chat" : "support"])
          return reject(notAvailable);
        if (name === "guild_chat") {
          const access = chatAccess(p.mission);
          if (!access) return reject(chatDenied);
          const all = chat.filter((x) => x.mission_id === p.mission);
          const { page, next } = messagePage(all, "id", p.before);
          return ok({
            access,
            messages: page.map((x) =>
              messageItem(x, {
                author:
                  x.character_id === null
                    ? accountName(x.author_id)
                    : rows.guild_characters.find((c) => c.id === x.character_id)
                        ?.name,
                from_gm: x.character_id === null,
              }),
            ),
            next,
            deleted: deletedIds(all, p.before),
          });
        }
        if (name === "guild_support_tickets") {
          if (p.state != null && !["open", "closed"].includes(p.state))
            return reject("Situação inválida");
          const { page, next } = messagePage(
            tickets.filter(
              (t) =>
                (ticketStaff(t.id) || t.owner_id === uid) &&
                (p.state == null || t.status === p.state),
            ),
            "number",
            p.before,
          );
          return ok({ tickets: page.map(ticketItem), next });
        }
        const ticket = ownTicket(p.ticket);
        if (!ticket) return reject(ticketMissing);
        const all = ticketMessages.filter((x) => x.ticket_id === ticket.id);
        const { page, next } = messagePage(all, "id", p.before);
        return ok({
          ticket: ticketItem(ticket),
          messages: page.map((x) =>
            messageItem(x, {
              author:
                x.from_staff && !ticketStaff(ticket.id)
                  ? "Administração"
                  : (accountName(x.author_id) ?? "Administração"),
              from_staff: x.from_staff,
            }),
          ),
          next,
          deleted: deletedIds(all, p.before),
        });
      }
      if (["guild_complaint_chat", "guild_complaint_reads"].includes(name)) {
        if (noComplaints)
          return reject(
            `Could not find the function public.${name}`,
            "PGRST202",
          );
        if (!authorized()) return reject("Acesso não autorizado");
        const p = (args ?? {}) as Row;
        if (name === "guild_complaint_reads") {
          if (!isAdmin()) return reject(adminOnly);
          if (!features.chat_complaints) return reject(notAvailable);
          const { page, next } = messagePage(
            complaintReads.filter(
              (x) =>
                (p.ticket == null || x.ticket_id === p.ticket) &&
                ticketStaff(x.ticket_id),
            ),
            "id",
            p.before,
          );
          return ok({
            reads: page.map((x) => ({
              id: x.id,
              reader: accountName(x.reader_id),
              reader_email: accountEmail(x.reader_id),
              mine: x.reader_id === uid,
              read_at: x.read_at,
              ticket_id: x.ticket_id,
              number: tickets.find((t) => t.id === x.ticket_id)!.number,
              mission: missions.find(
                (m) => m.id === complaintOf(x.ticket_id)!.mission_id,
              )!.title,
            })),
            next,
          });
        }
        if (!features.chat_complaints || !features.support)
          return reject(notAvailable);
        const { ticket: t, complaint, error } = openComplaint(p.ticket);
        if (error) return reject(error);
        const until = readUntil(t!.id);
        if (!until || Date.parse(until) <= Date.now())
          return reject("Registre a leitura para abrir esta conversa");
        const x = complaint!;
        const all = chat.filter((y) => y.mission_id === x.mission_id);
        const { page, next } = messagePage(all, "id", p.before);
        const reported = all.find((y) => y.id === x.message_id);
        return ok({
          ticket: ticketItem(t!),
          until,
          messages: page.map((y) => complaintMessage(y, x.message_id)),
          next,
          reported: reported ? complaintMessage(reported, reported.id) : null,
          erased:
            p.before == null
              ? all
                  .filter((y) => y.deleted_at)
                  .map(({ id, deleted_at }) => ({ id, deleted_at }))
              : [],
        });
      }
      if (name === "guild_promotions") {
        if (noPromotions)
          return reject(
            `Could not find the function public.${name}`,
            "PGRST202",
          );
        if (!authorized()) return reject("Acesso não autorizado");
        if (!features.promotions) return reject(notAvailable);
        const { state = "active", before = null } = (args ?? {}) as Row;
        if (!["active", "scheduled", "ended"].includes(state))
          return reject("Situação inválida");
        if (state !== "active" && !isAdmin()) return reject(adminOnly);
        const now = Date.now();
        const list = promotions
          .filter((x) => promotionState(x, now) === state)
          .sort(
            state === "active"
              ? (x, y) => closesAt(x) - closesAt(y)
              : state === "scheduled"
                ? (x, y) => Date.parse(x.starts_at) - Date.parse(y.starts_at)
                : (x, y) => closesAt(y) - closesAt(x),
          );
        const from = before ? list.findIndex((x) => x.id === before) + 1 : 0;
        const page =
          state !== "ended"
            ? list
            : before && !from
              ? []
              : list.slice(from, from + 30);
        return ok({
          now: new Date(now).toISOString(),
          promotions: page.map((x) => {
            const item = rows.guild_items.find((i) => i.id === x.item_id)!,
              discount = Math.max(item.discount, x.percent);
            return {
              id: x.id,
              item_id: item.id,
              item: item.name,
              percent: x.percent,
              starts_at: x.starts_at,
              ends_at: x.ended_at ?? x.ends_at,
              ended_early: x.ended_at !== null,
              full_price_cp: item.price_cp,
              discount,
              price_cp: withDiscount(item.price_cp, discount),
              applies: x.percent > item.discount,
            };
          }),
          next:
            state === "ended" && page.length && list.length > from + 30
              ? page.at(-1)!.id
              : null,
        });
      }
      if (name === "guild_credits_ensure") {
        if (!authorized()) return reject("Acesso não autorizado");
        if (isAdmin()) grantCredits();
        else if (!isStaff()) grantCredits(uid);
        return ok({ ok: true });
      }
      if (name === "guild_absences") {
        if (!authorized()) return reject("Acesso não autorizado");
        const count = absenceCount(uid);
        return ok({
          count,
          limit: absenceLimit,
          blocked_until: overLimit(uid) ? absenceRelease() : null,
        });
      }
      if (name === "guild_member_list")
        return authorized() && isAdmin()
          ? ok(clone(members))
          : reject(adminOnly);
      if (name === "guild_master_names") {
        if (!authorized()) return reject("Acesso não autorizado", "42501");
        const masterIds = new Set(
          rows.guild_missions.map((mission) => mission.gm_id),
        );
        return ok(
          rows.profiles
            .filter((profile) => masterIds.has(profile.id))
            .map(({ id, display_name }) => ({ id, display_name })),
        );
      }
      // Ciclo 19: mirrors private.guild_rumor_authors.
      if (name === "guild_rumor_authors") {
        if (noAdjust)
          return reject(
            "Could not find the function public.guild_rumor_authors",
            "PGRST202",
          );
        if (!authorized()) return reject("Acesso não autorizado", "42501");
        const authorIds = new Set(rows.guild_rumors.map((r) => r.author_id));
        return ok(
          rows.profiles
            .filter((profile) => authorIds.has(profile.id))
            .map(({ id, display_name }) => ({ id, display_name })),
        );
      }
      const a = args?.a,
        b = args?.b || {};
      mockActions.push({ name, a, b: clone(b) });
      if (name === "guild_vtt") {
        if (a === "state" && b.mission_id !== missions[0].id)
          return ok({
            open: false,
            title: "Mesa não aberta",
            tokens: [],
            rolls: [],
            chat: [],
            characters: [],
          });
        const c = characters.find((x) => x.id === b.character_id),
          t = room.tokens.find((x) => x.id === b.character_id);
        if (
          [
            "roll_check",
            "roll_attack",
            "roll_damage",
            "effect_add",
            "effect_remove",
            "effect_clear",
          ].includes(String(a))
        ) {
          if (!rollsScenario) return reject("Operação inválida");
          const done = await tableRolls.act(String(a), b, b.mode === "gm", room);
          if ("error" in done) return reject(done.error);
          return ok({
            ...clone(getRoom(b.mode === "gm")),
            ...(done.rollId ? { roll_id: done.rollId } : {}),
          });
        }
        switch (a) {
          case "sheet":
            if (rollsScenario) {
              const tc = tableChars.find((x) => x.id === b.character_id);
              if (!tc || (!tc.mine && b.mode !== "gm"))
                return reject("Ficha não autorizada");
              return ok({
                sheet: {
                  ...(c ?? tableQuick(tc)),
                  name: tc.name,
                  level: tc.level,
                  class_name: tc.class_name,
                  subclass: tc.subclass,
                  abilities: tc.abilities,
                  background: c?.background ?? "",
                  bio: c?.bio ?? "",
                  peg: c?.peg ?? 0,
                  gold_cp: c?.gold_cp ?? 0,
                  sheet_review: tc.review,
                  sheet_notes: c?.sheet_notes ?? "",
                  details: c?.sheet_details ?? {},
                  inventory: tc.items.map((i) => ({ name: i.name, quantity: 1 })),
                  play: await tableRolls.sheetPlay(tc.id, room),
                },
              });
            }
            return ok({
              sheet: {
                ...c,
                details: c?.sheet_details,
                inventory: [{ name: items[0].name, quantity: 1 }],
              },
            });
          case "move":
            if (t) {
              t.x = b.x;
              t.y = b.y;
            }
            break;
          case "mark":
          case "mark_clear": {
            if (!room.marks) return reject("Operação inválida");
            if (!room.open) return reject("A mesa está fechada");
            if (
              a === "mark" &&
              !(b.x >= 0 && b.x <= 15 && b.y >= 0 && b.y <= 9)
            )
              return reject("Posição inválida");
            room.marks =
              a === "mark_clear" && b.mode === "gm" && b.all
                ? []
                : room.marks.filter((m) => !m.mine);
            if (a === "mark")
              room.marks.push({
                id: String(++sequence),
                name: b.mode === "gm" ? "Mestre" : characters[0].name,
                x: b.x,
                y: b.y,
                mine: true,
                at: new Date().toISOString(),
              });
            break;
          }
          case "hp_adjust":
            if (c)
              c.sheet_details.hp_current = String(
                Math.max(
                  0,
                  Math.min(
                    Number(c.sheet_details.hp_max),
                    Number(c.sheet_details.hp_current) + b.delta,
                  ),
                ),
              );
            break;
          case "hp_setup":
            if (c) {
              c.sheet_details.hp_current = String(b.current);
              c.sheet_details.hp_max = String(b.max);
            }
            break;
          case "condition":
            if (t) {
              const condition = b.condition || b.condition_id;
              if (t.conditions.includes(condition))
                t.conditions = t.conditions.filter((x) => x !== condition);
              else t.conditions.push(condition);
            }
            break;
          case "chat":
            room.chat.unshift({
              id: String(++sequence),
              name: "Guilherme",
              message: b.message,
              at: date(0),
            });
            break;
          case "roll": {
            const dice = Array.from(
              { length: b.roll_mode === "normal" ? b.count : 2 },
              () => Math.ceil(b.sides / 2),
            );
            room.rolls.unshift({
              id: String(++sequence),
              name: "Guilherme",
              sides: b.sides,
              count: b.count,
              modifier: b.modifier,
              roll_mode: b.roll_mode,
              values: dice,
              results: dice,
              rolls: dice,
              dice,
              result:
                (b.roll_mode === "normal"
                  ? dice.reduce((x, y) => x + y, 0)
                  : dice[0]) + b.modifier,
              at: date(0),
            });
            break;
          }
          case "open":
            room.open = true;
            break;
          case "close":
            room.open = false;
            if (room.marks) room.marks = [];
            if (room.effects) room.effects = [];
            break;
        }
        return ok(clone(getRoom(b.mode === "gm")));
      }
      if (!authorized()) return reject("Acesso não autorizado");
      if (!actionsOf[name]?.includes(String(a)))
        return reject("Operação desconhecida");
      /** Same tail as the server: records the event and returns the target. */
      const done = (target: string, detail: string | null = null) => {
        rows.guild_events.push({
          id: ++sequence,
          actor_id: uid,
          action: a,
          target_id: target,
          detail,
          created_at: new Date().toISOString(),
        });
        return ok({ ok: true, id: target });
      };
      if (a === "buy") {
        await pause();
        await pause();
        await pause();
        const sent =
          b.key &&
          rows.guild_purchases.find(
            (x) => x.owner_id === uid && x.client_key === b.key,
          );
        if (sent)
          return sent.item_id === b.item_id &&
            sent.character_id === b.character_id
            ? ok({ ok: true, id: sent.id })
            : reject("Esta chave de envio já foi usada em outra compra");
        const item = rows.guild_items.find((x) => x.id === b.item_id),
          character = rows.guild_characters.find(
            (x) => x.id === b.character_id && x.owner_id === uid,
          );
        if (!item || item.stock < 1) return reject("Item indisponível");
        if (scenario === "r3_price_error" && item.price_cp === 500) {
          item.price_cp = 600;
          return reject("Preço alterado; atualize o mercado");
        }
        const cost = withDiscount(
          item.price_cp,
          Math.max(item.discount, promotionPercent(item.id)),
        );
        if (!character) return reject("Personagem inválido");
        if (character.gold_cp < cost) return reject("Ouro insuficiente");
        if (cost !== b.expected_price_cp)
          return reject("Preço alterado; atualize o mercado");
        const purchaseId = "purchase-" + ++sequence;
        changeBalance(character, "compra", -cost, 0, purchaseId);
        item.stock--;
        const existing = rows.guild_inventory.find(
          (x) => x.character_id === character.id && x.item_id === item.id,
        );
        if (existing) existing.quantity++;
        else
          rows.guild_inventory.push({
            character_id: character.id,
            item_id: item.id,
            quantity: 1,
            ...(noGear ? {} : { equipped: 0, attuned: 0 }),
          });
        rows.guild_purchases.push({
          id: purchaseId,
          owner_id: uid,
          character_id: character.id,
          item_id: item.id,
          price_cp: cost,
          ...(noManage ? {} : { item_name: item.name }),
          client_key: b.key ?? null,
          created_at: new Date().toISOString(),
          ...(noLedger
            ? {}
            : {
                refund_until: features.purchase_refund
                  ? new Date(Date.now() + 24 * 3600000).toISOString()
                  : null,
                refunded_at: null,
              }),
          ...(noTrade ? {} : { sold_at: null }),
        });
        return done(purchaseId);
      }
      if (a === "purchase_refund") {
        await pause();
        if (!features.purchase_refund)
          return reject("A devolução de compras ainda não está disponível");
        const bought = rows.guild_purchases.find(
          (x) => x.id === b.purchase_id && ownCharacter(x.character_id),
        );
        if (!bought) return reject("Compra não encontrada");
        const c = ownCharacter(bought.character_id)!,
          item = rows.guild_items.find((x) => x.id === bought.item_id)!;
        if (bought.refunded_at) return reject("Esta compra já foi devolvida");
        // Ciclo 21: mirrors private.guild_purchase_sold_guard (runs after the other checks
        // on the server, but nothing else changes before it).
        const soldGuard = !!bought.sold_at;
        if (!bought.refund_until)
          return reject("Esta compra é anterior à regra de devolução");
        if (!future(bought.refund_until))
          return reject(
            "O prazo de 24 horas para devolver esta compra terminou",
          );
        // Started, and its end (the scheduled one, or an earlier closing) is after the purchase; an absence counts too, only a canceled booking does not.
        const played = rows.guild_reservations.some((r) => {
          const m = missions.find((x) => x.id === r.mission_id),
            closed = rows.guild_reports.find(
              (x) => x.mission_id === r.mission_id,
            )?.created_at;
          return (
            r.character_id === c.id &&
            r.status !== "canceled" &&
            m &&
            Math.min(
              Date.parse(m.starts_at) + m.duration_minutes * 60000,
              closed ? Date.parse(closed) : Infinity,
            ) > Date.parse(bought.created_at) &&
            !future(m.starts_at)
          );
        });
        if (played)
          return reject(
            `Esta compra não pode ser devolvida: ${c.name} teve uma sessão durante ou depois dela`,
          );
        const carried = rows.guild_inventory.find(
          (x) => x.character_id === c.id && x.item_id === item.id,
        );
        if (
          !carried &&
          !noPlayer &&
          rows.guild_item_uses.some(
            (x) =>
              x.character_id === c.id &&
              x.item_id === item.id &&
              Date.parse(x.created_at) >= Date.parse(bought.created_at),
          )
        )
          return reject("Este item já foi usado e não pode ser devolvido");
        if (!carried)
          return reject(`O item não está mais na mochila de ${c.name}`);
        if (soldGuard)
          return reject(
            "Esta compra já foi vendida ao balcão e não pode ser devolvida",
          );
        if (--carried.quantity === 0)
          rows.guild_inventory.splice(rows.guild_inventory.indexOf(carried), 1);
        else clampGear(carried);
        changeBalance(c, "devolucao", bought.price_cp, 0, bought.id);
        item.stock = Math.min(item.stock + 1, 1000000);
        bought.refunded_at = new Date().toISOString();
        return done(bought.id);
      }
      if (a === "lore_create" || a === "lore_edit") {
        if (!isAdmin()) return reject(adminOnly);
        const r = rows.guild_lore.find((x) => x.id === b.id);
        if (a === "lore_edit" && !r) return reject(notFound);
        // Ciclo 19: mirrors private.guild_lore_writer, que só dispara quando há linha a gravar.
        if (!noAdjust && role !== "super_admin") return reject(loreWriter);
        const values = {
          title: String(b.title ?? "").trim(),
          category: b.category,
          body: String(b.body ?? "").trim(),
          art: Number(b.art ?? 3),
        };
        if (
          !text(values.title, 120) ||
          !loreCategories.includes(values.category) ||
          !text(values.body, 12000) ||
          !int(values.art, 0, 7)
        )
          return invalid();
        if (r && a === "lore_edit") {
          Object.assign(r, values);
          return done(r.id);
        }
        const id = "lore-" + ++sequence;
        rows.guild_lore.unshift({
          id,
          author_id: uid,
          ...values,
          created_at: new Date().toISOString(),
        });
        return done(id);
      }
      if (a === "rumor_create" || a === "rumor_edit") {
        const r = rows.guild_rumors.find(
          (x) =>
            x.id === b.id &&
            x.status === "Rumor" &&
            (x.author_id === uid || role === "super_admin"),
        );
        if (a === "rumor_edit" && !r) return reject(notFound);
        const values = {
          title: String(b.title ?? "").trim(),
          body: String(b.body ?? "").trim(),
        };
        if (!text(values.title, 120) || !text(values.body, 5000))
          return invalid();
        if (r && a === "rumor_edit") {
          Object.assign(r, values);
          return done(r.id);
        }
        if (createdToday(rows.guild_rumors, "author_id") >= 10)
          return reject(
            "Você já contou 10 boatos nas últimas 24 horas. Volte a contar amanhã.",
          );
        const id = "rumor-" + ++sequence;
        rows.guild_rumors.unshift({
          id,
          author_id: uid,
          status: "Rumor",
          ...values,
          created_at: new Date().toISOString(),
        });
        return done(id);
      }
      if (a === "rumor_review") {
        if (role !== "super_admin")
          return reject("Somente Super ADM pode validar o cânone");
        const r = rows.guild_rumors.find((x) => x.id === b.id);
        if (!r) return reject("Boato não encontrado");
        if (!["Rumor", "Confirmado", "Contestado"].includes(b.status))
          return invalid();
        r.status = b.status;
        return done(r.id);
      }
      if (a === "notifications_read") {
        rows.guild_notifications.forEach((n) => (n.read_at = date(0)));
        return ok({ ok: true });
      }
      if (a === "character_create") {
        if (createdToday(rows.guild_characters, "owner_id") >= 10)
          return reject(
            "Você já criou 10 personagens nas últimas 24 horas. Volte a criar amanhã.",
          );
        const matrix = [...(b.abilities ?? [])].map(Number);
        if (matrix.sort((x, y) => x - y).join() !== "8,10,12,13,14,15")
          return reject("Use os valores da matriz padrão 15,14,13,12,10,8");
        // The server without the migration ignores both fields.
        const bonus = noAbilities ? null : (b.bonus ?? null),
          sheet = noAbilities ? null : (b.details ?? null);
        const wrong =
          (bonus !== null && abilityBonusError("race", bonus)) ||
          (sheet !== null && sheetError(sheet));
        if (wrong) return reject(wrong);
        const id = "mock-char-new-" + ++sequence;
        rows.guild_characters.push({
          ...character(id, b.name, 1, "pending"),
          gold_cp: 0,
          created_at: new Date().toISOString(),
          ancestry: b.ancestry,
          class_name: b.class_name,
          bio: b.bio,
          abilities: b.abilities.map(
            (value: unknown, i: number) => Number(value) + (bonus?.[i] ?? 0),
          ),
          ...(bonus ? { ability_increases: { race: clone(bonus) } } : {}),
          sheet_details: clone(sheet ?? {}),
          ...(noSheet ? {} : { sheet_build: {}, sheet_play: {} }),
        });
        return done(id);
      }
      if (a === "ability_apply") {
        const c = ownCharacter(b.character_id),
          source = String(b.source ?? "");
        if (!c) return reject("Personagem não encontrado");
        if (
          !["race", "4", "6", "8", "10", "12", "14", "16", "19"].includes(
            source,
          )
        )
          return reject("Origem do aumento inválida");
        if (source in c.ability_increases)
          return reject(
            source === "race"
              ? `O bônus de raça de ${c.name} já foi aplicado`
              : `O aumento do nível ${source} de ${c.name} já foi aplicado`,
          );
        if (source !== "race" && Number(source) > c.level)
          return reject(`${c.name} ainda não chegou ao nível ${source}`);
        const wrong = abilityBonusError(source, b.bonus);
        if (wrong) return reject(wrong);
        const raised = c.abilities.map(
          (value: number, i: number) => value + b.bonus[i],
        );
        if (raised.some((value: number) => value > 20))
          return reject("Nenhum atributo pode passar de 20");
        c.abilities = raised;
        c.ability_increases[source] = clone(b.bonus);
        reopenSheet(c);
        return done(c.id);
      }
      if (a === "character_edit") {
        const c = ownCharacter(b.id);
        if (!c) return reject(notFound);
        for (const key of [
          "name",
          "background",
          "subclass",
          "bio",
          "sheet_notes",
        ])
          c[key] = b[key];
        return done(c.id);
      }
      if (a === "sheet_save") {
        if (scenario === "r2_sheet_failure")
          return reject("Falha de salvamento simulada.");
        // `window.__guildMockSheetFail = 1`: recusa só o próximo envio.
        const w = window as { __guildMockSheetFail?: number };
        if (w.__guildMockSheetFail) {
          w.__guildMockSheetFail = 0;
          return reject("Falha de salvamento simulada.");
        }
        const c = ownCharacter(b.id);
        if (!c) return reject("Personagem não encontrado");
        const wrong = sheetError(b.details);
        if (wrong) return reject(wrong);
        const keep =
          features.hp_no_review && onlyHp(c.sheet_details, b.details);
        c.sheet_details = clone(b.details);
        if (!keep) reopenSheet(c);
        return done(c.id);
      }
      if (a === "level_up") {
        const c = ownCharacter(b.character_id);
        if (!c || c.level >= 20 || c.peg < pegByLevel[c.level])
          return reject("Evolução indisponível");
        c.level++;
        // The level trigger sends the sheet back to review.
        reopenSheet(c);
        return done(c.id);
      }
      if (a === "credit_set") {
        if (!isAdmin()) return reject(adminOnly);
        if (!int(b.balance, 0, 100)) return reject("Saldo inválido");
        const cycle = currentCycle();
        const current = rows.guild_credits.find(
          (row) => row.owner_id === b.owner_id && row.cycle === cycle,
        );
        race(a, () => current && current.balance--);
        // Key present with null means "I saw no row in this cycle".
        if (
          ("expected_balance" in b &&
            b.expected_balance !== (current?.balance ?? null)) ||
          ("expected_unlimited" in b &&
            b.expected_unlimited !== (current?.unlimited ?? null))
        )
          return reject(changed("saldo"));
        if (!rows.profiles.some((profile) => profile.id === b.owner_id))
          return reject("Perfil não encontrado", "23503");
        const values = {
          balance: Number(b.balance),
          unlimited: b.unlimited ?? false,
        };
        if (creditText(current) !== creditText(values))
          accountNotice(
            b.owner_id,
            `A administração ajustou seus créditos deste mês. Agora você tem ${creditText(values)}.`,
          );
        if (current) {
          Object.assign(current, values);
          if (current.refund_only) current.refund_only = false;
        } else
          rows.guild_credits.push({ owner_id: b.owner_id, cycle, ...values });
        return done(b.owner_id);
      }
      if (a === "item_create") {
        if (!isAdmin()) return reject(adminOnly);
        const discount = b.discount ?? 0;
        if (
          !text(b.name, 100) ||
          !itemCategories.includes(b.category) ||
          !int(b.price_cp, 1, 100000000) ||
          !int(b.stock, 0, 1000000) ||
          !int(discount, 0, 10)
        )
          return invalid();
        const id = "mock-item-new-" + ++sequence;
        rows.guild_items.push({
          id,
          name: b.name.trim(),
          description: String(b.description ?? "").slice(0, 5000),
          category: b.category,
          price_cp: Number(b.price_cp),
          stock: Number(b.stock),
          discount: Number(discount),
          art: 6,
        });
        if (!noGear)
          Object.assign(
            rows.guild_items.at(-1)!,
            itemDefaults(rows.guild_items.at(-1)!),
          );
        return done(id);
      }
      if (a === "item_offer") {
        if (!isAdmin()) return reject(adminOnly);
        const item = rows.guild_items.find((x) => x.id === b.item_id);
        if (!item) return reject("Item não encontrado");
        race(a, () => item.stock--);
        if ("expected_stock" in b && b.expected_stock !== item.stock)
          return reject(changed("estoque"));
        if (!int(b.stock, 0, 1000000) || !int(b.discount, 0, 10))
          return invalid();
        item.stock = Number(b.stock);
        item.discount = Number(b.discount);
        return done(item.id);
      }
      // Ciclo 22: mirrors private.guild_sheet.
      if (name === "guild_sheet") {
        if (!features.sheet_build)
          return reject("A ficha automática ainda não está disponível");
        const c = rows.guild_characters.find(
          (x) => x.id === b.character_id && x.owner_id === uid,
        );
        if (!c) return reject("Personagem não encontrado");
        const same = (x: unknown, y: unknown) =>
          JSON.stringify(sortKeys(x)) === JSON.stringify(sortKeys(y));
        if (a === "build_save") {
          const problem = buildProblem(b.build);
          if (problem) return reject(problem);
          if ("expected" in b && !same(b.expected, c.sheet_build))
            return reject(
              "A ficha mudou enquanto você editava. Abra de novo para ver a versão atual.",
            );
          if (same(b.build, c.sheet_build))
            return ok({ ok: true, id: c.id, unchanged: true });
          const known: unknown[] = Array.isArray(b.build.spells_known)
            ? b.build.spells_known
            : [];
          if (Array.isArray(c.sheet_play?.prepared))
            c.sheet_play = {
              ...c.sheet_play,
              prepared: c.sheet_play.prepared.filter((x: unknown) =>
                known.includes(x),
              ),
            };
          c.sheet_build = clone(b.build);
          c.sheet_review = "pending";
          // Mirrors guild_sheet_comment: o comentário só fica enquanto pede ajustes.
          if ("review_comment" in c) c.review_comment = null;
          return done(c.id);
        }
        const problem = playProblem(b.play, c.sheet_build);
        if (problem) return reject(problem);
        c.sheet_play = clone(b.play);
        return ok({ ok: true, id: c.id });
      }
      // Ciclo 20: mirrors private.guild_gear.
      if (name === "guild_gear") {
        if (!features.gear) return reject(notAvailable);
        const item = rows.guild_items.find((x) => x.id === b.item_id);
        if (a === "item_rules_edit") {
          if (!isAdmin()) return reject(adminOnly);
          if (!item) return reject("Item não encontrado");
          const before = {
            consumable: item.consumable,
            rarity: item.rarity,
            magic: item.magic,
            attunement: item.attunement,
            effects: item.effects,
          };
          const same = (x: unknown, y: unknown): boolean =>
            JSON.stringify(sortKeys(x)) === JSON.stringify(sortKeys(y));
          if ("expected" in b && !same(b.expected, before))
            return reject(
              "O item mudou enquanto você editava. Confira os valores atuais e tente de novo.",
            );
          if (
            [b.consumable, b.magic, b.attunement].some(
              (v) => typeof v !== "boolean",
            )
          )
            return reject(
              "Informe sim ou não em consumível, mágico e sintonia",
            );
          const after = {
            consumable: b.consumable,
            rarity: b.rarity,
            magic: b.magic,
            attunement: b.attunement,
            effects: b.effects ?? {},
          };
          const problem = rulesProblem(after, item.category);
          if (problem) return reject(problem);
          if (same(after, before)) return reject("O item já tem essas regras");
          const moved = slotOf(before.effects) !== slotOf(after.effects);
          Object.assign(item, clone(after));
          let n = 0;
          for (const row of rows.guild_inventory)
            if (
              row.item_id === item.id &&
              ((row.equipped > 0 && (after.consumable || moved)) ||
                (row.attuned > 0 && (after.consumable || !after.attunement)))
            ) {
              if (after.consumable || moved) row.equipped = 0;
              if (after.consumable || !after.attunement) row.attuned = 0;
              n++;
            }
          const reply = done(
            item.id,
            `${item.name}: regras de uso atualizadas${n ? `, e tirado de ${n} ${n === 1 ? "mochila" : "mochilas"}` : ""}`,
          );
          return ok({ ...reply.data, unequipped: n });
        }
        if (!item) return reject("Item não encontrado");
        const c = ownCharacter(b.character_id);
        if (!c) return reject("Personagem não encontrado");
        const row = rows.guild_inventory.find(
          (x) => x.character_id === c.id && x.item_id === item.id,
        );
        if (!row) return reject(`Este item não está na mochila de ${c.name}`);
        if (a === "equip") {
          if (item.consumable)
            return reject(
              "Item consumível não se equipa: use-o quando precisar",
            );
          if (row.equipped >= row.quantity)
            return reject(
              `Todas as unidades de ${item.name} já estão equipadas`,
            );
          const slot = slotOf(item.effects);
          if (slot === "armor" || slot === "shield") {
            const other = rows.guild_inventory
              .filter((x) => x.character_id === c.id && x.equipped > 0)
              .map((x) => rows.guild_items.find((i) => i.id === x.item_id)!)
              .filter((i) => i && slotOf(i.effects) === slot)
              .sort((x, y) => (x.name < y.name ? -1 : 1))[0];
            if (other)
              return reject(
                `${c.name} já está com ${other.name}. Tire antes de equipar outro.`,
              );
          }
          row.equipped++;
          return done(item.id, `${c.name} equipou ${item.name}`);
        }
        if (a === "unequip") {
          if (row.equipped <= 0)
            return reject(`${item.name} não está equipado`);
          row.equipped--;
          return done(item.id, `${c.name} tirou ${item.name}`);
        }
        if (a === "attune") {
          if (!item.attunement) return reject(`${item.name} não pede sintonia`);
          if (row.attuned > 0)
            return reject(`${item.name} já está sintonizado`);
          if (
            rows.guild_inventory.filter(
              (x) => x.character_id === c.id && x.attuned > 0,
            ).length >= 3
          )
            return reject(
              `${c.name} já tem 3 itens sintonizados: desfaça uma sintonia antes`,
            );
          row.attuned = 1;
          return done(item.id, `${c.name} sintonizou ${item.name}`);
        }
        if (a === "unattune") {
          if (row.attuned <= 0)
            return reject(`${item.name} não está sintonizado`);
          row.attuned = 0;
          return done(item.id, `${c.name} desfez a sintonia com ${item.name}`);
        }
        if ("expected_quantity" in b && b.expected_quantity !== row.quantity)
          return reject(
            "A mochila mudou enquanto você mexia. Confira e tente de novo.",
          );
        if (row.quantity === 1)
          rows.guild_inventory.splice(rows.guild_inventory.indexOf(row), 1);
        else {
          row.quantity--;
          clampGear(row);
        }
        rows.guild_item_exits.push({
          id: "mock-exit-" + ++sequence,
          character_id: c.id,
          owner_id: uid,
          item_id: item.id,
          kind: "descarte",
          purchase_id: null,
          gold_cp: 0,
          created_at: new Date().toISOString(),
        });
        return done(item.id, `${c.name} descartou ${item.name}`);
      }
      // Ciclo 19: mirrors private.guild_adjust.
      if (name === "guild_adjust") {
        if (!isAdmin()) return reject(adminOnly);
        const why = String(b.reason ?? "").replace(
          /^[ \t\r\n]+|[ \t\r\n]+$/g,
          "",
        );
        if (why.length < 3 || why.length > 500)
          return reject("Informe o motivo, de 3 a 500 caracteres");
        const number = (value: unknown) =>
          value === undefined || value === null || typeof value === "number";
        if (!number(b.gold_cp) || !number(b.peg))
          return reject("Informe o ouro e o PEG em números");
        const coins = Number(b.gold_cp ?? 0),
          points = Number(b.peg ?? 0);
        if (!Number.isInteger(coins) || !Number.isInteger(points))
          return reject("invalid input syntax for type bigint", "22P02");
        if (Math.abs(coins) > 100000000)
          return reject(
            "O ouro de um lançamento vai de −1.000.000 a +1.000.000 PO",
          );
        if (Math.abs(points) > 456)
          return reject("O PEG de um lançamento vai de −456 a +456");
        if (!coins && !points)
          return reject("Informe quanto de ouro ou de PEG dar ou tirar");
        const c = rows.guild_characters.find((x) => x.id === b.character_id);
        if (!c) return reject("Personagem não encontrado");
        if (c.owner_id === uid)
          return reject(
            "Você não pode lançar ouro ou PEG no próprio personagem",
          );
        if (
          ("expected_gold_cp" in b && b.expected_gold_cp !== c.gold_cp) ||
          ("expected_peg" in b && b.expected_peg !== c.peg)
        )
          return reject(
            `O saldo de ${c.name} mudou enquanto você editava. Confira o valor atual e tente de novo.`,
          );
        if (c.gold_cp + coins < 0)
          return reject(
            `${c.name} tem ${goldText(c.gold_cp)}: não dá para tirar ${goldText(-coins)}`,
          );
        if (c.gold_cp + coins > 100000000000)
          return reject(`O saldo de ${c.name} passaria de 1.000.000.000 PO`);
        if (c.peg + points < 0)
          return reject(
            `${c.name} tem ${c.peg} PEG: não dá para tirar ${-points}`,
          );
        if (points < 0 && c.peg + points < pegByLevel[c.level - 1])
          return reject(
            `${c.name} já está no nível ${c.level}, que pede ${pegByLevel[c.level - 1]} PEG, e ficaria com ${c.peg + points}. O nível não desce, então este lançamento não pode ser feito.`,
          );
        const next = pegByLevel[c.level];
        // Mirrors private.guild_level_notice, que roda antes da mensagem do lançamento.
        if (c.level < 20 && c.peg < next && c.peg + points >= next)
          notify(
            c.owner_id,
            "level",
            clip(`${c.name} pode evoluir para o nível ${c.level + 1}.`),
            c.id,
          );
        changeBalance(c, "ajuste", coins, points, null, undefined, why);
        const detail = [
          coins ? (coins > 0 ? "+" : "−") + goldText(Math.abs(coins)) : "",
          points ? (points > 0 ? "+" : "−") + Math.abs(points) + " PEG" : "",
        ]
          .filter(Boolean)
          .join(" e ");
        notify(
          c.owner_id,
          "reward",
          clip(
            `A Guilda fez um lançamento manual em ${c.name}: ${detail}. Motivo: ${why}`,
          ),
          c.id,
        );
        const result = done(
          c.id,
          `${c.name}: ${detail}. Motivo: ${why}`.slice(0, 500),
        );
        Object.assign(result.data, { gold_cp: c.gold_cp, peg: c.peg });
        return result;
      }
      // Ciclo 21: mirrors private.guild_trade.
      if (name === "guild_trade") {
        if (a === "item_import") {
          if (!isAdmin()) return reject(adminOnly);
          const sid = b.srd_id,
            nm = String(b.name ?? "").trim(),
            rar = b.rarity ?? "comum",
            fx = b.effects ?? {};
          if (
            typeof sid !== "string" ||
            !/^[a-z0-9][a-z0-9_-]{0,59}$/.test(sid)
          )
            return reject("Identificador do SRD inválido");
          if (nm.length < 1 || nm.length > 100)
            return reject("O nome do item vai de 1 a 100 caracteres");
          if (!itemCategories.includes(b.category))
            return reject("Categoria inválida");
          if (!int(b.price_cp, 1, 100000000))
            return reject("O preço vai de 0,01 a 1.000.000 PO");
          if (!int(b.stock, 0, 1000000))
            return reject("O estoque vai de 0 a 1.000.000");
          if (
            [b.consumable, b.magic, b.attunement].some(
              (v) => typeof v !== "boolean",
            )
          )
            return reject(
              "Informe sim ou não em consumível, mágico e sintonia",
            );
          const rules = {
            consumable: b.consumable,
            rarity: rar,
            magic: b.magic,
            attunement: b.attunement,
            effects: fx,
          };
          const early = rulesProblem({ ...rules, effects: {} }, b.category);
          if (early) return reject(early);
          if (b.category === "Itens mágicos" && !b.magic)
            return reject("Item da categoria Itens mágicos é mágico");
          if (b.category === "Consumíveis" && !b.consumable)
            return reject("Item da categoria Consumíveis se gasta");
          const problem = rulesProblem(rules, b.category);
          if (problem) return reject(problem);
          const taken = rows.guild_items.find((x) => x.srd_id === sid);
          if (taken) return reject(`${taken.name} já está no catálogo`);
          const id = "mock-item-srd-" + ++sequence;
          const row: Row = {
            id,
            name: nm,
            description: String(b.description ?? "").slice(0, 5000),
            category: b.category,
            price_cp: Number(b.price_cp),
            stock: Number(b.stock),
            discount: 0,
            art: 6,
            ...clone(rules),
            srd_id: sid,
          };
          // Mirrors private.guild_item_defaults: empty effects get the SRD by name.
          if (!Object.keys(row.effects).length && !row.consumable)
            row.effects = srdEffects(row.name, row.category) ?? {};
          rows.guild_items.push(row);
          return done(id, `Importado do SRD 5.1: ${nm}`);
        }
        if (!features.sell)
          return reject("A venda no mercado ainda não está disponível");
        const item = rows.guild_items.find((x) => x.id === b.item_id);
        if (!item) return reject("Item não encontrado");
        const c = ownCharacter(b.character_id);
        if (!c) return reject("Personagem não encontrado");
        const row = rows.guild_inventory.find(
          (x) => x.character_id === c.id && x.item_id === item.id,
        );
        if (!row) return reject(`Este item não está na mochila de ${c.name}`);
        if (row.quantity - (row.equipped ?? 0) < 1)
          return reject(
            `Desequipe antes de vender: ${item.name} está no corpo de ${c.name}`,
          );
        const refundOn = !!features.purchase_refund,
          inWindow = (p: Row) =>
            refundOn && !!p.refund_until && future(p.refund_until);
        const open = rows.guild_purchases
          .filter(
            (p) =>
              p.character_id === c.id &&
              p.item_id === item.id &&
              !p.refunded_at &&
              !p.sold_at,
          )
          .sort(
            (x, y) =>
              Date.parse(x.created_at) - Date.parse(y.created_at) ||
              (x.id < y.id ? -1 : x.id > y.id ? 1 : 0),
          )
          .slice(-row.quantity);
        const bought = open.find((p) => !inWindow(p));
        if (!bought && open.length && refundOn)
          return reject(
            "Esta compra ainda pode ser devolvida pelo valor cheio — use Devolver",
          );
        const price = Math.floor(
          ((bought ? bought.price_cp : item.price_cp) * SELL_PERCENT) / 100,
        );
        if (b.expected_gold_cp !== price)
          return reject(
            `O valor de venda mudou: o balcão agora paga ${goldText(price)}. Confira e tente de novo.`,
          );
        const exitId = "mock-exit-" + ++sequence;
        changeBalance(c, "venda", price, 0, exitId);
        item.stock = Math.min(item.stock + 1, 1000000);
        if (bought) bought.sold_at = new Date().toISOString();
        if (row.quantity === 1)
          rows.guild_inventory.splice(rows.guild_inventory.indexOf(row), 1);
        else {
          row.quantity--;
          clampGear(row);
        }
        rows.guild_item_exits.push({
          id: exitId,
          character_id: c.id,
          owner_id: uid,
          item_id: item.id,
          kind: "venda",
          purchase_id: bought?.id ?? null,
          gold_cp: price,
          created_at: new Date().toISOString(),
        });
        notify(
          uid,
          "purchase",
          `O comerciante comprou ${item.name} de ${c.name} por ${goldText(price)}.`,
          c.id,
        );
        const reply = done(
          item.id,
          `${c.name} vendeu ${item.name} por ${goldText(price)}`,
        );
        return ok({ ...reply.data, id: exitId, gold_cp: price });
      }
      if (name === "guild_manage") {
        const feature = (
          {
            mission_reschedule: "reschedule",
            reward_fix: "reward_fix",
            item_edit: "item_edit",
          } as Row
        )[String(a)];
        if (feature && !features[feature]) return reject(notAvailable);
        if (["reward_fix", "item_edit"].includes(String(a)) && !isAdmin())
          return reject(adminOnly);
        const why = String(b.reason ?? "").trim();
        if (
          ["mission_reschedule", "reward_fix"].includes(String(a)) &&
          !text(why, 300)
        )
          return reject("Informe o motivo, com até 300 caracteres");
        if (a === "mission_reschedule") {
          const m = missions.find((x) => x.id === b.mission_id);
          if (!m || !(isAdmin() || (role === "gm" && m.gm_id === uid)))
            return reject("Só o mestre do contrato e a administração remarcam");
          if (m.status !== "open")
            return reject("Este contrato já foi encerrado ou cancelado");
          if (!future(m.starts_at))
            return reject("A sessão já começou: não dá mais para remarcar");
          if (Date.parse(b.expected_starts_at) !== Date.parse(m.starts_at))
            return reject(
              "A data mudou enquanto você editava. Confira a atual e tente de novo.",
            );
          const next = Date.parse(b.starts_at);
          if (!Number.isFinite(next)) return reject("Informe a nova data");
          if (next === Date.parse(m.starts_at))
            return reject("O contrato já está marcado para essa data");
          if (next < Date.now() + 86400000)
            return reject(
              "A nova data precisa ser daqui a pelo menos 24 horas",
            );
          const limit = new Date();
          limit.setFullYear(limit.getFullYear() + 1);
          if (next > limit.getTime())
            return reject("A nova data pode ser no máximo daqui a 1 ano");
          const before = m.starts_at,
            starts_at = new Date(next).toISOString(),
            now = new Date().toISOString();
          const busy = scheduleError({ ...m, starts_at }, m, true);
          if (busy) return reject(busy);
          Object.assign(m, {
            starts_at,
            rescheduled_at: now,
            rescheduled_from: before,
            reschedule_reason: why,
          });
          const change = `de ${whenText(before)} para ${whenText(starts_at)}.`,
            title = shortTitle(m.title);
          const booked = rows.guild_reservations.filter(
              (r) => r.mission_id === m.id && r.status === "reserved",
            ),
            waiting = rows.guild_waitlist.filter(
              (w) => w.mission_id === m.id && w.status === "waiting",
            );
          for (const r of booked) {
            r.rescheduled_at = now;
            notify(
              r.owner_id,
              "notice",
              clip(
                `O contrato ${title} foi remarcado ${change} Você pode cancelar até o início${r.spent ? ", e o crédito volta" : ""}. Motivo: ${why}`,
              ),
              m.id,
            );
          }
          for (const w of waiting)
            notify(
              w.owner_id,
              "notice",
              clip(
                `O contrato ${title}, em que você espera vaga, foi remarcado ${change} Motivo: ${why}`,
              ),
              m.id,
            );
          for (const owner of new Set(
            [...booked, ...waiting].map((x) => x.owner_id),
          )) {
            const clash = overlap(m, owner);
            if (clash)
              notify(
                owner,
                "notice",
                clip(
                  `Atenção: a nova data de ${title} bate com outra mesa sua. ${clash}.`,
                ),
                m.id,
              );
          }
          if (m.gm_id !== uid)
            notify(
              m.gm_id,
              "notice",
              clip(
                `O seu contrato ${title} foi remarcado ${change} A mudança foi feita pela administração. Motivo: ${why}`,
              ),
              m.id,
            );
          return done(
            m.id,
            `De ${whenText(before)} para ${whenText(starts_at)}. Motivo: ${why}`,
          );
        }
        if (a === "reschedule_cancel") {
          const r = rows.guild_reservations.find(
              (x) => x.id === b.reservation_id && x.owner_id === uid,
            ),
            m = missions.find((x) => x.id === r?.mission_id);
          if (!r || !m) return reject("Reserva não encontrada");
          if (r.status !== "reserved" || m.status !== "open")
            return reject("Esta reserva não está mais ativa");
          if (!r.rescheduled_at)
            return reject(
              "Este contrato não foi remarcado depois da sua reserva: vale o prazo normal de cancelamento",
            );
          if (!future(m.starts_at))
            return reject("A sessão já começou: não dá mais para cancelar");
          r.status = "canceled";
          freeSeat(m);
          refund(r);
          refundRescheduled(r);
          const result = done(r.id);
          Object.assign(result.data, { refunded: r.spent });
          return result;
        }
        if (a === "reward_fix") {
          const r = rows.guild_reservations.find(
            (x) => x.id === b.reservation_id,
          );
          if (!r) return reject("Reserva não encontrada");
          if (r.owner_id === uid)
            return reject(
              "Você não pode corrigir a recompensa do próprio personagem",
            );
          const m = missions.find((x) => x.id === r.mission_id)!,
            c = rows.guild_characters.find((x) => x.id === r.character_id)!;
          if (m.status !== "closed")
            return reject(
              "Só dá para corrigir a recompensa de contrato encerrado",
            );
          if (r.status !== "attended")
            return reject(
              "Só quem esteve presente tem recompensa para corrigir",
            );
          if (
            b.expected_peg !== r.peg_awarded ||
            b.expected_gold_cp !== r.gold_awarded_cp
          )
            return reject(
              "A recompensa mudou enquanto você editava. Confira o valor atual e tente de novo.",
            );
          if (!int(b.peg, 0, m.difficulty))
            return reject(`O PEG deste contrato vai de 0 a ${m.difficulty}`);
          if (!int(b.gold_cp, 0, 100000000))
            return reject("O ouro vai de 0 a 1.000.000 PO");
          const peg = Number(b.peg),
            gold = Number(b.gold_cp),
            points = peg - r.peg_awarded,
            coins = gold - r.gold_awarded_cp;
          if (!points && !coins) return reject("A recompensa já é essa");
          if (c.gold_cp + coins < 0)
            return reject(
              `${c.name} já gastou parte desse ouro: tem ${goldText(c.gold_cp)}, e a correção tiraria ${goldText(-coins)}`,
            );
          if (c.peg + points < 0)
            return reject(`A correção deixaria ${c.name} com PEG negativo`);
          if (points < 0 && c.peg + points < pegByLevel[c.level - 1])
            return reject(
              `${c.name} já está no nível ${c.level}, que pede ${pegByLevel[c.level - 1]} PEG, e ficaria com ${c.peg + points}. O nível não desce, então esta correção não pode ser feita.`,
            );
          const change = `de ${r.peg_awarded} PEG e ${goldText(r.gold_awarded_cp)} para ${peg} PEG e ${goldText(gold)}. Motivo: ${why}`;
          changeBalance(c, "ajuste", coins, points, m.id, undefined, why);
          Object.assign(r, { peg_awarded: peg, gold_awarded_cp: gold });
          notify(
            r.owner_id,
            "reward",
            clip(
              `A recompensa de ${shortTitle(m.title)} foi corrigida ${change}`,
            ),
            c.id,
          );
          return done(r.id, `Recompensa de ${c.name} ${change}`);
        }
        const item = rows.guild_items.find((x) => x.id === b.item_id);
        if (!item) return reject("Item não encontrado");
        if (
          b.expected_name !== item.name ||
          b.expected_price_cp !== item.price_cp
        )
          return reject(
            "O item mudou enquanto você editava. Confira os valores atuais e tente de novo.",
          );
        if (!text(b.name, 100) || !int(b.price_cp, 1, 100000000))
          return invalid();
        const before = `${item.name}, ${goldText(item.price_cp)}`,
          values = { name: b.name.trim(), price_cp: Number(b.price_cp) };
        if (values.name === item.name && values.price_cp === item.price_cp)
          return reject("O item já tem esse nome e esse preço");
        Object.assign(item, values);
        return done(
          item.id,
          `${before} → ${item.name}, ${goldText(item.price_cp)}`,
        );
      }
      if (a === "mission_create") {
        if (!isStaff()) return reject("Acesso restrito aos mestres");
        if (!future(b.starts_at)) return reject("Escolha uma data futura");
        if (!validLevel(b)) return reject(badLevel);
        const values = missionFields(b);
        if (!validMission(values)) return invalid();
        const busy = scheduleError({ ...values, gm_id: uid });
        if (busy) return reject(busy);
        const id = "mock-mission-new-" + ++sequence;
        missions.push({
          id,
          gm_id: uid,
          ...values,
          booked: 0,
          status: "open",
          cancel_reason: null,
        });
        return done(id);
      }
      if (a === "mission_edit" || a === "mission_cancel") {
        const m = missions.find((mission) => mission.id === b.id);
        const started = !!m && !future(m.starts_at);
        if (
          !m ||
          !isStaff() ||
          (role === "gm" && m.gm_id !== uid) ||
          m.status !== "open" ||
          (started && (a !== "mission_cancel" || role === "gm"))
        )
          return reject("Contrato indisponível para alteração");
        if (
          started &&
          Date.parse(m.starts_at) + m.duration_minutes * 60000 > Date.now()
        )
          return reject(
            "A sessão ainda pode estar em andamento. Cancele só depois do fim da duração prevista.",
          );
        if (a === "mission_edit") {
          if (m.booked > 0)
            return reject(
              "Não é possível editar um contrato com reservas ativas",
            );
          if (!future(b.starts_at)) return reject("Escolha uma data futura");
          if (!validLevel(b)) return reject(badLevel);
          // Without the field the level stays, unless the band changed.
          const session_level =
            "session_level" in b
              ? b.session_level
              : Number(b.band) === m.band
                ? m.session_level
                : null;
          const values = missionFields({ ...b, session_level });
          if (!validMission(values)) return invalid();
          const busy = scheduleError({ ...m, ...values }, m);
          if (busy) return reject(busy);
          const ruleChanged =
            values.session_level !== (m.session_level ?? null) ||
            values.band !== m.band;
          Object.assign(m, values);
          if (ruleChanged)
            for (const w of rows.guild_waitlist) {
              const c = rows.guild_characters.find(
                (x) => x.id === w.character_id,
              );
              if (
                w.mission_id !== m.id ||
                w.status !== "waiting" ||
                !c ||
                levelFits(m, c.level)
              )
                continue;
              w.status = "left";
              notify(
                w.owner_id,
                "notice",
                `Você saiu da lista de espera de ${m.title}: o contrato agora aceita níveis ${levelRange(m).join(" a ")}, e ${c.name} não se encaixa.`,
                m.id,
              );
            }
          return done(m.id);
        }
        if (!text(b.reason, 500))
          return reject("Informe o motivo do cancelamento");
        for (const r of rows.guild_reservations)
          if (r.mission_id === m.id && r.status === "reserved") {
            refund(r);
            refundRescheduled(r);
            // A rescheduled booking also gets back a credit from another month.
            const back =
              r.spent && (r.rescheduled_at || r.cycle === currentCycle());
            r.status = "canceled";
            if (started)
              notify(
                r.owner_id,
                "cancellation",
                `A sessão de ${m.title} não aconteceu e foi cancelada.` +
                  (back ? " Seu crédito foi devolvido." : ""),
                m.id,
              );
            else
              notify(
                r.owner_id,
                "cancellation",
                clip(
                  `O contrato ${m.title} foi cancelado.` +
                    (!r.spent
                      ? ""
                      : back
                        ? " Seu crédito foi devolvido."
                        : " O crédito desta reserva era de outro mês e não volta.") +
                    ` Motivo: ${b.reason.trim()}`,
                ),
                m.id,
              );
          }
        Object.assign(m, {
          booked: 0,
          status: "canceled",
          cancel_reason: b.reason.trim(),
        });
        endQueue(m);
        return done(m.id);
      }
      if (a === "subscription_set") {
        if (!isAdmin()) return reject(adminOnly);
        const plan = b.plan ?? null;
        if (
          (plan !== null &&
            !["aventureiro", "explorador", "veterano", "lendario"].includes(
              plan,
            )) ||
          !["active", "past_due", "canceled"].includes(b.status)
        )
          return reject("Assinatura inválida", "23514");
        if (!rows.profiles.some((profile) => profile.id === b.owner_id))
          return reject("Perfil não encontrado", "23503");
        const periodEnd =
          b.current_period_end == null ? null : new Date(b.current_period_end);
        if (periodEnd && !Number.isFinite(periodEnd.getTime()))
          return reject("Data inválida", "22007");
        let subscription = rows.guild_subscriptions.find(
          (row) => row.owner_id === b.owner_id,
        );
        if (
          !subscription ||
          subscription.plan !== plan ||
          subscription.status !== b.status
        ) {
          const chosen = plan && PLANS[plan as keyof typeof PLANS];
          accountNotice(
            b.owner_id,
            `A administração atualizou sua assinatura. ${
              chosen
                ? `Plano ${chosen.name} ${
                    {
                      active: `ativo, com ${chosen.credits ? chosen.credits + " créditos por mês" : "créditos ilimitados"}.`,
                      past_due:
                        "em atraso: regularize para receber créditos e fazer novas reservas.",
                      canceled:
                        "cancelado: você não recebe novos créditos nem faz novas reservas.",
                    }[b.status as "active"]
                  }`
                : "Você está sem plano."
            }`,
          );
        }
        if (!subscription) {
          subscription = newSubscription(b.owner_id);
          rows.guild_subscriptions.push(subscription);
        }
        Object.assign(subscription, {
          plan,
          status: b.status,
          current_period_end: periodEnd?.toISOString() ?? null,
          updated_at: new Date().toISOString(),
        });
        // Someone who left the staff and gets a plan is no longer on courtesy.
        if (
          subscription.provider === "staff" &&
          rows.profiles.find((p) => p.id === b.owner_id)?.role === "player"
        )
          subscription.provider = null;
        return done(b.owner_id);
      }
      if (a === "sheet_review") {
        if (!isStaff()) return reject("Acesso restrito");
        const c = rows.guild_characters.find(
          (character) => character.id === b.id,
        );
        if (c?.owner_id === uid)
          return reject("Você não pode revisar a ficha do próprio personagem");
        if (
          !c ||
          (role === "gm" &&
            !rows.guild_reservations.some(
              (reservation) =>
                reservation.character_id === c.id &&
                ["reserved", "attended"].includes(reservation.status) &&
                missions.some(
                  (mission) =>
                    mission.id === reservation.mission_id &&
                    mission.gm_id === uid,
                ),
            ))
        )
          return reject("Ficha não disponível para revisão");
        if (!["approved", "changes_requested"].includes(b.status))
          return reject("Revisão inválida");
        const note = noAbilities ? "" : String(b.comment ?? "").trim();
        if (note.length > 500)
          return reject("O comentário da revisão vai até 500 caracteres");
        c.sheet_review = b.status;
        if (!noAbilities)
          c.review_comment =
            b.status === "changes_requested" ? note || null : null;
        rows.guild_notifications.push({
          id: "mock-note-" + ++sequence,
          owner_id: c.owner_id,
          kind: "sheet",
          message: clip(
            (b.status === "approved"
              ? "Seu registro de ficha foi aprovado."
              : "Seu mestre solicitou uma revisão da ficha.") +
              (note && ` Comentário: ${note}`),
          ),
          target_id: c.id,
          read_at: null,
          created_at: new Date().toISOString(),
        });
        return done(c.id);
      }
      if (a === "mission_close") {
        const m = missions.find((mission) => mission.id === b.mission_id);
        if (
          !m ||
          m.status !== "open" ||
          Date.parse(m.starts_at) > Date.now() ||
          !isStaff() ||
          (m.gm_id !== uid && !isAdmin())
        )
          return reject("Missão não pode ser encerrada");
        const reservations = rows.guild_reservations.filter(
          (r) => r.mission_id === m.id && r.status === "reserved",
        );
        if (reservations.some((r) => r.owner_id === uid))
          return reject(
            "Você não pode registrar recompensa do próprio personagem",
          );
        if (
          !b.rewards ||
          typeof b.rewards !== "object" ||
          Array.isArray(b.rewards)
        )
          return reject("Informe as recompensas");
        for (const r of reservations) {
          const reward = b.rewards[r.id];
          if (!reward) return reject("Informe presença e recompensa de todos");
          const peg = Number(reward.peg),
            gold = Number(reward.gold_cp ?? 0);
          if (
            reward.peg == null ||
            !Number.isInteger(peg) ||
            peg < 0 ||
            peg > m.difficulty ||
            !Number.isInteger(gold) ||
            gold < 0 ||
            gold > 100000000 ||
            // Without "present", 0 PEG still means absent.
            ("present" in reward && typeof reward.present !== "boolean") ||
            (!(reward.present ?? peg > 0) && (peg !== 0 || gold !== 0))
          )
            return reject("Recompensa inválida");
        }
        if (
          !["Sucesso", "Sucesso parcial", "Fracasso", "Interrompida"].includes(
            b.result,
          ) ||
          typeof b.narrative !== "string" ||
          !b.narrative.trim() ||
          b.narrative.trim().length > 10000
        )
          return reject("Relatório inválido", "23514");
        for (const r of reservations) {
          const reward = b.rewards[r.id];
          const c = rows.guild_characters.find(
            (character) => character.id === r.character_id,
          );
          const peg = Number(reward.peg),
            gold = Number(reward.gold_cp ?? 0),
            present = reward.present ?? peg > 0;
          if (c) changeBalance(c, "recompensa", gold, peg, m.id);
          Object.assign(r, {
            status: present ? "attended" : "absent",
            absent_at: present ? null : new Date().toISOString(),
            peg_awarded: peg,
            gold_awarded_cp: gold,
          });
          const absences =
            !present && monthOf(m.starts_at) === currentCycle()
              ? absenceCount(r.owner_id)
              : 0;
          if (
            absenceLimit &&
            (absences === absenceLimit - 1 || absences === absenceLimit)
          )
            notify(
              r.owner_id,
              "notice",
              `Falta registrada em ${m.title}. ` +
                (absences < absenceLimit
                  ? `É a ${absences}ª neste mês: com mais uma, novas reservas ficam bloqueadas até ${releaseText()}.`
                  : `É a ${absences}ª neste mês: novas reservas voltam a partir de ${releaseText()}. As que você já tem continuam valendo.`),
              m.id,
            );
          else if (!present && !noAbilities)
            notify(
              r.owner_id,
              "notice",
              `Falta registrada em ${m.title}.${r.spent ? " O crédito desta reserva não volta." : ""} Se foi engano, fale com a administração da Guilda.`,
              m.id,
            );
          if (present && peg === 0)
            notify(
              r.owner_id,
              "reward",
              gold
                ? `Recompensas registradas: 0 PEG e ${(gold / 100).toLocaleString("pt-BR")} PO em ${m.title}.`
                : `Presença registrada em ${m.title}, sem recompensas.`,
              r.character_id,
            );
        }
        rows.guild_reports.push({
          mission_id: m.id,
          result: b.result,
          narrative: b.narrative.trim(),
          author_id: uid,
          created_at: new Date().toISOString(),
        });
        m.status = "closed";
        endQueue(m);
        return done(m.id);
      }
      if (a === "absence_fix") {
        if (!isAdmin()) return reject(adminOnly);
        if (!text(b.reason, 500))
          return reject("Informe o motivo da correção, com até 500 caracteres");
        const r = rows.guild_reservations.find(
          (x) => x.id === b.reservation_id,
        );
        if (!r) return reject("Reserva não encontrada");
        if (r.owner_id === uid)
          return reject("Você não pode corrigir a própria falta");
        if (r.status !== "absent")
          return reject("Esta reserva não tem falta para corrigir");
        Object.assign(r, {
          status: "attended",
          peg_awarded: 0,
          gold_awarded_cp: 0,
          absent_at: null,
        });
        const m = missions.find((x) => x.id === r.mission_id);
        notify(
          r.owner_id,
          "notice",
          `Sua falta em ${m?.title} foi corrigida: a presença está registrada.`,
          r.mission_id,
        );
        return done(r.id, b.reason.trim());
      }
      if (a === "reserve" || a === "wait_join") {
        const m = missions.find((mission) => mission.id === b.mission_id);
        if (m?.gm_id === uid) return reject("Você mestra este contrato");
        if (
          !m ||
          m.status !== "open" ||
          Date.parse(m.starts_at) <= Date.now() ||
          (a === "reserve" ? m.booked >= m.capacity : m.booked < m.capacity)
        )
          return reject(
            a === "reserve"
              ? "Missão indisponível"
              : "A lista de espera só está disponível para mesas lotadas",
          );
        if (!isStaff() && pendingTerms().length)
          return reject(
            "Aceite as regras da Guilda e a política de privacidade antes de " +
              (a === "reserve" ? "reservar" : "entrar na lista de espera"),
          );
        if (!isStaff() && !ownSubscriptionActive())
          return reject(subscriptionDenied);
        if (!isStaff() && overLimit(uid))
          return reject(
            `Você teve ${absenceLimit} ou mais faltas neste mês. Novas reservas voltam a partir de ${releaseText()}.`,
          );
        const clash = features.no_overlap ? overlap(m) : null;
        if (a === "reserve" && clash) return reject(clash);
        const c = rows.guild_characters.find(
          (character) =>
            character.id === b.character_id && character.owner_id === uid,
        );
        if (!c || !levelFits(m, c.level))
          return reject(
            c && m.session_level != null
              ? `Este contrato aceita personagens de nível ${levelRange(m).join(" a ")}`
              : a === "reserve"
                ? "Personagem incompatível com a faixa de nível"
                : "Personagem incompatível",
          );
        if (
          rows.guild_reservations.some(
            (r) =>
              r.owner_id === uid &&
              r.mission_id === m.id &&
              r.status !== "canceled",
          )
        )
          return reject("Você já possui uma reserva");
        if (
          a === "wait_join" &&
          rows.guild_waitlist.some(
            (r) =>
              r.owner_id === uid &&
              r.mission_id === m.id &&
              r.status === "waiting",
          )
        )
          return reject("Você já está na lista de espera");
        const missing = sheetMissing(c);
        if (missing)
          return reject(
            `A ficha de ${c.name} ainda não está pronta para jogar. Falta preencher: ${missing}.`,
          );
        if (a === "reserve" && !isStaff()) grantCredits(uid);
        const credits = ownCredits();
        if (
          a === "reserve" &&
          !isStaff() &&
          (!credits || (!credits.unlimited && credits.balance < 1))
        )
          return reject("Sem créditos no ciclo atual");
      }
      if (a === "wait_join") {
        const id = "mock-wait-new-" + ++sequence;
        rows.guild_waitlist.push({
          id,
          owner_id: uid,
          mission_id: b.mission_id,
          character_id: b.character_id,
          status: "waiting",
        });
        const result = done(id);
        const warning = features.no_overlap
          ? overlap(missions.find((x) => x.id === b.mission_id)!)
          : null;
        if (warning) Object.assign(result.data, { warning });
        return result;
      }
      if (a === "wait_leave") {
        const w = rows.guild_waitlist.find(
          (x) => x.id === b.id && x.owner_id === uid && x.status === "waiting",
        );
        if (!w) return reject("Inscrição não encontrada");
        w.status = "left";
        return done(w.id);
      }
      if (a === "reserve") {
        const m = missions.find((x) => x.id === b.mission_id);
        if (m) m.booked++;
        const credits = ownCredits();
        const spent = !isStaff() && !!credits && !credits.unlimited;
        if (spent && credits) credits.balance--;
        const id = "mock-res-new-" + ++sequence;
        rows.guild_reservations.push({
          id,
          cycle: currentCycle(),
          spent,
          owner_id: uid,
          mission_id: b.mission_id,
          character_id: b.character_id,
          status: "reserved",
          peg_awarded: 0,
          gold_awarded_cp: 0,
        });
        leaveQueue(b.mission_id, "fulfilled", uid);
        return done(id);
      }
      if (name === "guild_promotion") {
        if (!features.promotions) return reject(notAvailable);
        if (!isAdmin()) return reject(adminOnly);
        const now = Date.now();
        let row: Row | undefined;
        if (a === "promotion_create") {
          if (b.percent != null && !Number.isInteger(Number(b.percent)))
            return invalid();
          const percent = Number(b.percent ?? 0);
          if (percent < 1 || percent > 90)
            return reject("O desconto vai de 1 a 90 por cento");
          if (!b.ends_at) return reject("Informe quando a promoção termina");
          const item = rows.guild_items.find((x) => x.id === b.item_id);
          if (!item) return reject("Item não encontrado");
          const start = b.starts_at ? Date.parse(b.starts_at) : now,
            end = Date.parse(b.ends_at);
          if (Number.isNaN(start) || Number.isNaN(end)) return invalid();
          if (start < now)
            return reject(
              "O início já passou. Escolha outro ou deixe em branco para começar agora.",
            );
          if (end <= start) return reject("O fim precisa ser depois do início");
          if (
            promotions.some((x) => {
              const from = Date.parse(x.starts_at),
                to = closesAt(x);
              return (
                x.item_id === item.id && to > from && from < end && to > start
              );
            })
          )
            return reject("Este item já tem promoção nesse período");
          row = {
            id: "mock-promo-new-" + ++sequence,
            item_id: item.id,
            percent,
            starts_at: new Date(start).toISOString(),
            ends_at: new Date(end).toISOString(),
            ended_at: null,
          };
          promotions.push(row);
        } else {
          row = promotions.find((x) => x.id === b.promotion_id);
          if (!row) return reject("Promoção não encontrada");
          if (row.ended_at) return ok({ ok: true, id: row.id });
          if (closesAt(row) <= now) return reject("Esta promoção já terminou");
          row.ended_at = new Date(now).toISOString();
        }
        const { name: label } = rows.guild_items.find(
          (x) => x.id === row!.item_id,
        )!;
        return done(row.id, `${label}, ${row.percent}%`);
      }
      // No events here, as in the server: the staff must not see who talks to whom.
      if (name === "guild_message") {
        const action = String(a),
          now = new Date().toISOString();
        const sent = (id: unknown) => ok({ ok: true, id });
        const needed =
          action === "chat_complaint"
            ? ["chat_complaints", "contract_chat", "support"]
            : action === "complaint_read"
              ? ["chat_complaints", "support"]
              : [action.startsWith("chat_") ? "contract_chat" : "support"];
        if (needed.some((x) => !features[x])) return reject(notAvailable);
        if (action === "complaint_read") {
          const { ticket: t, error } = openComplaint(b.ticket_id);
          if (error) return reject(error);
          // Uma linha por pessoa, denúncia e período de 15 minutos.
          const period = Math.floor(Date.now() / 900000);
          if (
            !complaintReads.some(
              (y) =>
                y.ticket_id === t!.id &&
                y.reader_id === uid &&
                y.period === period,
            )
          )
            complaintReads.push({
              id: complaintReads.length + 1,
              ticket_id: t!.id,
              reader_id: uid,
              period,
              read_at: new Date(Date.now()).toISOString(),
            });
          return ok({ ok: true, until: readUntil(t!.id) });
        }
        let title = "",
          body = "";
        if (["chat_send", "support_open", "support_reply"].includes(action)) {
          if (!b.key)
            return reject("Envio sem chave: atualize a página e tente de novo");
          if (action === "support_open") {
            const subject = messageText(b.subject, 120, "o assunto");
            if (subject.error) return reject(subject.error);
            title = subject.body!;
          }
          const message = messageText(
            b.body,
            action === "chat_send" ? 1000 : 4000,
            "a mensagem",
          );
          if (message.error) return reject(message.error);
          body = message.body!;
        }
        const repeated = (list: Row[]) =>
          list.find((x) => x.author_id === uid && x.client_key === b.key);
        if (action === "chat_send") {
          const old = repeated(chat);
          if (old)
            return old.mission_id === b.mission_id && old.body === body
              ? sent(old.id)
              : reject(keyReused);
          const access = chatAccess(b.mission_id);
          if (!access) return reject(chatDenied);
          if (access !== "write") return reject(chatOver);
          if (recent(chat, "author_id", 1) >= 10) return reject(tooFast);
          const m = missions.find((x) => x.id === b.mission_id)!;
          const party = rows.guild_reservations.filter(
            (r) => r.mission_id === m.id && r.status === "reserved",
          );
          const row = post(chat, {
            mission_id: m.id,
            author_id: uid,
            character_id:
              m.gm_id === uid
                ? null
                : party.find((r) => r.owner_id === uid)!.character_id,
            body,
            client_key: b.key,
          });
          // A demoted master can no longer open the chat, so gets no notice.
          const master = members.filter(
            (x) => x.id === m.gm_id && staffRole(x.role),
          );
          for (const id of new Set([
            ...master.map((x) => x.id),
            ...party.map((r) => r.owner_id),
          ]))
            if (id !== uid)
              notifyOnce(
                id,
                `Há mensagens novas na conversa de ${m.title}.`,
                m.id,
              );
          return sent(row.id);
        }
        if (action === "chat_delete") {
          const row = chat.find((x) => x.id === b.id && x.author_id === uid);
          if (!row) return reject(messageMissing);
          const access = chatAccess(row.mission_id);
          if (!access) return reject(chatDenied);
          if (access !== "write") return reject(chatOver);
          row.deleted_at ??= now;
          return sent(row.id);
        }
        if (action === "support_delete") {
          const row = ticketMessages.find(
            (x) =>
              x.id === b.id && x.author_id === uid && ownTicket(x.ticket_id),
          );
          if (!row) return reject(messageMissing);
          row.deleted_at ??= now;
          return sent(row.id);
        }
        const noticeStaff = (t: Row) => {
          for (const x of members)
            if (
              ["admin", "super_admin"].includes(x.role) &&
              x.id !== uid &&
              !complaintConflict(t.id, x.id)
            )
              notifyOnce(
                x.id,
                `O chamado nº ${t.number} espera resposta da administração.`,
                null,
              );
        };
        if (action === "chat_complaint") {
          if (!b.key)
            return reject("Envio sem chave: atualize a página e tente de novo");
          const reason = messageText(b.reason, 4000, "o motivo");
          if (reason.error) return reject(reason.error);
          const message_id = b.message_id ?? null;
          const filed = (t: Row) =>
            ok({ ok: true, id: t.id, staffed: complaintStaffed(t.id) });
          const old = repeated(ticketMessages);
          if (old) {
            const x = complaintOf(old.ticket_id);
            return x &&
              x.mission_id === b.mission_id &&
              x.message_id === message_id &&
              old.body === reason.body
              ? filed({ id: old.ticket_id })
              : reject(keyReused);
          }
          if (!complaintParty(b.mission_id, uid))
            return reject(
              "Só quem participou deste contrato denuncia a conversa",
            );
          if (message_id !== null) {
            const x = chat.find(
              (y) => y.id === message_id && y.mission_id === b.mission_id,
            );
            if (!x) return reject(messageMissing);
            if (x.author_id === uid)
              return reject("Escolha a mensagem de outra pessoa");
          }
          if (
            recent(
              tickets.filter((t) => complaintOf(t.id)),
              "owner_id",
              1440,
            ) >= 5
          )
            return reject(
              "Você já fez 5 denúncias nas últimas 24 horas. Continue por um dos chamados.",
            );
          const number = tickets.length + 1;
          const t: Row = {
            id: "mock-ticket-" + number,
            number,
            owner_id: uid,
            subject: (
              "Denúncia na conversa de " +
              missions.find((m) => m.id === b.mission_id)!.title
            ).slice(0, 120),
            status: "open",
            created_at: now,
            updated_at: now,
          };
          tickets.push(t);
          complaints.push({
            ticket_id: t.id,
            mission_id: b.mission_id,
            message_id,
            created_at: now,
          });
          post(ticketMessages, {
            ticket_id: t.id,
            author_id: uid,
            from_staff: false,
            body: reason.body,
            client_key: b.key,
          });
          noticeStaff(t);
          return filed(t);
        }
        if (action === "support_open") {
          const old = repeated(ticketMessages);
          if (old) {
            const t = tickets.find((x) => x.id === old.ticket_id)!;
            return t.owner_id === uid &&
              t.subject === title &&
              old.body === body
              ? sent(t.id)
              : reject(keyReused);
          }
          if (recent(tickets, "owner_id", 1440) >= 5)
            return reject(
              "Você já abriu 5 chamados nas últimas 24 horas. Continue por um deles.",
            );
          const number = tickets.length + 1;
          const t: Row = {
            id: "mock-ticket-" + number,
            number,
            owner_id: uid,
            subject: title,
            status: "open",
            created_at: now,
            updated_at: now,
          };
          tickets.push(t);
          post(ticketMessages, {
            ticket_id: t.id,
            author_id: uid,
            from_staff: false,
            body,
            client_key: b.key,
          });
          noticeStaff(t);
          return sent(t.id);
        }
        const t = ownTicket(b.ticket_id);
        if (!t) return reject(ticketMissing);
        const own = t.owner_id === uid;
        if (action === "support_close") {
          if (t.status === "open") {
            Object.assign(t, { status: "closed", updated_at: now });
            if (!own)
              notifyOnce(
                t.owner_id,
                `Seu chamado nº ${t.number} foi encerrado. Para reabrir, responda nele.`,
                null,
              );
          }
          return sent(t.id);
        }
        const old = repeated(ticketMessages);
        if (old)
          return old.ticket_id === t.id && old.body === body
            ? sent(old.id)
            : reject(keyReused);
        if (t.status === "closed" && !own)
          return reject(
            "Este chamado foi encerrado: só quem abriu pode reabrir",
          );
        if (recent(ticketMessages, "author_id", 1) >= 10)
          return reject(tooFast);
        const row = post(ticketMessages, {
          ticket_id: t.id,
          author_id: uid,
          from_staff: !own,
          body,
          client_key: b.key,
        });
        Object.assign(t, { status: "open", updated_at: now });
        if (own) noticeStaff(t);
        else
          notifyOnce(
            t.owner_id,
            `A administração respondeu ao seu chamado nº ${t.number}: ${t.subject}`,
            null,
          );
        return sent(row.id);
      }
      if (name === "guild_player") {
        const feature: Record<string, string> = {
          withdraw: "late_withdraw",
          session_info_set: "session_info",
          item_use: "item_use",
          terms_accept: "terms",
        };
        // Publishing works while off: the text must exist before the rule.
        if (a !== "terms_publish" && !features[feature[String(a)]])
          return reject(notAvailable);
        // Ciclo 20: mirrors private.guild_player_gate.
        if (
          a === "item_use" &&
          features.gear &&
          rows.guild_items.some((i) => i.id === b.item_id && !i.consumable)
        )
          return reject("Este item não se gasta: equipe ou descarte.");
      }
      if (a === "withdraw") {
        const r = rows.guild_reservations.find(
          (x) => x.id === b.reservation_id && x.owner_id === uid,
        );
        if (!r) return reject("Reserva não encontrada");
        const m = missions.find((x) => x.id === r.mission_id);
        if (!m || r.status !== "reserved" || m.status !== "open")
          return reject("Esta reserva não está mais ativa");
        if (!future(m.starts_at))
          return reject("A sessão já começou: não dá mais para desistir");
        if (Date.parse(m.starts_at) >= Date.now() + cancelHours * 3600000)
          return reject("Ainda dá tempo de cancelar com o crédito de volta");
        if (r.rescheduled_at)
          return reject(
            "Este contrato foi remarcado: cancele a reserva, e o crédito volta",
          );
        Object.assign(r, {
          status: "canceled",
          withdrawn_at: new Date().toISOString(),
        });
        freeSeat(m);
        notify(
          uid,
          "cancellation",
          `Você desistiu de ${m.title} e a vaga foi liberada.${r.spent ? " O crédito desta reserva não volta." : ""}`,
          m.id,
        );
        return done(r.id);
      }
      if (a === "session_info_set") {
        const m = missions.find((x) => x.id === b.mission_id);
        if (!m || !(isAdmin() || (role === "gm" && m.gm_id === uid)))
          return reject(
            "Só o mestre do contrato e a administração mudam as informações da sessão",
          );
        if (m.status !== "open")
          return reject("Este contrato já foi encerrado ou cancelado");
        const call_url = String(b.call_url ?? "").trim() || null,
          instructions = String(b.instructions ?? "").trim() || null;
        if (
          call_url &&
          (call_url.length > 500 ||
            !/^https:\/\/[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:[0-9]{1,5})?([/?#]\S*)?$/i.test(
              call_url,
            ))
        )
          return reject("Informe um link completo, começando com https://");
        if (instructions && instructions.length > 4000)
          return reject("As instruções vão até 4000 caracteres");
        const info = rows.guild_session_info.find((x) => x.mission_id === m.id);
        if (
          call_url === (info?.call_url ?? null) &&
          instructions === (info?.instructions ?? null)
        )
          return ok({ ok: true, id: m.id });
        const values = {
          call_url,
          instructions,
          updated_at: new Date().toISOString(),
        };
        if (info) Object.assign(info, values);
        else rows.guild_session_info.push({ mission_id: m.id, ...values });
        const message = `As informações da sessão de ${m.title} mudaram. Confira no contrato.`;
        for (const r of rows.guild_reservations)
          if (
            r.mission_id === m.id &&
            r.status === "reserved" &&
            r.owner_id !== uid &&
            // Someone who has not read the previous notice gets no other.
            !rows.guild_notifications.some(
              (n) =>
                n.owner_id === r.owner_id &&
                n.target_id === m.id &&
                n.message === message &&
                !n.read_at,
            )
          )
            notify(r.owner_id, "notice", message, m.id);
        return done(m.id);
      }
      if (a === "item_use") {
        if (typeof b.quantity !== "number" || !int(b.quantity, 1, 1000000))
          return reject("Informe uma quantidade inteira a partir de 1");
        const c = ownCharacter(b.character_id);
        if (!c) return reject("Personagem não encontrado");
        const carried = rows.guild_inventory.find(
          (x) => x.character_id === c.id && x.item_id === b.item_id,
        );
        if (!carried || carried.quantity < b.quantity)
          return reject(
            `A mochila de ${c.name} não tem essa quantidade do item`,
          );
        carried.quantity -= b.quantity;
        if (!carried.quantity)
          rows.guild_inventory.splice(rows.guild_inventory.indexOf(carried), 1);
        else clampGear(carried);
        rows.guild_item_uses.push({
          id: ++sequence,
          character_id: c.id,
          owner_id: uid,
          item_id: b.item_id,
          quantity: b.quantity,
          created_at: new Date().toISOString(),
        });
        return done(b.item_id);
      }
      if (a === "terms_accept") {
        if (b.age_confirmed !== true)
          return reject("Confirme a sua idade para aceitar");
        const documents = Array.isArray(b.documents) ? b.documents : [];
        if (documents.length < 1 || documents.length > 2)
          return reject("Informe os textos aceitos");
        const accepted = documents.map((d: Row) =>
          currentTerms().find((t) => t.id === d.id && t.hash === d.hash),
        );
        if (accepted.some((t) => !t))
          return reject("O texto mudou. Leia a versão atual antes de aceitar");
        for (const t of accepted as Row[])
          if (
            !rows.guild_terms_acceptances.some(
              (x) => x.owner_id === uid && x.terms_id === t.id,
            )
          )
            rows.guild_terms_acceptances.push({
              id: ++sequence,
              owner_id: uid,
              terms_id: t.id,
              kind: t.kind,
              version: t.version,
              hash: t.hash,
              age_confirmed: true,
              accepted_at: new Date().toISOString(),
            });
        return done(uid);
      }
      if (a === "terms_publish") {
        if (role !== "super_admin")
          return reject("Somente Super ADM publica as regras e a política");
        if (!["regulamento", "privacidade"].includes(b.kind))
          return reject("Tipo de texto inválido");
        if (
          typeof b.body !== "string" ||
          !b.body.trim() ||
          b.body.length > 200000
        )
          return reject("Informe o texto completo, com até 200000 caracteres");
        const current = currentTerms().find((t) => t.kind === b.kind);
        if (current?.body === b.body)
          return reject("Este texto já é a versão em vigor");
        const digest = await crypto.subtle.digest(
          "SHA-256",
          new TextEncoder().encode(b.body),
        );
        const id = "mock-terms-" + ++sequence;
        rows.guild_terms.push({
          id,
          kind: b.kind,
          version: (current?.version ?? 0) + 1,
          body: b.body,
          hash: [...new Uint8Array(digest)]
            .map((x) => x.toString(16).padStart(2, "0"))
            .join(""),
          published_at: new Date().toISOString(),
        });
        return done(id);
      }
      if (a === "cancel") {
        const r = rows.guild_reservations.find(
          (x) => x.id === b.reservation_id && x.owner_id === uid,
        );
        if (!r) return reject("Reserva não encontrada");
        const m = missions.find((x) => x.id === r.mission_id);
        if (
          !m ||
          r.status !== "reserved" ||
          m.status !== "open" ||
          Date.parse(m.starts_at) < Date.now() + cancelHours * 3600000
        )
          return reject(
            `Cancelamento permitido até ${cancelHours} horas antes da missão`,
          );
        r.status = "canceled";
        freeSeat(m);
        refund(r);
        refundRescheduled(r);
        return done(r.id);
      }
      return ok();
    },
    functions: {
      invoke: async (_name?: string, options?: { body?: Row }) => {
        const request = options?.body;
        // Espelha a Edge Function: a tela lê a mensagem em error.context.
        const refuse = (message: string) => ({
          data: null,
          error: {
            message,
            context: new Response(JSON.stringify({ error: message })),
          },
        });
        if (mfaEnforced && role === "super_admin" && !authorized())
          return refuse(
            missingFactor()
              ? "Cadastre o segundo fator no seu perfil para administrar a Guilda."
              : "Confirme o segundo fator para administrar a Guilda.",
          );
        if (role !== "super_admin" && request?.action !== "create")
          return refuse(
            isAdmin()
              ? "Acesso exclusivo do Super ADM."
              : "Acesso exclusivo da administração.",
          );
        if (request?.action === "create") {
          if (!authorized() || !isAdmin())
            return reject("Acesso restrito", "42501");
          if (role !== "super_admin" && request.role !== "player")
            return refuse("O ADM cria só contas de jogador.");
          const name = String(request.display_name ?? "").trim();
          if (
            !name ||
            name.length > 80 ||
            !["player", "gm", "admin", "super_admin"].includes(request.role)
          )
            return reject("Dados de conta inválidos");
          const profile = {
            id: "mock-member-" + ++sequence,
            display_name: name,
            role: request.role,
            created_at: new Date().toISOString(),
          };
          members.push(profile);
          rows.profiles.push(profile);
          rows.guild_subscriptions.push(
            newSubscription(profile.id, profile.role),
          );
          rows.account_admin_audit.push({
            id: ++sequence,
            actor_id: uid,
            target_id: profile.id,
            action: "create",
            old_role: null,
            new_role: null,
            created_at: new Date().toISOString(),
          });
          return ok({ ok: true, audit: true });
        }
        if (request?.action === "role_change") {
          if (!authorized() || role !== "super_admin")
            return refuse("Acesso exclusivo do Super ADM.");
          const target = rows.profiles.find((p) => p.id === request.id);
          if (!target) return refuse("Conta não encontrada.");
          if (!staffRole(request.role) && request.role !== "player")
            return refuse(
              "Cargo inválido ou alteração do próprio cargo não permitida.",
            );
          // Com uma sessão só, quem age é sempre um Super ADM que permanece: o
          // próprio cargo é o único jeito de tentar rebaixar o último.
          if (target.id === uid)
            return refuse(
              "Cargo inválido ou alteração do próprio cargo não permitida.",
            );
          if (target.role === request.role)
            return refuse("A conta já tem esse cargo");
          rows.account_admin_audit.push({
            id: ++sequence,
            actor_id: uid,
            target_id: target.id,
            action: "role_change",
            old_role: target.role,
            new_role: request.role,
            created_at: new Date().toISOString(),
          });
          target.role = request.role;
          const member = members.find((m) => m.id === target.id);
          if (member) member.role = request.role;
          return ok({ ok: true, audit: true });
        }
        return ok({
          accounts: members.map((m) => ({
            ...m,
            email: m.id + "@example.test",
            confirmed: true,
          })),
          hasMore: false,
          ok: true,
          audit: true,
        });
      },
    },
  };
}
