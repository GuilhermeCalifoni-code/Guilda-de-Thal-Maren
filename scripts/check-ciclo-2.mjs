// Ciclo 2: login vencido, foco dos diálogos, erro no Salão, acessos no celular,
// alvos de toque e h1 por rota. Cada bloco roda mesmo se outro falhar.
import { chromium, expect as baseExpect } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
const expect = baseExpect.configure({ timeout: 8000 });
const port = "4221",
  base = "http://127.0.0.1:" + port,
  dir = "shots/ciclo-2/" + (process.env.SHOTS || "depois");
mkdirSync(dir, { recursive: true });
const server = spawn(
  process.execPath,
  [
    "node_modules/vite/bin/vite.js",
    "--host",
    "127.0.0.1",
    "--port",
    port,
    "--strictPort",
  ],
  { env: { ...process.env, VITE_MOCK: "1" }, stdio: "ignore" },
);
const failures = [],
  errors = [];
const section = async (name, run) => {
  try {
    await run();
    console.log("OK    " + name);
  } catch (e) {
    failures.push(name);
    console.log("FALHA " + name + "\n" + e.message);
  }
};
const sizes = { 360: 800, 390: 844, 1440: 900 };
let browser;
async function open(width = 1440, rewrite = {}) {
  const context = await browser.newContext({
    viewport: { width, height: sizes[width] },
    reducedMotion: "reduce",
  });
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  for (const [file, edit] of Object.entries(rewrite))
    await page.route(
      (u) => u.pathname === "/" + file,
      async (route) => {
        const response = await route.fetch(),
          before = await response.text(),
          body = edit(before);
        if (body === before) errors.push("reescrita sem efeito: " + file);
        await route.fulfill({
          contentType: "text/javascript",
          headers: { "cache-control": "no-store" },
          body,
        });
      },
    );
  return page;
}

// 1. SDK real do Supabase contra um servidor simulado, com o relógio adiantado.
async function realSession() {
  const page = await open(1440, {
    "src/lib/supabase.ts": (code) =>
      code
        .replace('import.meta.env.VITE_MOCK === "1"', "false")
        .replace(
          "import.meta.env.VITE_SUPABASE_URL",
          '"https://guilda.example.test"',
        )
        .replace("import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY", '"chave"'),
  });
  const state = { mode: "ok", calls: [], clock: Date.now(), issued: 0 };
  const user = {
    id: "u1",
    aud: "authenticated",
    email: "mira@example.test",
    email_confirmed_at: "2026-01-01T00:00:00Z",
    app_metadata: {},
    user_metadata: {},
    created_at: "2026-01-01T00:00:00Z",
  };
  const b64 = (v) => Buffer.from(JSON.stringify(v)).toString("base64url");
  const issue = () => {
    const exp = Math.floor(state.clock / 1000) + 3600;
    return {
      access_token: [
        b64({ alg: "HS256", typ: "JWT" }),
        b64({ sub: "u1", exp, aal: "aal1", n: ++state.issued }),
        "c2ln",
      ].join("."),
      refresh_token: "r" + state.issued,
      token_type: "bearer",
      expires_in: 3600,
      expires_at: exp,
      user,
    };
  };
  const cors = {
    "access-control-allow-origin": "*",
    "access-control-allow-headers": "*",
    "access-control-allow-methods": "*",
  };
  await page.route("https://guilda.example.test/**", async (route) => {
    const request = route.request(),
      url = new URL(request.url());
    const json = (status, body) =>
      route.fulfill({
        status,
        headers: cors,
        contentType: "application/json",
        body: JSON.stringify(body),
      });
    if (request.method() === "OPTIONS") return json(200, {});
    if (state.mode === "offline") return route.abort();
    const token = (request.headers().authorization || "").split(" ")[1];
    const expired =
      token?.includes(".") &&
      JSON.parse(Buffer.from(token.split(".")[1], "base64url")).exp * 1000 <
        state.clock;
    if (url.pathname.endsWith("/token")) {
      if (url.searchParams.get("grant_type") === "refresh_token") {
        state.calls.push("renovar");
        if (state.mode === "revoked")
          return json(400, {
            code: 400,
            error_code: "refresh_token_not_found",
            msg: "Invalid Refresh Token",
          });
        if (state.mode === "auth-down") return json(503, {});
      }
      return json(200, issue());
    }
    if (url.pathname.endsWith("/user")) {
      if (state.mode === "unverified") return route.abort();
      state.calls.push(expired ? "validar vencido" : "validar");
      return expired
        ? json(403, { code: 403, error_code: "bad_jwt", msg: "expired" })
        : json(200, user);
    }
    if (expired) return json(401, { code: "PGRST301", message: "JWT expired" });
    if (url.pathname.endsWith("/profiles"))
      return json(200, {
        id: "u1",
        display_name: "Mira",
        role: "player",
        created_at: "2026-01-01T00:00:00Z",
      });
    return json(200, []);
  });
  await page.clock.install({ time: state.clock });
  await page.goto(base + "/perfil");
  await page.locator("#guild-email").fill("mira@example.test");
  await page.locator("#guild-password").fill("senha-de-teste-123");
  await page.getByRole("button", { name: "Entrar no salão" }).click();
  const name = page.getByLabel("Nome de exibição");
  await expect(name).toBeVisible();
  await name.fill("Rascunho Vivo");
  await page.waitForTimeout(300);
  const advance = async (ms) => {
    state.clock += ms;
    await page.clock.fastForward(ms);
    await page.waitForTimeout(600);
  };
  // O token é renovado, mas a internet cai antes de validá-lo: a revalidação de
  // 30 s fica pendente e atravessa a validade do token.
  const outage = async (mode) => {
    state.mode = "unverified";
    for (let i = 0; i < 4; i++) await advance(i ? 16000 : 3520000);
    expect(state.issued).toBe(2);
    state.mode = "offline";
    await advance(3530000);
    for (let i = 0; i < 8; i++) await advance(16000);
    state.calls.length = 0;
    state.mode = mode;
  };
  return { page, state, name, advance, outage };
}
try {
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(base)).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  browser = await chromium.launch({ args: ["--no-sandbox"] });

  await section(
    "1. queda além da validade: renova e mantém o rascunho",
    async () => {
      const { page, state, name, advance, outage } = await realSession();
      await outage("ok");
      for (let i = 0; i < 6; i++) await advance(16000);
      await expect(name).toHaveValue("Rascunho Vivo");
      expect(state.calls[0]).toBe("renovar");
      expect(state.calls).toContain("validar");
      expect(state.calls).not.toContain("validar vencido");
      // Sem laço: depois de validado, o portal para de consultar.
      const settled = state.calls.length;
      for (let i = 0; i < 6; i++) await advance(16000);
      expect(state.calls.length).toBe(settled);
      console.log("      chamadas: " + state.calls.join(", "));
      await page.context().close();
    },
  );
  await section(
    "1. Auth fora do ar com banco no ar: mantém e tenta de novo",
    async () => {
      const { page, state, name, advance, outage } = await realSession();
      await outage("auth-down");
      for (let i = 0; i < 6; i++) await advance(16000);
      await expect(name).toHaveValue("Rascunho Vivo");
      state.mode = "ok";
      for (let i = 0; i < 4; i++) await advance(16000);
      await expect(name).toHaveValue("Rascunho Vivo");
      expect(state.calls).toContain("validar");
      expect(state.calls).not.toContain("validar vencido");
      await page.context().close();
    },
  );
  await section("1. sessão revogada durante a queda: fecha", async () => {
    const { page, state, name, advance, outage } = await realSession();
    await outage("revoked");
    for (let i = 0; i < 4; i++) await advance(16000);
    await expect(name).toHaveCount(0);
    await expect(page.locator("#guild-email")).toBeVisible();
    const total = state.calls.length;
    for (let i = 0; i < 4; i++) await advance(16000);
    expect(state.calls.length).toBe(total);
    await page.context().close();
  });

  // 2. Foco
  await section(
    "2. Contratos: Voltar, Esc e Confirmar devolvem o foco",
    async () => {
      const page = await open();
      await page.goto(base + "/contratos/mock-mission-2?mock=r2");
      const bar = page.locator(".ln-contract-action"),
        action = bar.getByRole("button").first();
      await expect(action).toBeEnabled();
      const before = await action.textContent();
      for (const close of [
        () => page.getByRole("button", { name: "Voltar", exact: true }).click(),
        () => page.keyboard.press("Escape"),
      ]) {
        await action.focus();
        await page.keyboard.press("Enter");
        await expect(page.locator("dialog[open]")).toBeVisible();
        await close();
        await expect(page.locator("dialog[open]")).toHaveCount(0);
        await expect(action).toBeFocused();
      }
      await page.keyboard.press("Enter");
      await page
        .getByRole("button", { name: "Confirmar", exact: true })
        .click();
      await expect(action).not.toHaveText(before);
      await expect(action).toBeEnabled();
      await expect(action).toBeFocused();
      await page.context().close();
    },
  );
  await section(
    "2. não rouba o foco dado a outro elemento no envio",
    async () => {
      const page = await open();
      await page.goto(base + "/contratos/mock-mission-2?mock=r2");
      const action = page
        .locator(".ln-contract-action")
        .getByRole("button")
        .first();
      await expect(action).toBeEnabled();
      const before = await action.textContent();
      await action.focus();
      await page.keyboard.press("Enter");
      // Foca a busca no mesmo instante em que o diálogo fecha.
      await page.evaluate(() => {
        new MutationObserver((_, o) => {
          if (document.querySelector("dialog[open]")) return;
          o.disconnect();
          document.querySelector("input[type=search]").focus();
        }).observe(document.body, { childList: true, subtree: true });
      });
      await page
        .getByRole("button", { name: "Confirmar", exact: true })
        .click();
      await expect(action).not.toHaveText(before);
      await expect(action).toBeEnabled();
      await expect(page.locator("input[type=search]")).toBeFocused();
      await page.context().close();
    },
  );
  await section(
    "2. Ficha: sair da edição e voltar atrás devolve o foco",
    async () => {
      const page = await open();
      await page.goto(base + "/personagens/mock-char-1/editar?mock=player");
      await page.getByLabel("Nome", { exact: true }).fill("Outro nome");
      const back = page.getByRole("link", { name: /Ficha de/ });
      await back.focus();
      await page.keyboard.press("Enter");
      await page.getByRole("button", { name: "Voltar", exact: true }).click();
      await expect(back).toBeFocused();
      await page.context().close();
    },
  );
  await section("2. Admin: contorno próprio continua valendo", async () => {
    const page = await open();
    await page.goto(base + "/admin?mock=super_admin");
    const save = page.getByRole("button", { name: "Salvar saldo" }).first();
    await save.focus();
    await page.keyboard.press("Enter");
    const dialog = page.locator("dialog[open]");
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toHaveCount(0);
    await expect(save).toBeFocused();
    await page.keyboard.press("Enter");
    await dialog.getByRole("button", { name: "Salvar saldo" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(save).toBeEnabled();
    await expect(save).toBeFocused();
    await page.context().close();
  });

  // 3. Salão com erro
  const broken = (table) => ({
    "src/lib/supabase.ts": (code) =>
      code +
      `\n{ const from = supabase.from; window.__broken = "${table}"; supabase.from = (t) => { const q = from(t); if (t === window.__broken) q.then = (ok) => Promise.resolve({ data: null, error: { message: "Fora do ar." } }).then(ok); return q; }; }`,
  });
  for (const width of [360, 390, 1440])
    await section(`3. ${width}px: erro no Salão com repetir`, async () => {
      const page = await open(width, broken("guild_characters"));
      await page.goto(base + "/?mock=player");
      const pill = page.locator(".ln-character-pill");
      await expect(pill).toContainText("Não foi possível carregar");
      await expect(page.locator(".ln-hall")).not.toContainText(/Crie seu/);
      await expect(page.locator(".ln-place-market")).not.toContainText("0 PO");
      expect((await pill.boundingBox()).height).toBeGreaterThanOrEqual(44);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        ),
      ).toBeLessThanOrEqual(0);
      await page.screenshot({
        path: `${dir}/salao-erro-${width}.png`,
        fullPage: true,
      });
      await page.evaluate(() => (window.__broken = ""));
      await pill.click();
      await expect(pill).toContainText("Aldric Vale");
      await page.context().close();
    });
  await section(
    "3. contratos fora do ar não viram “nenhuma mesa”",
    async () => {
      const page = await open(1440, broken("guild_missions"));
      await page.goto(base + "/?mock=player");
      const panel = page.locator(".ln-next-table");
      await expect(panel).toContainText("Agenda indisponível");
      await expect(page.locator(".ln-hall")).not.toContainText(/Nenhum/);
      await page.evaluate(() => (window.__broken = ""));
      await panel.getByRole("button", { name: "Tentar novamente" }).click();
      await expect(panel).not.toContainText("Agenda indisponível");
      await page.context().close();
    },
  );

  // 4. Acessos
  for (const width of [360, 390, 1440])
    await section(`4. ${width}px: Gestão de acessos`, async () => {
      const page = await open(width);
      await page.goto(base + "/acessos?mock=super_admin");
      const table = page.getByRole("table");
      await expect(table.getByRole("row")).toHaveCount(3);
      await expect(table.getByRole("columnheader")).toHaveCount(4);
      const row = table.getByRole("row").filter({ hasText: "Mestre Eridan" });
      await expect(row.getByRole("cell")).toHaveCount(4);
      const over = await page
        .locator(".table-scroll")
        .evaluate((e) => e.scrollWidth - e.clientWidth);
      expect(over).toBeLessThanOrEqual(0);
      for (const label of ["Senha", "Cargo"]) {
        const button = row.getByRole("button", { name: label }),
          box = await button.boundingBox();
        expect(box.height).toBeGreaterThanOrEqual(44);
        expect(box.width).toBeGreaterThanOrEqual(44);
        expect(box.x).toBeGreaterThanOrEqual(0);
        expect(box.x + box.width).toBeLessThanOrEqual(width);
      }
      expect(await table.evaluate((e) => getComputedStyle(e).display)).toBe(
        width === 1440 ? "table" : "block",
      );
      await row.getByRole("button", { name: "Cargo" }).click();
      const form = page.getByRole("region", { name: /^Alterar cargo/ });
      await expect(form).toBeFocused();
      await expect(form.getByRole("heading")).toBeInViewport();
      await form.getByRole("button", { name: "Cancelar" }).click();
      await expect(row.getByRole("button", { name: "Cargo" })).toBeFocused();
      await row.getByRole("button", { name: "Cargo" }).click();
      await expect(page.locator(".edit-account")).toContainText(
        "Mestre Eridan",
      );
      await form.getByLabel("Novo cargo").selectOption("player");
      await form.getByRole("button", { name: "Confirmar alteração" }).click();
      const done = page.getByText("Alteração aplicada com sucesso.");
      await expect(done).toBeFocused();
      await expect(done).toBeInViewport();
      await page.context().close();
    });

  // 5 e 6. Todas as rotas
  const routes = [
    ["salao", "/?mock=player", "Salão da Guilda"],
    ["perfil", "/perfil?mock=player", "Seu registro na Guilda"],
    ["mensagens", "/mensagens?mock=player", "Mensagens"],
    ["contratos", "/contratos?mock=player", "Contratos"],
    ["contrato", "/contratos/mock-mission-2?mock=player", "Contratos"],
    ["contrato-inexistente", "/contratos/x?mock=player", "Contratos"],
    ["personagens", "/personagens?mock=player", "Aldric Vale"],
    ["personagens-vazio", "/personagens?mock=empty", "Personagens"],
    ["ficha", "/personagens/mock-char-1?mock=player", "Aldric Vale"],
    ["personagem-inexistente", "/personagens/x?mock=player", "Personagens"],
    ["editar", "/personagens/mock-char-1/editar?mock=player", "Editar ficha"],
    ["mercado", "/mercado?mock=r3", "Mercado"],
    ["biblioteca", "/biblioteca?mock=r3", "Biblioteca"],
    ["verbete", "/biblioteca/mock-lore-0?mock=r3", "Biblioteca"],
    ["verbete-inexistente", "/biblioteca/x?mock=r3", "Biblioteca"],
    ["boatos", "/boatos?mock=r3", "Mural de Boatos"],
    ["cronicas", "/cronicas?mock=r3", "Crônicas"],
    ["cronica", "/cronicas/mock-r3-partial?mock=r3", "Crônicas"],
    ["mestres", "/mestres?mock=gm", "Sala dos Mestres"],
    ["admin", "/admin?mock=super_admin", "Administração"],
    ["acessos", "/acessos?mock=super_admin", "Gestão de acessos"],
  ];
  for (const width of [360, 390, 1440])
    await section(
      `5/6. ${width}px: ${routes.length} rotas com um h1, alvos de 44 px e sem rolagem horizontal`,
      async () => {
        const page = await open(width),
          problems = [];
        let smallest = Infinity;
        for (const [name, url, title] of routes) {
          await page.goto(base + url);
          await expect(page.locator(".ln-header")).toBeVisible();
          await expect(page.locator(".portal-loading")).toHaveCount(0);
          await page.waitForTimeout(500);
          await page.evaluate(() => document.fonts.ready);
          const found = await page.evaluate(() => {
            const seen = (e) =>
              e.checkVisibility() && e.getBoundingClientRect().width > 0;
            return {
              h1: [...document.querySelectorAll("h1")]
                .filter(seen)
                .map((e) => e.textContent),
              over: document.documentElement.scrollWidth - innerWidth,
              // Fora da lista pedida: o <summary> dos guias de staff.
              targets: [
                ...document.querySelectorAll(".dash-content :is(a, button)"),
              ]
                .filter(seen)
                .map((e) => {
                  const r = e.getBoundingClientRect();
                  return [
                    Math.min(r.width, r.height),
                    (e.ariaLabel || e.textContent).trim(),
                  ];
                }),
            };
          });
          if (found.h1.length !== 1 || found.h1[0] !== title)
            problems.push(name + ": h1 " + JSON.stringify(found.h1));
          if (found.over > 0) problems.push(name + ": rolagem " + found.over);
          for (const [size, text] of found.targets) {
            smallest = Math.min(smallest, size);
            // 0,05: arredondamento de subpixel do navegador.
            if (size < 43.95)
              problems.push(`${name}: ${size.toFixed(1)} px em "${text}"`);
          }
          await page.screenshot({
            path: `${dir}/${name}-${width}.png`,
            fullPage: true,
          });
        }
        await page.context().close();
        expect(problems).toEqual([]);
        console.log("      menor alvo: " + smallest.toFixed(1) + " px");
      },
    );
  await section("5. estrela: a área maior não cobre vizinhas", async () => {
    const page = await open(390);
    await page.goto(base + "/personagens/mock-char-1/editar?mock=player");
    const stars = page.locator(".ln-training-star");
    await expect(stars.first()).toBeVisible();
    const overlap = await stars.evaluateAll((list) => {
      const boxes = list.map((e) => e.getBoundingClientRect());
      return Math.max(...boxes.slice(1).map((b, i) => boxes[i].bottom - b.top));
    });
    expect(overlap).toBeLessThanOrEqual(0.5);
    console.log(
      "      sobreposição entre estrelas: " + overlap.toFixed(1) + " px",
    );
    const covered = await stars.evaluateAll(
      (list) =>
        list.filter((e) => {
          e.scrollIntoView({ block: "center" });
          const label = e.parentElement.querySelector("label, input");
          const r = label?.getBoundingClientRect(),
            s = e.getBoundingClientRect();
          return r && r.right > s.left + 8 && r.left < s.right - 8;
        }).length,
    );
    expect(covered).toBe(0);
    await page.context().close();
  });
  await section("mesa: abre com um h1", async () => {
    const page = await open();
    await page.goto(base + "/mesa/mock-mission-1?mock=player");
    await expect(page.locator(".guild-vtt")).toBeVisible();
    await page.waitForTimeout(800);
    await expect(page.locator("h1")).toHaveCount(1);
    await page.screenshot({ path: dir + "/mesa-1440.png" });
    await page.context().close();
  });
  if (errors.length) failures.push(...errors);
  if (failures.length) throw Error("Falhas:\n" + failures.join("\n"));
  console.log("Ciclo 2: verificações concluídas.");
} finally {
  await browser?.close();
  server.kill();
}
