// Ciclo 11: denúncia da conversa, para quem denuncia e para a administração. Prova também
// que, desligada, a tela é a mesma de um banco sem a migração.
import { chromium, expect as baseExpect } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { assertViewport } from "./check-round-2-widths.mjs";
const expect = baseExpect.configure({ timeout: 8000 });
const port = process.env.CHECK_PORT || "4721",
  base = "http://127.0.0.1:" + port,
  dir = process.env.SHOTS_DIR || "shots/ciclo-11";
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
// Roda no navegador: anota as chamadas, derruba respostas e simula falta de quem atenda.
const patch = () => {
  window.__calls = [];
  window.__patchServer = (db) => {
    const rpc = db.rpc.bind(db);
    db.rpc = async (name, args) => {
      window.__calls.push({ name, ...args });
      const result = await rpc(name, args);
      if (window.__lost === (args?.a ?? name))
        return { data: null, error: { code: "", message: "fetch failed" } };
      if (window.__unstaffed && result.data) {
        if (args?.a === "chat_complaint") result.data.staffed = false;
        if (result.data.ticket?.complaint)
          result.data.ticket.complaint.staffed = false;
      }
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
const contract = "/contratos/mock-mission-1",
  left = "/contratos/mock-mission-4",
  complaintTicket = "/admin/suporte/mock-ticket-4";
const reason = (page) => dialog(page).getByLabel("O que aconteceu?");
const filed = (page) => page.locator(".ln-report-filed");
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
    page.locator(".ln-shell").evaluate((el) =>
      el.outerHTML
        .replace(/«r[a-z0-9]+»|_r_[a-z0-9]+_/g, "")
        // O mock põe as mensagens no instante em que a página abre.
        .replace(/<time.*?<\/time>/g, ""),
    );
  const same = [contract, "/suporte", "/suporte/mock-ticket-3"].map(
    (path) => () =>
      section(
        "desligada é igual ao banco sem a migração: " + path,
        async () => {
          const [a, b] = await Promise.all(
            ["c9_all", "c11_no_migration"].map((s) => open(1440, path, s)),
          );
          for (const page of [a, b])
            await expect(
              page.locator(".ln-thread-log li, .ln-ticket-list li").first(),
            ).toBeVisible();
          await expect(async () =>
            expect(await html(a)).toBe(await html(b)),
          ).toPass({ timeout: 8000 });
          for (const page of [a, b]) {
            await expect(page.getByText(/denunci/i)).toHaveCount(0);
            await close(page);
          }
        },
      ),
  );
  const fromMessage = () =>
    section(
      "denunciar mensagem: motivo, resposta perdida, chamado",
      async () => {
        const page = await open(1440, contract, "c11_player");
        await expect(
          page.getByText("A administração não lê esta"),
        ).toBeVisible();
        // Uma por mensagem alheia, inclusive a apagada, e nenhuma nas próprias.
        const each = log(page).getByRole("button", { name: /^Denunciar/ });
        await expect(log(page).locator("li")).toHaveCount(30);
        await expect(each).toHaveCount(30);
        await page.getByLabel("Escreva na conversa").fill("Minha mensagem");
        await button(page, "Enviar").click();
        await expect(log(page).locator("li")).toHaveCount(31);
        await expect(each).toHaveCount(30);
        await each.last().focus();
        await page.keyboard.press("Enter");
        await expect(reason(page)).toBeFocused();
        const send = dialog(page).getByRole("button", {
          name: "Enviar denúncia",
        });
        await expect(send).toBeDisabled();
        await page.keyboard.press("Escape");
        await expect(each.last()).toBeFocused();
        await each.last().click();
        await reason(page).fill("Ofendeu os colegas.");
        await accessible(page, ".ln-ui-dialog");
        await shot(page, "denunciar-mensagem", 1440, false);
        await page.evaluate(() => (window.__lost = "chat_complaint"));
        await send.click();
        await expect(dialog(page).locator("[role=alert]")).toBeVisible();
        await expect(reason(page)).toHaveValue("Ofendeu os colegas.");
        await page.evaluate(() => (window.__lost = ""));
        await send.click();
        await expect(filed(page)).toBeFocused();
        await expect(filed(page)).not.toContainText("Ninguém pode atender");
        const sent = await calls(page, "chat_complaint");
        expect(sent).toHaveLength(2);
        expect(sent[0].b.key).toBe(sent[1].b.key);
        expect(typeof sent[0].b.message_id).toBe("number");
        await accessible(page, ".ln-chat");
        await filed(page).getByRole("link").click();
        await expect(page.locator(".ln-ticket-heading")).toContainText(
          "Denúncia",
        );
        await expect(page.getByText("Ofendeu os colegas.")).toBeVisible();
        // Quem denuncia não tem o painel da administração.
        await expect(page.locator(".ln-complaint")).toHaveCount(0);
        await close(page);
      },
    );
  const formerPlayer = () =>
    section(
      "quem saiu da mesa denuncia pelo contrato e pelo suporte",
      async () => {
        const page = await open(390, left, "c11_player");
        await expect(page.locator(".ln-thread")).toHaveCount(0);
        const start = button(page, "Denunciar a conversa");
        await start.scrollIntoViewIfNeeded();
        await shot(page, "contrato-saiu", 390, false);
        await page.evaluate(() => (window.__unstaffed = true));
        await start.click();
        await reason(page).fill("Saí por causa disso.");
        await assertViewport(page, "denunciar 390");
        await shot(page, "denunciar-conversa", 390, false);
        await dialog(page)
          .getByRole("button", { name: "Enviar denúncia" })
          .click();
        await expect(filed(page)).toBeFocused();
        await expect(filed(page)).toContainText("Ninguém pode atender");
        await accessible(page, ".ln-report-filed");
        await shot(page, "sem-quem-atenda", 390, false);
        await filed(page).getByRole("link").click();
        await expect(page.locator(".ln-ticket-heading")).toContainText(
          "Ninguém pode atender",
        );
        await page.goto(base + "/suporte?mock=c11_player");
        await settled(page);
        await button(page, "Denunciar a conversa de um contrato").click();
        const pick = page.getByLabel(/^Contrato, mesmo/);
        await expect(pick.locator("option")).toHaveCount(4);
        await pick.selectOption("mock-mission-4");
        await button(page, "Continuar").click();
        await reason(page).fill("Pelo suporte.");
        await dialog(page)
          .getByRole("button", { name: "Enviar denúncia" })
          .click();
        await expect(filed(page)).toBeFocused();
        await accessible(page, ".ln-support");
        await assertViewport(page, "suporte 390");
        await shot(page, "suporte-denunciar", 390);
        await close(page);
      },
    );
  const staff = () =>
    section("administração: lê só quando pede, com registro", async () => {
      const page = await open(1440, "/admin/suporte", "c11_admin");
      await expect(page.locator(".ln-ticket-complaint")).toHaveCount(1);
      await shot(page, "admin-lista", 1440);
      await page.locator("#chamado-mock-ticket-4").click();
      await expect(page.locator(".ln-ticket-heading")).toContainText(
        "@example.test",
      );
      const reads = page.locator(".ln-complaint-reads li");
      await expect(reads).toHaveCount(1);
      expect(await calls(page, "guild_complaint_chat")).toHaveLength(0);
      await button(page, "Ler a conversa denunciada").click();
      const chat = page.getByRole("region", {
        name: "Mensagens da conversa denunciada",
      });
      await expect(chat.locator("li")).toHaveCount(30);
      const reported = page.locator(".ln-complaint-message");
      await expect(reported).toContainText("Mensagem apagada");
      await expect(reported).toContainText("Texto apagado que ninguém");
      await expect(chat.locator(".ln-thread-reported")).toContainText(
        "Texto apagado que ninguém",
      );
      await expect(
        chat.getByRole("button", { name: /^Apagar|^Denun/ }),
      ).toHaveCount(0);
      expect(
        (await page.evaluate(() => window.__calls))
          .map((c) => c.a ?? c.name)
          .filter((n) => /^complaint_read$|complaint_chat/.test(n)),
      ).toEqual(["complaint_read", "guild_complaint_chat"]);
      await expect(reads).toHaveCount(2);
      await expect(reads.first()).toContainText("(você)");
      await accessible(page, ".ln-support");
      await assertViewport(page, "admin 1440");
      await shot(page, "admin-denuncia", 1440);
      await chat
        .getByRole("button", { name: "Ver mensagens anteriores" })
        .click();
      await expect(chat.locator("li")).toHaveCount(37);
      expect(await calls(page, "guild_complaint_chat")).toHaveLength(2);
      await button(page, "Encerrar chamado").click();
      await dialog(page)
        .getByRole("button", { name: "Encerrar chamado" })
        .click();
      await expect(page.getByText("acabou o acesso")).toBeVisible();
      await expect(chat).toHaveCount(0);
      await expect(button(page, "Ler a conversa denunciada")).toHaveCount(0);
      await expect(reads).toHaveCount(2);
      await shot(page, "admin-encerrada", 1440);
      await close(page);
    });
  const expiry = () =>
    section("leitura vencida fecha e só volta com novo clique", async () => {
      const page = await open(390, complaintTicket, "c11_admin", true);
      await button(page, "Ler a conversa denunciada").click();
      const chat = page.locator(".ln-complaint-chat");
      await expect(chat.locator("li").first()).toBeVisible();
      await chat.locator(".ln-thread-log").focus();
      await page.clock.fastForward(15 * 60000 + 1000);
      await expect(chat).toHaveCount(0);
      await expect(
        page.getByText("O tempo desta leitura acabou"),
      ).toBeVisible();
      await expect(button(page, "Ler a conversa denunciada")).toBeFocused();
      await page.clock.fastForward(60000);
      expect(await calls(page, "complaint_read")).toHaveLength(1);
      expect(await calls(page, "guild_complaint_chat")).toHaveLength(1);
      await accessible(page, ".ln-support");
      await shot(page, "admin-vencida", 390);
      await button(page, "Ler a conversa denunciada").click();
      await expect(chat.locator("li").first()).toBeVisible();
      expect(await calls(page, "complaint_read")).toHaveLength(2);
      await close(page);
    });
  const party = () =>
    section("ADM que participa do contrato não vê a denúncia", async () => {
      const page = await open(1440, complaintTicket, "c11_admin_party");
      await expect(page.getByText("Chamado não encontrado.")).toBeVisible();
      await expect(page.locator(".ln-complaint")).toHaveCount(0);
      await close(page);
    });
  const widths = () =>
    section("sem rolagem horizontal em 360, 390 e 1440", async () => {
      for (const width of [360, 390, 1440])
        await Promise.all(
          [
            [contract, "c11_player", ".ln-chat", "conversa"],
            [complaintTicket, "c11_admin", ".ln-support", "admin-chamado"],
            ["/admin/suporte", "c11_admin", ".ln-support", "admin-chamados"],
          ].map(async ([path, scenario, area, name]) => {
            const page = await open(width, path, scenario);
            await expect(
              page.locator(".ln-thread-log li, .ln-ticket-list li").first(),
            ).toBeVisible();
            if (name === "admin-chamado") {
              await button(page, "Ler a conversa denunciada").click();
              await expect(page.locator(".ln-complaint-message")).toBeVisible();
            }
            await assertViewport(page, name + " " + width);
            await accessible(page, area);
            if (name === "conversa")
              await page.locator(area).evaluate((el) => el.scrollIntoView());
            if (width !== 360)
              await shot(page, name, width, name !== "conversa");
            await close(page);
          }),
        );
    });
  // Quatro de cada vez, num navegador só.
  const queue = [
    fromMessage,
    formerPlayer,
    staff,
    widths,
    expiry,
    party,
    ...same,
  ];
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (queue.length) await queue.shift()();
    }),
  );
  if (failures.length) throw Error("Falhas:\n" + failures.join("\n"));
  console.log("Ciclo 11: verificações concluídas.");
} finally {
  await browser?.close();
  server.kill();
}
