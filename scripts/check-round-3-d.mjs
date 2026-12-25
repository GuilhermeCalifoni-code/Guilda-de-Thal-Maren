import { chromium, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";

const base = "http://127.0.0.1:4182";
const server = spawn(
  process.execPath,
  [
    "node_modules/vite/bin/vite.js",
    "--host",
    "127.0.0.1",
    "--port",
    "4182",
    "--strictPort",
  ],
  { env: { ...process.env, VITE_MOCK: "1" }, stdio: "ignore" },
);
const dir = "shots/rodada-3/d";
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
  for (const width of [1440, 390]) {
    const page = await browser.newPage({
      viewport: { width, height: width === 1440 ? 900 : 844 },
      reducedMotion: "reduce",
    });
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    // Stable Monday at 11am in São Paulo; mock notices for Sunday and Saturday 18h.
    await page.clock.setFixedTime(new Date("2026-12-21T14:00:00Z"));
    const go = async (path, ready) => {
      await page.goto(base + path + "?mock=r3");
      await expect(page.locator(ready).first()).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
    };
    const ring = async () => {
      const evidence = await page.evaluate(() => {
        const el = document.activeElement;
        const style = getComputedStyle(el);
        const probe = document.createElement("span");
        probe.style.color = "var(--ln-brass-hi)";
        document.body.append(probe);
        const expected = getComputedStyle(probe).color;
        probe.remove();
        return {
          name:
            el.getAttribute("aria-label") || el.textContent.trim().slice(0, 60),
          visible: el.matches(":focus-visible"),
          color: style.outlineColor,
          expected,
          width: parseFloat(style.outlineWidth),
          style: style.outlineStyle,
        };
      });
      expect(evidence.visible, evidence.name).toBe(true);
      expect(evidence.color, evidence.name).toBe(evidence.expected);
      expect(evidence.width, evidence.name).toBeGreaterThanOrEqual(2);
      expect(evidence.style, evidence.name).toBe("solid");
    };
    // From natural browser focus order only: no focus(), click(), mouse or fill().
    const tabTo = async (target) => {
      for (let i = 0; i < 100; i++) {
        if (await target.evaluate((el) => el === document.activeElement)) {
          await ring();
          return;
        }
        await page.keyboard.press("Tab");
        if (
          await page.evaluate(
            () =>
              document.activeElement.closest(".ln-r3, .ln-finish-toast") &&
              document.activeElement.matches(":focus-visible"),
          )
        )
          await ring();
      }
      throw new Error("Target unreachable by Tab: " + target);
    };
    const motion = async (locator) => {
      const evidence = await locator.evaluate((el) => {
        const style = getComputedStyle(el);
        return {
          animation: style.animationName,
          transition: style.transitionDuration,
          transform: style.transform,
          reduce: matchMedia("(prefers-reduced-motion: reduce)").matches,
        };
      });
      expect(evidence.reduce).toBe(true);
      expect(evidence.animation).toBe("none");
      expect(
        evidence.transition.split(",").every((x) => parseFloat(x) === 0),
      ).toBe(true);
      expect(evidence.transform).toBe("none");
    };
    await go("/mercado", ".ln-r3-item");
    const sword = page
      .locator(".ln-r3-item")
      .filter({ hasText: "Espada longa" });
    await tabTo(sword);
    await motion(sword);
    await page.keyboard.press("Enter");
    const sheet = page.locator(".ln-finish-sheet");
    await expect(sheet).toBeVisible();
    await motion(sheet);
    const buy = page.getByRole("button", {
      name: "Comprar por 5 PO",
      exact: true,
    });
    await tabTo(buy);
    await page.screenshot({ path: dir + "/teclado-mercado-" + width + ".png" });
    await page.keyboard.press("Enter");
    const confirm = page.getByRole("dialog", { name: "Confirmar aquisição" });
    await expect(confirm).toBeVisible();
    await tabTo(confirm.getByRole("button", { name: "Comprar", exact: true }));
    await page.keyboard.press("Enter");
    await expect(page.locator(".ln-toast-live[role=status]")).toContainText(
      "Espada longa foi para a mochila",
    );
    await expect(buy).toBeFocused();
    await ring();
    await motion(page.locator(".ln-finish-toast"));
    console.log(
      width +
        "px: Mercado, compra por teclado, foco devolvido e sem animação OK",
    );

    await go("/biblioteca", ".ln-r3-lore-list a");
    await tabTo(page.getByRole("link", { name: /A Fortaleza de Thal/ }));
    await page.keyboard.press("Enter");
    await expect(page.locator(".ln-r3-record h2")).toContainText(
      "A Fortaleza de Thal",
    );
    console.log(width + "px: Biblioteca, abrir verbete por Tab/Enter OK");

    await go("/boatos", ".ln-r3-rumor");
    const confirmed = page.getByRole("button", { name: /Confirmados/ });
    await tabTo(confirmed);
    await page.keyboard.press("Space");
    await expect(confirmed).toHaveAttribute("aria-pressed", "true");
    await expect(page.locator(".ln-r3-rumor")).toHaveCount(1);
    await expect(page.locator(".ln-r3-rumor")).toContainText(
      "Estrada reaberta",
    );
    await ring();
    console.log(width + "px: Boatos, filtrar por Tab/Espaço OK");

    await go("/mensagens", ".ln-r3-message");
    const yesterday = page
      .locator(".ln-r3-message-list section")
      .filter({
        has: page.getByRole("heading", { name: "Ontem", exact: true }),
      });
    await expect(yesterday).toContainText("ontem");
    await expect(yesterday).toContainText("Sua reserva em A Ponte das Sombras");
    const lastWeek = page
      .locator(".ln-r3-message-list section")
      .filter({
        has: page.getByRole("heading", { name: "Últimos 7 dias", exact: true }),
      });
    await expect(lastWeek).toContainText("há 2 dias");
    await expect(lastWeek).toContainText("Sua ficha foi aprovada");
    await page.screenshot({
      path: dir + "/mensagens-dia-civil-" + width + ".png",
      fullPage: true,
    });
    const mark = page.getByRole("button", { name: "Marcar todas como lidas" });
    await tabTo(mark);
    await page.keyboard.press("Enter");
    await expect(page.locator(".ln-r3-unread")).toHaveCount(0);
    await expect(mark).toBeDisabled();
    await motion(page.locator(".ln-finish-toast"));
    await expect(page.locator("footer")).toContainText("V0.22.1");
    expect(errors).toEqual([]);
    console.log(
      width +
        "px: Mensagens, dia civil, leitura por teclado, rodapé e ausência de erros JS OK",
    );
    await page.close();
  }
} finally {
  await browser?.close();
  server.kill();
}
