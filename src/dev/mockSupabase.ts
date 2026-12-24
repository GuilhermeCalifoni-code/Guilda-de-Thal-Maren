// Development-only fixture: no real network requests, credentials or member data.
export function createMockSupabase() {
  const marker = "THAL_MAREN_DEV_FIXTURE";
  type Row = Record<string, any>;
  const params = new URLSearchParams(location.search);
  const scenario =
    params.get("mock") || sessionStorage.getItem(marker) || "player";
  let role =
    scenario === "gm" ||
    scenario === "r3_gm" ||
    ["r4_gm", "r4_gm_reward", "r4_gm_no_credits", "r4_gm_past_due"].includes(
      scenario,
    )
      ? "gm"
      : scenario === "admin"
        ? "admin"
        : scenario === "super_admin" || scenario === "r3_super_admin"
          ? "super_admin"
          : "player";
  let logged = scenario !== "login";
  let enrolled = scenario === "mfa",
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
        cycle:
          new Intl.DateTimeFormat("en-CA", {
            year: "numeric",
            month: "2-digit",
            timeZone: "America/Sao_Paulo",
          }).format(new Date()) + "-01",
        balance: 20,
        unlimited: false,
      },
    ],
    guild_inventory: [
      { character_id: characters[0].id, item_id: items[0].id, quantity: 1 },
    ],
    guild_events: [],
    guild_purchases: [],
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
  if (scenario === "empty") {
    rows.guild_characters = [];
    rows.guild_reservations = [];
    rows.guild_reports = [];
    rows.guild_rumors = [];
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
  };
  const ok = (data: any = null) => ({ data, error: null });
  const reject = (message: string, code = "P0001") => ({
    data: null,
    error: { code, message },
  });
  const isAdmin = () => role === "admin" || role === "super_admin";
  const isStaff = () => staffRole(role);
  const authorized = () =>
    logged && (!enrolled || verified) && scenario !== "invalid_profile";
  const ownSubscriptionActive = () =>
    rows.guild_subscriptions.some(
      (row) => row.owner_id === uid && row.status === "active",
    );
  const subscriptionDenied =
    "Assinatura inativa: regularize para fazer novas reservas";
  const clone = (data: any) => structuredClone(data);
  const getRoom = () => ({
    ...room,
    characters: characters
      .slice(0, 1)
      .map((c) => ({ ...c, ...c.sheet_details })),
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
      let single = false;
      let writeError = false;
      let profileUpdate: string | undefined;
      let ownProfileFilter = false;
      const q = {
        select: (_columns: string) => q,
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
        order: (key: string, options?: { ascending?: boolean }) => {
          result.sort(
            (a, b) =>
              String(a[key] ?? "").localeCompare(String(b[key] ?? "")) *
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
            writeError
              ? reject("Permissão insuficiente", "42501")
              : ok(single ? result[0] || null : result),
          ).then(resolve);
        },
      };
      return q;
    },
    async rpc(name: string, args?: { a: string; b: Row }) {
      mockRequests.push(name);
      if (name === "guild_member_list") return ok(clone(members));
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
        switch (a) {
          case "sheet":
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
            break;
        }
        return ok(clone(getRoom()));
      }
      if (a === "buy") {
        await pause();
        await pause();
        await pause();
        const item = rows.guild_items.find((x) => x.id === b.item_id),
          character = rows.guild_characters.find(
            (x) => x.id === b.character_id && x.owner_id === uid,
          );
        const fail = (message: string) => ({
          data: null,
          error: { code: "P0001", message },
        });
        if (!item || item.stock < 1) return fail("Item indisponível");
        if (scenario === "r3_price_error" && item.price_cp === 500) {
          item.price_cp = 600;
          return fail("Preço alterado; atualize o mercado");
        }
        const cost = Math.ceil(
          (Number(item.price_cp) * (100 - item.discount)) / 100,
        );
        if (cost !== b.expected_price_cp)
          return fail("Preço alterado; atualize o mercado");
        if (!character || character.gold_cp < cost)
          return fail("Ouro insuficiente");
        character.gold_cp -= cost;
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
          });
        rows.guild_purchases.push({
          id: "purchase-" + ++sequence,
          character_id: character.id,
          item_id: item.id,
          price_cp: cost,
          created_at: new Date().toISOString(),
        });
      }
      if (a === "lore_create")
        rows.guild_lore.unshift({
          id: "lore-" + ++sequence,
          ...b,
          created_at: new Date().toISOString(),
        });
      if (a === "lore_edit") {
        const r = rows.guild_lore.find((x) => x.id === b.id);
        if (r) Object.assign(r, b);
      }
      if (a === "rumor_create")
        rows.guild_rumors.unshift({
          id: "rumor-" + ++sequence,
          author_id: uid,
          status: "Rumor",
          ...b,
          created_at: new Date().toISOString(),
        });
      if (a === "rumor_edit") {
        const r = rows.guild_rumors.find((x) => x.id === b.id);
        if (r) Object.assign(r, b);
      }
      if (a === "rumor_review") {
        const r = rows.guild_rumors.find((x) => x.id === b.id);
        if (r) r.status = b.status;
      }
      if (a === "notifications_read")
        rows.guild_notifications.forEach((n) => (n.read_at = date(0)));
      if (a === "character_create") {
        rows.guild_characters.push({
          ...character("mock-char-new-" + ++sequence, b.name, 1, "pending"),
          ancestry: b.ancestry,
          class_name: b.class_name,
          bio: b.bio,
          abilities: b.abilities,
          sheet_details: {},
        });
      }
      if (a === "character_edit") {
        const c = rows.guild_characters.find((x) => x.id === b.id);
        if (c)
          for (const key of [
            "name",
            "background",
            "subclass",
            "bio",
            "sheet_notes",
          ])
            c[key] = b[key];
      }
      if (a === "sheet_save") {
        if (scenario === "r2_sheet_failure")
          return {
            data: null,
            error: { code: "P0001", message: "Falha de salvamento simulada." },
          };
        const c = rows.guild_characters.find((x) => x.id === b.id);
        if (c) {
          c.sheet_details = clone(b.details);
          c.sheet_review = "pending";
        }
      }
      if (a === "level_up") {
        const c = rows.guild_characters.find((x) => x.id === b.character_id);
        if (c) c.level++;
      }
      if (a === "subscription_set") {
        if (!authorized()) return reject("Acesso não autorizado");
        if (!isAdmin()) return reject("Acesso administrativo necessário");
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
        rows.guild_events.push({
          id: ++sequence,
          actor_id: uid,
          action: a,
          target_id: b.owner_id,
          created_at: new Date().toISOString(),
        });
        return ok({ ok: true, id: b.owner_id });
      }
      if (a === "sheet_review") {
        if (!authorized()) return reject("Acesso não autorizado");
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
        c.sheet_review = b.status;
        rows.guild_notifications.push({
          id: "mock-note-" + ++sequence,
          owner_id: c.owner_id,
          kind: "sheet",
          message:
            b.status === "approved"
              ? "Seu registro de ficha foi aprovado."
              : "Seu mestre solicitou uma revisão da ficha.",
          target_id: c.id,
          read_at: null,
          created_at: new Date().toISOString(),
        });
        return ok({ ok: true, id: c.id });
      }
      if (a === "mission_close") {
        if (!authorized()) return reject("Acesso não autorizado");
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
            (peg === 0 && gold !== 0)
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
            gold = Number(reward.gold_cp ?? 0);
          if (c) {
            c.peg += peg;
            c.gold_cp += gold;
          }
          Object.assign(r, {
            status: peg > 0 ? "attended" : "absent",
            peg_awarded: peg,
            gold_awarded_cp: gold,
          });
        }
        rows.guild_reports.push({
          mission_id: m.id,
          result: b.result,
          narrative: b.narrative.trim(),
          author_id: uid,
          created_at: new Date().toISOString(),
        });
        m.status = "closed";
        return ok({ ok: true, id: m.id });
      }
      if (a === "reserve" || a === "wait_join") {
        if (!authorized()) return reject("Acesso não autorizado");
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
        if (!isStaff() && !ownSubscriptionActive())
          return reject(subscriptionDenied);
        const c = rows.guild_characters.find(
          (character) =>
            character.id === b.character_id && character.owner_id === uid,
        );
        if (!c || c.level < m.band || c.level > m.band + 3)
          return reject(
            a === "reserve"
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
        const credits = rows.guild_credits.find((row) => row.owner_id === uid);
        if (
          a === "reserve" &&
          !isStaff() &&
          (!credits || (!credits.unlimited && credits.balance < 1))
        )
          return reject("Sem créditos no ciclo atual");
      }
      if (a === "wait_join")
        rows.guild_waitlist.push({
          id: "mock-wait-new-" + ++sequence,
          owner_id: uid,
          mission_id: b.mission_id,
          character_id: b.character_id,
          status: "waiting",
        });
      if (a === "wait_leave") {
        const w = rows.guild_waitlist.find((x) => x.id === b.id);
        if (w) w.status = "left";
      }
      if (a === "reserve") {
        const m = missions.find((x) => x.id === b.mission_id);
        if (m) m.booked++;
        const credits = rows.guild_credits.find((row) => row.owner_id === uid);
        const spent = !isStaff() && !!credits && !credits.unlimited;
        if (spent && credits) credits.balance--;
        rows.guild_reservations.push({
          id: "mock-res-new-" + ++sequence,
          spent,
          owner_id: uid,
          mission_id: b.mission_id,
          character_id: b.character_id,
          status: "reserved",
          peg_awarded: 0,
          gold_awarded_cp: 0,
        });
      }
      if (a === "cancel") {
        const r = rows.guild_reservations.find(
          (x) => x.id === b.reservation_id,
        );
        if (r) {
          r.status = "canceled";
          const m = missions.find((x) => x.id === r.mission_id);
          if (m) m.booked--;
          const credits = rows.guild_credits.find(
            (row) => row.owner_id === uid,
          );
          // Older seeded reservations predate the explicit spent field.
          if (credits && (r.spent ?? !credits.unlimited)) credits.balance++;
        }
      }
      return ok();
    },
    functions: {
      invoke: async (_name?: string, options?: { body?: Row }) => {
        const request = options?.body;
        if (request?.action === "create") {
          if (!authorized() || role !== "super_admin")
            return reject("Acesso restrito", "42501");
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
