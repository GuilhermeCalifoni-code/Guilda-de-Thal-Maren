import { chromium, expect } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";

const base = "http://127.0.0.1:4179";
const server = spawn(
  process.execPath,
  [
    "node_modules/vite/bin/vite.js",
    "--host",
    "127.0.0.1",
    "--port",
    "4179",
    "--strictPort",
  ],
  { env: { ...process.env, VITE_MOCK: "1" }, stdio: "ignore" },
);
let browser;
const shots = "shots/rodada-3/a";
await mkdir(shots, { recursive: true });
try {
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(base)).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  browser = await chromium.launch({ args: ["--no-sandbox"] });
  const errors = [];
  const assertLayout = async (page, label) => {
    const result = await page.evaluate(() => {
      const width = innerWidth;
      const overflow = [];
      const smallTargets = [];
      const lowContrast = [];
      const rgb = (s) => s.match(/[\d.]+/g)?.map(Number) ?? [];
      const lum = (c) =>
        c
          .slice(0, 3)
          .map((v) => v / 255)
          .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
          .reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0);
      const bg = (e) => {
        for (let node = e; node; node = node.parentElement) {
          const c = rgb(getComputedStyle(node).backgroundColor);
          if (c.length === 3 || c[3] === 1) return c;
        }
        return rgb(
          getComputedStyle(document.querySelector(".ln-ui-showcase"))
            .backgroundColor,
        );
      };
      let minRatio = Infinity;
      for (const el of document.querySelectorAll(
        ".ln-ui-showcase *, .ln-finish-sheet *, .ln-finish-toast *",
      )) {
        if (
          !el.getClientRects().length ||
          getComputedStyle(el).visibility === "hidden"
        )
          continue;
        const r = el.getBoundingClientRect();
        const scroll = el.closest(".ln-finish-chips");
        const inner =
          scroll &&
          el !== scroll &&
          scroll.getBoundingClientRect().right <= width &&
          getComputedStyle(scroll).overflowX === "auto";
        if (r.right > width + 0.1 && !inner)
          overflow.push([el.className, r.right]);
        if (
          el.matches("button,a[href]") &&
          (r.width < 44 - 0.1 || r.height < 44 - 0.1)
        )
          smallTargets.push([el.textContent, r.width, r.height]);
        if (
          [...el.childNodes].some(
            (n) => n.nodeType === 3 && n.textContent.trim(),
          ) &&
          !el.matches("style,script")
        ) {
          const fg = rgb(getComputedStyle(el).color),
            background = bg(el);
          if (fg.length < 3 || background.length < 3) continue;
          const l1 = lum(fg),
            l2 = lum(background);
          const ratio = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
          minRatio = Math.min(ratio, minRatio);
          if (ratio < 4.5)
            lowContrast.push([el.textContent.trim().slice(0, 60), ratio]);
        }
      }
      return {
        width,
        scrollWidth: document.documentElement.scrollWidth,
        overflow,
        smallTargets,
        lowContrast,
        minRatio,
      };
    });
    expect(result.scrollWidth, label).toBeLessThanOrEqual(result.width);
    expect(result.overflow, label).toEqual([]);
    expect(result.smallTargets, label).toEqual([]);
    expect(result.lowContrast, label).toEqual([]);
    console.log(
      label +
        ": largura OK; alvos ≥44×44; contraste mínimo " +
        result.minRatio.toFixed(2) +
        ":1",
    );
  };
  for (const [width, height] of [
    [360, 844],
    [390, 844],
    [430, 844],
    [1440, 900],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height },
      reducedMotion: "reduce",
    });
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base + "/?mock=ui");
    await expect(
      page.getByRole("heading", { name: "Acabamento da Lanterna" }),
    ).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    await assertLayout(page, width + "px showcase");
    expect(
      await page
        .locator(".ln-finish-pagehead h1")
        .evaluate((e) => getComputedStyle(e).fontSize),
    ).toBe(width < 1024 ? "28px" : "38px");
    expect(
      await page
        .locator("p.ln-finish-read")
        .first()
        .evaluate((e) => getComputedStyle(e).fontFamily),
    ).toContain("Alegreya");
    expect(
      await page
        .locator(".ln-finish-skeleton-block")
        .first()
        .evaluate((e) => getComputedStyle(e).animationName),
    ).toBe("none");
    await expect(
      page
        .getByRole("group", { name: "Situação dos boatos" })
        .getByRole("button", { name: "Todos 9" }),
    ).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("button", { name: "Rumores 3", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "Rumores 3", exact: true }),
    ).toHaveAttribute("aria-pressed", "true");
    await page.getByRole("tab", { name: "Registro 1" }).focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.getByRole("tab", { name: "Anotações 0" })).toBeFocused();
    await expect(page.getByRole("tabpanel")).toContainText("Nenhuma anotação.");
    await page.keyboard.press("Home");
    await expect(page.getByRole("tab", { name: "Registro 1" })).toBeFocused();
    const zero = page.getByRole("button", { name: "Materiais 0" });
    await zero.click();
    await expect(zero).toHaveAttribute("aria-current", "true");
    await expect(
      page.getByRole("button", { name: "Ver todas as categorias" }),
    ).toBeVisible();
    await assertLayout(page, width + "px seção vazia");
    await page.getByRole("button", { name: "Ver todas as categorias" }).click();
    if (width === 390 || width === 1440)
      await page.screenshot({
        path: shots + "/componentes-" + width + "x" + height + ".png",
        fullPage: true,
      });
    const trigger = page.getByRole("button", { name: "Ver escudo" });
    await trigger.focus();
    await page.keyboard.press("Enter");
    const sheet = page.locator(".ln-finish-sheet");
    await expect(sheet).toBeVisible();
    await assertLayout(page, width + "px folha aberta");
    if (width < 1024) {
      await expect(sheet).toHaveAttribute("open", "");
      await expect(
        sheet.getByRole("heading", { name: "Detalhe do item" }),
      ).toBeFocused();
      await page.keyboard.press("Shift+Tab");
      await expect(
        sheet.getByRole("button", { name: "Confirmar demonstração" }),
      ).toBeFocused();
      await page.keyboard.press("Tab");
      await expect(sheet.getByRole("button", { name: "Fechar" })).toBeFocused();
      if (width === 390)
        await page.screenshot({ path: shots + "/folha-390x844.png" });
      await page.keyboard.press("Escape");
    } else {
      await expect(sheet).toHaveCSS("position", "sticky");
      const rect = await sheet.boundingBox();
      expect(rect.x).toBeGreaterThan(1000);
      await page.screenshot({ path: shots + "/folha-1440x900.png" });
      await expect(
        sheet.getByRole("heading", { name: "Detalhe do item" }),
      ).toBeFocused();
      await page.keyboard.press("Escape");
    }
    await expect(sheet).toHaveCount(0);
    await expect(trigger).toBeFocused();
    await page.keyboard.press("Enter");
    await expect(sheet.getByRole("heading")).toBeFocused();
    await sheet.getByRole("button", { name: "Fechar" }).click();
    await expect(trigger).toBeFocused();
    await expect(page.locator(".ln-toast-live[role=status]")).toBeEmpty();
    await expect(page.locator(".ln-toast-live[role=alert]")).toBeEmpty();
    const success = page.getByRole("button", { name: "Simular sucesso" });
    await success.click();
    const toast = page.locator(".ln-finish-toast");
    await expect(page.locator(".ln-toast-live[role=status]")).toContainText(
      "Escudo foi",
    );
    await assertLayout(page, width + "px aviso");
    if (width === 390 || width === 1440)
      await page.screenshot({
        path: shots + "/aviso-" + width + "x" + height + ".png",
      });
    await toast.getByRole("button", { name: "Ver na mochila" }).click();
    await expect(sheet).toBeVisible();
    await sheet.getByRole("button", { name: "Fechar" }).click();
    await page.getByRole("button", { name: "Simular erro" }).click();
    await expect(page.locator(".ln-toast-live[role=alert]")).toContainText(
      "Item indisponível",
    );
    if (width === 390) {
      await expect(toast).toHaveCSS("bottom", "96px");
      await toast.hover();
      await page.waitForTimeout(5100);
      await expect(toast).toBeVisible();
      await page.mouse.move(0, 0);
      await expect(toast).toHaveCount(0, { timeout: 6000 });
    } else await toast.getByRole("button", { name: "Dispensar aviso" }).click();
    console.log(
      width +
        "px: filtros, abas (setas/Home), zero clicável, folha, retorno de foco, avisos e ação OK",
    );
    await page.close();
  }
  for (const role of ["player", "gm"]) {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 },
    });
    await page.goto(base + "/?mock=" + role + "&ui=1");
    await expect(
      page.getByRole("heading", { name: "Acabamento da Lanterna" }),
    ).toBeVisible();
    const skeleton = page.locator(".ln-finish-skeleton-block").first();
    await expect(skeleton).toHaveCSS("animation-iteration-count", "1");
    await expect(skeleton).toHaveCSS("animation-duration", "0.32s");
    await page.close();
    console.log("Mock " + role + ": demonstração e movimento único OK");
  }
  const timed = await browser.newPage({
    viewport: { width: 1440, height: 900 },
  });
  await timed.clock.install();
  await timed.goto(base + "/?mock=ui");
  const ok = timed.getByRole("button", { name: "Simular sucesso" });
  await ok.click();
  const toast = timed.locator(".ln-finish-toast");
  await timed.mouse.move(0, 0);
  await timed.clock.fastForward(5100);
  await expect(toast).toBeVisible();
  await toast.getByRole("button", { name: "Ver na mochila" }).focus();
  await timed.clock.fastForward(9000);
  await expect(toast).toBeVisible();
  await ok.focus();
  await timed.clock.fastForward(7900);
  await expect(toast).toBeVisible();
  await timed.clock.fastForward(200);
  await expect(toast).toHaveCount(0);
  await ok.click();
  await toast.getByRole("button", { name: "Ver na mochila" }).click();
  await timed.getByRole("button", { name: "Fechar", exact: true }).click();
  await expect(timed.locator("main")).toBeFocused();
  await timed.close();
  console.log(
    "Toast: regiões persistentes, 8s com ação, pausa por foco e fallback main OK",
  );
  expect(errors).toEqual([]);
  console.log("Etapa A: todos os checks passaram; nenhum erro JavaScript.");
} finally {
  await browser?.close();
  server.kill();
}
