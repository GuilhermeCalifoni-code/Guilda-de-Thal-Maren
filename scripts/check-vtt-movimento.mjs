// Mesa virtual: o token anda no clique, mesmo com o servidor lento, e o movimento dos
// outros chega em até 2 segundos e pouco. Porta própria; roda em menos de um minuto.
import { chromium, expect as baseExpect } from "@playwright/test";
import { spawn } from "node:child_process";
const expect = baseExpect.configure({ timeout: 8000 });
const port = "4238",
  base = "http://127.0.0.1:" + port,
  SLOW = 1500;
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
    const note = await run();
    console.log("OK    " + name + (note ? " · " + note : ""));
  } catch (e) {
    failures.push(name);
    console.log("FALHA " + name + "\n" + e.message);
  }
};
const patch = () => {
  window.__patchServer = (db) => {
    const rpc = db.rpc.bind(db);
    window.__rpc = rpc;
    window.__net = { delay: 0, calls: [], fail: null, stateDelay: null };
    db.rpc = async (name, args) => {
      if (name !== "guild_vtt") return rpc(name, args);
      const net = window.__net,
        { delay, fail } = net,
        wait = args.a === "state" ? (net.stateDelay ?? delay) : delay;
      net.calls.push({ a: args.a, b: args.b, at: performance.now() });
      // Metade na ida e metade na volta: a resposta mostra o servidor no meio do caminho.
      await new Promise((r) => setTimeout(r, wait / 2));
      const result =
        fail && (fail.a === "*" || fail.a === args.a)
          ? { data: null, error: { message: fail.message, code: fail.code } }
          : await rpc(name, args);
      await new Promise((r) => setTimeout(r, wait / 2));
      return result;
    };
    return db;
  };
};
let browser;
async function open(width = 1440, scenario = "player") {
  const page = await (
    await browser.newContext({ viewport: { width, height: 900 } })
  ).newPage();
  page.on("pageerror", (e) => failures.push(e.message));
  await page.addInitScript(patch);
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
  await page.goto(base + "/mesa/mock-mission-1?mock=" + scenario);
  const start = page.getByRole("button", { name: "Abrir mesa" });
  await expect(
    page.locator(".vtt-grid, .guild-vtt .dash-action").first(),
  ).toBeVisible();
  if (await start.count()) await start.click();
  await expect(page.locator(".vtt-token").first()).toBeVisible();
  return page;
}
const cell = (page, x, y) => page.locator(".vtt-cell").nth(y * 16 + x);
const net = (page, change) =>
  page.evaluate((c) => Object.assign(window.__net, c), change);
const moves = (page) =>
  page.evaluate(() =>
    window.__net.calls.filter((c) => c.a === "move").map((c) => [c.b.x, c.b.y]),
  );
/** Tempo, dentro da página, entre o clique e o token na casa. */
const clickAndTime = (page, x, y) =>
  page.evaluate(
    ([n]) =>
      new Promise((done) => {
        const target = document.querySelectorAll(".vtt-cell")[n],
          from = performance.now();
        const look = () =>
          target.querySelector(".vtt-token")
            ? done(Math.round(performance.now() - from))
            : performance.now() - from > 6000
              ? done(Infinity)
              : requestAnimationFrame(look);
        target.click();
        look();
      }),
    [y * 16 + x],
  );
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
  for (const width of [390, 1440])
    await section(
      "token anda no clique com servidor lento, " + width,
      async () => {
        const page = await open(width);
        await net(page, { delay: SLOW });
        // Uma leitura já em curso não pode atrasar nem desfazer o movimento.
        await page.waitForTimeout(1200);
        const time = await clickAndTime(page, 9, 4);
        expect(time).toBeLessThan(200);
        for (let i = 0; i < 25; i++) {
          await expect(cell(page, 9, 4).locator(".vtt-token")).toHaveCount(1, {
            timeout: 50,
          });
          await page.waitForTimeout(100);
        }
        expect(await moves(page)).toEqual([[9, 4]]);
        await page.context().close();
        return time + " ms";
      },
    );
  await section("cliques seguidos: o último destino vale", async () => {
    const page = await open();
    await net(page, { delay: SLOW });
    for (const [x, y] of [
      [5, 2],
      [6, 2],
      [7, 2],
      [8, 3],
    ])
      expect(await clickAndTime(page, x, y)).toBeLessThan(200);
    await page.waitForTimeout(SLOW * 2 + 600);
    await expect(cell(page, 8, 3).locator(".vtt-token")).toHaveCount(1);
    const sent = await moves(page);
    expect(sent.at(-1)).toEqual([8, 3]);
    expect(sent.length).toBeLessThanOrEqual(2);
    await page.context().close();
    return sent.length + " envios para 4 cliques";
  });
  await section("servidor recusa: o token volta e a mesa avisa", async () => {
    const page = await open(),
      before = await page.locator(".vtt-token").count();
    await net(page, {
      fail: { a: "move", code: "P0001", message: "Posição recusada" },
      delay: 300,
    });
    await clickAndTime(page, 12, 6);
    await expect(page.locator(".guild-vtt")).toContainText("Posição recusada");
    await expect(cell(page, 12, 6).locator(".vtt-token")).toHaveCount(0);
    await expect(page.locator(".vtt-token")).toHaveCount(before);
    await page.context().close();
  });
  await section("movimento de outra pessoa chega logo", async () => {
    const page = await open(),
      times = [];
    for (const [x, y] of [
      [3, 3],
      [4, 4],
      [5, 5],
    ]) {
      await page.waitForTimeout(700);
      times.push(
        await page.evaluate(
          ([x, y]) =>
            new Promise(async (done) => {
              const { data } = await window.__rpc("guild_vtt", {
                  a: "state",
                  b: { mission_id: "mock-mission-1", mode: "player" },
                }),
                id = data.tokens[0].id,
                from = performance.now();
              await window.__rpc("guild_vtt", {
                a: "move",
                b: { mission_id: "mock-mission-1", character_id: id, x, y },
              });
              const look = () =>
                document
                  .querySelectorAll(".vtt-cell")
                  [y * 16 + x].querySelector(".vtt-token")
                  ? done(Math.round(performance.now() - from))
                  : performance.now() - from > 7000
                    ? done(Infinity)
                    : setTimeout(look, 20);
              look();
            }),
          [x, y],
        ),
      );
    }
    expect(Math.max(...times)).toBeLessThan(2300);
    await page.context().close();
    return times.join(", ") + " ms";
  });
  await section("mover e rolar dado juntos: nada se perde", async () => {
    const page = await open();
    await net(page, { delay: 600 });
    await clickAndTime(page, 10, 5);
    await page.getByRole("button", { name: /d20/i }).first().click();
    await page.waitForTimeout(1600);
    const kinds = await page.evaluate(() =>
      window.__net.calls.filter((c) => c.a !== "state").map((c) => c.a),
    );
    expect(kinds).toEqual(["move", "roll"]);
    await expect(cell(page, 10, 5).locator(".vtt-token")).toHaveCount(1);
    await page.context().close();
  });
  await section(
    "queda de rede mantém o mapa; perda de acesso o fecha",
    async () => {
      const page = await open();
      await net(page, {
        fail: { a: "*", code: "", message: "Failed to fetch" },
      });
      await expect(page.locator(".guild-vtt")).toContainText("Failed to fetch");
      await expect(page.locator(".vtt-grid")).toBeVisible();
      await net(page, { fail: null });
      await expect(page.locator(".guild-vtt")).not.toContainText(
        "Failed to fetch",
      );
      await net(page, {
        fail: {
          a: "state",
          code: "P0001",
          message: "Você não tem acesso a esta mesa",
        },
      });
      await expect(page.locator(".vtt-grid")).toHaveCount(0);
      await page.context().close();
    },
  );
  await section("sair da mesa não perde o que já foi pedido", async () => {
    const page = await open();
    await net(page, { delay: 300 });
    await clickAndTime(page, 9, 4);
    await page.waitForTimeout(40);
    await clickAndTime(page, 11, 4);
    await page.getByRole("button", { name: /d20/i }).first().click();
    await page.getByRole("button", { name: "← Sair da mesa" }).click();
    await page.waitForTimeout(1500);
    const kinds = await page.evaluate(() =>
      window.__net.calls.filter((c) => c.a !== "state").map((c) => c.a),
    );
    expect(kinds).toEqual(["move", "move", "roll"]);
    expect((await moves(page)).at(-1)).toEqual([11, 4]);
    await page.context().close();
  });
  await section(
    "aviso de recusa fica o bastante para ler e depois sai",
    async () => {
      const page = await open(),
        area = page.locator(".guild-vtt");
      await net(page, {
        fail: { a: "roll", code: "P0001", message: "Rolagem recusada" },
      });
      await page.getByRole("button", { name: /d20/i }).first().click();
      await expect(area).toContainText("Rolagem recusada");
      await page.waitForTimeout(4000);
      await expect(area).toContainText("Rolagem recusada", { timeout: 50 });
      await expect(area).not.toContainText("Rolagem recusada", {
        timeout: 4500,
      });
      await page.context().close();
    },
  );
  await section(
    "servidor mudo: a mesa avisa, desfaz e volta a funcionar",
    async () => {
      const page = await open();
      await net(page, { delay: 60000, stateDelay: 0 });
      await clickAndTime(page, 12, 6);
      await net(page, { delay: 0 });
      await expect(page.locator(".guild-vtt")).toContainText(
        "demorou a responder",
        { timeout: 17000 },
      );
      await expect(cell(page, 12, 6).locator(".vtt-token")).toHaveCount(0);
      await clickAndTime(page, 13, 6);
      await page.waitForTimeout(300);
      await expect(cell(page, 13, 6).locator(".vtt-token")).toHaveCount(1);
      await expect(page.locator(".guild-vtt")).not.toContainText(
        "demorou a responder",
      );
      await page.context().close();
    },
  );
  await section("aba escondida não consulta", async () => {
    const page = await open();
    await page.evaluate(() => {
      Object.defineProperty(document, "hidden", { get: () => true });
      window.__net.calls.length = 0;
    });
    await page.waitForTimeout(3500);
    expect(
      await page.evaluate(() => window.__net.calls.length),
    ).toBeLessThanOrEqual(1);
    await page.context().close();
  });
} finally {
  await browser?.close();
  server.kill();
}
if (failures.length) {
  console.error("Falharam: " + failures.join("; "));
  process.exitCode = 1;
} else console.log("Mesa virtual: movimento conferido.");
