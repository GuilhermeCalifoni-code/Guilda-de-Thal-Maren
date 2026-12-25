import { chromium, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { assertViewport } from "./check-round-2-widths.mjs";
const base = "http://127.0.0.1:4180";
const server = spawn(
  process.execPath,
  [
    "node_modules/vite/bin/vite.js",
    "--host",
    "127.0.0.1",
    "--port",
    "4180",
    "--strictPort",
  ],
  { env: { ...process.env, VITE_MOCK: "1" }, stdio: "ignore" },
);
const dir = "shots/rodada-3/b";
await mkdir(dir, { recursive: true });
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
  let page = await browser.newPage({
    viewport: { width: 1440, height: 900 },
    reducedMotion: "reduce",
  });
  page.on("pageerror", (e) => errors.push(e.message));
  const go = async (path, scenario = "r3") => {
    await page.goto(base + path + "?mock=" + scenario);
    await expect(page.locator(".ln-r3")).toBeVisible({ timeout: 15000 });
    await expect(page.locator(".ln-loading-area")).toHaveCount(0);
    await page.evaluate(() => document.fonts.ready);
  };
  const shot = async (name, fullPage = true) => {
    await page.screenshot({ path: dir + "/" + name + ".png", fullPage });
  };
  const routes = [
    ["mercado", ".ln-r3-item"],
    ["biblioteca", ".ln-r3-lore-list a"],
    ["boatos", ".ln-r3-rumor"],
    ["cronicas", ".ln-r3-chronicle-card"],
    ["mensagens", ".ln-r3-message"],
  ];
  const checks = [];
  for (const [width, height] of [
    [360, 844],
    [390, 844],
    [768, 900],
    [1440, 900],
  ]) {
    await page.close();
    page = await browser.newPage({
      viewport: { width, height },
      reducedMotion: "reduce",
    });
    page.on("pageerror", (e) => errors.push(e.message));
    for (const [route, ready] of routes) {
      for (const empty of [false, true]) {
        await go("/" + route, empty ? "r3_empty" : "r3");
        await expect(
          page.locator(empty ? ".ln-ui-empty" : ready).first(),
        ).toBeVisible();
        if (!empty && route === "mercado" && width >= 1024) {
          await page
            .locator(".ln-r3-item")
            .filter({ hasText: "Espada longa" })
            .click();
          await expect(page.locator(".ln-finish-sheet")).toBeVisible();
        }
        await assertViewport(
          page,
          width + " " + route + " " + (empty ? "vazio" : "dados"),
        );
        checks.push([width, route, empty]);
        await shot(
          route +
            "-" +
            (empty ? "vazio" : "dados") +
            "-" +
            width +
            "x" +
            height,
        );
      }
    }
    await go("/biblioteca/mock-lore-0");
    await expect(page.locator(".ln-r3-record")).toContainText(
      "Toda estrada começa com uma luz",
    );
    await expect(page.locator(".ln-r3-links")).toContainText("Eridan, o Vigia");
    await expect(page.locator(".ln-r3-record blockquote")).toBeVisible();
    await assertViewport(page, width + " detalhe biblioteca");
    await shot("biblioteca-detalhe-" + width + "x" + height);
    await go("/cronicas/mock-r3-partial");
    await expect(page.locator(".ln-r3-record")).toContainText(
      "A companhia atravessou",
    );
    await assertViewport(page, width + " detalhe cronica");
    await shot("cronicas-detalhe-" + width + "x" + height);
    console.log(
      width + "px: 5 telas com/sem dados + 2 detalhes, zero overflow de página",
    );
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await go("/mercado");
  const item = (name) => page.locator(".ln-r3-item").filter({ hasText: name });
  await expect(item("Amuleto da aurora")).toContainText("Faltam 125 PO");
  await expect(item("Mochila de viagem")).toContainText("Esgotado");
  await expect(item("Poção de cura")).toContainText("−10%");
  await expect(item("Espada longa")).toContainText("Você tem 1");
  await page.getByRole("checkbox", { name: "Só o que cabe na bolsa" }).check();
  await expect(item("Amuleto da aurora")).toHaveCount(0);
  await page
    .getByRole("checkbox", { name: "Só o que cabe na bolsa" })
    .uncheck();
  await item("Amuleto da aurora").click();
  await expect(
    page.getByRole("button", { name: "Comprar por 250 PO" }),
  ).toBeDisabled();
  await shot("compra-falta-ouro-1440x900", false);
  await item("Mochila de viagem").click();
  await expect(
    page.getByRole("button", { name: "Comprar por 20 PO" }),
  ).toBeDisabled();
  await shot("compra-esgotado-1440x900", false);
  await item("Espada longa").focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".ln-finish-sheet h2")).toBeFocused();
  await expect(
    page.getByRole("button", { name: "Comprar por 5 PO" }),
  ).toBeEnabled();
  await shot("compra-disponivel-1440x900", false);
  const purchaseButton = page.getByRole("button", { name: "Comprar por 5 PO" });
  await purchaseButton.focus();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Voltar", exact: true }).click();
  await expect(purchaseButton).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await expect(purchaseButton).toBeFocused();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Comprar", exact: true }).click();
  await expect(page.getByRole("button", { name: "Comprando…" })).toBeDisabled();
  await shot("compra-ocupado-1440x900", false);
  await expect(page.locator(".ln-toast-live[role=status]")).toContainText(
    "Espada longa foi para a mochila",
    { timeout: 10000 },
  );
  await expect(purchaseButton).toBeFocused();
  await expect(item("Espada longa")).toContainText("Você tem 2");
  await expect(page.locator(".ln-active-trigger")).toContainText("120 PO");
  const calls = await page.evaluate(() =>
    window.__guildMockActions.filter((x) => x.a === "buy"),
  );
  expect(calls).toEqual([
    {
      name: "guild_action",
      a: "buy",
      b: {
        character_id: "mock-char-1",
        item_id: "mock-item-0",
        expected_price_cp: 500,
        key: expect.any(String),
      },
    },
  ]);
  await shot("compra-sucesso-1440x900", false);
  await page.getByRole("button", { name: "Ver ficha", exact: true }).click();
  await expect(page).toHaveURL(/\/personagens\/mock-char-1$/);
  await go("/mercado", "r3_price_error");
  await item("Espada longa").click();
  await page.getByRole("button", { name: "Comprar por 5 PO" }).click();
  await page.getByRole("button", { name: "Comprar", exact: true }).click();
  await expect(page.locator(".ln-toast-live[role=alert]")).toContainText(
    "Preço alterado; atualize o mercado",
    { timeout: 10000 },
  );
  await expect(
    page.getByRole("button", { name: "Comprar por 6 PO" }),
  ).toBeEnabled();
  await expect(
    page.getByRole("button", { name: "Comprar por 6 PO" }),
  ).toBeFocused();
  await shot("compra-erro-1440x900", false);
  await go("/mercado", "r3_no_character");
  await item("Espada longa").click();
  await expect(
    page.getByRole("button", { name: "Crie um personagem para comprar" }),
  ).toBeDisabled();
  console.log(
    "Mercado: preço/estoque/ouro/inventário, confirmação, compra única, atualização e erro de preço OK",
  );
  await page.setViewportSize({ width: 390, height: 844 });
  await go("/mercado");
  await item("Espada longa").click();
  await expect(page.locator("dialog.ln-finish-sheet")).toBeVisible();
  await shot("compra-disponivel-390x844", false);
  await purchaseButton.focus();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Voltar", exact: true }).click();
  await expect(purchaseButton).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.press("Escape");
  await expect(purchaseButton).toBeFocused();
  await page.keyboard.press("Enter");
  await page.getByRole("button", { name: "Comprar", exact: true }).click();
  await expect(page.locator(".ln-toast-live[role=status]")).toContainText(
    "Espada longa foi para a mochila",
    { timeout: 10000 },
  );
  await expect(page.locator("dialog .ln-finish-toast")).toBeVisible();
  await expect(purchaseButton).toBeFocused();
  await shot("compra-sucesso-390x844", false);
  await page.getByRole("button", { name: "Ver ficha", exact: true }).click();
  await expect(page).toHaveURL(/\/personagens\/mock-char-1$/);
  console.log("Mercado celular: aviso acionável dentro da folha modal OK");
  for (const width of [390, 1440]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await go("/mercado", "r3_last_stock");
    await item("Espada longa").click();
    await purchaseButton.focus();
    await page.keyboard.press("Enter");
    await page.getByRole("button", { name: "Comprar", exact: true }).click();
    await expect(page.locator(".ln-toast-live[role=status]")).toContainText(
      "Espada longa foi para a mochila",
      { timeout: 10000 },
    );
    await expect(purchaseButton).toBeDisabled();
    await expect(page.locator(".ln-finish-sheet h2")).toBeFocused();
    await expect(item("Espada longa")).toContainText("Esgotado");
    await shot(
      "compra-foco-esgotado-" + width + "x" + (width === 390 ? 844 : 900),
      false,
    );
  }
  console.log(
    "Foco compra: Voltar, Esc, sucesso, erro e última unidade (desktop/celular) OK",
  );
  await page.setViewportSize({ width: 1440, height: 900 });
  await go("/biblioteca", "r3_super_admin");
  await page.getByRole("button", { name: "Novo verbete" }).click();
  await page.getByLabel("Título", { exact: true }).fill("Registro de teste");
  await page.getByLabel("Conteúdo").fill("Uma descoberta.\n\n> Uma citação.");
  await page.getByRole("button", { name: "Salvar verbete" }).click();
  await expect(page.locator(".ln-r3-lore-list")).toContainText(
    "Registro de teste",
  );
  await page.getByRole("link", { name: /Registro de teste/ }).click();
  await page.getByRole("button", { name: "Editar verbete" }).click();
  await page.getByLabel("Título", { exact: true }).fill("Registro revisado");
  await page.getByRole("button", { name: "Salvar verbete" }).click();
  await expect(page.locator(".ln-r3-record h2")).toHaveText(
    "Registro revisado",
  );
  await go("/biblioteca", "r3");
  await expect(page.getByRole("button", { name: "Novo verbete" })).toHaveCount(
    0,
  );
  console.log(
    "Biblioteca: ligação, citações, deep link, criação/edição admin e restrição a jogador OK",
  );
  await go("/boatos");
  await page.getByRole("button", { name: "Espalhar um boato" }).first().click();
  await page.getByLabel("Título", { exact: true }).fill("Relato de teste");
  await page.getByLabel("Relato", { exact: true }).fill("Uma nova notícia.");
  await page.getByRole("button", { name: "Salvar relato" }).click();
  await expect(page.locator(".ln-r3-rumor").first()).toContainText(
    "Relato de teste",
  );
  await expect(
    page.getByRole("button", { name: "Confirmar", exact: true }),
  ).toHaveCount(0);
  await go("/boatos", "r3_super_admin");
  const rumor = page
    .locator(".ln-r3-rumor")
    .filter({ hasText: "Luzes na colina" });
  await rumor.getByRole("button", { name: "Confirmar" }).click();
  await expect(rumor).toContainText("Confirmado");
  await rumor.getByRole("button", { name: "Contestar" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Contestar", exact: true })
    .click();
  await expect(rumor).toContainText("Contestado");
  console.log(
    "Boatos: criação, filtros, confirmação e contestação super admin OK",
  );
  await go("/cronicas");
  await expect(page.locator(".ln-r3-archive-stats")).toContainText("4");
  const arts = await page.locator(".ln-r3-chronicle-art").evaluateAll((nodes) =>
    nodes.map((el) => {
      const r = el.getBoundingClientRect(),
        style = getComputedStyle(el);
      return {
        width: r.width,
        height: r.height,
        topAligned:
          Math.abs(r.top - el.parentElement.getBoundingClientRect().top - 1) <
          1.1,
        noUpscale:
          parseFloat(style.backgroundSize) <= 640 &&
          parseFloat(style.backgroundSize.split(" ")[1]) <= 720,
      };
    }),
  );
  expect(
    arts.every(
      (a) => a.width === 180 && a.height === 120 && a.topAligned && a.noUpscale,
    ),
  ).toBe(true);
  const stats = await page
    .locator(".ln-r3-archive-stats > div > div")
    .evaluateAll((nodes) =>
      nodes.map((el) => {
        const label = el.querySelector("small").getBoundingClientRect(),
          value = el.querySelector("strong").getBoundingClientRect();
        return (
          label.left < value.left && Math.abs(label.bottom - value.bottom) < 12
        );
      }),
    );
  expect(stats.every(Boolean)).toBe(true);
  await page
    .getByRole("textbox", { name: "Pesquisar registros" })
    .fill("travessia");
  await expect(page.locator(".ln-r3-chronicle-card")).toHaveCount(1);
  await page.getByRole("link", { name: "Ler a crônica inteira →" }).click();
  await expect(page).toHaveURL(/\/cronicas\/mock-r3-partial$/);
  await go("/mensagens");
  await expect(page.locator(".ln-r3-unread")).toHaveCount(3);
  await expect(page.locator(".ln-unread")).toHaveText("3");
  await page.getByRole("button", { name: "Marcar todas como lidas" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.locator(".ln-r3-unread")).toHaveCount(0);
  await expect(page.locator(".ln-unread")).toHaveCount(0);
  await expect(
    page.getByRole("button", { name: "Marcar todas como lidas" }),
  ).toBeDisabled();
  await expect(
    page.getByRole("link", { name: "Abrir o contrato →" }).first(),
  ).toHaveAttribute("href", /\/contratos\/mock-mission-/);
  console.log(
    "Crônicas: agrupamento, busca e leitura; Mensagens: leitura por teclado, link e contador sincronizado OK",
  );
  for (const role of ["player", "gm"])
    for (const [route, ready] of routes) {
      await go("/" + route, role);
      await expect(page.locator(ready).first()).toBeVisible();
    }
  console.log("Mock player e gm: cinco telas acessíveis");
  expect(errors).toEqual([]);
  console.log(
    checks.length +
      " capturas principais, 8 detalhes, compra e fluxos verificados; nenhum erro JS.",
  );
} finally {
  await browser?.close();
  server.kill();
}
