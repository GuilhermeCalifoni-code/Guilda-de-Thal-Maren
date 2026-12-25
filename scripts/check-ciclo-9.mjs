// Ciclo 9: conversa do contrato e suporte, cada um com o seu interruptor. Prova também que,
// com tudo desligado, a tela é a mesma de um banco sem a migração.
import { chromium, expect as baseExpect } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { assertViewport } from "./check-round-2-widths.mjs";
const expect = baseExpect.configure({ timeout: 8000 });
const port = "4239",
  base = "http://127.0.0.1:" + port,
  dir = process.env.SHOTS_DIR || "shots/ciclo-9";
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
    await run();
    console.log("OK    " + name);
  } catch (e) {
    failures.push(name);
    console.log("FALHA " + name + "\n" + e.message);
  }
};
// Roda no navegador: anota as chamadas, derruba respostas e põe mensagens de outra pessoa.
const patch = () => {
  window.__calls = [];
  window.__arrived = [];
  window.__patchServer = (db) => {
    const rpc = db.rpc.bind(db);
    db.rpc = async (name, args) => {
      window.__calls.push({ name, ...args });
      const lost = { data: null, error: { code: "", message: "fetch failed" } };
      const fail = window.__fail?.[args?.a ?? name];
      if (fail === "antes") return lost;
      const result = await rpc(name, args);
      if (fail === "depois") return lost;
      if (name === "guild_chat" && result.data && args.before == null)
        result.data.messages = [
          ...window.__arrived,
          ...result.data.messages,
        ].sort((a, b) => b.id - a.id);
      return result;
    };
    return db;
  };
};
let browser;
async function open(width, path, scenario, clock = false) {
  const context = await browser.newContext({
      viewport: { width, height: 900 },
      reducedMotion: "reduce",
    }),
    page = await context.newPage();
  page.on("pageerror", (e) => failures.push(scenario + ": " + e.message));
  if (clock) await page.clock.install();
  await page.addInitScript(patch);
  await page.route(
    (u) => u.pathname === "/src/lib/supabase.ts",
    async (route) => {
      const response = await route.fetch(),
        body = await response.text();
      if (!body.includes("createMockSupabase()")) throw Error("Mock ausente");
      await route.fulfill({
        contentType: "text/javascript",
        body: body.replace(
          "createMockSupabase()",
          "window.__patchServer(createMockSupabase())",
        ),
      });
    },
  );
  await page.goto(base + path + "?mock=" + scenario);
  await expect(page.locator(".ln-header")).toBeVisible();
  await settled(page);
  return page;
}
const settled = async (page) => {
  await expect(page.locator(".portal-loading, .ln-loading-area")).toHaveCount(
    0,
  );
  await page.evaluate(() => document.fonts.ready);
};
const button = (page, name) =>
  page.getByRole("button", { name, exact: true }).filter({ visible: true });
const dialog = (page) => page.locator("dialog[open]");
const log = (page) => page.locator(".ln-thread-log");
const calls = (page, name) =>
  page.evaluate(
    (n) => window.__calls.filter((c) => c.name === n || c.a === n),
    name,
  );
/** O que o leitor de tela ouviu por último. */
const spoken = (page) => page.locator(".ln-thread > [role=status]");
const focused = (page) =>
  page.evaluate(() => document.activeElement?.className ?? "");
const arrive = (page, ...list) =>
  page.evaluate(
    (l) =>
      l.forEach(([id, body]) =>
        window.__arrived.push({
          id,
          author: "Ayla",
          from_gm: false,
          mine: false,
          body,
          created_at: new Date().toISOString(),
          deleted_at: null,
        }),
      ),
    list,
  );
const top = (page) => log(page).evaluate((el) => el.scrollTop);
const shot = (page, name, width, fullPage = true) =>
  page.screenshot({
    path: `${dir}/${name}-${width}.png`,
    animations: "disabled",
    fullPage,
  });
/** Contraste 4,5:1 e alvos de 44 px dentro do seletor. */
const accessible = (page, selector) =>
  page.locator(selector).evaluateAll((roots) => {
    const canvas = document.createElement("canvas").getContext("2d", {
      willReadFrequently: true,
    });
    const rgba = (color) => {
      canvas.clearRect(0, 0, 1, 1);
      canvas.fillStyle = color;
      canvas.fillRect(0, 0, 1, 1);
      return [...canvas.getImageData(0, 0, 1, 1).data];
    };
    const light = (c) =>
      c
        .slice(0, 3)
        .map((v) => v / 255)
        .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
        .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
    if (!roots.length) throw Error("Nada para medir");
    for (const root of roots)
      for (const el of [root, ...root.querySelectorAll("*")]) {
        if (!el.getClientRects().length) continue;
        const target = el.matches("input[type=checkbox]")
          ? el.closest("label")
          : el;
        if (
          el.matches("a,button,input,select,textarea") &&
          target.getBoundingClientRect().height < 43.9
        )
          throw Error("Alvo de toque: " + (el.textContent || el.outerHTML));
        if (![...el.childNodes].some((n) => n.nodeType === 3 && n.data.trim()))
          continue;
        let back = el;
        while (back && rgba(getComputedStyle(back).backgroundColor)[3] < 255)
          back = back.parentElement;
        const a = light(rgba(getComputedStyle(el).color)),
          b = light(
            back ? rgba(getComputedStyle(back).backgroundColor) : [20, 15, 11],
          ),
          ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        if (ratio < 4.5)
          throw Error("Contraste " + ratio.toFixed(2) + ": " + el.textContent);
      }
  });
const close = (page) => page.context().close();
const newReads = [
  "guild_chat",
  "guild_support_tickets",
  "guild_support_ticket",
  "guild_message",
];
const contract = "/contratos/mock-mission-1",
  over = "/contratos/mock-mission-5";
try {
  await mkdir(dir, { recursive: true });
  for (let i = 0; i < 100; i++) {
    if (
      await fetch(base).then(
        (r) => r.ok,
        () => false,
      )
    )
      break;
    await new Promise((r) => setTimeout(r, 100));
  }
  browser = await chromium.launch({
    args: ["--no-sandbox"],
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined,
  });
  // Aquece o servidor: o primeiro acesso compila os módulos.
  await close(await open(1440, "/suporte", "c9_all"));
  const html = (page) =>
    page
      .locator(".ln-shell")
      .evaluate((el) =>
        el.outerHTML.replace(/«?_?r_?[a-z0-9]+_?»?(?=["\s])/g, ""),
      );
  const same = [
    ["/", "c9_off"],
    [contract, "c9_off"],
    [over, "c9_off"],
    ["/mensagens", "c9_off"],
    ["/perfil", "c9_off"],
    ["/suporte", "c9_off"],
    ["/admin/suporte", "c9_off"],
  ].map(
    ([path, off]) =>
      () =>
        section("desligado é igual ao banco de hoje: " + path, async () => {
          const [a, b] = await Promise.all(
            [off, "c9_no_migration"].map((s) => open(1440, path, s)),
          );
          await expect(async () =>
            expect(await html(a)).toBe(await html(b)),
          ).toPass({ timeout: 8000 });
          for (const page of [a, b]) {
            await expect(page.locator(".ln-chat, .ln-support")).toHaveCount(0);
            const names = await page.evaluate(() =>
              window.__calls.map((c) => c.name),
            );
            expect(names.filter((n) => newReads.includes(n))).toEqual([]);
            if (path === "/mensagens")
              expect(names).not.toContain("guild_features");
            if (path.endsWith("suporte"))
              await expect(page.locator(".ln-hall")).toBeVisible();
            await close(page);
          }
        }),
  );
  const chatFlow = () =>
    section(
      "conversa: enviar, clique duplo, erro e resposta perdida",
      async () => {
        const page = await open(1440, contract, "c9_chat");
        const field = page.getByLabel("Escreva na conversa");
        await expect(log(page).locator("li")).toHaveCount(30);
        // Abrir não lê o histórico em voz alta.
        await expect(spoken(page)).toHaveText("");
        await expect(button(page, "Enviar")).toBeDisabled();
        await field.fill("Levo a <b>corda</b>\nhttps://" + "a".repeat(300));
        await button(page, "Enviar").dblclick();
        await expect(log(page).locator("li")).toHaveCount(31);
        await expect(field).toHaveValue("");
        await expect(spoken(page)).toHaveText("Mensagem enviada.");
        await expect(log(page).locator("li").last()).toContainText(
          "<b>corda</b>",
        );
        expect(await calls(page, "chat_send")).toHaveLength(1);
        await assertViewport(page, "conversa 1440");
        await accessible(page, ".ln-chat");
        // Não chegou ao servidor: o texto fica, e volta depois de atualizar a página.
        await page.evaluate(() => (window.__fail = { chat_send: "antes" }));
        await field.fill("Chego às 18h");
        await button(page, "Enviar").click();
        await expect(page.locator(".ln-composer [role=alert]")).toBeVisible();
        await expect(field).toHaveValue("Chego às 18h");
        // Chegou, mas a resposta se perdeu: repetir usa a mesma chave e não duplica.
        await page.evaluate(() => (window.__fail = { chat_send: "depois" }));
        await button(page, "Enviar").click();
        await expect(page.locator(".ln-composer [role=alert]")).toBeVisible();
        await page.evaluate(() => (window.__fail = {}));
        await button(page, "Enviar").click();
        await expect(field).toHaveValue("");
        await expect(field).toBeFocused();
        const sent = await calls(page, "chat_send");
        expect(new Set(sent.slice(1).map((c) => c.b.key)).size).toBe(1);
        expect(sent[0].b.key).not.toBe(sent[1].b.key);
        await expect(
          log(page).locator("li", { hasText: "Chego às 18h" }),
        ).toHaveCount(1);
        await field.fill("Rascunho guardado");
        await page.reload();
        await expect(field).toHaveValue("Rascunho guardado");
        await field.fill("a".repeat(1001));
        await expect(
          page.getByText("Passou 1 caractere do limite"),
        ).toBeVisible();
        await expect(button(page, "Enviar")).toBeDisabled();
        await close(page);
      },
    );
  const historyFlow = () =>
    section("conversa: histórico, novidades e rolagem", async () => {
      const page = await open(390, contract, "c9_chat", true);
      await expect(log(page).locator("li")).toHaveCount(30);
      const before = (await calls(page, "guild_chat")).length;
      await arrive(page, [9001, "Cheguei no fim"]);
      await page.clock.fastForward(16000);
      await expect(spoken(page)).toHaveText("Ayla: Cheguei no fim");
      expect((await calls(page, "guild_chat")).length).toBe(before + 1);
      const end = () =>
        log(page).evaluate(
          (el) => el.scrollHeight - el.scrollTop - el.clientHeight,
        );
      expect(await end()).toBeLessThan(2);
      // Lendo o passado: a vista não se mexe e um botão avisa.
      await log(page).evaluate((el) => (el.scrollTop = 200));
      const at = await top(page);
      await arrive(page, [9002, "Uma"], [9003, "Outra"]);
      await page.clock.fastForward(16000);
      await expect(button(page, "2 mensagens novas ↓")).toBeVisible();
      await expect(spoken(page)).toHaveText("2 mensagens novas");
      expect(Math.abs((await top(page)) - at)).toBeLessThan(2);
      await accessible(page, ".ln-chat");
      await page.locator(".ln-chat").evaluate((el) => el.scrollIntoView());
      await shot(page, "conversa-novas", 390, false);
      await button(page, "2 mensagens novas ↓").click();
      expect(await end()).toBeLessThan(2);
      expect(await focused(page)).toContain("ln-thread-log");
      // Aba escondida: nenhuma leitura.
      await page.evaluate(() => {
        Object.defineProperty(document, "visibilityState", {
          value: "hidden",
          configurable: true,
        });
        window.dispatchEvent(new Event("visibilitychange"));
      });
      const hidden = (await calls(page, "guild_chat")).length;
      await page.clock.fastForward(60000);
      expect((await calls(page, "guild_chat")).length).toBe(hidden);
      await page.evaluate(() => {
        delete document.visibilityState;
        window.dispatchEvent(new Event("visibilitychange"));
      });
      // Anteriores: por botão, sem perder o lugar nem o foco.
      const count = await log(page).locator("li").count(),
        firstItem = await log(page)
          .locator("li")
          .first()
          .getAttribute("data-message");
      await log(page).evaluate((el) => (el.scrollTop = 0));
      const place = () =>
        log(page)
          .locator(`[data-message="${firstItem}"]`)
          .evaluate(
            (el) => el.offsetTop - el.closest(".ln-thread-log").scrollTop,
          );
      const was = await place();
      await button(page, "Ver mensagens anteriores").focus();
      await page.keyboard.press("Enter");
      await expect(spoken(page)).toHaveText(/anteriores abertas$/);
      expect(await log(page).locator("li").count()).toBeGreaterThan(count);
      expect(Math.abs((await place()) - was)).toBeLessThan(2);
      await expect(button(page, "Ver mensagens anteriores")).toHaveCount(0);
      expect(await focused(page)).toContain("ln-thread-log");
      await close(page);
    });
  const deleteFlow = () =>
    section("conversa: apagar pede confirmação", async () => {
      const page = await open(1440, contract, "c9_chat");
      const field = page.getByLabel("Escreva na conversa");
      await field.fill("Texto errado");
      await button(page, "Enviar").click();
      const mine = log(page).locator(".ln-thread-mine");
      await expect(mine).toHaveCount(1);
      const remove = mine.getByRole("button", { name: /^Apagar/ });
      await remove.click();
      await expect(dialog(page)).toBeVisible();
      await shot(page, "conversa-apagar", 1440, false);
      await button(page, "Voltar").click();
      await expect(remove).toBeFocused();
      expect(await calls(page, "chat_delete")).toHaveLength(0);
      await remove.click();
      await dialog(page).getByRole("button", { name: "Apagar" }).click();
      await expect(mine).toContainText("Mensagem apagada");
      await expect(page.getByText("Texto errado")).toHaveCount(0);
      expect(await focused(page)).toContain("ln-thread-log");
      await close(page);
    });
  const accessFlow = () =>
    section(
      "conversa: encerrado só leitura, sem reserva nada, mestre escreve",
      async () => {
        let page = await open(1440, over, "c9_chat");
        await expect(page.getByText("fica só para leitura")).toBeVisible();
        await expect(page.locator(".ln-composer")).toHaveCount(0);
        await shot(page, "conversa-encerrada", 1440);
        await page.goto(base + "/contratos/mock-mission-2?mock=c9_chat");
        await settled(page);
        await expect(page.locator(".ln-contract-detail")).toBeVisible();
        await expect(page.locator(".ln-chat")).toHaveCount(0);
        await close(page);
        page = await open(390, "/mestres", "c9_gm");
        const link = page.getByRole("link", {
          name: /^Abrir a conversa de .*[Pp]onte/,
        });
        await link.first().scrollIntoViewIfNeeded();
        await button(page, "Dispensar aviso").click();
        await shot(page, "mestre-cartao", 390, false);
        expect((await link.first().boundingBox()).height).toBeGreaterThan(43.9);
        await link.first().click();
        await expect(page.locator("#conversa")).toBeFocused();
        await expect(page.locator("#conversa")).toBeInViewport();
        await expect(page.getByLabel("Escreva na conversa")).toBeVisible();
        await button(page, "Dispensar aviso").click();
        // Nenhuma barra fixa por cima do campo de escrever.
        const field = page.getByLabel("Escreva na conversa");
        await field.click();
        await expect(field).toBeFocused();
        await shot(page, "conversa-mestre", 390, false);
        await close(page);
        // A administração não lê a conversa dos outros, nem pergunta por ela.
        page = await open(1440, contract, "c9_admin");
        await expect(page.locator(".ln-contract-detail")).toBeVisible();
        await expect(page.locator(".ln-chat")).toHaveCount(0);
        expect(await calls(page, "guild_chat")).toHaveLength(0);
        await close(page);
      },
    );
  const playerSupport = () =>
    section(
      "suporte: do Perfil ao chamado aberto, respondido e encerrado",
      async () => {
        const page = await open(390, "/perfil", "c9_support");
        await page.locator("#suporte").scrollIntoViewIfNeeded();
        await shot(page, "perfil-suporte", 390, false);
        await page.getByRole("link", { name: "Abrir o suporte →" }).click();
        await expect(page.locator(".ln-ticket-list li")).toHaveCount(2);
        await shot(page, "suporte-lista", 390);
        await button(page, "Encerrados").click();
        await expect(page.locator(".ln-ticket-list li")).toHaveCount(1);
        await button(page, "Abrir chamado").click();
        await expect(page.getByLabel("Assunto")).toBeFocused();
        await page.getByLabel("Assunto").fill("Dúvida sobre " + "x".repeat(60));
        await page.getByLabel("O que aconteceu?").fill("Não achei meu plano.");
        await accessible(page, ".ln-support");
        await assertViewport(page, "novo chamado 390");
        await shot(page, "suporte-novo", 390);
        await page.reload();
        await expect(page.getByLabel("O que aconteceu?")).toHaveValue(
          "Não achei meu plano.",
        );
        await page.evaluate(() => (window.__fail = { support_open: "depois" }));
        await button(page, "Enviar chamado").click();
        await expect(page.locator(".ln-ticket-new [role=alert]")).toBeVisible();
        await page.evaluate(() => (window.__fail = {}));
        await button(page, "Enviar chamado").dblclick();
        await expect(page.locator(".ln-ticket-heading h1")).toBeFocused();
        const opened = await calls(page, "support_open");
        expect(opened).toHaveLength(2);
        expect(opened[0].b.key).toBe(opened[1].b.key);
        await page.getByLabel("Sua resposta").fill("Achei!");
        await button(page, "Enviar").click();
        await expect(log(page).locator("li")).toHaveCount(2);
        await button(page, "Encerrar chamado").click();
        await dialog(page)
          .getByRole("button", { name: "Encerrar chamado" })
          .click();
        await expect(button(page, "Reabrir e enviar")).toBeVisible();
        await expect(page.locator(".ln-ticket-heading h1")).toBeFocused();
        await accessible(page, ".ln-support");
        await assertViewport(page, "chamado 390");
        await page.evaluate(() => window.scrollTo(0, 0));
        await shot(page, "suporte-encerrado", 390);
        await page.getByRole("link", { name: "← Suporte" }).click();
        // Um chamado só, apesar da resposta perdida e do clique duplo.
        await expect(page.locator(".ln-ticket-list li")).toHaveCount(3);
        await expect(page.locator(".ln-ticket-list a").first()).toBeFocused();
        await close(page);
      },
    );
  const staffSupport = () =>
    section(
      "suporte: administração atende; mestre comum não vê os alheios",
      async () => {
        let page = await open(1440, "/admin", "c9_admin");
        const link = page.getByRole("link", { name: "Abrir os chamados" });
        await link.scrollIntoViewIfNeeded();
        await shot(page, "admin-entrada", 1440, false);
        await link.click();
        await expect(page.locator(".ln-ticket-list li")).toHaveCount(2);
        await shot(page, "admin-lista", 1440);
        await page.getByRole("link", { name: /Nome da conta/ }).click();
        await expect(page.getByText("De Conta de Ayla")).toBeVisible();
        await page.getByLabel("Resposta da administração").fill("Corrigido.");
        await button(page, "Enviar").click();
        await expect(log(page).locator("li")).toHaveCount(2);
        await expect(page.locator(".ln-ticket-heading")).toContainText(
          "Respondido",
        );
        await accessible(page, ".ln-support");
        await shot(page, "admin-chamado", 1440);
        await button(page, "Encerrar chamado").click();
        await dialog(page)
          .getByRole("button", { name: "Encerrar chamado" })
          .click();
        await expect(
          page.getByText("Só quem abriu pode reabrir"),
        ).toBeVisible();
        await expect(page.locator(".ln-composer")).toHaveCount(0);
        await page.goto(base + "/suporte/mock-ticket-2?mock=c9_admin");
        await expect(page).toHaveURL(/\/admin\/suporte\/mock-ticket-2/);
        await close(page);
        page = await open(1440, "/suporte", "c9_gm");
        await expect(page.locator(".ln-ticket-list li")).toHaveCount(2);
        await expect(page.getByText("Nome da conta")).toHaveCount(0);
        await page.goto(base + "/suporte/mock-ticket-2?mock=c9_gm");
        await expect(page.getByText("Chamado não encontrado.")).toBeVisible();
        await page.goto(base + "/admin/suporte?mock=c9_gm");
        await expect(page.locator(".ln-hall")).toBeVisible();
        await close(page);
      },
    );
  const notices = () =>
    section("avisos em Mensagens levam ao suporte e à conversa", async () => {
      for (const [scenario, message, target, name, url] of [
        [
          "c9_support",
          "A administração respondeu ao seu chamado nº 3: Crédito do mês",
          null,
          "Abrir o suporte →",
          /\/suporte$/,
        ],
        [
          "c9_admin",
          "O chamado nº 2 espera resposta da administração.",
          null,
          "Abrir o suporte →",
          /\/admin\/suporte$/,
        ],
        [
          "c9_chat",
          "Há mensagens novas na conversa de A Ponte.",
          "mock-mission-1",
          "Abrir a conversa →",
          /\/contratos\/mock-mission-1#conversa$/,
        ],
        // Desligada depois do aviso: o de chamado fica sem link, como hoje.
        ["c9_off", "Seu chamado nº 1 foi encerrado.", null, null, null],
      ]) {
        const context = await browser.newContext({
            viewport: { width: 390, height: 900 },
            reducedMotion: "reduce",
          }),
          page = await context.newPage();
        page.on("pageerror", (e) => failures.push(scenario + ": " + e.message));
        await page.addInitScript(
          (row) => {
            window.__patchServer = (db) => {
              const from = db.from.bind(db);
              db.from = (table) => {
                const q = from(table);
                if (table === "guild_notifications") {
                  const then = q.then.bind(q);
                  q.then = (done, failed) =>
                    then((r) => done({ ...r, data: [row, ...r.data] }), failed);
                }
                return q;
              };
              return db;
            };
          },
          {
            id: "aviso",
            owner_id: "mock-player",
            kind: "notice",
            message,
            target_id: target,
            read_at: null,
            created_at: new Date().toISOString(),
          },
        );
        await page.route(
          (u) => u.pathname === "/src/lib/supabase.ts",
          async (route) =>
            route.fulfill({
              contentType: "text/javascript",
              body: (await (await route.fetch()).text()).replace(
                "createMockSupabase()",
                "window.__patchServer(createMockSupabase())",
              ),
            }),
        );
        await page.goto(base + "/mensagens?mock=" + scenario);
        const card = page.locator(".ln-r3-message", { hasText: message });
        await expect(card).toBeVisible();
        if (name) {
          await card.getByRole("link", { name }).click();
          await expect(page).toHaveURL(url);
        } else {
          await page.waitForTimeout(800);
          await expect(card.getByRole("link")).toHaveCount(0);
        }
        await context.close();
      }
    });
  const widths = () =>
    section("sem rolagem horizontal em 360, 390 e 1440", async () => {
      for (const width of [360, 390, 1440])
        await Promise.all(
          [
            [contract, "c9_all", ".ln-thread-log li", "conversa"],
            [
              "/suporte/mock-ticket-3",
              "c9_support",
              ".ln-thread-log li",
              "chamado",
            ],
            ["/perfil", "c9_all", "#suporte", "perfil"],
            ["/suporte", "c9_support", ".ln-ticket-list li", "lista"],
          ].map(async ([path, scenario, ready, name]) => {
            const page = await open(width, path, scenario);
            await expect(page.locator(ready).first()).toBeVisible();
            await assertViewport(page, name + " " + width);
            if (name !== "perfil")
              await accessible(
                page,
                name === "conversa" ? ".ln-chat" : ".ln-support",
              );
            if (width !== 360) await shot(page, name, width);
            await close(page);
          }),
        );
    });
  // Quatro de cada vez, num navegador só.
  const queue = [
    chatFlow,
    historyFlow,
    playerSupport,
    staffSupport,
    deleteFlow,
    accessFlow,
    notices,
    widths,
    ...same,
  ];
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (queue.length) await queue.shift()();
    }),
  );
  if (failures.length) throw Error("Falhas:\n" + failures.join("\n"));
  console.log("Ciclo 9: verificações concluídas.");
} finally {
  await browser?.close();
  server.kill();
}
