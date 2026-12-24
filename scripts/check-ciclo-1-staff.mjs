// Telas de staff: formulários com dados reais, avisos visíveis, painel e contraste.
// Outro Chromium: PLAYWRIGHT_CHROMIUM_PATH=/caminho node scripts/check-ciclo-1-staff.mjs
import { chromium, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { assertViewport } from "./check-round-2-widths.mjs";
const base = "http://127.0.0.1:4212",
  dir = "shots/ciclo-1-staff";
const server = spawn(
  process.execPath,
  [
    "node_modules/vite/bin/vite.js",
    "--host",
    "127.0.0.1",
    "--port",
    "4212",
    "--strictPort",
  ],
  { env: { ...process.env, VITE_MOCK: "1" }, stdio: "ignore" },
);
let browser;
try {
  await mkdir(dir, { recursive: true });
  for (let i = 0; i < 100; i++) {
    if (server.exitCode !== null) throw new Error("Porta 4212 ocupada.");
    try {
      if ((await fetch(base)).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  browser = await chromium.launch({
    args: ["--no-sandbox"],
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined,
  });
  const errors = [];
  const open = async (width, path, scenario, reducedMotion = "reduce") => {
    const page = await browser.newPage({
      viewport: { width, height: 900 },
      reducedMotion,
    });
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => {
      if (m.type() === "error") errors.push(m.text());
    });
    await page.goto(base + path + "?mock=" + scenario);
    await page.locator(".portal-banner").waitFor({ timeout: 30000 });
    await page.locator(".portal-loading").waitFor({ state: "hidden" });
    await page.evaluate(() => document.fonts.ready);
    return page;
  };
  const inView = (locator) =>
    locator.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return r.top >= 0 && r.bottom <= innerHeight && r.width > 0;
    });
  const box = (page, title) =>
    page.locator(".portal-form").filter({
      has: page.getByRole("heading", { name: title }),
    });
  const toast = async (page, role, text) => {
    const message = page.locator(`.ln-toast-live[role=${role}]`);
    await expect(message).toContainText(text);
    // Um único anúncio: o aviso antigo no topo da página não pode repetir.
    expect(await page.getByText(text, { exact: true }).count()).toBe(1);
    expect(await inView(page.locator(".ln-finish-toast"))).toBe(true);
  };
  const actions = (page, name) =>
    page.evaluate(
      (action) =>
        JSON.stringify(window.__guildMockActions).includes(`"${action}"`),
      name,
    );
  for (const width of [390, 1440]) {
    const shot = (page, name) =>
      page.screenshot({
        path: `${dir}/${name}-${width}.png`,
        animations: "disabled",
      });
    // 1. Créditos
    const adm = await open(width, "/admin", "admin");
    const credit = box(adm, "Definir créditos do ciclo atual");
    const balance = credit.locator("[name=balance]");
    await expect(balance).toHaveValue("20");
    await expect(credit).toContainText("Situação atual: 20 créditos.");
    await credit.locator("[name=owner_id]").selectOption("mock-gm");
    await expect(balance).toHaveValue("");
    await expect(credit).toContainText("nenhum crédito lançado neste ciclo");
    await credit.scrollIntoViewIfNeeded();
    await shot(adm, "admin-sem-creditos");
    await credit.locator("[name=owner_id]").selectOption("mock-player");
    await expect(balance).toHaveValue("20");
    await balance.fill("4");
    await credit.locator("[name=unlimited]").check();
    const save = credit.getByRole("button", { name: "Salvar saldo" });
    await save.click();
    const dialog = adm.locator("dialog[open]");
    await expect(dialog).toContainText(
      "Guilherme: de 20 créditos para plano ilimitado (saldo registrado: 4 créditos).",
    );
    await shot(adm, "admin-confirmar");
    await assertViewport(adm, "confirmação " + width);
    await dialog.getByRole("button", { name: "Voltar" }).click();
    await expect(dialog).toHaveCount(0);
    await expect(save).toBeFocused();
    expect(await actions(adm, "credit_set")).toBe(false);
    await expect(balance).toHaveValue("4");
    await save.click();
    await dialog.getByRole("button", { name: "Salvar saldo" }).click();
    await toast(adm, "status", "Saldo atualizado no ciclo atual.");
    expect(await actions(adm, "credit_set")).toBe(true);
    await expect(save).toBeFocused();
    await shot(adm, "admin-toast");
    // 2. Oferta
    const offer = box(adm, "Atualizar oferta e estoque");
    await offer.locator("[name=item_id]").selectOption("mock-item-2");
    await expect(offer.locator("[name=stock]")).toHaveValue("7");
    await expect(offer.locator("[name=discount]")).toHaveValue("10");
    await offer.getByRole("button", { name: "Salvar oferta" }).click();
    await toast(adm, "status", "Alteração registrada.");
    await expect(offer.locator("[name=item_id]")).toHaveValue("mock-item-2");
    await assertViewport(adm, "admin " + width);
    await adm.close();
    // 2b. Alguém reserva ou compra durante a edição: recusa, valor recarregado
    // e a segunda tentativa grava.
    const race = await open(width, "/admin", "admin_conflict");
    const lastBody = (name) =>
      race.evaluate(
        (action) =>
          window.__guildMockActions.filter((x) => x.a === action).at(-1).b,
        name,
      );
    const wallet = box(race, "Definir créditos do ciclo atual");
    const confirmCredit = async () => {
      await wallet.locator("[name=balance]").fill("6");
      await wallet.getByRole("button", { name: "Salvar saldo" }).click();
      await race
        .locator("dialog[open]")
        .getByRole("button", { name: "Salvar saldo" })
        .click();
    };
    await confirmCredit();
    await toast(
      race,
      "alert",
      "O saldo mudou enquanto você editava. Confira o valor atual e tente de novo.",
    );
    expect(await lastBody("credit_set")).toMatchObject({
      expected_balance: 20,
      expected_unlimited: false,
    });
    await expect(wallet).toContainText("Situação atual: 19 créditos.");
    await expect(wallet.locator("[name=balance]")).toHaveValue("19");
    await shot(race, "admin-conflito");
    await confirmCredit();
    await expect(wallet).toContainText("Situação atual: 6 créditos.");
    await wallet.locator("[name=owner_id]").selectOption("mock-gm");
    await confirmCredit();
    await expect(wallet).toContainText("Situação atual: 6 créditos.");
    expect(await lastBody("credit_set")).toMatchObject({
      expected_balance: null,
      expected_unlimited: null,
    });
    const stock = box(race, "Atualizar oferta e estoque");
    await stock.locator("[name=item_id]").selectOption("mock-item-2");
    await stock.locator("[name=stock]").fill("30");
    await stock.getByRole("button", { name: "Salvar oferta" }).click();
    await toast(
      race,
      "alert",
      "O estoque mudou enquanto você editava. Confira o valor atual e tente de novo.",
    );
    expect(await lastBody("item_offer")).toMatchObject({ expected_stock: 7 });
    await expect(stock.locator("[name=stock]")).toHaveValue("6");
    await stock.locator("[name=stock]").fill("30");
    await stock.getByRole("button", { name: "Salvar oferta" }).click();
    await toast(race, "status", "Alteração registrada.");
    await expect(stock.locator("[name=item_id] option:checked")).toContainText(
      "estoque 30",
    );
    await assertViewport(race, "conflito " + width);
    await race.close();

    // 4–6. Sala dos Mestres
    const gm = await open(width, "/mestres", "admin");
    const ratios = await gm.evaluate(() => {
      const rgb = (c) => c.match(/[\d.]+/g).map(Number);
      const lum = (c) => {
        const [r, g, b] = c
          .slice(0, 3)
          .map((v) => v / 255)
          .map((v) =>
            v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4,
          );
        return 0.2126 * r + 0.7152 * g + 0.0722 * b;
      };
      const card = document.querySelector(".contract-paper");
      const style = getComputedStyle(card);
      if (style.backgroundImage !== "none") throw new Error("Fundo com imagem");
      const back = lum(rgb(style.backgroundColor));
      return [
        ".contract-letterhead",
        ".portal-meta span",
        ".contract-seats span",
      ].map((s) => {
        const fore = lum(rgb(getComputedStyle(card.querySelector(s)).color));
        const [hi, lo] = fore > back ? [fore, back] : [back, fore];
        return [s, +((hi + 0.05) / (lo + 0.05)).toFixed(2)];
      });
    });
    console.log(width, "contraste", JSON.stringify(ratios));
    for (const [selector, ratio] of ratios)
      if (ratio < 4.5) throw new Error(selector + " " + ratio);
    const cards = gm.locator(".contract-paper");
    await cards.first().scrollIntoViewIfNeeded();
    await shot(gm, "mestre-cartoes");
    const region = gm.locator(
      "[role=region][aria-label^='Gerenciar contrato']",
    );
    const reach = async (page, panel) => {
      await expect(panel).toBeFocused();
      await expect
        .poll(() => panel.evaluate((el) => el.getBoundingClientRect().top))
        .toBeLessThan(300);
      const [top, header] = await panel.evaluate((el) => [
        el.getBoundingClientRect().top,
        document.querySelector(".ln-header").getBoundingClientRect().bottom,
      ]);
      console.log(width, "painel em", top, "cabeçalho até", header);
      if (top < header) throw new Error("Painel atrás do cabeçalho");
    };
    // Futuro: tem edição/cancelamento, e o encerramento fica bloqueado com motivo.
    const future = await cards.evaluateAll((all) =>
      all.findIndex((c) => c.textContent.includes("A Ponte das Sombras")),
    );
    const manage = cards
      .nth(future)
      .getByRole("button", { name: "Gerenciar contrato" });
    await manage.click();
    await reach(gm, region);
    await shot(gm, "mestre-painel");
    const close = box(gm, /^Encerrar — /);
    const end = close.getByRole("button");
    await expect(end).toHaveText("Confirmar encerramento e recompensas");
    await expect(end).toBeDisabled();
    await expect(end).toHaveAccessibleDescription(/^Bloqueado até a sessão/);
    await expect(gm.getByText("Processando…")).toHaveCount(0);
    await end.scrollIntoViewIfNeeded();
    await shot(gm, "mestre-bloqueado");
    // O mesmo contrato, de novo, pelo teclado.
    await manage.focus();
    await manage.press("Enter");
    await reach(gm, region);
    await assertViewport(gm, "mestres " + width);
    await gm.close();
    // 3 e 6. Contrato já iniciado: encerramento liberado, e a recusa do servidor
    // aparece na tela mesmo com a página rolada.
    const past = await open(width, "/mestres", "r4_gm_reward");
    await past
      .locator(".contract-paper")
      .filter({ hasText: "A Torre Afundada" })
      .getByRole("button", { name: "Gerenciar contrato" })
      .click();
    const report = box(past, /^Encerrar — /);
    await report.locator("[name=narrative]").fill("A torre caiu.");
    for (const present of await report.getByLabel("Presente").all())
      await present.check();
    await report.getByRole("button").click();
    await past
      .locator("dialog[open]")
      .getByRole("button", { name: "Confirmar" })
      .click();
    await toast(
      past,
      "alert",
      "Você não pode registrar recompensa do próprio personagem",
    );
    await expect(report.locator("[name=narrative]")).toHaveValue(
      "A torre caiu.",
    );
    await shot(past, "mestre-erro");
    await past.close();
    // 5. Com movimento permitido, a rolagem suave também chega ao painel.
    const smooth = await open(width, "/mestres", "admin", "no-preference");
    await smooth
      .locator(".contract-paper")
      .nth(future)
      .getByRole("button", { name: "Gerenciar contrato" })
      .click();
    await reach(
      smooth,
      smooth.locator("[role=region][aria-label^='Gerenciar']"),
    );
    // Trocar de contrato não leva o relato escrito para o outro encerramento.
    const narrative = box(smooth, /^Encerrar — /).locator("[name=narrative]");
    await narrative.fill("Relato do primeiro contrato.");
    const others = smooth
      .locator(".contract-paper")
      .getByRole("button", { name: "Gerenciar contrato" });
    const title = await box(smooth, /^Encerrar — /)
      .getByRole("heading")
      .innerText();
    for (let i = 0; i < (await others.count()); i++) {
      await others.nth(i).click();
      if (
        (await box(smooth, /^Encerrar — /)
          .getByRole("heading")
          .innerText()) !== title
      )
        break;
    }
    await expect(
      box(smooth, /^Encerrar — /).getByRole("heading"),
    ).not.toHaveText(title);
    await expect(narrative).toHaveValue("");
    await smooth.close();
  }
  if (errors.length) throw new Error("Erros no console:\n" + errors.join("\n"));
  console.log("Ciclo 1, staff: tudo certo.");
} finally {
  await browser?.close();
  server.kill();
}
