// Ciclo 23, mesa: rolagem pela ficha (teclado, escolha do modo, conta na linha), efeitos entre
// personagens, crítico e dano, animação dos dados (movimento reduzido e o interruptor),
// mestre e banco sem a migração. Sem rolagem horizontal em 360, 390 e 1440.
import { chromium, expect as baseExpect } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
const expect = baseExpect.configure({ timeout: 6000 });
const port = "4793",
  base = "http://127.0.0.1:" + port,
  dir = process.env.SHOTS_DIR || "shots/ciclo-23";
mkdirSync(dir, { recursive: true });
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
let browser;
async function open(
  width,
  { scenario = "c23_table", gm = false, motion = "reduce", height = 900 } = {},
) {
  const context = await browser.newContext({
    viewport: { width, height },
    reducedMotion: motion,
  });
  const page = await context.newPage();
  page.on("pageerror", (e) => failures.push(e.message));
  await page.goto(
    base + "/mesa/mock-mission-1?mock=" + scenario + (gm ? "&modo=gm" : ""),
  );
  await expect(page.locator(".vtt-token").first()).toBeVisible();
  if (width <= 650)
    await page.getByRole("button", { name: /Dados e chat/ }).click();
  return page;
}
const fits = async (page) =>
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth - innerWidth,
    ),
  ).toBeLessThanOrEqual(0);
// O servidor aceita uma rolagem por segundo por pessoa.
const breathe = (page) => page.waitForTimeout(1050);
const lastLine = (page) => page.locator(".vtt-rolls > div").first();
try {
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
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined,
  });

  for (const width of [360, 390, 1440])
    await section(
      `sem rolagem horizontal em ${width} (dados, ficha e efeitos)`,
      async () => {
        const page = await open(width);
        await expect(page.locator(".ln-sheet-rolls")).toBeVisible();
        for (const tab of [
          "Testes",
          "Perícias",
          "Resistências",
          "Ataques",
          "Magias",
        ]) {
          await page
            .locator(".ln-roll-tabs")
            .getByRole("button", { name: tab, exact: true })
            .click();
          await fits(page);
        }
        if (width <= 650)
          await page.getByRole("button", { name: /^Ficha/ }).click();
        await page.getByRole("button", { name: "Aplicar efeito" }).click();
        await page.getByLabel(/Bênção/).check();
        await fits(page);
        if (width !== 360)
          await page.screenshot({
            path: `${dir}/efeitos-${width}.png`,
            fullPage: true,
          });
        if (width <= 650)
          await page.getByRole("button", { name: /Dados e chat/ }).click();
        await page
          .locator(".ln-roll-tabs")
          .getByRole("button", { name: "Testes", exact: true })
          .click();
        await page
          .getByRole("button", { name: /Sabedoria/ })
          .first()
          .click();
        await page.getByRole("button", { name: "Normal", exact: true }).click();
        await expect(lastLine(page)).toContainText("Teste de Sabedoria");
        await fits(page);
        if (width !== 360)
          await page.screenshot({
            path: `${dir}/dados-${width}.png`,
            fullPage: true,
          });
        await page.context().close();
      },
    );

  await section(
    "ficha rápida: a CA e a iniciativa são as das rolagens; o foco volta ao botão",
    async () => {
      const page = await open(1440);
      const stats = page.locator(".vtt-sheet-stats");
      await expect(stats).toContainText("CA16");
      await expect(stats).toContainText("Iniciativa+0");
      await page.getByRole("button", { name: "Aplicar efeito" }).click();
      await page.getByLabel(/Escudo da Fé/).check();
      await page
        .locator("form, .ln-effect-form")
        .getByLabel(/Aldric/)
        .check();
      await page
        .getByRole("button", { name: /^Aplicar/ })
        .last()
        .click();
      await expect(stats).toContainText("CA18");
      const button = page.getByRole("button", { name: /Sabedoria/ }).first();
      await button.focus();
      await page.keyboard.press("Enter");
      await page.keyboard.press("Escape");
      await expect(button).toBeFocused();
      await page.keyboard.press("Enter");
      await page.keyboard.press("Enter");
      await expect(lastLine(page)).toContainText("Teste de Sabedoria");
      await expect(button).toBeFocused();
      await page.context().close();
    },
  );

  await section(
    "teclado: aba, perícia, escolha com foco em Normal, Esc cancela, conta na linha",
    async () => {
      const page = await open(1440);
      const tabs = page.locator(".ln-roll-tabs");
      await tabs.getByRole("button", { name: "Perícias", exact: true }).focus();
      await page.keyboard.press("Enter");
      await expect(
        tabs.getByRole("button", { name: "Perícias", exact: true }),
      ).toHaveAttribute("aria-pressed", "true");
      const insight = page
        .locator(".ln-roll-list")
        .getByRole("button", { name: /Intuição/ });
      await expect(insight).toContainText("+5");
      await insight.focus();
      await page.keyboard.press("Enter");
      const picker = page.locator(".ln-mode-picker");
      await expect(picker).toBeVisible();
      await expect(
        picker.getByRole("button", { name: "Normal", exact: true }),
      ).toBeFocused();
      await page.keyboard.press("Escape");
      await expect(picker).toHaveCount(0);
      await expect(page.locator(".vtt-rolls > div")).toHaveCount(0);
      await insight.focus();
      await page.keyboard.press("Enter");
      await expect(
        picker.getByRole("button", { name: "Normal", exact: true }),
      ).toBeFocused();
      await page.keyboard.press("Enter");
      await expect(lastLine(page)).toContainText("Teste de Intuição");
      await expect(lastLine(page).locator(".ln-roll-math")).toHaveText(
        /^1d20 \(\d+\) \+ 3 SAB \+ 2 prof = \d+$/,
      );
      await expect(page.locator(".ln-dice-tray")).toContainText(
        "Teste de Intuição",
      );
      // Furtividade com cota de escamas: o aviso vem antes; vantagem anula.
      await breathe(page);
      await page
        .locator(".ln-roll-list")
        .getByRole("button", { name: /Furtividade/ })
        .click();
      await expect(page.locator(".ln-mode-hint")).toHaveText(
        "Já vem com desvantagem: Armadura.",
      );
      await page.getByRole("button", { name: "Vantagem", exact: true }).click();
      await expect(lastLine(page)).toContainText(
        "vantagem e desvantagem se anulam",
      );
      await breathe(page);
      await page
        .locator(".ln-roll-list")
        .getByRole("button", { name: /Furtividade/ })
        .click();
      await page.getByRole("button", { name: "Normal", exact: true }).click();
      await expect(lastLine(page)).toContainText("com desvantagem");
      await expect(lastLine(page).locator(".ln-roll-math")).toHaveText(
        /^2d20, menor \(\d+, \d+\)/,
      );
      await page.context().close();
    },
  );

  await section(
    "efeito: Bênção em dois, marca no boneco e na lista, entra no ataque; crítico e dano uma vez",
    async () => {
      const page = await open(1440);
      await page.getByRole("button", { name: "Aplicar efeito" }).click();
      await page.getByLabel(/Bênção/).check();
      await page.getByRole("checkbox", { name: "Aldric Vale" }).check();
      await page.getByRole("checkbox", { name: "Mira" }).check();
      await expect(
        page.locator(".ln-effect-form legend").filter({ hasText: "Alvos" }),
      ).toHaveText("Alvos (2 de 3)");
      await page.getByRole("button", { name: "Aplicar", exact: true }).click();
      await expect(page.locator(".ln-effect-list")).toContainText("Bênção");
      await expect(page.locator(".ln-effect-list")).toContainText(
        "de Aldric Vale",
      );
      await expect(page.locator(".ln-token-fx")).toHaveCount(2);
      await expect(
        page
          .getByRole("button", { name: /^Mira, com 1 efeito|^Mira/ })
          .or(page.getByRole("img", { name: /Mira, com 1 efeito/ })),
      ).toHaveCount(1);
      await expect(
        page.locator(".vtt-roster").filter({ hasText: "Mira" }),
      ).toContainText("1 efeito");
      await page.evaluate(() => (window.__guildMockDice = [20]));
      await page
        .locator(".ln-roll-tabs")
        .getByRole("button", { name: "Ataques", exact: true })
        .click();
      await page.getByRole("button", { name: /Atacar \+4/ }).click();
      await page.getByRole("button", { name: "Normal", exact: true }).click();
      await expect(lastLine(page)).toContainText("Ataque — Maça");
      await expect(lastLine(page)).toContainText("Crítico!");
      await expect(lastLine(page).locator(".ln-roll-math")).toHaveText(
        /^1d20 \(20\) \+ 2 FOR \+ 2 prof \+ 1d4 Bênção \(\d\) = \d+$/,
      );
      await expect(page.locator(".ln-die.is-crit")).toHaveCount(1);
      await page.screenshot({ path: `${dir}/critico-1440.png` });
      await breathe(page);
      await page
        .locator(".ln-dice-tray")
        .getByRole("button", { name: /Rolar dano \(crítico/ })
        .click();
      await expect(lastLine(page)).toContainText("Dano crítico — Maça");
      await expect(lastLine(page).locator(".ln-roll-math")).toHaveText(
        /^2d6 \(\d, \d\) \+ 2 FOR = \d+$/,
      );
      await expect(
        page.locator(".vtt-rolls").getByRole("button", { name: "Rolar dano" }),
      ).toHaveCount(0);
      // Retirar o efeito (quem aplicou).
      await page
        .getByRole("button", { name: "Retirar Bênção de Aldric Vale" })
        .click();
      await expect(page.locator(".ln-token-fx")).toHaveCount(1);
      // Magia de cura com círculo acima.
      await page
        .locator(".ln-roll-tabs")
        .getByRole("button", { name: "Magias", exact: true })
        .click();
      await page.getByLabel("Círculo de Curar Ferimentos").selectOption("2");
      await breathe(page);
      await page
        .locator(".ln-roll-spell")
        .filter({ hasText: "Curar Ferimentos" })
        .getByRole("button", { name: "Curar" })
        .click();
      await expect(lastLine(page)).toContainText(
        "Cura — Curar Ferimentos (2º círculo)",
      );
      await expect(
        page
          .locator(".ln-roll-spell")
          .filter({ hasText: "Infligir Ferimentos" })
          .getByRole("button"),
      ).toBeDisabled();
      await page.context().close();
    },
  );

  await section(
    "animação: gira e cai no número; movimento reduzido só esmaece; interruptor desliga e é lembrado",
    async () => {
      const page = await open(1440, { motion: "no-preference" });
      await page.getByRole("button", { name: "d20", exact: true }).click();
      const die = page.locator(".ln-dice-tray .ln-die");
      await expect(die).toHaveClass(/is-landing/);
      expect(
        await die
          .locator(".ln-die-glyph")
          .evaluate((e) => getComputedStyle(e).animationName),
      ).toBe("ln-die-tumble");
      const ms = await die
        .locator(".ln-die-glyph")
        .evaluate(
          (e) => parseFloat(getComputedStyle(e).animationDuration) * 1000,
        );
      expect(ms).toBeLessThanOrEqual(700);
      await page.screenshot({ path: `${dir}/animacao-1440.png` });
      await page.getByLabel("Animação dos dados").uncheck();
      await breathe(page);
      await page.getByRole("button", { name: "d20", exact: true }).click();
      await expect(die).toHaveClass(/is-still/);
      expect(
        await die
          .locator(".ln-die-glyph")
          .evaluate((e) => getComputedStyle(e).animationName),
      ).toBe("none");
      await page.reload();
      await expect(page.getByLabel("Animação dos dados")).not.toBeChecked();
      await page.context().close();
      const calm = await open(1440, { motion: "reduce" });
      await calm.getByRole("button", { name: "d20", exact: true }).click();
      const still = calm.locator(".ln-dice-tray .ln-die");
      await expect(still).toHaveClass(/is-landing/);
      expect(
        await still
          .locator(".ln-die-glyph")
          .evaluate((e) => getComputedStyle(e).animationName),
      ).toBe("none");
      expect(
        await still
          .locator(".ln-die-value")
          .evaluate((e) => getComputedStyle(e).animationName),
      ).toBe("ln-die-show");
      await calm.context().close();
    },
  );

  await section(
    "mestre: rola por outra ficha e cria efeito próprio",
    async () => {
      const page = await open(1440, { scenario: "c23_gm", gm: true });
      await page.locator(".vtt-roster").filter({ hasText: "Mira" }).click();
      await expect(page.locator(".ln-sheet-rolls")).toHaveAttribute(
        "aria-label",
        "Rolar pela ficha de Mira",
      );
      await page.getByRole("button", { name: "Aplicar efeito" }).click();
      await page.getByLabel(/Efeito do mestre/).check();
      await page.getByRole("textbox", { name: "Nome" }).fill("Perdição");
      await page.getByLabel("Dado nos ataques").selectOption("-1d4");
      await page.getByRole("checkbox", { name: "Mira" }).check();
      await page.getByRole("button", { name: "Aplicar", exact: true }).click();
      await expect(page.locator(".ln-effect-list")).toContainText("Perdição");
      await expect(page.locator(".ln-effect-list")).toContainText(
        "do Mestre · −1d4 em ataques",
      );
      await page
        .locator(".ln-roll-tabs")
        .getByRole("button", { name: "Ataques", exact: true })
        .click();
      await page.getByRole("button", { name: /Atacar \+5/ }).click();
      await page
        .getByRole("button", { name: "Desvantagem", exact: true })
        .click();
      await expect(lastLine(page)).toContainText("Mira (pelo Mestre)");
      await expect(lastLine(page).locator(".ln-roll-math")).toHaveText(
        /− 1d4 Perdição \(\d\)/,
      );
      await page.screenshot({ path: `${dir}/mestre-1440.png`, fullPage: true });
      await page.context().close();
    },
  );

  await section(
    "banco sem a migração: sem rolagem pela ficha, dado livre como antes",
    async () => {
      const page = await open(1440, { scenario: "c23_no_migration" });
      await expect(page.locator(".ln-sheet-rolls")).toHaveCount(0);
      await expect(page.locator(".ln-effects")).toHaveCount(0);
      await page.getByLabel("Modificador").fill("3");
      await page.getByRole("button", { name: "d20", exact: true }).click();
      await expect(page.locator(".vtt-rolls")).toContainText("1d20 + 3");
      await page.context().close();
    },
  );
} finally {
  await browser?.close();
  server.kill();
}
if (failures.length) {
  console.log(
    "\n" + failures.length + " falha(s):\n- " + failures.join("\n- "),
  );
  process.exit(1);
}
console.log("\nCiclo 23: tudo certo.");
