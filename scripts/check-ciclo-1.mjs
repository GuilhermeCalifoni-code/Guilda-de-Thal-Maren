// Ciclo 1: sessão, fila com vaga, próxima mesa, erros e avisos de rota.
// O mock não emite TOKEN_REFRESHED nem abre vaga na fila. Em vez de alterá-lo,
// este script reescreve, só na resposta que o navegador recebe, os módulos
// servidos pelo Vite.
import { chromium, expect } from "@playwright/test";
import { spawn } from "node:child_process";
const port = "4211",
  base = "http://127.0.0.1:" + port;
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
const authHook = `
{
  const auth = supabase.auth, on = auth.onAuthStateChange, getUser = auth.getUser, from = supabase.from;
  const t = (window.__test = { calls: [], user: null, role: null, broken: "" });
  auth.onAuthStateChange = (fn) => {
    t.emit = (event, token, id = "mock-player") => fn(event, token ? { access_token: token, user: { id, email: "x@example.test" } } : null);
    return on(fn);
  };
  auth.getUser = async (token) => { t.calls.push(token); return t.user ? t.user() : getUser(token); };
  supabase.from = (table) => {
    const q = from(table);
    if (table === t.broken) q.then = (ok) => Promise.resolve({ data: null, error: { message: "Registros fora do ar." } }).then(ok);
    if (table === "profiles" && t.role) {
      const then = q.then;
      q.then = (ok) => then((r) => ok({ ...r, data: { ...r.data, role: t.role } }));
    }
    return q;
  };
}`;
let browser;
try {
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(base)).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  browser = await chromium.launch({ args: ["--no-sandbox"] });
  const errors = [];
  async function open(url, { rewrite = [], init, viewport } = {}) {
    const page = await browser.newPage({
      viewport: viewport ?? { width: 1440, height: 900 },
      reducedMotion: "reduce",
    });
    page.on("pageerror", (e) => errors.push(e.message));
    if (init) await page.addInitScript(init);
    for (const [file, edit] of [
      ["src/lib/supabase.ts", (code) => code + authHook],
      ...rewrite,
    ])
      await page.route(
        (u) => u.pathname === "/" + file,
        async (route) => {
          const response = await route.fetch();
          const before = await response.text(),
            body = edit(before);
          if (body === before) errors.push("reescrita sem efeito: " + file);
          // Sem etag: "Recarregar" precisa buscar o módulo original.
          await route.fulfill({
            status: 200,
            contentType: "text/javascript",
            headers: { "cache-control": "no-store" },
            body,
          });
        },
      );
    await page.goto(base + url);
    return page;
  }
  const emit = (page, ...args) =>
    page.evaluate((a) => window.__test.emit(...a), args);
  const toast = (page) => page.locator(".ln-toast-region");

  // 1. Sessão
  const editor = async () => {
    const page = await open("/personagens/mock-char-1/editar?mock=player");
    const name = page.getByLabel("Nome", { exact: true });
    await name.fill("Rascunho Vivo");
    await page.locator(".ln-shell").evaluate((e) => (e.dataset.same = "1"));
    return { page, name };
  };
  {
    const { page, name } = await editor();
    const kept = async (token) => {
      await expect
        .poll(() => page.evaluate(() => window.__test.calls.at(-1)))
        .toBe(token);
      await page.waitForTimeout(200);
      await expect(name).toHaveValue("Rascunho Vivo");
      await expect(page.locator('.ln-shell[data-same="1"]')).toBeVisible();
    };
    await emit(page, "TOKEN_REFRESHED", "t2");
    await kept("t2");
    console.log("1. rascunho sobrevive à renovação do token: OK");
    await page.evaluate(() => {
      window.__test.user = async () => ({
        data: { user: null },
        error: { name: "AuthRetryableFetchError", status: 0 },
      });
    });
    await emit(page, "TOKEN_REFRESHED", "t3");
    await kept("t3");
    console.log("1. falha de rede mantém a tela: OK");
    await page.evaluate(() => {
      window.__test.user = async () => ({
        data: { user: null },
        error: { name: "AuthApiError", status: 403 },
      });
    });
    await emit(page, "TOKEN_REFRESHED", "t4");
    await expect(page.getByText("Acesso não validado")).toBeVisible();
    await expect(page.locator(".ln-shell")).toHaveCount(0);
    console.log("1. recusa definitiva fecha a tela: OK");
    await page.close();
  }
  {
    const { page } = await editor();
    await page.evaluate(() => {
      window.__test.user = () => new Promise(() => {});
    });
    await emit(page, "SIGNED_IN", "o1", "outro-uid");
    await expect(page.locator(".ln-shell")).toHaveCount(0);
    await expect(page.getByText("Validando seu acesso")).toBeVisible();
    await emit(page, "SIGNED_OUT", null);
    await expect(page.locator("#guild-email")).toBeVisible();
    await page.close();
  }
  {
    const { page } = await editor();
    await emit(page, "SIGNED_OUT", null);
    await expect(page.locator(".ln-shell")).toHaveCount(0);
    await expect(page.locator("#guild-email")).toBeVisible();
    console.log("1. outro usuário e saída derrubam na hora: OK");
    await page.close();
  }
  {
    const page = await open("/?mock=player");
    await expect(page.locator(".ln-hall")).toBeVisible();
    await expect(page.locator(".ln-mode-switch")).toHaveCount(0);
    await page.evaluate(() => (window.__test.role = "gm"));
    await emit(page, "TOKEN_REFRESHED", "g2");
    await expect(page.locator(".ln-mode-switch").first()).toBeAttached();
    console.log("1. cargo novo refletido: OK");
    await page.evaluate(() => {
      window.__test.user = async () => ({
        data: {
          user: {
            id: "mock-player",
            email_confirmed_at: "2026-01-01",
            factors: [{ status: "verified" }],
          },
        },
        error: null,
      });
    });
    await emit(page, "TOKEN_REFRESHED", "g3");
    await expect(page.locator(".ln-shell")).toHaveCount(0);
    await expect(page.getByText("Acesso não validado")).toBeVisible();
    console.log("1. segundo fator exigido bloqueia: OK");
    await page.close();
  }

  // 3. Fila com vaga
  const vacancy = [
    [
      "src/dev/mockSupabase.ts",
      (code) =>
        code.replace(/("Guardas do Portão",\s*2,\s*5,\s*)4/, (_, a) => a + "3"),
    ],
  ];
  for (const scenario of ["r2", "r2_no_credits"]) {
    const page = await open("/contratos/mock-mission-7?mock=" + scenario, {
      rewrite: vacancy,
      viewport: { width: 390, height: 844 },
    });
    const bar = page.locator(".ln-contract-action");
    const leave = bar.getByRole("button", { name: "Sair da lista de espera" });
    await expect(leave).toBeEnabled();
    const reserve = bar.getByRole("button", { name: /^Reservar com/ });
    for (const width of [360, 390]) {
      await page.setViewportSize({ width, height: 844 });
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      ).toBe(true);
    }
    if (scenario === "r2") {
      await reserve.click();
      await page.getByRole("button", { name: "Confirmar" }).click();
      await expect(
        page.getByText("Seu nome foi inscrito no contrato."),
      ).toBeVisible();
      await expect(
        bar.getByRole("button", { name: "Cancelar reserva" }),
      ).toBeVisible();
    } else {
      await expect(reserve).toHaveCount(0);
      // Conta sem plano: o saldo não se renova sozinho, e a tela não promete isso.
      await expect(bar).toContainText("Sem plano ativo");
      await leave.click();
      await expect(
        page.getByText("Seu nome foi retirado da lista de espera."),
      ).toBeVisible();
    }
    await page.close();
  }
  console.log("3. fila com vaga reserva; bloqueada, permite sair: OK");

  // 6. Erro de consulta e contrato inexistente
  for (const [url, broken, absent] of [
    ["/contratos?mock=player", "guild_missions", /Nenhum contrato/],
    [
      "/contratos/mock-mission-2?mock=player",
      "guild_missions",
      /não encontrado/,
    ],
    ["/personagens?mock=player", "guild_characters", /Crie seu primeiro/],
  ]) {
    const page = await open(url, {
      rewrite: [
        [
          "src/dev/mockSupabase.ts",
          (code) =>
            code +
            `\n;queueMicrotask(() => { window.__test.broken = "${broken}"; });`,
        ],
      ],
    });
    await expect(page.getByText("Registros fora do ar.")).toBeVisible();
    await expect(page.locator(".portal-loading")).toHaveCount(0);
    await expect(page.locator(".dash-content").getByText(absent)).toHaveCount(
      0,
    );
    await page.evaluate(() => (window.__test.broken = ""));
    await page.getByRole("button", { name: "Tentar novamente" }).click();
    await expect(page.getByText("Registros fora do ar.")).toHaveCount(0);
    await page.close();
  }
  {
    const page = await open("/contratos/nao-existe?mock=player");
    await expect(page.getByText("Contrato não encontrado")).toBeVisible();
    await page.getByRole("link", { name: "Voltar ao mural" }).click();
    await expect(page).toHaveURL(base + "/contratos");
    await page.close();
  }
  console.log("6. erros de consulta e contrato inexistente: OK");

  // 7. Tela de erro do roteador
  {
    const page = await open("/?mock=player", {
      rewrite: [
        [
          "src/features/home/HomeScreen.tsx",
          () =>
            'export function HomeScreen() { throw new Error("falha-simulada"); }',
        ],
      ],
    });
    await expect(page.getByText("A lanterna se apagou.")).toBeVisible();
    await page.unrouteAll();
    await page.getByRole("button", { name: "Recarregar" }).click();
    await expect(page.locator(".ln-hall")).toBeVisible();
    await page.close();
    console.log("7. erro do roteador e Recarregar: OK");
  }

  // 8. Próxima mesa e personagem ativo
  {
    const page = await open("/?mock=r2_ongoing", {
      init: () =>
        localStorage.setItem(
          "thalmaren-active-character:mock-player",
          "mock-char-2",
        ),
    });
    const panel = page.locator(".ln-next-table");
    await expect(panel).toContainText("A Ponte das Sombras");
    await expect(panel).toContainText("em andamento");
    await expect(panel.getByRole("link")).toHaveAttribute(
      "href",
      "/mesa/mock-mission-1",
    );
    await expect(page.locator(".ln-character-pill")).toContainText(
      "Lyra Brumavento",
    );
    await page.close();
    console.log("8. mesa em andamento e personagem ativo: OK");
  }

  // 9. Título e avisos de rota
  {
    const page = await open("/?mock=player");
    await expect(page.locator(".ln-hall")).toBeVisible();
    await expect(page).toHaveTitle("Salão · Thal’Maren");
    await page.waitForTimeout(300);
    await expect(toast(page)).toHaveText("");
    for (const [url, title] of [
      ["/contratos", "Contratos · Thal’Maren"],
      ["/cronicas", "Crônicas · Thal’Maren"],
      ["/mesa/mock-mission-1", "Thal’Maren — Portal da Guilda"],
    ]) {
      await page.goto(base + url);
      await expect(page.locator(".ln-header,.vtt-grid").first()).toBeVisible();
      await expect(page).toHaveTitle(title);
    }
    for (const [url, text] of [
      ["/nao-existe", "Esta página não existe no portal."],
      ["/admin", "Seu cargo não dá acesso a essa página."],
    ]) {
      await page.goto(base + url);
      await expect(page).toHaveURL(base + "/");
      await expect(page.locator(".ln-hall")).toBeVisible();
      await expect(toast(page)).toContainText(text);
      await expect(page.locator(".ln-finish-toast")).toHaveCount(1);
      await page.reload();
      await expect(page.locator(".ln-hall")).toBeVisible();
      await page.waitForTimeout(300);
      await expect(toast(page)).toHaveText("");
    }
    await page.close();
    console.log("9. títulos e avisos de rota: OK");
  }
  const unexpected = errors.filter((e) => !e.includes("falha-simulada"));
  if (unexpected.length) throw Error(unexpected.join("\n"));
  console.log("Ciclo 1: verificações concluídas.");
} finally {
  await browser?.close();
  server.kill();
}
