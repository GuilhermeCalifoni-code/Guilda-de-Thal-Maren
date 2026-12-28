// Ciclo 21: abas e filtros do Mercado, raridade com contraste, balcão de venda e importação do SRD.
import { chromium, expect as baseExpect } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { assertViewport } from "./check-round-2-widths.mjs";
const expect = baseExpect.configure({ timeout: 8000 });
const port = "4791",
  base = "http://127.0.0.1:" + port,
  dir = process.env.SHOTS_DIR || "shots/ciclo-21";
const server = spawn(
  process.execPath,
  ["node_modules/vite/bin/vite.js", "--host", "127.0.0.1", "--port", port, "--strictPort"],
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
const wait = async () => {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(base)).ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("vite não respondeu");
};
await mkdir(dir, { recursive: true });
await wait();
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined,
});
const open = async (path, width, height = 900) => {
  const context = await browser.newContext({ viewport: { width, height } });
  const page = await context.newPage();
  await page.goto(base + path);
  return { page, context };
};
const market = "/mercado?mock=";
const tab = (page, name) => page.getByRole("tab", { name, exact: true });

/** Contraste do texto com o primeiro fundo opaco atrás dele (WCAG). */
const contrasts = (page) =>
  page.$$eval(".ln-rarity", (els) => {
    const rgb = (s) => (s.match(/[\d.]+/g) || []).map(Number);
    const lum = ([r, g, b]) =>
      [r, g, b]
        .map((v) => v / 255)
        .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
        .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
    return els
      .filter((el) => el.offsetParent !== null)
      .map((el) => {
        let bg = null;
        for (let n = el; n && !bg; n = n.parentElement) {
          const c = rgb(getComputedStyle(n).backgroundColor);
          if (c.length >= 3 && (c.length < 4 || c[3] > 0.95)) bg = c;
        }
        bg ??= [20, 15, 11];
        const fg = rgb(getComputedStyle(el).color),
          [x, y] = [lum(fg), lum(bg)].sort((a, b) => b - a);
        return { text: el.textContent, ratio: (x + 0.05) / (y + 0.05) };
      });
  });

try {
  for (const width of [360, 390, 1440])
    await section("mercado c21 sem rolagem horizontal em " + width, async () => {
      const { page, context } = await open(market + "c21_player", width);
      await expect(tab(page, "Equipamento")).toHaveAttribute("aria-selected", "true");
      await assertViewport(page, "equipamento " + width);
      if (width !== 360) await page.screenshot({ path: `${dir}/equipamento-${width}.png`, fullPage: true });
      await tab(page, "Itens mágicos").click();
      await expect(page.getByRole("heading", { name: "Itens mágicos", level: 2 })).toBeVisible();
      await assertViewport(page, "itens mágicos " + width);
      if (width !== 360) await page.screenshot({ path: `${dir}/magicos-${width}.png`, fullPage: true });
      await tab(page, "Vender").click();
      await expect(page.getByRole("heading", { name: "Balcão do comerciante" })).toBeVisible();
      await assertViewport(page, "vender " + width);
      if (width !== 360) await page.screenshot({ path: `${dir}/vender-${width}.png`, fullPage: true });
      await context.close();
    });

  await section("abas pelo teclado e itens mágicos fora de Equipamento", async () => {
    const { page, context } = await open(market + "c21_player", 1440);
    const grid = page.locator(".ln-r3-item-grid");
    await expect(grid.getByRole("button", { name: /Espada longa/ }).first()).toBeVisible();
    await expect(grid.getByRole("button", { name: /Espada vorpal/ })).toHaveCount(0);
    await tab(page, "Equipamento").focus();
    await page.keyboard.press("ArrowRight");
    await expect(tab(page, "Itens mágicos")).toBeFocused();
    await expect(tab(page, "Itens mágicos")).toHaveAttribute("aria-selected", "true");
    await expect(grid.getByRole("button", { name: /Espada vorpal/ })).toBeVisible();
    await expect(grid.getByRole("button", { name: /Mochila de viagem/ })).toHaveCount(0);
    await expect(page.locator("#ln-market-tabpanel")).toHaveAttribute("role", "tabpanel");
    await context.close();
  });

  await section("filtros: tipo, raridade e sintonia", async () => {
    const { page, context } = await open(market + "c21_player", 1440);
    await tab(page, "Itens mágicos").click();
    const grid = page.locator(".ln-r3-item-grid");
    const types = page.getByRole("navigation", { name: "Tipos de item mágico" });
    await types.getByRole("button", { name: /Armas/ }).click();
    await expect(grid.getByRole("button", { name: /Espada longa \+1/ })).toBeVisible();
    await expect(grid.getByRole("button", { name: /Bolsa de guardar/ })).toHaveCount(0);
    await types.getByRole("button", { name: /Todos/ }).click();
    const rarity = page.getByRole("group", { name: "Raridade" });
    await rarity.getByRole("button", { name: /Lendário/ }).click();
    await expect(grid.getByRole("button")).toHaveCount(1);
    await expect(grid.getByRole("button", { name: /Espada vorpal/ })).toBeVisible();
    await rarity.getByRole("button", { name: /Todas/ }).click();
    await page.getByRole("checkbox", { name: "Só o que pede sintonia" }).check();
    await expect(grid.getByRole("button", { name: /Bolsa de guardar/ })).toHaveCount(0);
    await expect(grid.getByRole("button", { name: /Manto de proteção/ })).toBeVisible();
    await page.screenshot({ path: `${dir}/filtros-1440.png` });
    await context.close();
  });

  for (const width of [390, 1440])
    await section("raridade escrita e com contraste de 4,5:1 em " + width, async () => {
      const { page, context } = await open(market + "c21_player", width);
      await tab(page, "Itens mágicos").click();
      const grid = page.locator(".ln-r3-item-grid");
      for (const label of ["Comum", "Incomum", "Raro", "Muito raro", "Lendário", "Artefato"])
        await expect(grid.locator(".ln-rarity", { hasText: new RegExp("^" + label + "$") }).first()).toBeVisible();
      await grid.getByRole("button", { name: /Cajado do poder/ }).click();
      await expect(page.locator(".ln-finish-sheet .ln-rarity, .ln-ui-sheet .ln-rarity").first()).toHaveText("Muito raro");
      const all = await contrasts(page);
      const low = all.filter((x) => x.ratio < 4.5);
      if (!all.length || low.length) throw new Error("contraste baixo: " + JSON.stringify(low));
      console.log("      menor contraste " + Math.min(...all.map((x) => x.ratio)).toFixed(2) + ":1 em " + all.length + " rótulos");
      await context.close();
    });

  await section("venda: oferta, confirmação com valor, devolução no prazo e desequipar", async () => {
    const { page, context } = await open(market + "c21_player", 390);
    await tab(page, "Vender").click();
    const list = page.locator(".ln-sell-list");
    // Adaga: compra antiga de 3 PO → 1,5 PO. Anel: compra no prazo → devolver.
    await expect(list.getByRole("button", { name: "Vender por 1,5 PO" })).toBeVisible();
    await expect(list.getByRole("button", { name: "Devolver por 3.500 PO" })).toBeVisible();
    await expect(list.getByText("Desequipe antes de vender.").first()).toBeVisible();
    // Poção sem compra: metade do catálogo (15 PO), sem o desconto.
    await expect(list.locator("li", { hasText: "Poção de cura" }).first().getByRole("button")).toHaveText("Vender por 7,5 PO");
    const sell = list.getByRole("button", { name: "Vender por 1,5 PO" });
    await sell.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog", { name: "Vender ao balcão" });
    await expect(dialog.getByText(/O comerciante paga 1,5 PO por uma unidade de Adaga: 50% de 3 PO/)).toBeVisible();
    await page.screenshot({ path: `${dir}/vender-confirmar-390.png` });
    await dialog.getByRole("button", { name: "Vender" }).click();
    await expect(page.getByText(/vendeu Adaga por 1,5 PO/)).toBeVisible();
    // A segunda adaga é a compra no prazo: agora o balcão oferece devolver.
    await expect(list.locator("li", { hasText: "Adaga" }).getByRole("button")).toHaveText("Devolver por 2 PO");
    await list.getByRole("button", { name: "Devolver por 3.500 PO" }).click();
    const refund = page.getByRole("dialog", { name: "Devolver a compra" });
    await expect(refund.getByText(/recebe 3.500 PO de volta, o valor cheio/)).toBeVisible();
    await refund.getByRole("button", { name: "Voltar" }).click();
    await context.close();
  });

  await section("extrato da ficha mostra a venda", async () => {
    const { page, context } = await open(market + "c21_player", 1440);
    await tab(page, "Vender").click();
    await page.getByRole("button", { name: "Vender por 1,5 PO" }).click();
    await page.getByRole("dialog", { name: "Vender ao balcão" }).getByRole("button", { name: "Vender" }).click();
    await expect(page.getByText(/vendeu Adaga por 1,5 PO/)).toBeVisible();
    await page.getByRole("button", { name: "Ver extrato" }).click();
    await expect(page.getByText("Vendeu Adaga")).toBeVisible();
    await expect(page.getByText(/vendido por 1,5 PO/)).toBeVisible();
    await context.close();
  });

  await section("sem a migração: sem aba Vender", async () => {
    const { page, context } = await open(market + "c21_no_migration", 390);
    await expect(tab(page, "Itens mágicos")).toBeVisible();
    await expect(tab(page, "Vender")).toHaveCount(0);
    await context.close();
  });

  for (const width of [360, 390, 1440])
    await section("administração: importar do SRD em " + width, async () => {
      const { page, context } = await open("/admin?mock=c21_admin", width);
      const form = page.locator("section.ln-manage", { has: page.getByRole("heading", { name: "Importar do SRD" }) });
      await expect(form.getByRole("searchbox", { name: "Buscar no SRD" })).toBeVisible();
      await form.getByRole("searchbox", { name: "Buscar no SRD" }).fill("anel de protecao");
      await form.getByRole("button", { name: /Anel de proteção/ }).first().click();
      await expect(form.getByText("+1 na CA · +1 nos testes de resistência").or(form.locator(".ln-r3-item-effect").first())).toBeVisible();
      await assertViewport(page, "importar " + width);
      if (width !== 360) {
        await form.scrollIntoViewIfNeeded();
        await form.screenshot({ path: `${dir}/admin-importar-${width}.png` });
      }
      if (width === 1440) {
        await form.getByRole("button", { name: "Importar Anel de proteção" }).click();
        await expect(page.getByText("Anel de proteção entrou no catálogo.")).toBeVisible();
        await expect(form.getByText("Anel de proteção já está no catálogo.")).toBeVisible();
        // Genérico: escolhe a base.
        await form.getByRole("searchbox", { name: "Buscar no SRD" }).fill("arma +2");
        await form.getByRole("button", { name: /Arma \+2/ }).click();
        await form.getByLabel("Arma de base").selectOption({ label: "Rapieira" });
        await expect(form.getByRole("button", { name: "Importar Rapieira +2" })).toBeVisible();
      }
      await context.close();
    });

  await section("biblioteca: atribuição do SRD 5.1 sem rolagem horizontal", async () => {
    for (const width of [360, 390]) {
      const { page, context } = await open("/biblioteca?mock=c21_player", width);
      await expect(page.locator(".ln-library-credits")).toContainText("creativecommons.org/licenses/by/4.0/legalcode");
      await assertViewport(page, "biblioteca " + width);
      await context.close();
    }
  });
} finally {
  await browser.close();
  server.kill();
}
if (failures.length) {
  console.log("\nFalharam: " + failures.join(", "));
  process.exit(1);
}
console.log("\nCiclo 21: tudo certo.");
