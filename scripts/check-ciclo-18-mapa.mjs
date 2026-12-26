// Mesa virtual: arrastar o boneco com mouse, toque e teclado, distância, régua e marcações.
import { chromium, expect as baseExpect } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
const expect = baseExpect.configure({ timeout: 6000 });
const port = "4783",
  base = "http://127.0.0.1:" + port,
  dir = process.env.SHOTS_DIR || "shots/ciclo-18";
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
async function open(width, { scenario = "player", touch = false, height = 900 } = {}) {
  const page = await (
    await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch })
  ).newPage();
  page.on("pageerror", (e) => failures.push(e.message));
  // Conta o que vai ao servidor.
  await page.addInitScript(() => {
    window.__calls = [];
    window.__patch = (db) => {
      const rpc = db.rpc.bind(db);
      db.rpc = (name, args) => {
        if (name === "guild_vtt" && args.a !== "state") window.__calls.push([args.a, args.b.x, args.b.y]);
        return rpc(name, args);
      };
      return db;
    };
  });
  await page.route(
    (u) => u.pathname === "/src/lib/supabase.ts",
    async (route) => {
      const response = await route.fetch(),
        body = await response.text();
      await route.fulfill({
        contentType: "text/javascript",
        body: body.replace("createMockSupabase()", "window.__patch(createMockSupabase())"),
      });
    },
  );
  await page.goto(base + "/mesa/mock-mission-1?mock=" + scenario);
  await expect(page.locator(".vtt-token").first()).toBeVisible();
  return page;
}
const mine = (page) => page.locator(".vtt-token.mine");
const at = (page, x, y) => page.locator(`.vtt-token.mine:not(.held)[data-cell="${x},${y}"]`);
const calls = (page, kind = "move") =>
  page.evaluate((k) => window.__calls.filter((c) => c[0] === k).map((c) => c.slice(1)), kind);
const middle = async (target) => {
  const b = await target.boundingBox();
  return [b.x + b.width / 2, b.y + b.height / 2];
};
const cell = (page, x, y) => page.locator(".vtt-cell").nth(y * 16 + x);
const grab = async (page) => {
  await page.mouse.move(...(await middle(mine(page))));
  await page.mouse.down();
};
const over = async (page, x, y) =>
  page.mouse.move(...(await middle(cell(page, x, y))), { steps: 4 });
const fits = async (page) =>
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
try {
  for (let i = 0; i < 100; i++) {
    if (await fetch(base).then((r) => r.ok, () => false)) break;
    await new Promise((r) => setTimeout(r, 100));
  }
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined });
  await section("arrastar com o mouse: distância, origem à vista e um envio só", async () => {
    const page = await open(1440);
    await cell(page, 10, 7).click({ force: true });
    await page.waitForTimeout(200);
    expect(await calls(page)).toEqual([]);
    await grab(page);
    await over(page, 7, 6);
    await expect(page.locator(".ln-ghost")).toBeVisible();
    await expect(page.locator(".ln-distance")).toHaveText("6 m");
    await expect(page.locator(".ln-plan")).toContainText("6 m · 4 casas · deslocamento 9 m");
    await expect(cell(page, 7, 6)).toHaveClass(/ln-target/);
    await page.screenshot({ path: dir + "/arrastar-1440.png" });
    // A leitura da mesa no meio do gesto não solta o boneco.
    await page.waitForTimeout(1500);
    await expect(page.locator(".vtt-token.held")).toHaveCount(1);
    expect(await calls(page)).toEqual([]);
    await page.mouse.up();
    await expect(at(page, 7, 6)).toHaveCount(1);
    await expect(page.locator(".ln-plan")).toHaveCount(0);
    await page.waitForTimeout(1300);
    expect(await calls(page)).toEqual([[7, 6]]);
    await expect(at(page, 7, 6)).toHaveCount(1);
    await page.context().close();
  });
  await section("passar do deslocamento avisa e não impede; ponto no caminho soma", async () => {
    const page = await open(1440);
    await grab(page);
    await over(page, 6, 4);
    await page.keyboard.press("Space");
    await over(page, 6, 8);
    await expect(page.locator(".ln-distance")).toHaveText("10,5 m");
    await expect(page.locator(".ln-plan")).toContainText("passa do deslocamento (9 m)");
    await page.screenshot({ path: dir + "/caminho-1440.png" });
    await page.mouse.up();
    await expect(at(page, 6, 8)).toHaveCount(1);
    await page.context().close();
  });
  await section("Esc, soltar fora e soltar na origem não movem", async () => {
    const page = await open(1440);
    await grab(page);
    await over(page, 9, 6);
    await page.keyboard.press("Escape");
    await expect(at(page, 3, 4)).toHaveCount(1);
    await page.mouse.up();
    await grab(page);
    await over(page, 9, 6);
    await page.mouse.move(300, 20, { steps: 3 });
    await page.mouse.up();
    await expect(at(page, 3, 4)).toHaveCount(1);
    await grab(page);
    await over(page, 9, 6);
    await over(page, 3, 4);
    await page.mouse.up();
    await expect(at(page, 3, 4)).toHaveCount(1);
    expect(await calls(page)).toEqual([]);
    await expect(page.locator(".ln-plan")).toHaveCount(0);
    // Boneco de outra pessoa não se arrasta.
    await page.mouse.move(...(await middle(page.locator('.vtt-token[data-cell="5,4"]'))));
    await page.mouse.down();
    await over(page, 9, 6);
    await page.mouse.up();
    expect(await calls(page)).toEqual([]);
    await page.context().close();
  });
  await section("só pelo teclado: setas, Enter e Esc", async () => {
    const page = await open(1440);
    await mine(page).focus();
    for (const key of ["ArrowRight", "ArrowRight", "ArrowDown"]) await page.keyboard.press(key);
    await expect(page.locator(".ln-plan")).toContainText("3 m · 2 casas");
    await expect(page.locator(".ln-sr")).toContainText("casa 6, 6, 3 m");
    await page.keyboard.press("Enter");
    await expect(at(page, 5, 5)).toHaveCount(1);
    await expect.poll(() => calls(page)).toEqual([[5, 5]]);
    await expect(mine(page)).toBeFocused();
    await page.keyboard.press("ArrowLeft");
    await page.keyboard.press("Escape");
    await expect(at(page, 5, 5)).toHaveCount(1);
    expect(await calls(page)).toEqual([[5, 5]]);
    await page.context().close();
  });
  await section("régua por arraste e por toque nas casas", async () => {
    const page = await open(1440);
    await page.getByRole("button", { name: "Régua" }).click();
    await over(page, 1, 1);
    await page.mouse.down();
    await over(page, 5, 3);
    await page.mouse.up();
    await expect(page.locator(".vtt-measure-readout")).toContainText("6 m · 4 casas");
    await page.waitForTimeout(100);
    await cell(page, 0, 0).click();
    await expect(page.locator(".vtt-measure-readout")).toContainText("Agora toque no destino");
    await cell(page, 3, 5).click();
    await expect(page.locator(".vtt-measure-readout")).toContainText("7,5 m · 5 casas");
    expect(await calls(page)).toEqual([]);
    await page.context().close();
  });
  for (const width of [390, 1440])
    await section("marcar, mudar e tirar, " + width, async () => {
      const page = await open(width, { touch: width < 700 });
      await page.getByRole("button", { name: "Marcar" }).click();
      await cell(page, 6, 2).click();
      await expect(page.locator(".ln-mark")).toHaveText("Você");
      await page.screenshot({ path: `${dir}/marcar-${width}.png` });
      await cell(page, 8, 3).click();
      await expect(page.getByRole("button", { name: /Casa 9, 4 · marcação de/ })).toHaveCount(1);
      await expect(page.locator(".ln-mark")).toHaveCount(1);
      await fits(page);
      await cell(page, 8, 3).click();
      await expect(page.locator(".ln-mark")).toHaveCount(0);
      await page.context().close();
    });
  for (const width of [360, 390])
    await section("arrastar com o dedo e o mapa andando na borda, " + width, async () => {
      const page = await open(width, { touch: true, height: 844 }),
        cdp = await page.context().newCDPSession(page),
        touch = (type, x, y) =>
          cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
      await mine(page).scrollIntoViewIfNeeded();
      let [x, y] = await middle(mine(page));
      const hit = await page.evaluate(
        ([x, y]) => document.elementFromPoint(x + 19, y)?.className ?? "",
        [x, y],
      );
      expect(hit).toContain("mine");
      const [tx, ty] = await middle(cell(page, 5, 6));
      await touch("touchStart", x, y);
      for (let i = 1; i <= 5; i++) await touch("touchMove", x + ((tx - x) * i) / 5, y + ((ty - y) * i) / 5);
      await expect(page.locator(".ln-distance")).toHaveText("3 m");
      await page.screenshot({ path: `${dir}/arrastar-${width}.png` });
      await touch("touchEnd");
      await expect(at(page, 5, 6)).toHaveCount(1);
      expect(await calls(page)).toEqual([[5, 6]]);
      // Até a borda direita: o mapa rola sozinho e o boneco chega à última coluna visível.
      // Espera o boneco terminar de deslizar até a casa.
      await page.waitForTimeout(300);
      [x, y] = await middle(mine(page));
      const box = await page.locator(".vtt-map-scroll").boundingBox();
      await touch("touchStart", x, y);
      await touch("touchMove", x + 30, y);
      await touch("touchMove", box.x + box.width - 12, y);
      await page.waitForTimeout(900);
      expect(
        await page.locator(".vtt-map-scroll").evaluate((e) => e.scrollWidth - e.clientWidth - e.scrollLeft),
      ).toBeLessThanOrEqual(1);
      await touch("touchEnd");
      await expect(at(page, 15, 6)).toHaveCount(1);
      // Um toque sem arrastar abre as setas e não move.
      const before = (await calls(page)).length;
      await page.waitForTimeout(100);
      await mine(page).tap();
      const pad = page.getByRole("group", { name: "Mover por setas" });
      await expect(pad).toBeVisible();
      for (const b of await pad.getByRole("button").all()) {
        const size = await b.boundingBox();
        expect(Math.min(size.width, size.height)).toBeGreaterThanOrEqual(44);
      }
      await pad.getByRole("button", { name: "Para cima" }).tap();
      await page.screenshot({ path: `${dir}/setas-${width}.png` });
      await fits(page);
      expect((await calls(page)).length).toBe(before);
      await pad.getByRole("button", { name: "Mover aqui" }).tap();
      await expect(at(page, 15, 5)).toHaveCount(1);
      await page.context().close();
    });
  await section("servidor sem as marcações: a ferramenta não aparece", async () => {
    const page = await open(1440, { scenario: "c17_no_migration" });
    await expect(page.getByRole("button", { name: "Régua" })).toBeVisible();
    await expect(page.getByRole("button", { name: "Marcar" })).toHaveCount(0);
    await page.context().close();
  });
} finally {
  await browser?.close();
  server.kill();
}
if (failures.length) {
  console.error("Falharam: " + failures.join("; "));
  process.exitCode = 1;
} else console.log("Ciclo 18, mapa: tudo certo.");
