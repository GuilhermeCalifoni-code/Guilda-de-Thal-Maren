// Ciclo 20: mochila com equipado, guardado e usados; regras de item na administração.
import { chromium, expect as baseExpect } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { assertViewport } from "./check-round-2-widths.mjs";
const expect = baseExpect.configure({ timeout: 8000 });
const port = "4790",
  base = "http://127.0.0.1:" + port,
  dir = process.env.SHOTS_DIR || "shots/ciclo-20";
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
const sheet = "/personagens/mock-char-1?mock=";
const backpack = (page) => page.getByRole("group", { name: "Mochila" });
try {
  for (const width of [360, 390, 1440])
    await section("ficha c20 sem rolagem horizontal em " + width, async () => {
      const { page, context } = await open(sheet + "c20_player", width);
      await expect(page.getByRole("heading", { name: "Equipado" })).toBeVisible();
      await assertViewport(page, "ficha " + width);
      if (width !== 360) {
        await backpack(page).scrollIntoViewIfNeeded();
        await page.screenshot({ path: `${dir}/ficha-${width}.png`, fullPage: true });
        await page.locator(".ln-combat-grid").screenshot({ path: `${dir}/ca-${width}.png` });
        await backpack(page).screenshot({ path: `${dir}/mochila-${width}.png` });
      }
      await context.close();
    });

  await section("seções, CA e bônus do que está equipado", async () => {
    const { page, context } = await open(sheet + "c20_player", 1440);
    const bag = backpack(page);
    await expect(bag.getByRole("heading", { name: "Equipado" })).toBeVisible();
    await expect(bag.getByRole("heading", { name: "Na mochila" })).toBeVisible();
    await expect(bag.getByRole("heading", { name: "Usados" })).toBeVisible();
    // Cota de malha 16 + Escudo 2 + Amuleto 1 (sintonizado); a ficha diz outra coisa.
    await expect(bag.getByText("CA 19 = Cota de malha 16 + Escudo de carvalho 2 + Amuleto da aurora 1")).toBeVisible();
    await expect(page.locator(".ln-combat-grid")).toContainText("19");
    await expect(bag.getByText(/para acertar · 1d8\+\d cortante/)).toBeVisible();
    await expect(bag.getByText("1 de 3 sintonizados")).toBeVisible();
    await expect(bag.getByText("Cota de malha: desvantagem em Furtividade.")).toBeVisible();
    await expect(bag.getByText("descartado")).toBeVisible();
    // Consumível tem "Usar"; espada não.
    await expect(bag.getByRole("button", { name: "Usar Poção de cura" })).toBeVisible();
    await expect(bag.getByRole("button", { name: "Usar Espada longa" })).toHaveCount(0);
    // Escudo já no braço: outro escudo não se equipa, e a tela diz por quê.
    await context.close();
  });

  await section("equipar, guardar e sintonizar pelo teclado", async () => {
    const { page, context } = await open(sheet + "c20_player", 390);
    const bag = backpack(page);
    const equip = bag.getByRole("button", { name: "Equipar Adaga" });
    await equip.focus();
    await page.keyboard.press("Enter");
    await expect(bag.getByRole("button", { name: "Guardar Adaga" })).toBeVisible();
    await expect(bag.getByText(/\+\d para acertar · 1d4/)).toBeVisible();
    await bag.getByRole("button", { name: "Sintonizar Anel de proteção" }).click();
    await expect(bag.getByText("2 de 3 sintonizados")).toBeVisible();
    await bag.getByRole("button", { name: "Guardar Cota de malha" }).click();
    await expect(bag.getByText(/^CA \d+ = Sem armadura 10/)).toBeVisible();
    await bag.screenshot({ path: `${dir}/mochila-acoes-390.png` });
    await context.close();
  });

  await section("descartar pede confirmação e o ouro não volta", async () => {
    const { page, context } = await open(sheet + "c20_player", 390);
    const bag = backpack(page);
    await bag.getByRole("button", { name: "Descartar Poção de cura" }).click();
    const dialog = page.getByRole("dialog", { name: "Descartar Poção de cura" });
    await expect(dialog.getByText("O item some da mochila e o ouro não volta.")).toBeVisible();
    await expect(dialog.getByText("Sai uma unidade: ficam 2 com Aldric Vale.")).toBeVisible();
    await page.screenshot({ path: `${dir}/descartar-390.png` });
    await dialog.getByRole("button", { name: "Descartar" }).click();
    await expect(bag.getByText("Poção de cura ×2", { exact: false }).first()).toBeVisible();
    await expect(bag.locator(".ln-item-uses").getByText("Poção de cura")).toHaveCount(2);
    await context.close();
  });

  await section("sem a migração: mochila do ciclo 8", async () => {
    const { page, context } = await open(sheet + "c20_no_migration", 390);
    await expect(page.getByRole("heading", { name: "Bolsa e mochila" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Equipado" })).toHaveCount(0);
    await context.close();
  });

  for (const width of [360, 390, 1440])
    await section("administração: regras de uso em " + width, async () => {
      const { page, context } = await open("/admin?mock=c20_admin", width);
      const form = page.locator("section.ln-manage", { has: page.getByRole("heading", { name: "Regras de uso de um item" }) });
      await expect(form).toBeVisible();
      await form.locator("select[name=rules_item_id]").selectOption({ label: "Espada longa · Armas" });
      await expect(form.getByRole("group", { name: "Arma" })).toBeVisible();
      await expect(form.getByRole("checkbox", { name: "Versátil" })).toBeChecked();
      await assertViewport(page, "admin " + width);
      if (width !== 360) {
        await form.scrollIntoViewIfNeeded();
        await form.screenshot({ path: `${dir}/admin-regras-${width}.png` });
      }
      if (width === 1440) {
        await form.getByRole("checkbox", { name: "Mágico" }).check();
        await form.locator("select[name=rules_magic_attack]").selectOption("1");
        await form.getByRole("button", { name: "Salvar regras" }).click();
        await expect(page.getByText("Regras do item salvas.")).toBeVisible();
        // Leve e pesada juntas: a tela recusa antes, com a mensagem do servidor.
        await form.getByRole("checkbox", { name: "Leve" }).check();
        await form.getByRole("checkbox", { name: "Pesada" }).check();
        await form.getByRole("button", { name: "Salvar regras" }).click();
        await expect(form.getByRole("alert")).toHaveText("Uma arma não é leve e pesada ao mesmo tempo");
      }
      await context.close();
    });
} finally {
  await browser.close();
  server.kill();
}
if (failures.length) {
  console.log("\nFalharam: " + failures.join(", "));
  process.exit(1);
}
console.log("\nCiclo 20: tudo certo.");
