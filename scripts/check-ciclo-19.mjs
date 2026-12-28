// Ciclo 19: ouro do mestre, lançamento manual, Biblioteca do Super ADM e Mural de Boatos.
// Uso: PLAYWRIGHT_BROWSERS_PATH=... node scripts/check-ciclo-19.mjs
import { chromium, expect as baseExpect } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { assertViewport } from "./check-round-2-widths.mjs";
const expect = baseExpect.configure({ timeout: 8000 });
const port = "4819",
  base = "http://127.0.0.1:" + port,
  dir = process.env.SHOTS_DIR || "shots/ciclo-19";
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
async function open(width, path, scenario, ready, motion = "reduce") {
  const context = await browser.newContext({
      viewport: { width, height: 900 },
      reducedMotion: motion,
    }),
    page = await context.newPage();
  page.on("pageerror", (e) => failures.push("página: " + e.message));
  await page.goto(base + path + "?mock=" + scenario);
  await expect(page.locator(ready).first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  return page;
}
const shot = (page, name, width, fullPage = false) =>
  page.screenshot({ path: `${dir}/${name}-${width}.png`, fullPage });
const sent = (page, action) =>
  page.evaluate(
    (a) => window.__guildMockActions.filter((x) => x.a === a).map((x) => x.b),
    action,
  );
/** Contraste mínimo de 4,5:1 do texto dentro do seletor, sobre o fundo sólido mais próximo. */
const contrast = (page, selector) =>
  page.locator(selector).evaluateAll((all) => {
    const rgb = (c) => c.match(/[\d.]+/g).map(Number);
    const lum = ([r, g, b]) =>
      [r, g, b]
        .map((v) => v / 255)
        .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
        .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
    const worst = [];
    for (const root of all)
      for (const el of root.querySelectorAll("h3, p, span, small, button")) {
        if (!el.textContent.trim() || !el.getClientRects().length) continue;
        const style = getComputedStyle(el);
        // O papel do bilhete é um degradê: vale o tom mais escuro (--ln-paper-2).
        const paper = getComputedStyle(root).getPropertyValue("--ln-paper-2");
        let bg = style.backgroundColor;
        for (let p = el; p && rgb(bg)[3] === 0; p = p.parentElement)
          bg = getComputedStyle(p).backgroundColor;
        if (!bg || bg === "rgba(0, 0, 0, 0)" || el.closest(".ln-board-note"))
          bg =
            el.closest(".ln-ui-button:not(:disabled)") &&
            getComputedStyle(el.closest(".ln-ui-button")).backgroundColor !==
              "rgba(0, 0, 0, 0)"
              ? getComputedStyle(el.closest(".ln-ui-button")).backgroundColor
              : paper;
        const toRgb = (c) => {
          if (c.trim().startsWith("#")) {
            const h = c.trim().slice(1);
            return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
          }
          return rgb(c);
        };
        const a = lum(toRgb(style.color)),
          b = lum(toRgb(bg)),
          ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
        if (ratio < 4.5)
          worst.push(
            el.textContent.trim().slice(0, 30) + " " + ratio.toFixed(2),
          );
      }
    if (worst.length) throw Error("Contraste: " + worst.join(" | "));
  });
const tall = (page, selector) =>
  page.locator(selector).evaluateAll((all) => {
    for (const el of all) {
      const r = el.getBoundingClientRect();
      if (r.width && r.height < 44)
        throw Error("Alvo de toque: " + el.textContent + " " + r.height);
    }
  });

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
  // Aquece o Vite.
  await (await open(1440, "/boatos", "r3", ".ln-board")).context().close();

  for (const width of [360, 390, 1440])
    await section("mural " + width, async () => {
      const page = await open(
        width,
        "/boatos",
        "r3_super_admin",
        ".ln-board-note",
      );
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(
        "Mural de Boatos",
      );
      await expect(page.locator(".ln-board-stamp").first()).toBeVisible();
      await expect(page.locator(".ln-board-sign").first()).toContainText("—");
      // Os bilhetes ficam inclinados, mesmo sem movimento.
      const angles = await page
        .locator(".ln-board-note")
        .evaluateAll((all) => all.map((x) => getComputedStyle(x).rotate));
      if (!angles.some((a) => a !== "none" && a !== "0deg"))
        throw Error("Sem inclinação: " + angles);
      await contrast(page, ".ln-board-note");
      await tall(page, ".ln-board-note .ln-ui-button");
      await assertViewport(page, "mural " + width);
      if (width !== 360) await shot(page, "mural", width, true);
      await page.context().close();
    });

  await section("mural: teclado e carimbo do Super ADM", async () => {
    const page = await open(390, "/boatos", "r3_super_admin", ".ln-board-note");
    const note = page
      .locator(".ln-board-note")
      .filter({ hasText: "Luzes na colina" });
    const confirm = note.getByRole("button", { name: "Confirmar" });
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press("Tab");
      if (await confirm.evaluate((el) => el === document.activeElement)) break;
    }
    await expect(confirm).toBeFocused();
    const ring = await confirm.evaluate(
      (el) => getComputedStyle(el).outlineStyle,
    );
    if (ring === "none") throw Error("Foco sem contorno");
    await page.keyboard.press("Enter");
    await expect(note.locator(".ln-board-stamp")).toHaveText(/Confirmado/);
    // Sem movimento: o bilhete não se desloca ao receber foco.
    expect(await note.evaluate((el) => getComputedStyle(el).translate)).toBe(
      "none",
    );
    await page.context().close();
  });

  await section("mural: realce só com movimento permitido", async () => {
    const page = await open(
      1440,
      "/boatos",
      "r3",
      ".ln-board-note",
      "no-preference",
    );
    const note = page.locator(".ln-board-note").first();
    await note.hover();
    await expect
      .poll(() => note.evaluate((el) => getComputedStyle(el).translate))
      .toBe("0px -2px");
    await page.context().close();
  });

  await section("Biblioteca: a ADM lê e não escreve", async () => {
    const adm = await open(1440, "/biblioteca", "admin", ".ln-r3-lore-list a");
    await expect(adm.getByRole("button", { name: "Novo verbete" })).toHaveCount(
      0,
    );
    await adm.locator(".ln-r3-lore-list a").first().click();
    await expect(
      adm.getByRole("button", { name: "Editar verbete" }),
    ).toHaveCount(0);
    await adm.context().close();
    const boss = await open(
      1440,
      "/biblioteca",
      "super_admin",
      ".ln-r3-lore-list a",
    );
    await expect(
      boss.getByRole("button", { name: "Novo verbete" }),
    ).toHaveCount(1);
    await boss.context().close();
  });

  for (const width of [360, 390, 1440])
    await section("lançamento manual " + width, async () => {
      const page = await open(
        width,
        "/admin",
        "c19_admin",
        ".portal-admin-grid",
      );
      const form = page.locator("section").filter({
        has: page.getByRole("heading", {
          name: "Lançamento manual de ouro e PEG",
        }),
      });
      await expect(form).toBeVisible();
      await form.getByLabel("Buscar personagem pelo nome").fill("corvo");
      await expect(form).toContainText("1 personagem encontrado");
      await expect(form).toContainText("Ayla Corvoterra tem 40 PO e 0 PEG");
      await form.getByLabel("Ouro (PO)").fill("-50");
      await form
        .getByLabel("Motivo (o jogador vai ler)")
        .fill("Prêmio do torneio");
      await form.getByRole("button", { name: "Conferir lançamento" }).click();
      await expect(form.getByRole("alert")).toContainText(
        "não dá para tirar 50 PO",
      );
      await form.getByLabel("Ouro (PO)").fill("12,5");
      await form.getByLabel("PEG").fill("6");
      await tall(
        page,
        ".ln-manage button, .ln-manage input, .ln-manage select",
      );
      await assertViewport(page, "lançamento " + width);
      if (width !== 360) {
        await form.scrollIntoViewIfNeeded();
        await shot(page, "lancamento", width);
      }
      await form.getByRole("button", { name: "Conferir lançamento" }).click();
      const dialog = page.getByRole("dialog");
      await expect(dialog).toContainText(
        "Ouro: de 40 PO para 52,5 PO (+12,5 PO)",
      );
      await expect(dialog).toContainText("PEG: de 0 para 6 (+6)");
      await expect(dialog).toContainText("pode evoluir para o nível 2");
      await assertViewport(page, "resumo do lançamento " + width);
      if (width !== 360) await shot(page, "lancamento-resumo", width);
      await dialog.getByRole("button", { name: "Lançar" }).click();
      await expect(
        page.getByText("Lançamento feito em Ayla Corvoterra."),
      ).toBeVisible();
      const [body] = await sent(page, "ledger_adjust");
      expect(body).toEqual({
        character_id: "mock-c19-char-ayla",
        gold_cp: 1250,
        peg: 6,
        reason: "Prêmio do torneio",
        expected_gold_cp: 4000,
        expected_peg: 0,
      });
      await expect(form).toContainText("Ayla Corvoterra tem 52,5 PO e 6 PEG");
      await page.context().close();
    });

  await section(
    "lançamento manual: o mestre não vê; banco antigo esconde",
    async () => {
      const old = await open(
        1440,
        "/admin",
        "c19_no_migration",
        ".portal-admin-grid",
      );
      await expect(
        old.getByText("Lançamento manual de ouro e PEG"),
      ).toHaveCount(0);
      await old.context().close();
      const gm = await open(1440, "/admin", "gm", "main");
      await expect(gm.getByText("Lançamento manual de ouro e PEG")).toHaveCount(
        0,
      );
      await gm.context().close();
    },
  );

  for (const width of [390, 1440])
    await section("encerrar: ouro sem marcar antes " + width, async () => {
      const page = await open(width, "/mestres", "c4_gm", ".contract-paper");
      await page
        .getByRole("button", { name: "Resolver A Vigília que Não Houve" })
        .click();
      const ayla = page.getByRole("group", { name: "Ayla", exact: true }),
        bento = page.getByRole("group", { name: "Bento", exact: true });
      await expect(page.getByText(/Para dar ouro ou PEG,/)).toBeVisible();
      await ayla.getByLabel("Ouro (PO)").fill("15");
      await expect(ayla.getByLabel("Presente")).toBeChecked();
      await bento.getByLabel("Ausente").check();
      await bento.getByLabel("Ouro (PO)").fill("3");
      await expect(bento.getByLabel("Ausente")).toBeChecked();
      await expect(bento).toContainText("Ausente não recebe PEG nem ouro");
      await assertViewport(page, "encerrar " + width);
      await ayla.scrollIntoViewIfNeeded();
      await shot(page, "encerrar", width);
      await page.context().close();
    });

  await section("encerrar: travado até a sessão, com a data", async () => {
    const page = await open(390, "/mestres", "c16_gm", ".contract-paper");
    await page
      .getByRole("button", { name: "Gerenciar contrato" })
      .first()
      .click();
    const blocked = page.getByText(
      /Encerramento travado até a sessão começar: \w{3}, \d+ \w{3}/,
    );
    await expect(blocked).toBeVisible();
    await blocked.scrollIntoViewIfNeeded();
    await shot(page, "encerrar-travado", 390);
    await page.context().close();
  });
} catch (e) {
  failures.push(e.message);
} finally {
  await browser?.close();
  server.kill();
}
if (failures.length) {
  console.log("\nFalhas:\n" + failures.join("\n"));
  process.exit(1);
}
console.log("\nCiclo 19: tudo certo.");
