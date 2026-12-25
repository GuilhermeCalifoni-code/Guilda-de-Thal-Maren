import { chromium, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { assertViewport } from "./check-round-2-widths.mjs";
const base = "http://127.0.0.1:4184",
  dir = "shots/rodada-4-b";
const server = spawn(
  process.execPath,
  [
    "node_modules/vite/bin/vite.js",
    "--host",
    "127.0.0.1",
    "--port",
    "4184",
    "--strictPort",
  ],
  { env: { ...process.env, VITE_MOCK: "1" }, stdio: "ignore" },
);
let browser;
try {
  await mkdir(dir, { recursive: true });
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(base)).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  browser = await chromium.launch({ args: ["--no-sandbox"] });
  const errors = [];
  const make = async (width = 1440, height = 900) => {
    const page = await browser.newPage({
      viewport: { width, height },
      reducedMotion: "reduce",
    });
    page.on("pageerror", (e) => {
      errors.push(e.message);
      console.log("PAGE ERROR", page.url(), e.stack);
    });
    page.on("requestfailed", (r) => {
      if (!r.failure()?.errorText.includes("ABORTED"))
        console.log("REQUEST FAILED", r.url(), r.failure());
    });
    return page;
  };
  const go = async (page, path, scenario, selector = ".ln-header") => {
    await page.goto(
      base + path + (path.includes("?") ? "&" : "?") + "mock=" + scenario,
    );
    try {
      await page.locator(selector).first().waitFor({ timeout: 10000 });
    } catch (e) {
      console.log(
        "Navegação repetida:",
        path,
        scenario,
        page.url(),
        (await page.locator("body").innerText()).slice(0, 300),
      );
      await page.goto(
        base + path + (path.includes("?") ? "&" : "?") + "mock=" + scenario,
      );
      await page.locator(selector).first().waitFor({ timeout: 10000 });
    }
    await page.locator(".portal-loading").waitFor({ state: "hidden" });
    await page.evaluate(() => document.fonts.ready);
  };
  const shot = async (page, name, fullPage = false) => {
    await page.screenshot({
      path: dir + "/" + name + ".png",
      fullPage,
      animations: "disabled",
    });
  };
  const keyClick = async (locator) => {
    await locator.focus();
    await locator.press("Enter");
  };
  const profile = async (page, scenario) => {
    await go(page, "/perfil", scenario, ".ln-profile");
    await expect(page.locator(".ln-profile-security")).toContainText(
      "Desligada",
    );
    await expect(page.locator(".ln-subscription-card")).toBeVisible();
    await expect(page.locator("footer")).toContainText("V0.17.1");
  };
  const page = await make();
  await profile(page, "r4_gm");
  const headMode = page.locator(".ln-mode-desktop");
  await expect(
    headMode.getByRole("button", { name: "Jogador", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await keyClick(headMode.getByRole("button", { name: "Mestre", exact: true }));
  await expect(page.locator(".ln-header-master")).toBeVisible();
  await expect(page.locator(".ln-toast-live[role=status]")).toContainText(
    "Modo mestre ativado",
  );
  await expect(page.locator(".ln-nav a")).toHaveText([
    "Sala dos Mestres",
    "Biblioteca",
    "Boatos",
    "Crônicas",
  ]);
  await expect(page).toHaveURL(/\/perfil/);
  await page.reload();
  await expect(page.locator(".ln-header-master")).toBeVisible();
  await page.locator("input#display-name").fill(" Mira da Lanterna ");
  await keyClick(page.getByRole("button", { name: "Salvar", exact: true }));
  await expect(page.locator(".ln-profile-person")).toContainText(
    "Mira da Lanterna",
  );
  await expect(page.locator(".ln-toast-live[role=status]")).toContainText(
    "Nome de exibição salvo",
  );
  await keyClick(page.getByRole("button", { name: "Menu da conta" }));
  await expect(page.locator(".ln-avatar-menu")).toContainText(
    "Mira da Lanterna",
  );
  await expect(page.locator(".ln-avatar-menu")).not.toContainText(
    "Sala dos Mestres",
  );
  await page.keyboard.press("Escape");
  await keyClick(
    page
      .locator(".ln-profile-mode-cards")
      .getByRole("button", { name: /Modo jogador/ }),
  );
  await expect(page.locator(".ln-header-master")).toHaveCount(0);
  await go(page, "/mestres", "r4_gm", ".portal-banner");
  await expect(page.locator(".ln-header-master")).toBeVisible();
  await go(page, "/biblioteca", "r4_gm", ".ln-r3-lore-list");
  await expect(page.locator(".ln-header-master")).toBeVisible();
  await go(page, "/mesa/mock-mission-1", "r4_gm", ".vtt-grid");
  await expect(page.locator(".ln-header")).toHaveCount(0);
  assertMode(
    await page.evaluate(() =>
      localStorage.getItem("thal-maren:modo:mock-player"),
    ),
    "master",
  );
  await page.getByRole("button", { name: /Sair da mesa/ }).click();
  await expect(page.locator(".ln-header-master")).toHaveCount(0);
  await expect(
    page
      .locator(".ln-mode-desktop")
      .getByRole("button", { name: "Jogador", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await go(page, "/perfil", "r4_gm", ".ln-profile");
  await keyClick(
    page.getByRole("button", { name: "Sair da conta", exact: true }),
  );
  await expect(page.locator("#guild-email")).toBeVisible();
  console.log(
    "Teclado: modo, persistência, nome, cabeçalho atualizado, saída e troca automática OK",
  );

  for (const scenario of [
    "r4_gm",
    "r4_gm_no_credits",
    "r4_gm_past_due",
    "admin",
    "super_admin",
  ]) {
    await profile(page, scenario);
    await expect(page.locator(".ln-subscription-card")).toContainText(
      "Plano Lendário",
    );
    await expect(page.locator(".ln-subscription-card")).toContainText(
      "Cortesia da Guilda",
    );
    await expect(page.locator(".ln-subscription-card")).toContainText(
      "Créditos ilimitados",
    );
    await expect(page.locator(".ln-credit-diamonds")).toHaveCount(0);
    await expect(page.locator(".ln-plan-credits")).not.toContainText(
      "Créditos bloqueados",
    );
    await expect(page.locator(".ln-subscription-card")).not.toContainText(
      /R\$|Pagamento em atraso|Ativa|Cancelada/,
    );
    await expect(page.locator(".ln-subscription-notice")).toHaveCount(0);
    await go(
      page,
      "/contratos/mock-mission-2",
      scenario,
      ".ln-contract-detail",
    );
    await expect(page.locator(".ln-contract-action")).toContainText(
      "Créditos ilimitados",
    );
    await expect(page.locator(".ln-contract-action button")).toBeEnabled();
    await expect(page.locator(".ln-subscription-notice")).toHaveCount(0);
  }
  await go(page, "/contratos/mock-mission-4", "r4_gm", ".ln-contract-detail");
  await expect(page.locator(".ln-contract-action button")).toHaveText(
    "Você mestra este contrato",
  );
  await expect(page.locator(".ln-contract-action button")).toBeDisabled();
  await expect(
    page.locator(".ln-contract-card").filter({ hasText: "A Torre Afundada" }),
  ).toContainText("Você mestra");
  await page.getByRole("link", { name: /Abrir no modo mestre/ }).click();
  await expect(page).toHaveURL(base + "/mestres");
  await expect(page.locator(".ln-header-master")).toBeVisible();
  console.log(
    "Staff: cortesia, ausência de créditos, past_due, contrato próprio e link de gestão OK",
  );
  await go(
    page,
    "/contratos/mock-mission-2",
    "r4_past_due",
    ".ln-contract-detail",
  );
  await expect(page.locator(".ln-contract-action button")).toHaveText(
    "Assinatura em atraso",
  );
  await expect(page.locator(".ln-contract-action button")).toBeDisabled();
  await expect(page.locator(".ln-subscription-notice")).toContainText(
    "Pagamento em atraso",
  );
  await go(
    page,
    "/contratos/mock-mission-1",
    "r4_past_due",
    ".ln-contract-detail",
  );
  await expect(page.locator(".ln-contract-action")).toContainText(
    "Cancelar reserva",
  );
  await expect(
    page.getByRole("link", { name: "Entrar na mesa", exact: true }),
  ).toBeVisible();
  await go(page, "/", "r4_past_due", ".ln-hall");
  await expect(page.locator(".ln-subscription-notice")).toContainText(
    "reservas que você já tem",
  );
  await expect(page.locator(".ln-next-table")).toContainText("Mestre Eridan");
  await go(
    page,
    "/contratos/mock-mission-2",
    "r4_canceled",
    ".ln-contract-detail",
  );
  await expect(page.locator(".ln-contract-action button")).toHaveText(
    "Assinatura cancelada",
  );
  await go(
    page,
    "/contratos/mock-mission-2",
    "r4_missing_subscription",
    ".ln-contract-detail",
  );
  await expect(page.locator(".ln-contract-action button")).toHaveText(
    "Assinatura inativa",
  );
  await go(page, "/mensagens", "r4_notices", ".ln-r3-message");
  await expect(page.locator(".ln-r3-message")).toHaveCount(8);
  await expect(
    page
      .locator(".ln-r3-message")
      .filter({ hasText: "Compra entregue" })
      .getByRole("link"),
  ).toHaveAttribute("href", "/personagens/mock-char-1");
  await expect(
    page
      .locator(".ln-r3-message")
      .filter({ hasText: "Aviso da Guilda" })
      .getByRole("link"),
  ).toHaveCount(0);
  await go(
    page,
    "/personagens/mock-char-1",
    "r4_notices",
    ".ln-character-record",
  );
  await expect(page.locator(".ln-recent-purchases li")).toHaveCount(10);
  await expect(page.locator(".ln-recent-purchases")).not.toContainText(
    "99,99 PO",
  );
  await go(page, "/cronicas", "r4_notices", ".ln-r3-chronicle-card");
  await expect(
    page.locator(".ln-r3-archive-stats").getByText("Interrompida"),
  ).toBeVisible();
  await expect(
    page
      .locator(".ln-r3-chronicle-card")
      .filter({ hasText: "A travessia interrompida" })
      .locator(".ln-r3-result-neutral"),
  ).toContainText("Interrompida");
  console.log(
    "Jogador: assinatura, reserva antiga, nomes, sete mensagens e fallback, 10 compras/char, crônica interrompida OK",
  );

  await page.close();
  for (const width of [360, 390, 1440]) {
    const p = await make(width, width === 1440 ? 900 : 844);
    for (const scenario of [
      "r4_player",
      "r4_gm",
      "r4_past_due",
      "r4_canceled",
      "r4_gm_past_due",
    ]) {
      await profile(p, scenario);
      const creditText = p.locator(".ln-plan-credits");
      const diamonds = p.locator(".ln-credit-diamonds span");
      if (scenario === "r4_past_due" || scenario === "r4_canceled") {
        await expect(creditText).toHaveText(
          "Créditos bloqueados até regularizar a assinatura",
        );
        await expect(diamonds).toHaveCount(4);
        await expect(p.locator(".ln-credit-filled")).toHaveCount(0);
        const colors = await diamonds.evaluateAll((elements) => {
          const probe = document.createElement("span");
          probe.style.color = "var(--ln-line-strong)";
          document.body.append(probe);
          const expected = getComputedStyle(probe).color;
          probe.remove();
          return elements.map((element) => {
            const style = getComputedStyle(element);
            return {
              border: style.borderTopColor,
              expected,
              background: style.backgroundColor,
            };
          });
        });
        for (const color of colors) {
          expect(color.border).toBe(color.expected);
          expect(color.background).toBe("rgba(0, 0, 0, 0)");
        }
      } else if (scenario === "r4_player") {
        await expect(creditText).toContainText("3 de 4 disponíveis");
        await expect(diamonds).toHaveCount(4);
        await expect(p.locator(".ln-credit-filled")).toHaveCount(3);
      } else {
        await expect(creditText).toHaveText("Créditos ilimitados");
        await expect(diamonds).toHaveCount(0);
      }
      await assertViewport(p, width + " perfil " + scenario);
      if (width !== 360)
        await shot(p, "perfil-" + scenario + "-" + width, true);
    }
    await go(p, "/contratos/mock-mission-4", "r4_gm", ".ln-contract-detail");
    await expect(p.locator(".ln-contract-action button")).toBeDisabled();
    await assertViewport(p, width + " contrato próprio");
    if (width !== 360) await shot(p, "contrato-proprio-" + width);
    await go(
      p,
      "/contratos/mock-mission-2",
      "r4_past_due",
      ".ln-contract-detail",
    );
    await expect(p.locator(".ln-contract-action button")).toBeDisabled();
    await assertViewport(p, width + " contrato inativo");
    await go(p, "/", "r4_past_due", ".ln-hall");
    await expect(p.locator(".ln-subscription-notice")).toBeVisible();
    if (width < 1000) await assertViewport(p, width + " salão atraso");
    else if (
      await p.evaluate(() => document.documentElement.scrollWidth > innerWidth)
    )
      throw Error("Salão desktop: rolagem horizontal");
    await go(p, "/perfil", "r4_gm", ".ln-profile");
    await keyClick(p.getByRole("button", { name: "Menu da conta" }));
    await expect(p.locator(".ln-avatar-menu")).toBeVisible();
    await assertViewport(p, width + " menu jogador");
    if (width !== 360) await shot(p, "cabecalho-jogador-" + width);
    await keyClick(
      p
        .locator(".ln-avatar-menu")
        .getByRole("button", { name: "Mestre", exact: true }),
    );
    await expect(p.locator(".ln-header-master")).toBeVisible();
    await assertViewport(p, width + " menu mestre");
    if (width !== 360) {
      await p
        .locator(".ln-toast")
        .waitFor({ state: "hidden", timeout: 8000 })
        .catch(() => {});
      await shot(p, "cabecalho-mestre-" + width);
    }
    await p.close();
    const messages = await make(width, width === 1440 ? 900 : 844);
    await go(messages, "/mensagens", "r4_notices", ".ln-r3-message");
    await expect(messages.locator(".ln-r3-message")).toHaveCount(8);
    await assertViewport(messages, width + " mensagens");
    if (width !== 360) await shot(messages, "mensagens-" + width, true);
    console.log("Largura", width, "11 estados OK; créditos ativos, bloqueados e cortesia OK; V0.17.1");
    await messages.close();
  }
  if (errors.length) throw Error(errors.join("\n"));
  console.log(
    "Rodada 4 B: capturas, teclado, estados, responsividade e regressões específicas OK",
  );
} finally {
  await browser?.close();
  server.kill();
}
function assertMode(actual, expected) {
  if (actual !== expected)
    throw Error("Modo persistido: " + actual + " != " + expected);
}
