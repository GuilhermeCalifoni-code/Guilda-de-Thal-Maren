// Ciclo 6: extrato de ouro e PEG e devolução de compra, ligada, desligada e sem a migração.
import { chromium, expect as baseExpect } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { assertViewport } from "./check-round-2-widths.mjs";
const expect = baseExpect.configure({ timeout: 8000 });
const port = "4234",
  base = "http://127.0.0.1:" + port,
  dir = "shots/ciclo-6";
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
// Roda no navegador: window.__fail = { tabela ou função: quantas leituras falham }.
const patch = (fail) => {
  window.__fail = fail || {};
  window.__patchServer = (db) => {
    const from = db.from.bind(db),
      rpc = db.rpc.bind(db);
    const broken = { data: null, error: { code: "57014", message: "queda" } };
    db.from = (table) => {
      const query = from(table),
        then = query.then;
      query.then = (resolve) =>
        window.__fail[table] > 0
          ? (window.__fail[table]--, Promise.resolve(broken).then(resolve))
          : then(resolve);
      return query;
    };
    db.rpc = async (name, args) =>
      window.__fail[name] > 0 ? broken : rpc(name, args);
    return db;
  };
};
let browser;
async function open(width, path, scenario, fail) {
  const context = await browser.newContext({
      viewport: { width, height: 900 },
      reducedMotion: "reduce",
    }),
    page = await context.newPage();
  page.on("pageerror", (e) => failures.push(scenario + ": " + e.message));
  await page.addInitScript(patch, fail);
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
  await expect(page.locator(".ln-header").first()).toBeVisible();
  await expect(page.locator(".ln-recent-purchases")).toBeVisible();
  await expect(page.locator(".ln-recent-purchases")).not.toContainText(
    "Consultando",
  );
  return page;
}
const sheet = "/personagens/mock-char-1";
const ledger = (page) => page.locator(".ln-ledger");
const lines = (page) => ledger(page).locator("li");
const bought = (page) => page.locator(".ln-recent-purchases");
const refund = (page) =>
  bought(page).getByRole("button", { name: /^Devolver/ });
const dialog = (page) => page.locator("dialog.ln-ui-dialog[open]");
const toast = (page, text, role = "status") =>
  expect(page.locator(`.ln-toast-live[role=${role}]`)).toContainText(text);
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
        if (el.matches("a,button") && el.getBoundingClientRect().height < 43.9)
          throw Error("Alvo de toque: " + el.textContent);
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
const shot = async (page, target, name, width) => {
  await target.evaluate((el) => el.scrollIntoView({ block: "start" }));
  await page.evaluate(() => scrollBy(0, -90));
  await page.screenshot({
    path: `${dir}/${name}-${width}.png`,
    animations: "disabled",
  });
};
const close = (page) => page.context().close();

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

  for (const width of [390, 1440])
    await section("extrato e paginação pelo teclado " + width, async () => {
      const page = await open(width, sheet, "c6_ledger");
      await expect(lines(page)).toHaveCount(10);
      await expect(lines(page).first()).toContainText("Comprou Escudo");
      await expect(lines(page).first()).toContainText("−10");
      await expect(ledger(page)).toContainText("Ajuste feito pela Guilda");
      await expect(
        ledger(page)
          .getByRole("link", { name: /A Patrulha Perdida/ })
          .first(),
      ).toHaveAttribute("href", "/contratos/mock-mission-5");
      await accessible(page, ".ln-ledger, .ln-recent-purchases");
      await assertViewport(page, "extrato " + width);
      await shot(page, ledger(page), "extrato", width);
      // Desligada: nada de devolução.
      await expect(bought(page)).not.toContainText(/devol/i);
      const more = ledger(page).getByRole("button", { name: "Ver mais" });
      for (const count of [20, 30, 40, 44]) {
        await more.focus();
        await page.keyboard.press("Enter");
        await expect(lines(page)).toHaveCount(count);
        await expect(
          lines(page).nth(count === 44 ? 40 : count - 10),
        ).toBeFocused();
      }
      await expect(more).toHaveCount(0);
      await expect(lines(page).last()).toContainText("Início do extrato");
      await expect(lines(page).last()).toContainText("Aldric Vale já tinha");
      const text = await lines(page).allTextContents();
      if (text.some((t) => /um item|um contrato/.test(t)))
        throw Error("Lançamento sem nome");
      await accessible(page, ".ln-ledger");
      await shot(page, lines(page).nth(41), "extrato-fim", width);
      await close(page);
    });

  await section("extrato vazio e queda verdadeira", async () => {
    let page = await open(390, "/personagens/mock-char-2", "c6_ledger");
    await expect(ledger(page)).toContainText("Nenhuma moeda mudou de mãos");
    await accessible(page, ".ln-ledger");
    await shot(page, ledger(page), "extrato-vazio", 390);
    await close(page);
    page = await open(390, sheet, "c6_ledger", { guild_ledger: 1 });
    await expect(ledger(page).getByRole("alert")).toContainText(
      "Não foi possível consultar o extrato",
    );
    await accessible(page, ".ln-ledger");
    const retry = ledger(page).getByRole("button", {
      name: "Tentar novamente",
    });
    await retry.click();
    await expect(lines(page)).toHaveCount(10);
    // Queda em "Ver mais": o que já foi lido fica na tela.
    await page.evaluate(() => (window.__fail.guild_ledger = 1));
    await ledger(page).getByRole("button", { name: "Ver mais" }).click();
    await expect(retry).toBeVisible();
    await expect(lines(page)).toHaveCount(10);
    await retry.click();
    await expect(lines(page)).toHaveCount(20);
    await close(page);
    page = await open(390, "/mercado", "c6_ledger", { guild_purchases: 1 });
    await expect(bought(page).getByRole("alert")).toBeVisible();
    await close(page);
  });

  for (const width of [390, 1440])
    await section("devolução ligada " + width, async () => {
      const page = await open(width, sheet, "c6_refund_on");
      await expect(refund(page)).toHaveCount(1);
      await expect(bought(page)).toContainText(/Faltam 1[89] horas/);
      await expect(bought(page)).toContainText("Devolvida em");
      await expect(lines(page).nth(1)).toContainText("Devolveu Minério");
      await expect(lines(page).nth(1)).toContainText("+30");
      await accessible(page, ".ln-recent-purchases");
      await assertViewport(page, "devolução " + width);
      await shot(page, bought(page), "devolucao", width);
      await refund(page).focus();
      await page.keyboard.press("Enter");
      await expect(dialog(page)).toContainText(/Aldric Vale recebe 10\sPO/);
      await expect(dialog(page)).toContainText("Escudo de carvalho");
      await accessible(page, "dialog.ln-ui-dialog[open]");
      await page.screenshot({
        path: `${dir}/devolucao-confirmar-${width}.png`,
      });
      await page.keyboard.press("Escape");
      await expect(dialog(page)).toHaveCount(0);
      await expect(refund(page)).toBeFocused();
      await page.keyboard.press("Enter");
      await dialog(page).getByRole("button", { name: "Devolver" }).focus();
      await page.keyboard.press("Enter");
      await toast(page, /Aldric Vale recebeu 10\sPO de volta/);
      await expect(refund(page)).toHaveCount(0);
      await expect(
        page.getByRole("heading", { name: "Compras recentes" }),
      ).toBeFocused();
      await expect(lines(page).first()).toContainText("Devolveu Escudo");
      await close(page);
    });

  await section("devolução recusada: o motivo aparece inteiro", async () => {
    for (const [scenario, reason] of [
      [
        "session",
        "Esta compra não pode ser devolvida: Aldric Vale teve uma sessão durante ou depois dela",
      ],
      ["missing_item", "O item não está mais na mochila de Aldric Vale"],
    ]) {
      const page = await open(390, sheet, "c6_refund_on_" + scenario);
      await refund(page).click();
      await dialog(page).getByRole("button", { name: "Devolver" }).click();
      await toast(page, reason, "alert");
      await expect(refund(page)).toHaveCount(1);
      await close(page);
    }
  });

  const promise = "Dá para devolver em até 24 horas";
  const buy = async (page) => {
    await page.locator(".ln-r3-item").first().click();
    await page.getByRole("button", { name: /^Comprar por/ }).click();
    await expect(dialog(page)).toContainText("Adquirir");
  };
  for (const width of [390, 1440])
    await section("mercado com a devolução ligada " + width, async () => {
      const page = await open(width, "/mercado", "c6_refund_on");
      await expect(refund(page)).toHaveCount(1);
      await accessible(page, ".ln-recent-purchases");
      await assertViewport(page, "mercado " + width);
      await shot(page, bought(page), "mercado-compras", width);
      await buy(page);
      await expect(dialog(page)).toContainText(promise);
      await page.screenshot({ path: `${dir}/mercado-confirmar-${width}.png` });
      await dialog(page).getByRole("button", { name: "Comprar" }).click();
      await toast(page, "foi para a mochila");
      await expect(refund(page)).toHaveCount(2);
      await close(page);
    });

  await section(
    "desligada, com erro ou sem a migração: sem promessa",
    async () => {
      for (const [scenario, fail] of [
        ["c6_ledger"],
        ["c6_refund_on", { guild_features: 99 }],
        ["c6_no_migration"],
      ]) {
        const page = await open(390, "/mercado", scenario, fail);
        await buy(page);
        await expect(dialog(page)).not.toContainText(/devol/i);
        await dialog(page).getByRole("button", { name: "Comprar" }).click();
        await toast(page, "foi para a mochila");
        await expect(bought(page)).not.toContainText(/devol/i);
        await expect(page.locator(".ln-market [role=alert]")).toHaveCount(0);
        await close(page);
      }
      const page = await open(390, sheet, "c6_no_migration");
      await expect(bought(page).locator("li")).toHaveCount(1);
      await expect(page.getByText("Histórico de aventuras")).toBeVisible();
      await expect(ledger(page)).toHaveCount(0);
      await expect(page.locator(".ln-characters [role=alert]")).toHaveCount(0);
      await expect(bought(page)).not.toContainText(/devol/i);
      await shot(page, bought(page), "sem-migracao", 390);
      await close(page);
    },
  );

  await section("sem rolagem horizontal em 360", async () => {
    for (const path of [sheet, "/mercado"]) {
      const page = await open(360, path, "c6_refund_on");
      await assertViewport(page, path + " 360");
      await close(page);
    }
  });
} finally {
  await browser?.close();
  server.kill();
}
if (failures.length) {
  console.log("Falhas: " + failures.join("; "));
  process.exit(1);
}
console.log("Ciclo 6 (telas): tudo certo.");
