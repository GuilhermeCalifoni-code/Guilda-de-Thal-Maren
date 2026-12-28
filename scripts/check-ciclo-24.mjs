// Música da taverna: botão no cabeçalho, teclado, começa parada, liga o
// AudioContext, abaixa na mesa e respeita o movimento reduzido.
import { chromium, expect as baseExpect } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
const expect = baseExpect.configure({ timeout: 6000 });
const port = "4784",
  base = "http://127.0.0.1:" + port,
  dir = process.env.SHOTS_DIR || "shots/ciclo-24";
mkdirSync(dir, { recursive: true });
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
let browser;
async function open(width, { scenario = "player", path = "/contratos", reduced = false, height = 860 } = {}) {
  const context = await browser.newContext({
    viewport: { width, height },
    reducedMotion: reduced ? "reduce" : "no-preference",
  });
  const page = await context.newPage();
  page.on("pageerror", (e) => failures.push(e.message));
  // Guarda os AudioContext criados, para ler o estado deles.
  await page.addInitScript(() => {
    window.__contexts = [];
    const Native = window.AudioContext;
    window.AudioContext = class extends Native {
      constructor(...args) {
        super(...args);
        window.__contexts.push(this);
      }
    };
  });
  await page.goto(base + path + "?mock=" + scenario);
  await expect(page.locator(".ln-music-toggle").first()).toBeVisible();
  return page;
}
const fits = async (page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
const contextState = (page) =>
  page.evaluate(() => window.__contexts.map((c) => c.state).join(",") || "none");
const snapshot = (page) => page.evaluate(() => window.__tavern.getSnapshot());
const go = (page, path) =>
  page.evaluate((p) => {
    history.pushState({}, "", p);
    dispatchEvent(new PopStateEvent("popstate"));
  }, path);
try {
  for (let i = 0; i < 100; i++) {
    if (await fetch(base).then((r) => r.ok, () => false)) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  browser = await chromium.launch({
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined,
    args: ["--autoplay-policy=no-user-gesture-required"],
  });

  for (const [width, scenario] of [
    [360, "player"],
    [360, "gm"],
    [390, "player"],
    [390, "gm"],
    [1440, "player"],
    [1440, "gm"],
  ])
    await section(`botão no cabeçalho, ${width} px, ${scenario}`, async () => {
      const page = await open(width, { scenario });
      if (scenario === "gm") {
        // Modo mestre: o cabeçalho mais cheio.
        if (width < 961) {
          await page.click(".ln-avatar");
          await page.locator("#ln-avatar-menu .ln-mode-switch button", { hasText: "Mestre" }).click();
        } else await page.locator(".ln-mode-desktop button", { hasText: "Mestre" }).click();
        await expect(page.locator(".ln-mode-mark")).toBeVisible();
        await page.keyboard.press("Escape");
      }
      const toggle = page.locator(".ln-header .ln-music-toggle");
      await expect(toggle).toBeVisible();
      const box = await toggle.boundingBox();
      expect(box.width).toBeGreaterThanOrEqual(44);
      expect(box.height).toBeGreaterThanOrEqual(44);
      expect(box.x + box.width).toBeLessThanOrEqual(width);
      await expect(toggle).toHaveAttribute("aria-label", "Música da taverna");
      await fits(page);
      await page.screenshot({ path: `${dir}/cabecalho-${width}-${scenario}.png` });
      await toggle.click();
      await expect(page.locator(".ln-music-panel")).toBeVisible();
      const panel = await page.locator(".ln-music-panel").boundingBox();
      expect(panel.x).toBeGreaterThanOrEqual(0);
      expect(panel.x + panel.width).toBeLessThanOrEqual(width);
      await fits(page);
      await page.screenshot({ path: `${dir}/painel-${width}-${scenario}.png` });
      await page.context().close();
    });

  await section("começa parada e sem AudioContext", async () => {
    const page = await open(1440);
    expect(await contextState(page)).toBe("none");
    expect((await snapshot(page)).playing).toBe(false);
    await expect(page.locator(".ln-music-on")).toHaveCount(0);
    await page.context().close();
  });

  await section("teclado: abre com Enter, foco no Tocar, Esc fecha e devolve o foco", async () => {
    const page = await open(390);
    await page.locator(".ln-header .ln-music-toggle").focus();
    await page.keyboard.press("Enter");
    await expect(page.locator(".ln-music-panel")).toBeVisible();
    await expect(page.locator(".ln-music-toggle")).toHaveAttribute("aria-expanded", "true");
    expect(await page.evaluate(() => document.activeElement.className)).toContain("ln-music-play");
    await page.keyboard.press("Tab");
    expect(await page.evaluate(() => document.activeElement.type)).toBe("range");
    await page.keyboard.press("ArrowLeft");
    await expect(page.locator(".ln-music-volume output")).toHaveText("55%");
    await page.keyboard.press("Tab");
    await page.keyboard.press("Space");
    expect((await snapshot(page)).settings.fire).toBe(false);
    await page.keyboard.press("Escape");
    await expect(page.locator(".ln-music-panel")).toHaveCount(0);
    expect(await page.evaluate(() => document.activeElement.className)).toContain("ln-music-toggle");
    // Guardado, e continua parada depois de recarregar.
    await page.reload();
    await expect(page.locator(".ln-music-toggle")).toBeVisible();
    const after = await snapshot(page);
    expect(after.settings.volume).toBeCloseTo(0.55);
    expect(after.settings.fire).toBe(false);
    expect(after.playing).toBe(false);
    expect(await contextState(page)).toBe("none");
    await page.context().close();
  });

  await section("tocar liga o AudioContext; pausar suspende depois do fade", async () => {
    const page = await open(1440);
    await page.click(".ln-header .ln-music-toggle");
    await page.click(".ln-music-play");
    await expect.poll(() => contextState(page)).toBe("running");
    await expect(page.locator(".ln-music-play")).toHaveText(/Pausar/);
    await expect(page.locator(".ln-music-status")).toHaveText("Tocando.");
    await expect(page.locator(".ln-header .ln-music-toggle")).toHaveAttribute("aria-label", "Música da taverna, tocando");
    await page.waitForTimeout(1200);
    // O relógio do áudio anda e a agenda está à frente dele.
    const t = await page.evaluate(() => window.__contexts[0].currentTime);
    expect(t).toBeGreaterThan(0.5);
    await page.click(".ln-music-play");
    await expect(page.locator(".ln-music-play")).toHaveText(/Tocar/);
    expect(await contextState(page)).toBe("running");
    await expect.poll(() => contextState(page), { timeout: 4000 }).toBe("suspended");
    // De novo, o mesmo contexto volta a rodar.
    await page.click(".ln-music-play");
    await expect.poll(() => contextState(page)).toBe("running");
    expect(await page.evaluate(() => window.__contexts.length)).toBe(1);
    await page.context().close();
  });

  for (const width of [390, 1440])
    await section(`mesa: continua tocando a 35% e volta ao sair (${width} px)`, async () => {
      const page = await open(width);
      await page.click(".ln-header .ln-music-toggle");
      await page.click(".ln-music-play");
      await expect.poll(() => contextState(page)).toBe("running");
      const full = await page.evaluate(() => window.__tavern.target());
      await go(page, "/mesa/mock-mission-1?mock=player");
      await expect(page.locator(".vtt-token").first()).toBeVisible();
      await expect.poll(async () => (await snapshot(page)).duck).toBe(0.35);
      expect(await page.evaluate(() => window.__tavern.target())).toBeCloseTo(full * 0.35);
      expect(await contextState(page)).toBe("running");
      expect((await snapshot(page)).playing).toBe(true);
      const control = page.locator(".ln-music-table .ln-music-toggle");
      await expect(control).toBeVisible();
      await fits(page);
      await page.screenshot({ path: `${dir}/mesa-${width}.png` });
      await control.click();
      await expect(page.locator(".ln-music-status")).toContainText("35%");
      await page.screenshot({ path: `${dir}/mesa-painel-${width}.png` });
      await page.keyboard.press("Escape");
      await go(page, "/contratos?mock=player");
      await expect(page.locator(".ln-header .ln-music-toggle")).toBeVisible();
      await expect.poll(async () => (await snapshot(page)).duck).toBe(1);
      expect((await snapshot(page)).playing).toBe(true);
      await page.context().close();
    });

  await section("mesa sem música: nenhum botão sobre o mapa", async () => {
    const page = await browser.newPage({ viewport: { width: 390, height: 860 } });
    await page.goto(base + "/mesa/mock-mission-1?mock=player");
    await expect(page.locator(".vtt-token").first()).toBeVisible();
    await expect(page.locator(".ln-music")).toHaveCount(0);
    await page.close();
  });

  await section("movimento reduzido: o sinal de tocando fica parado", async () => {
    for (const reduced of [false, true]) {
      const page = await open(1440, { reduced });
      await page.click(".ln-header .ln-music-toggle");
      await page.click(".ln-music-play");
      await expect(page.locator(".ln-music-on i").first()).toBeVisible();
      const animation = await page.locator(".ln-music-on i").first().evaluate((e) => getComputedStyle(e).animationName);
      expect(animation).toBe(reduced ? "none" : "ln-music-bar");
      await page.context().close();
    }
  });

  await section("sem rede: nenhum pedido de áudio", async () => {
    const page = await open(1440);
    const requests = [];
    page.on("request", (r) => requests.push(r.url()));
    await page.click(".ln-header .ln-music-toggle");
    await page.click(".ln-music-play");
    await expect.poll(() => contextState(page)).toBe("running");
    await page.waitForTimeout(800);
    expect(requests.filter((u) => /\.(mp3|ogg|wav|m4a|flac)|audio/i.test(u))).toEqual([]);
    await page.context().close();
  });
} finally {
  await browser?.close();
  server.kill();
}
if (failures.length) {
  console.error("Falharam: " + failures.join("; "));
  process.exitCode = 1;
} else console.log("Ciclo 24, música da taverna: tudo certo.");
