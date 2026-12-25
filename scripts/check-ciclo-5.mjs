// Ciclo 5: mural como roteiro de jornadas, nível da sessão, ficha pronta, formulário do
// mestre e correção de falta, com o banco novo e com o antigo (sem session_level).
import { chromium, expect as baseExpect } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { assertViewport } from "./check-round-2-widths.mjs";
const expect = baseExpect.configure({ timeout: 8000 });
const port = "4233",
  base = "http://127.0.0.1:" + port,
  dir = "shots/ciclo-5";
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
// Roda no navegador: altera as respostas do servidor de teste.
const patch = (kind) => {
  window.__patchServer = (db) => {
    const from = db.from.bind(db);
    db.from = (table) => {
      const query = from(table),
        then = query.then;
      if (table === "guild_characters" && kind === "long")
        query.then = (resolve) =>
          then((result) =>
            resolve({
              ...result,
              data: result.data.map((c) => ({
                ...c,
                name:
                  "Seraphina Ventobravo de Pedraluz e " + "Montanha".repeat(3),
              })),
            }),
          );
      if (table === "guild_missions")
        query.then = (resolve) => {
          if (kind === "slow") return;
          return then((result) => {
            if (kind === "old")
              result = {
                ...result,
                data: result.data.map(({ session_level, ...m }) => m),
              };
            if (kind === "none") result = { ...result, data: [] };
            if (kind === "past")
              result = {
                ...result,
                data: result.data.map((m) => ({
                  ...m,
                  status: "closed",
                  starts_at: "2025-12-20T21:00:00Z",
                })),
              };
            return resolve(result);
          });
        };
      return query;
    };
    return db;
  };
};
let browser;
async function open(width, path, scenario, kind) {
  const context = await browser.newContext({
      viewport: { width, height: 900 },
      reducedMotion: "reduce",
    }),
    page = await context.newPage();
  page.on("pageerror", (e) => failures.push(scenario + ": " + e.message));
  await page.addInitScript(patch, kind);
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
  if (kind !== "slow") {
    await expect(page.locator(".portal-loading, .ln-loading-area")).toHaveCount(
      0,
    );
    await page.evaluate(() => document.fonts.ready);
  }
  return page;
}
const shot = (page, name, width, fullPage = false) =>
  page.screenshot({
    path: `${dir}/${name}-${width}.png`,
    animations: "disabled",
    fullPage,
  });
const card = (page, title) =>
  page.locator(".ln-contract-card").filter({ hasText: title });
const action = (page) => page.locator(".ln-contract-action");
const dialog = (page) => page.locator("dialog[open]");
const last = (page, name) =>
  page.evaluate(
    (a) => window.__guildMockActions.filter((x) => x.a === a).at(-1)?.b,
    name,
  );
/** Alvos de 44 px e texto com contraste de 4,5:1 no fundo real. */
const accessible = (page, selector) =>
  page.locator(selector).evaluateAll((roots) => {
    const canvas = document.createElement("canvas").getContext("2d", {
      willReadFrequently: true,
    });
    const rgba = (color) => {
      canvas.clearRect(0, 0, 1, 1);
      canvas.fillStyle = color;
      canvas.fillRect(0, 0, 1, 1);
      return canvas.getImageData(0, 0, 1, 1).data;
    };
    const light = (c) => {
      const [r, g, b] = [...c]
        .slice(0, 3)
        .map((v) => v / 255)
        .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const background = (el) => {
      for (; el; el = el.parentElement) {
        const color = rgba(getComputedStyle(el).backgroundColor);
        if (color[3] === 255) return color;
      }
      throw Error("Fundo não encontrado");
    };
    const problems = [];
    let texts = 0;
    for (const root of roots)
      for (const el of [root, ...root.querySelectorAll("*")]) {
        const r = el.getBoundingClientRect();
        if (!r.width || el.closest(".ln-sr-only")) continue;
        if (
          el.matches("a, button, select, input, textarea") &&
          Math.min(r.height, r.width) < 44
        )
          problems.push(`Alvo ${r.width}x${r.height}: ${el.textContent}`);
        if (
          el.matches(":disabled") ||
          ![...el.childNodes].some((n) => n.nodeType === 3 && n.data.trim())
        )
          continue;
        texts++;
        const [a, b] = [
          light(rgba(getComputedStyle(el).color)),
          light(background(el)),
        ].sort((x, y) => y - x);
        const ratio = (a + 0.05) / (b + 0.05);
        if (ratio < 4.5)
          problems.push(`Contraste ${ratio.toFixed(2)}: ${el.textContent}`);
      }
    if (problems.length) throw Error(problems.join("\n"));
    if (!texts) throw Error("Nada conferido");
  });
const todos = (page) =>
  page.getByRole("button", { name: "Todos", exact: true }).click();

try {
  await mkdir(dir, { recursive: true });
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(base)).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  browser = await chromium.launch({
    args: ["--no-sandbox"],
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined,
  });
  // Aquece o Vite antes das páginas em paralelo.
  await (await open(1440, "/mestres", "c5_gm")).context().close();

  const mural = (width) =>
    section("mural: capítulos, cartões e detalhe " + width, async () => {
      const page = await open(width, "/contratos", "c5_level");
      await todos(page);
      const chapters = page.locator("section.ln-mural-chapter");
      await expect(chapters.first()).toBeVisible();
      const names = await chapters.locator("h2").allTextContents();
      const order = ["Nesta semana", "Na próxima semana", "Mais adiante"];
      const found = names.map((n) => order.findIndex((o) => n.startsWith(o)));
      expect(found).toEqual([...found].sort());
      expect(found).not.toContain(-1);
      await expect(chapters.first()).toHaveAccessibleName(names[0]);
      const count = await page.locator("ul > li > .ln-contract-card").count();
      await expect(
        page.getByRole("status").filter({ hasText: count + " contratos" }),
      ).toBeVisible();
      const ecos = card(page, "Ecos da Floresta");
      await expect(ecos).toHaveAccessibleName("Ecos da Floresta");
      await expect(ecos).toHaveAccessibleDescription(
        /· \d+h.*Nível 2 \(aceita 1 a 3\) · Média · 2 PEG.*Disponível · 2 vagas/,
      );
      await expect(card(page, "A Ponte das Sombras")).toContainText(
        "Você reservou",
      );
      await expect(card(page, "A Ponte das Sombras")).toContainText(
        "Níveis 1 a 4",
      );
      await expect(card(page, "Ruínas de Pedra Negra")).toContainText(
        "Mesa cheia · lista de espera aberta",
      );
      await expect(card(page, "O Juramento do Abismo")).toContainText(
        "Fora do nível de Aldric Vale",
      );
      // Sem a punição por faltas, que está desligada.
      await expect(page.locator(".ln-contracts")).not.toContainText(/falta/i);
      await expect(page.locator(".ln-mural-notice")).toHaveCount(0);
      await accessible(page, ".ln-contracts");
      await assertViewport(page, "mural " + width);
      await shot(page, "mural", width, true);
      // Teclado: foco visível no cartão, Enter abre o detalhe.
      await page.getByRole("button", { name: "Encerrados" }).focus();
      await page.keyboard.press("Tab");
      const first = page.locator(".ln-contract-card").first();
      await expect(first).toBeFocused();
      expect(
        await first.evaluate((el) => {
          const s = getComputedStyle(el),
            probe = document.createElement("i");
          probe.style.color = "var(--ln-brass-hi)";
          el.append(probe);
          const same = getComputedStyle(probe).color === s.outlineColor;
          probe.remove();
          return same && s.outlineStyle === "solid" && s.outlineWidth === "2px";
        }),
      ).toBe(true);
      await shot(page, "foco", width);
      await ecos.focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL(/\/contratos\/mock-mission-2/);
      await expect(page.locator(".ln-contract-facts")).toContainText(
        "2 · aceita 1 a 3",
      );
      if (width >= 960)
        await expect(ecos).toHaveAttribute("aria-current", "page");
      await expect(action(page)).toContainText("Reservar com Aldric Vale");
      await accessible(page, ".ln-contracts");
      await assertViewport(page, "detalhe " + width);
      await shot(page, "detalhe", width);
      await action(page).getByRole("button").click();
      await dialog(page).getByRole("button", { name: "Confirmar" }).click();
      await expect(action(page)).toContainText("Cancelar reserva");
      await page.context().close();
    });
  const level = (width) =>
    section("nível incompatível " + width, async () => {
      const page = await open(width, "/contratos/mock-mission-4", "c5_level");
      await expect(action(page).getByRole("button")).toBeDisabled();
      await expect(action(page)).toContainText(
        "Aldric Vale está no nível 2. Este contrato aceita personagens do nível 4 ao 6.",
      );
      await expect(page.locator(".ln-contract-detail")).toContainText(
        "Fora do seu nível",
      );
      await accessible(page, ".ln-contract-detail");
      await assertViewport(page, "nível " + width);
      await shot(page, "nivel", width);
      await page.context().close();
    });
  const sheet = (width) =>
    section("ficha incompleta " + width, async () => {
      const page = await open(width, "/contratos", "c5_sheet");
      const notice = page.locator(".ln-mural-notice");
      await expect(notice).toHaveCount(1);
      await expect(notice).toContainText("Preencha PV atuais na ficha");
      await expect(notice).not.toContainText("PV máximos");
      await accessible(page, ".ln-contracts");
      await assertViewport(page, "ficha " + width);
      await shot(page, "ficha", width);
      await card(page, "Ecos da Floresta").click();
      await expect(action(page)).toContainText("Falta preencher: PV atuais.");
      await shot(page, "ficha-detalhe", width);
      await action(page)
        .getByRole("link", { name: "Preencher os PV de Aldric Vale" })
        .click();
      await expect(page).toHaveURL(/\/personagens\/mock-char-1\/editar.*#pv$/);
      const hp = page.getByLabel("PV atuais");
      await expect(hp).toBeFocused();
      await expect(hp).toBeInViewport();
      await shot(page, "pv", width);
      await page.keyboard.type("7");
      await page
        .getByRole("button", { name: "Salvar e enviar para revisão" })
        .click();
      await expect(page).toHaveURL(/\/personagens\/mock-char-1(\?|$)/);
      if (width < 960)
        await page.getByRole("button", { name: "Abrir navegação" }).click();
      await page
        .getByRole("link", { name: "Contratos", exact: true })
        .first()
        .click();
      await card(page, "Ecos da Floresta").click();
      await expect(action(page)).toContainText("Reservar com Aldric Vale");
      await expect(notice).toHaveCount(0);
      await page.context().close();
    });
  const states = (width) =>
    section("reservas, encerrados, vazio e carregando " + width, async () => {
      const page = await open(width, "/contratos", "c5_level");
      await page.getByRole("button", { name: "Minhas reservas" }).click();
      await expect(page.locator(".ln-contract-card")).toHaveCount(1);
      await shot(page, "reservas", width);
      await page.getByRole("button", { name: "Encerrados" }).click();
      await expect(page.locator(".ln-mural-chapter")).toHaveCount(1);
      await expect(page.locator(".ln-mural-chapter h2")).toContainText(
        "Encerrados",
      );
      await accessible(page, ".ln-contracts");
      await shot(page, "encerrados", width, true);
      await page.context().close();
      const empty = await open(width, "/contratos", "c5_level", "none");
      await expect(empty.locator(".ln-contract-list-region")).toContainText([
        /./,
        /Nenhuma jornada para Aldric Vale agora.*aceite o nível 2/s,
      ]);
      await expect(empty.locator(".ln-result-count")).toHaveText(
        "Nenhum contrato",
      );
      await accessible(empty, ".ln-contracts");
      await assertViewport(empty, "vazio " + width);
      await shot(empty, "vazio", width);
      await empty.context().close();
      const slow = await open(width, "/contratos", "c5_level", "slow");
      await expect(slow.locator(".ln-loading-area")).toBeVisible();
      await expect(slow.getByText("Nenhum contrato")).toHaveCount(0);
      await assertViewport(slow, "carregando " + width);
      await shot(slow, "carregando", width);
      await slow.context().close();
    });
  const longName = (width) =>
    section("nome longo, ano e mural sem contratos " + width, async () => {
      const page = await open(width, "/contratos", "c5_level", "long");
      await todos(page);
      const cut = await page.locator(".ln-mural-text").evaluateAll((texts) =>
        texts.flatMap((text) => {
          const limit = text.closest("a, li").getBoundingClientRect().right;
          return [...text.querySelectorAll("*")]
            .filter((e) => e.getBoundingClientRect().right > limit + 0.5)
            .map((e) => e.textContent);
        }),
      );
      expect(cut).toEqual([]);
      await expect(card(page, "O Juramento do Abismo")).toContainText("vagas");
      await assertViewport(page, "nome longo " + width);
      await page.context().close();
      const past = await open(width, "/contratos", "c5_level", "past");
      await past.getByRole("button", { name: "Encerrados" }).click();
      await expect(card(past, "Ecos da Floresta")).toContainText(
        "Sáb, 20 dez 2025 · 18h",
      );
      await past.context().close();
      const none = await open(width, "/mestres", "c5_gm", "none");
      await expect(none.getByLabel("Nível da sessão")).toBeVisible();
      await none.context().close();
    });
  const fix = (width) =>
    section("correção de falta " + width, async () => {
      const page = await open(width, "/mestres", "c5_absence_fix");
      const buttons = page.getByRole("button", { name: /^Corrigir falta em / });
      await expect(buttons).toHaveCount(2);
      await expect(
        page.getByRole("button", { name: "Corrigir falta em Mesa Perdida 3" }),
      ).toHaveCount(0);
      await page
        .getByRole("button", { name: "Corrigir falta em Mesa Perdida 1" })
        .click();
      const panel = page.getByRole("region", { name: /^Corrigir falta/ }),
        send = panel.getByRole("button", { name: "Corrigir falta" });
      await expect(panel).toBeFocused();
      await expect(panel.locator("select option")).toHaveText(["Ayla"]);
      await panel.locator("[name=reason]").fill("   ");
      await send.click();
      await expect(panel.getByRole("alert")).toContainText("Informe o motivo");
      await panel.locator("[name=reason]").fill(" Chegou atrasada ");
      await accessible(page, "[role=region][aria-label^='Corrigir falta']");
      await assertViewport(page, "falta " + width);
      await shot(page, "falta", width);
      await send.click();
      await expect(dialog(page)).toContainText(
        "nenhum PEG, ouro ou crédito muda",
      );
      await shot(page, "falta-confirmar", width);
      await assertViewport(page, "confirmar falta " + width);
      await dialog(page).getByRole("button", { name: "Voltar" }).click();
      expect(await last(page, "absence_fix")).toBeUndefined();
      await send.click();
      await dialog(page)
        .getByRole("button", { name: "Registrar presença" })
        .click();
      await expect(buttons).toHaveCount(1);
      await expect(page.locator(".ln-toast-live[role=status]")).toContainText(
        "Falta corrigida",
      );
      await expect(panel).toHaveCount(0);
      await expect(page.locator("main h1")).toBeFocused();
      expect(await last(page, "absence_fix")).toEqual({
        reservation_id: "mock-c5-absent-1",
        reason: "Chegou atrasada",
      });
      await page.context().close();
    });
  const master = (width) =>
    section("formulário do mestre " + width, async () => {
      const page = await open(width, "/mestres", "c5_gm");
      await expect(
        page.getByRole("button", { name: /^Corrigir falta/ }),
      ).toHaveCount(0);
      const form = page.locator(".portal-form").filter({
        has: page.getByRole("heading", { name: "Publicar nova missão" }),
      });
      const field = form.getByLabel("Nível da sessão");
      await expect(form.getByLabel("Faixa de nível")).toHaveCount(0);
      await form.locator("[name=title]").fill("Mesa do nível 6");
      await form.locator("[name=starts_at]").fill("2099-01-10T18:00");
      await form.locator("[name=description]").fill("Sinopse.");
      const publish = form.getByRole("button", { name: "Publicar contrato" });
      // Sem escolher o nível, o formulário não segue.
      await publish.click();
      expect(await last(page, "mission_create")).toBeUndefined();
      await field.selectOption("6");
      await assertViewport(page, "formulário " + width);
      await field.scrollIntoViewIfNeeded();
      await shot(page, "formulario", width);
      await publish.click();
      await expect(
        page.locator(".contract-paper").filter({ hasText: "Mesa do nível 6" }),
      ).toContainText("Nível 6 (aceita 5 a 7)");
      expect(await last(page, "mission_create")).toMatchObject({
        band: 5,
        session_level: 6,
      });
      // Editar um contrato com nível o traz preenchido.
      await page
        .locator(".contract-paper")
        .filter({ hasText: "O Pacto das Cinzas" })
        .getByRole("button", { name: "Gerenciar contrato" })
        .click();
      await page.getByRole("button", { name: "Editar contrato" }).click();
      await expect(page.locator("[name=session_level]").nth(1)).toHaveValue(
        "3",
      );
      await page.context().close();
    });
  await Promise.all([mural(390), mural(1440), level(390), level(1440)]);
  await Promise.all([sheet(390), sheet(1440), states(390), states(1440)]);
  await Promise.all([fix(390), fix(1440), master(390), master(1440)]);
  await Promise.all([longName(360), longName(390)]);
  await Promise.all([
    section("360 px sem rolagem", async () => {
      for (const [path, scenario] of [
        ["/contratos", "c5_level"],
        ["/contratos", "c5_sheet"],
        ["/contratos/mock-mission-4", "c5_level"],
        ["/mestres", "c5_absence_fix"],
      ]) {
        const page = await open(360, path, scenario);
        if (path === "/contratos") await todos(page);
        await assertViewport(page, path + " 360 " + scenario);
        if (path !== "/mestres") await accessible(page, ".ln-contracts");
        await page.context().close();
      }
    }),
    section("banco antigo: mural pela faixa, sem exigir a ficha", async () => {
      const page = await open(390, "/contratos", "c5_sheet", "old");
      await expect(card(page, "Ecos da Floresta")).toContainText(
        "Níveis 1 a 4",
      );
      await expect(page.locator(".ln-mural-notice")).toHaveCount(0);
      await assertViewport(page, "banco antigo");
      await shot(page, "banco-antigo", 390, true);
      await card(page, "Ecos da Floresta").click();
      await expect(action(page)).toContainText("Reservar com Aldric Vale");
      await expect(page.locator(".ln-contract-facts")).not.toContainText(
        "Nível da sessão",
      );
      await page.context().close();
    }),
    section("banco antigo: o mestre publica pela faixa", async () => {
      const page = await open(1440, "/mestres", "c5_absence_fix", "old");
      await expect(page.getByLabel("Faixa de nível")).toBeVisible();
      await expect(page.getByLabel("Nível da sessão")).toHaveCount(0);
      await expect(
        page.getByRole("button", { name: /^Corrigir falta/ }),
      ).toHaveCount(0);
      const form = page.locator(".portal-form").first();
      await form.locator("[name=title]").fill("Pela faixa");
      await form.locator("[name=starts_at]").fill("2099-01-10T18:00");
      await form.locator("[name=description]").fill("Sinopse.");
      await form.locator("[name=band]").selectOption("9");
      await form.getByRole("button", { name: "Publicar contrato" }).click();
      await expect(
        page.locator(".contract-paper").filter({ hasText: "Pela faixa" }),
      ).toBeVisible();
      const body = await last(page, "mission_create");
      expect(body.band).toBe(9);
      expect("session_level" in body).toBe(false);
      await page.context().close();
    }),
  ]);
  if (failures.length) throw Error("Falhas:\n" + failures.join("\n"));
  console.log("Ciclo 5: verificações concluídas.");
} finally {
  await browser?.close();
  server.kill();
}
