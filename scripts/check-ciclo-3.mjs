// Ciclo 3: relógio do aparelho errado e login curto, com o SDK real do Supabase
// contra um servidor simulado que confere a validade na hora dele.
import { chromium, expect as baseExpect } from "@playwright/test";
import { spawn } from "node:child_process";
const expect = baseExpect.configure({ timeout: 8000 });
const port = "4231",
  base = "http://127.0.0.1:" + port,
  HOUR = 3600e3;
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
const failures = [];
const section = async (name, run) => {
  try {
    console.log("OK    " + name + ((await run()) || ""));
  } catch (e) {
    failures.push(name);
    console.log("FALHA " + name + "\n" + e.message);
  }
};
const b64 = (v) => Buffer.from(JSON.stringify(v)).toString("base64url");
let browser;
async function open({ skew = 0, ttl = 3600, banned = false } = {}) {
  const context = await browser.newContext({
      viewport: { width: 1440, height: 900 },
    }),
    page = await context.newPage();
  page.on("pageerror", (e) => failures.push(e.message));
  // `offset`: quanto o tempo do servidor foi adiantado junto com o do aparelho.
  const state = {
    calls: [],
    offset: 0,
    issued: 0,
    banned,
    revoked: false,
    // Serviço que recusa todo login como vencido: "auth", "rest" ou os dois.
    refusing: [],
    role: "player",
    factors: [],
  };
  const now = () => Date.now() + state.offset;
  const user = () => ({
    id: "u1",
    aud: "authenticated",
    email: "mira@example.test",
    email_confirmed_at: "2026-01-01T00:00:00Z",
    app_metadata: {},
    user_metadata: {},
    created_at: "2026-01-01T00:00:00Z",
    factors: state.factors,
  });
  await page.route(
    (u) => u.pathname === "/src/lib/supabase.ts",
    async (route) => {
      const response = await route.fetch();
      await route.fulfill({
        contentType: "text/javascript",
        body: (await response.text())
          .replace('import.meta.env.VITE_MOCK === "1"', "false")
          .replace(
            "import.meta.env.VITE_SUPABASE_URL",
            '"https://guilda.example.test"',
          )
          .replace("import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY", '"chave"'),
      });
    },
  );
  await page.route("https://guilda.example.test/**", async (route) => {
    const request = route.request(),
      url = new URL(request.url());
    const json = (status, body) =>
      route.fulfill({
        status,
        headers: {
          "access-control-allow-origin": "*",
          "access-control-allow-headers": "*",
          "access-control-allow-methods": "*",
        },
        contentType: "application/json",
        body: JSON.stringify(body),
      });
    if (request.method() === "OPTIONS") return json(200, {});
    await new Promise((r) => setTimeout(r, 40));
    if (url.pathname.endsWith("/token")) {
      const renewing = url.searchParams.get("grant_type") === "refresh_token";
      state.calls.push(renewing ? "renovar" : "entrar");
      if (renewing && state.revoked)
        return json(400, {
          code: 400,
          error_code: "refresh_token_not_found",
          msg: "Invalid Refresh Token",
        });
      const exp = Math.floor(now() / 1000) + ttl;
      return json(200, {
        access_token: [
          b64({ alg: "HS256", typ: "JWT" }),
          b64({ sub: "u1", exp, aal: "aal1", n: ++state.issued }),
          "c2ln",
        ].join("."),
        refresh_token: "r" + state.issued,
        token_type: "bearer",
        expires_in: ttl,
        expires_at: exp,
        user: user(),
      });
    }
    const token = (request.headers().authorization || "").split(" ")[1];
    const expired =
      token?.includes(".") &&
      (state.refusing.includes(url.pathname.split("/")[1]) ||
        JSON.parse(Buffer.from(token.split(".")[1], "base64url")).exp * 1000 <
          now());
    if (expired) state.calls.push("vencido");
    if (url.pathname.endsWith("/user")) {
      state.calls.push("usuário");
      if (expired || state.banned)
        return json(403, {
          code: 403,
          error_code: state.banned ? "user_banned" : "bad_jwt",
          msg: state.banned
            ? "User is banned"
            : "invalid JWT: unable to parse or verify signature, token has invalid claims: token is expired",
        });
      return json(200, user());
    }
    state.calls.push("banco");
    if (expired) return json(401, { code: "PGRST303", message: "JWT expired" });
    if (url.pathname.endsWith("/profiles"))
      return json(200, {
        id: "u1",
        display_name: "Mira",
        role: state.role,
        created_at: "2026-01-01T00:00:00Z",
      });
    // Sem a migração do segundo fator obrigatório, como no banco de hoje.
    if (url.pathname.endsWith("/rpc/guild_mfa_required"))
      return json(404, { code: "PGRST202", message: "função inexistente" });
    return json(200, []);
  });
  await page.clock.install({ time: Date.now() + skew });
  await page.goto(base + "/perfil");
  await page.locator("#guild-email").fill("mira@example.test");
  await page.locator("#guild-password").fill("senha-de-teste-123");
  await page.getByRole("button", { name: "Entrar no salão" }).click();
  const count = (kind) => state.calls.filter((c) => c === kind).length;
  const advance = async (ms) => {
    state.offset += ms;
    await page.clock.fastForward(ms);
    await page.waitForTimeout(800);
  };
  return {
    page,
    state,
    count,
    advance,
    name: page.getByLabel("Nome de exibição"),
  };
}
/**
 * Espera a tela parar de consultar. Uma consulta ainda em curso na página antiga renova
 * o login, e a recarga renova de novo: seriam duas páginas, não uma repetição.
 */
const quiet = async (page, state) => {
  let seen = -1;
  while (seen !== state.calls.length) {
    seen = state.calls.length;
    await page.waitForTimeout(800);
  }
};
// Troca de rota sem recarregar, como o clique em um link.
const visit = async (page, path) => {
  await page.evaluate((to) => {
    history.pushState(null, "", to);
    dispatchEvent(new PopStateEvent("popstate"));
  }, path);
  await page.waitForTimeout(700);
};

try {
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(base)).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  browser = await chromium.launch({ args: ["--no-sandbox"] });
  // Aquece o Vite antes das páginas em paralelo.
  const warm = await browser.newPage();
  await warm.goto(base + "/perfil?mock=player");
  await expect(warm.getByLabel("Nome de exibição")).toBeVisible();
  await warm.close();

  const clocks = [
    ["relógio certo", {}, 0],
    ["relógio 2 h adiantado", { skew: 2 * HOUR }, 0],
    ["relógio 2 h atrasado", { skew: -2 * HOUR }, 0],
    ["login de 60 s", { ttl: 60 }, 2],
  ];
  await Promise.all([
    ...clocks.map(([label, options, renewals]) =>
      section(label, async () => {
        const { page, state, count, name } = await open(options);
        await expect(name).toBeVisible();
        await page.waitForTimeout(12000);
        const first = state.calls.length;
        // Onze desde o ciclo 8: o Perfil pergunta uma vez quais funções estão ligadas.
        expect(first).toBeLessThanOrEqual(11);
        // Portal em uso: um minuto do aparelho, com troca de telas.
        state.calls.length = 0;
        const start = Date.now();
        const routes = ["/contratos", "/mercado", "/biblioteca", "/boatos"];
        for (const path of [...routes, "/", "/perfil"]) await visit(page, path);
        await expect(name).toBeVisible();
        await name.fill("Rascunho Vivo");
        await page.waitForTimeout(20000 - (Date.now() - start));
        for (let i = 0; i < 4; i++) {
          state.offset += 10000;
          await page.clock.runFor(10000);
          await page.waitForTimeout(500);
        }
        await expect(name).toHaveValue("Rascunho Vivo");
        expect(count("vencido")).toBe(0);
        // Um login de 60 s precisa renovar; os de 1 h, não.
        if (renewals) expect(count("renovar")).toBeGreaterThan(0);
        expect(count("renovar")).toBeLessThanOrEqual(renewals);
        const use = `${state.calls.length} (${count("renovar")} renovar, ${count("usuário")} usuário, ${count("banco")} banco)`;
        await page.context().close();
        return ` | 12 s: ${first} | 1 min em uso: ${use}`;
      }),
    ),
    section("conta recusada, 2 h adiantado: não abre nem repete", async () => {
      const refusal = async ({ page, state, name }) => {
        await expect(
          page.getByRole("heading", { name: "Acesso não validado" }),
        ).toBeVisible();
        await expect(name).toHaveCount(0);
        state.calls.length = 0;
        await page.waitForTimeout(6000);
        await expect(name).toHaveCount(0);
        expect(state.calls).toEqual([]);
      };
      // Já no primeiro acesso.
      const first = await open({ skew: 2 * HOUR, banned: true });
      await refusal(first);
      await first.page.context().close();
      // Depois de ter entrado, ao recarregar a página.
      const later = await open({ skew: 2 * HOUR });
      await expect(later.name).toBeVisible();
      later.state.banned = true;
      await later.page.reload();
      await refusal(later);
      await later.page.context().close();
    }),
    section("2 h adiantado: renova, atualiza o cargo e fecha", async () => {
      const { page, state, count, advance, name } = await open({
        skew: 2 * HOUR,
      });
      await expect(name).toBeVisible();
      await name.fill("Rascunho Vivo");
      await expect(page.locator(".ln-header")).toBeVisible();
      await expect(page.locator(".ln-header-staff")).toHaveCount(0);
      state.role = "super_admin";
      await advance(HOUR - 60000);
      expect(count("renovar")).toBe(1);
      await expect(name).toHaveValue("Rascunho Vivo");
      await expect(page.locator(".ln-header-staff")).toBeVisible();
      state.revoked = true;
      await advance(HOUR - 60000);
      await expect(name).toHaveCount(0);
      await expect(page.locator("#guild-email")).toBeVisible();
      expect(count("vencido")).toBe(0);
      await page.context().close();
    }),
    section("2 h adiantado: autenticador passa a ser exigido", async () => {
      const { page, state, advance, name } = await open({ skew: 2 * HOUR });
      await expect(name).toBeVisible();
      state.factors = [{ id: "f1", factor_type: "totp", status: "verified" }];
      await advance(HOUR - 60000);
      await expect(
        page.getByRole("heading", { name: "Segundo fator" }),
      ).toBeVisible();
      await expect(name).toHaveCount(0);
      await page.context().close();
    }),
    section("relógio corrigido depois: renova uma vez", async () => {
      const { page, state, count, name } = await open({ skew: 2 * HOUR });
      await expect(name).toBeVisible();
      await page.waitForTimeout(500);
      state.calls.length = 0;
      await page.clock.setSystemTime(Date.now());
      await visit(page, "/contratos");
      await visit(page, "/perfil");
      await expect(name).toBeVisible();
      await page.waitForTimeout(2000);
      expect(count("renovar")).toBe(1);
      await page.context().close();
    }),
    // Aparelho 40 min adiantado; o relógio é corrigido e o login de 1 h vence na
    // hora do servidor, enquanto o aparelho ainda conta uns 40 min.
    ...["durante o uso", "ao recarregar"].map((when) =>
      section("relógio corrigido e login vencido, " + when, async () => {
        const { page, state, count, name } = await open({ skew: 40 * 60000 });
        await expect(name).toBeVisible();
        await quiet(page, state);
        if (when === "durante o uso") await name.fill("Rascunho Vivo");
        state.offset += 62 * 60000;
        await page.clock.setSystemTime(Date.now() + state.offset);
        state.calls.length = 0;
        if (when === "durante o uso") {
          for (const path of ["/mercado", "/contratos", "/perfil"]) {
            await visit(page, path);
            await expect(page.locator("main").first()).not.toContainText(
              /JWT|Não foi possível/,
            );
          }
        } else await page.reload();
        await expect(name).toBeVisible();
        await page.waitForTimeout(1500);
        await expect(page.locator("main").first()).not.toContainText(
          /JWT|Não foi possível/,
        );
        expect(count("renovar")).toBe(1);
        state.calls.length = 0;
        await visit(page, "/boatos");
        expect(count("vencido") + count("renovar")).toBe(0);
        await page.context().close();
      }),
    ),
    ...[
      ["sessão revogada", (state) => (state.revoked = true), "Bem-vindo"],
      ["conta suspensa", (state) => (state.banned = true), "Acesso não"],
      [
        "autenticador exigido",
        (state) =>
          (state.factors = [
            { id: "f1", factor_type: "totp", status: "verified" },
          ]),
        "Segundo fator",
      ],
    ].map(([label, change, heading]) =>
      section("login vencido por relógio corrigido: " + label, async () => {
        const { page, state, name } = await open({ skew: 40 * 60000 });
        await expect(name).toBeVisible();
        await page.waitForTimeout(500);
        state.offset += 62 * 60000;
        await page.clock.setSystemTime(Date.now() + state.offset);
        change(state);
        await visit(page, "/mercado");
        await expect(
          page.getByRole("heading", { name: heading }),
        ).toBeVisible();
        await expect(page.locator(".ln-header")).toHaveCount(0);
        await page.context().close();
      }),
    ),
    ...[["auth"], ["rest"], ["auth", "rest"]].map((services) =>
      section(`servidor recusa sempre (${services.join(" e ")})`, async () => {
        const { page, state, count, name } = await open();
        await expect(name).toBeVisible();
        await quiet(page, state);
        state.calls.length = 0;
        state.refusing = services;
        await page.reload();
        const closed = page.getByRole("heading", {
          name: "Acesso não validado",
        });
        await expect(closed).toBeVisible();
        await page.waitForTimeout(1500);
        const total = state.calls.length;
        await page.waitForTimeout(6000);
        expect(state.calls.length).toBe(total);
        await page.getByRole("button", { name: "Tentar novamente" }).click();
        await page.waitForTimeout(1500);
        await expect(closed).toBeVisible();
        await expect(name).toHaveCount(0);
        expect(count("renovar")).toBe(1);
        await page.context().close();
        return ` | ${total} chamadas`;
      }),
    ),
  ]);
  if (failures.length) throw Error("Falhas:\n" + failures.join("\n"));
  console.log("Ciclo 3: verificações concluídas.");
} finally {
  await browser?.close();
  server.kill();
}
