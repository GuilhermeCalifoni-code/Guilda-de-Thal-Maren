// Ciclo 10: promoções no mercado e na administração. Prova também que, com o interruptor
// desligado, a tela é a mesma de um banco sem a migração.
import { chromium, expect as baseExpect } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { assertViewport } from "./check-round-2-widths.mjs";
const expect = baseExpect.configure({ timeout: 8000 });
const port = "4240",
  base = "http://127.0.0.1:" + port,
  dir = process.env.SHOTS_DIR || "shots/ciclo-10";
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
// Roda no navegador: anota as chamadas, derruba leituras e altera o que o servidor responde.
const patch = () => {
  window.__calls = [];
  window.__patchServer = (db) => {
    const rpc = db.rpc.bind(db);
    db.rpc = async (name, args) => {
      window.__calls.push({ name, ...args });
      if (window.__fail === name)
        return { data: null, error: { code: "", message: "fetch failed" } };
      // Resposta pendurada até o roteiro soltar.
      while (window.__hang === name)
        await new Promise((r) => requestAnimationFrame(r));
      const result = await rpc(name, args);
      if (name === "guild_promotions" && result.data && window.__change)
        window.__change(result.data);
      if (name === "guild_features" && window.__noSwitch)
        delete result.data.promotions;
      return result;
    };
    const from = db.from.bind(db);
    db.from = (table) => {
      const q = from(table);
      if (table === "guild_characters" && window.__gold) {
        const then = q.then.bind(q);
        q.then = (done, failed) =>
          then((r) => {
            for (const c of r.data) c.gold_cp = window.__gold;
            return done(r);
          }, failed);
      }
      return q;
    };
    return db;
  };
};
/** Bolsa curta: 10 PO, menos que o preço cheio do amuleto. */
const poor = () => (window.__gold = 1000);
/** Banco com tudo dos ciclos anteriores, mas sem o interruptor das promoções. */
const noSwitch = () => (window.__noSwitch = true);
let browser;
async function open(width, path, scenario, { clock = false, before } = {}) {
  const context = await browser.newContext({
      viewport: { width, height: 900 },
      reducedMotion: "reduce",
    }),
    page = await context.newPage();
  page.on("pageerror", (e) => failures.push(scenario + ": " + e.message));
  if (clock) await page.clock.install();
  await page.addInitScript(patch);
  if (before) await page.addInitScript(before);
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
  await expect(page.locator(".ln-header")).toBeVisible();
  await settled(page);
  return page;
}
const settled = async (page) => {
  await expect(page.locator(".portal-loading, .ln-loading-area")).toHaveCount(
    0,
  );
  await page.evaluate(() => document.fonts.ready);
};
const button = (page, name) =>
  page.getByRole("button", { name, exact: true }).filter({ visible: true });
const dialog = (page) => page.locator(".ln-ui-dialog[open]");
const calls = (page, name) =>
  page.evaluate(
    (n) => window.__calls.filter((c) => c.name === n || c.a === n),
    name,
  );
const shot = (page, name, width, fullPage = true) =>
  page.screenshot({
    path: `${dir}/${name}-${width}.png`,
    animations: "disabled",
    fullPage,
  });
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
        const target = el.matches("input[type=checkbox],input[type=radio]")
          ? el.closest("label")
          : el;
        if (
          el.matches("a,button,input,select,textarea") &&
          target.getBoundingClientRect().height < 43.9
        )
          throw Error("Alvo de toque: " + (el.textContent || el.outerHTML));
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
const close = (page) => page.context().close();
try {
  await mkdir(dir, { recursive: true });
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
    args: ["--no-sandbox"],
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined,
  });
  // Aquece o servidor: o primeiro acesso compila os módulos.
  await close(await open(1440, "/admin/promocoes", "c10_admin"));
  const html = (page) =>
    page
      .locator(".ln-shell")
      .evaluate((el) =>
        el.outerHTML.replace(/«?_?r_?[a-z0-9]+_?»?(?=["\s])/g, ""),
      );

  const card = (page, name) => page.locator(".ln-r3-item", { hasText: name });
  const sheet = (page) => page.locator(".ln-finish-sheet");
  const buyFor = (page) =>
    sheet(page).getByRole("button", { name: /^Comprar/ });
  const buys = (page) => calls(page, "buy");
  const same = [
    ["/mercado", "c10_off"],
    ["/admin", "admin"],
    ["/admin/promocoes", "admin"],
  ].map(
    ([path, scenario]) =>
      () =>
        section("desligado é igual ao banco de hoje: " + path, async () => {
          const [a, b] = await Promise.all(
            [undefined, noSwitch].map((before) =>
              open(1440, path, scenario, { before }),
            ),
          );
          if (path === "/admin")
            for (const page of [a, b])
              await expect(page.locator(".portal-banner")).toBeVisible();
          if (path === "/mercado")
            for (const page of [a, b]) {
              await card(page, "Poção de cura").click();
              await expect(sheet(page)).toContainText("13,5 PO");
              await button(page, "Comprar por 13,5 PO").click();
              await expect(dialog(page)).toBeVisible();
            }
          await expect(async () =>
            expect(await html(a)).toBe(await html(b)),
          ).toPass({ timeout: 8000 });
          for (const page of [a, b]) {
            await expect(page.getByText("romoções")).toHaveCount(0);
            if (path === "/mercado") {
              await dialog(page)
                .getByRole("button", { name: "Comprar" })
                .click();
              await expect(page.getByText("foi para a mochila")).toBeVisible();
              expect((await buys(page))[0].b.expected_price_cp).toBe(1350);
            }
            if (path === "/admin/promocoes")
              await expect(page.locator(".ln-hall")).toBeVisible();
            expect(await calls(page, "guild_promotions")).toEqual([]);
            await close(page);
          }
        }),
  );
  const purchase = () =>
    section(
      "mercado: o mesmo preço na lista, no detalhe e na compra",
      async () => {
        const page = await open(1440, "/mercado", "c10_player");
        const sword = card(page, "Espada longa");
        for (const text of ["5 PO", "−30%", "3,5 PO"])
          await expect(sword).toContainText(text);
        await expect(sword.locator("del")).toHaveText("5 PO");
        await expect(sword).toContainText(
          /até (Seg|Ter|Qua|Qui|Sex|Sáb|Dom), \d+ \w+ · \d\dh/,
        );
        // O permanente de 10 % vence a promoção de 5 %: sem prazo.
        const potion = card(page, "Poção de cura");
        await expect(potion).toContainText("13,5 PO");
        await expect(potion).not.toContainText("até");
        await page.getByLabel("Em promoção").check();
        await expect(page.locator(".ln-r3-item")).toHaveCount(2);
        await sword.click();
        await expect(sheet(page)).toContainText("horário de Brasília");
        await expect(sheet(page).locator("del")).toHaveText("5 PO");
        await accessible(page, ".ln-market");
        await shot(page, "mercado-detalhe", 1440);
        await button(page, "Comprar por 3,5 PO").click();
        await expect(dialog(page)).toContainText("por 3,5 PO?");
        await expect(dialog(page)).toContainText("−30%, até");
        await shot(page, "mercado-confirmar", 1440, false);
        await dialog(page).getByRole("button", { name: "Comprar" }).click();
        await expect(
          page.getByText("Espada longa foi para a mochila"),
        ).toBeVisible();
        expect((await buys(page)).map((c) => c.b.expected_price_cp)).toEqual([
          350,
        ]);
        await close(page);
      },
    );
  const turn = () =>
    section(
      "prazo vira com a confirmação aberta: vê e aceita antes de pagar",
      async () => {
        const page = await open(390, "/mercado", "c10_player", {
          clock: true,
        });
        await card(page, "Amuleto da aurora").click();
        await button(page, "Comprar por 2,5 PO").click();
        await dialog(page).getByRole("button", { name: "Comprar" }).focus();
        const reads = (await calls(page, "guild_promotions")).length;
        await page.clock.fastForward(2 * 3600000 + 2000);
        await expect(dialog(page).getByRole("alert")).toHaveText(
          "O preço mudou de 2,5 PO para 25 PO.",
        );
        expect((await calls(page, "guild_promotions")).length).toBeGreaterThan(
          reads,
        );
        await shot(page, "mercado-preco-mudou", 390, false);
        const buy = dialog(page).getByRole("button", {
            name: "Comprar",
            exact: true,
          }),
          accept = page.getByLabel("Aceito o preço novo, 25 PO");
        await expect(accept).toBeFocused();
        await expect(buy).toBeDisabled();
        // Repetir o gesto que aceita nunca compra: Enter seguido, clique e toque duplos.
        for (let n = 0; n < 4; n++) await page.keyboard.down("Enter");
        await page.keyboard.up("Enter");
        await accept.dblclick();
        const box = await accept.boundingBox();
        for (let n = 0; n < 2; n++)
          await page.mouse.click(box.x + 10, box.y + 10);
        expect(await buys(page)).toHaveLength(0);
        await accessible(page, ".ln-ui-dialog[open]");
        await assertViewport(page, "preço novo 390");
        await accept.setChecked(false);
        await accept.focus();
        await page.keyboard.press("Space");
        await expect(accept).toBeChecked();
        await expect(accept).toBeFocused();
        expect(await buys(page)).toHaveLength(0);
        await buy.click();
        await expect(
          page.getByText("Amuleto da aurora foi para a mochila"),
        ).toBeVisible();
        expect((await buys(page)).map((c) => c.b.expected_price_cp)).toEqual([
          2500,
        ]);
        await close(page);
      },
    );
  /** Aceite antigo ou novo: dois cliques seguidos onde a pessoa aceita o preço. */
  const twice = () =>
    section("clique duplo no aceite do preço novo não compra", async () => {
      const page = await open(1440, "/mercado", "c10_player", { clock: true });
      await card(page, "Amuleto da aurora").click();
      await button(page, "Comprar por 2,5 PO").click();
      await page.clock.fastForward(2 * 3600000 + 2000);
      await expect(dialog(page).getByRole("alert")).toBeVisible();
      await dialog(page)
        .locator("input, button.ln-ui-primary")
        .first()
        .dblclick();
      await page.clock.fastForward(3000);
      expect(await buys(page)).toHaveLength(0);
      await expect(dialog(page)).toBeVisible();
      await page.setViewportSize({ width: 360, height: 900 });
      const back = await dialog(page)
        .getByRole("button", { name: "Voltar" })
        .boundingBox();
      expect(back.height).toBeLessThan(50);
      expect(
        await dialog(page).evaluate((d) => d.scrollWidth - d.clientWidth),
      ).toBeLessThanOrEqual(0);
      await close(page);
    });
  const hangs = {
    guild_features: () => (window.__hang = "guild_features"),
    guild_promotions: () => (window.__hang = "guild_promotions"),
  };
  const slowOff = () =>
    section(
      "desligado e interruptores pendurados: lista e compra na hora",
      async () => {
        const page = await open(390, "/mercado", "c10_off", {
          before: () => (window.__hang = "guild_features"),
        });
        await expect(page.locator(".ln-r3-item")).toHaveCount(6);
        await expect(page.getByLabel("Em promoção")).toHaveCount(0);
        await card(page, "Poção de cura").click();
        await button(page, "Comprar por 13,5 PO").click();
        await dialog(page).getByRole("button", { name: "Comprar" }).click();
        await expect(page.getByText("foi para a mochila")).toBeVisible();
        await expect(buyFor(page)).toBeEnabled();
        await close(page);
      },
    );
  const slowOn = () =>
    section(
      "ligado e resposta lenta: preço da promoção entra e pede aceite",
      async () => {
        for (const name of ["guild_features", "guild_promotions"]) {
          const page = await open(1440, "/mercado", "c10_player", {
            before: hangs[name],
          });
          await expect(page.locator(".ln-r3-item")).toHaveCount(6);
          await expect(card(page, "Espada longa").locator("del")).toHaveCount(
            0,
          );
          await card(page, "Espada longa").click();
          await button(page, "Comprar por 5 PO").click();
          const buy = dialog(page).getByRole("button", { name: "Comprar" });
          await buy.focus();
          await page.evaluate(() => (window.__hang = ""));
          await expect(dialog(page).getByRole("alert")).toHaveText(
            "O preço mudou de 5 PO para 3,5 PO.",
          );
          await expect(buy).toBeDisabled();
          await page.getByLabel("Aceito o preço novo, 3,5 PO").check();
          await buy.click();
          await expect(page.getByText("foi para a mochila")).toBeVisible();
          expect((await buys(page)).map((c) => c.b.expected_price_cp)).toEqual([
            350,
          ]);
          await close(page);
        }
      },
    );
  // Limite conhecido: sem os interruptores não dá para saber se há promoção. O servidor
  // recusa o preço cheio, a tela pergunta de novo e se corrige.
  const switchError = () =>
    section(
      "ligado e interruptores em erro: nada é cobrado errado e a tela se corrige",
      async () => {
        const page = await open(1440, "/mercado", "c10_player", {
          before: () => (window.__fail = "guild_features"),
        });
        await card(page, "Espada longa").click();
        await button(page, "Comprar por 5 PO").click();
        await page.evaluate(() => (window.__fail = ""));
        await dialog(page).getByRole("button", { name: "Comprar" }).click();
        await expect(page.getByText("Preço alterado")).toBeVisible();
        await expect(button(page, "Comprar por 3,5 PO")).toBeEnabled();
        await expect(page.getByText("foi para a mochila")).toHaveCount(0);
        await close(page);
      },
    );
  const clockSkew = () =>
    section(
      "hora do servidor: aparelho adiantado 5 horas não derruba a promoção",
      async () => {
        const page = await open(1440, "/mercado", "c10_player", {
          clock: true,
          before: () => {
            const back = (s) =>
              new Date(Date.parse(s) - 5 * 3600000).toISOString();
            window.__change = (data) => {
              data.now = back(data.now);
              for (const p of data.promotions) {
                p.starts_at = back(p.starts_at);
                p.ends_at = back(p.ends_at);
              }
            };
          },
        });
        await expect(card(page, "Amuleto da aurora")).toContainText("2,5 PO");
        await page.clock.fastForward(2 * 3600000 + 2000);
        await expect(
          card(page, "Amuleto da aurora").locator("del"),
        ).toHaveCount(0);
        await expect(card(page, "Amuleto da aurora")).toContainText("25 PO");
        await expect(card(page, "Espada longa")).toContainText("3,5 PO");
        await close(page);
      },
    );
  const early = () =>
    section(
      "encerrada antes, ouro e recusa: a tela acompanha o servidor",
      async () => {
        let page = await open(1440, "/mercado", "c10_player", {
          clock: true,
          before: poor,
        });
        await card(page, "Amuleto da aurora").click();
        await expect(buyFor(page)).toBeEnabled();
        await button(page, "Comprar por 2,5 PO").click();
        await page.evaluate(() => {
          window.__change = (data) => {
            data.promotions = data.promotions.filter(
              (p) => p.item_id !== "mock-item-4",
            );
          };
        });
        await page.clock.fastForward(61000);
        // O preço cheio não cabe na bolsa: nem dá para continuar.
        await expect(
          dialog(page).getByRole("button", { name: "Comprar", exact: true }),
        ).toBeDisabled();
        await expect(page.getByLabel(/^Aceito/)).toHaveCount(0);
        await expect(button(page, "Voltar")).toBeFocused();
        await expect(dialog(page)).toContainText("Faltam 15 PO.");
        await button(page, "Voltar").click();
        await expect(sheet(page)).toContainText("Faltam 15 PO.");
        await expect(card(page, "Amuleto da aurora")).toContainText(
          "Faltam 15 PO",
        );
        await close(page);
        // A tela tinha um preço velho: o servidor recusa, nada é cobrado e o preço se corrige.
        page = await open(1440, "/mercado", "c10_player", {
          before: () => {
            window.__change = (data) => {
              for (const p of data.promotions)
                if (p.item_id === "mock-item-0") p.price_cp = 300;
            };
          },
        });
        await card(page, "Espada longa").click();
        await button(page, "Comprar por 3 PO").click();
        await page.evaluate(() => (window.__change = null));
        await dialog(page).getByRole("button", { name: "Comprar" }).click();
        await expect(page.getByText("Preço alterado")).toBeVisible();
        await expect(button(page, "Comprar por 3,5 PO")).toBeEnabled();
        expect(await buys(page)).toHaveLength(1);
        await close(page);
      },
    );
  const failure = () =>
    section(
      "leitura das promoções falha: explica, segura a compra e tenta de novo",
      async () => {
        const page = await open(390, "/mercado", "c10_player", {
          clock: true,
          before: () => (window.__fail = "guild_promotions"),
        });
        await expect(
          page.getByRole("alert").filter({ hasText: "promoções" }),
        ).toBeVisible();
        await expect(page.locator(".ln-r3-item")).toHaveCount(0);
        await accessible(page, ".ln-market");
        await shot(page, "mercado-falha", 390, false);
        await page.evaluate(() => (window.__fail = ""));
        await button(page, "Tentar novamente").click();
        await expect(page.locator(".ln-r3-item")).toHaveCount(6);
        await card(page, "Espada longa").click();
        await expect(buyFor(page)).toBeEnabled();
        await page.evaluate(() => (window.__fail = "guild_promotions"));
        await page.clock.fastForward(61000);
        await expect(buyFor(page)).toBeDisabled();
        await expect(sheet(page)).toContainText(
          "Não foi possível conferir as promoções",
        );
        await accessible(page, ".ln-finish-sheet");
        await shot(page, "mercado-falha-detalhe", 390, false);
        await page.evaluate(() => (window.__fail = ""));
        await button(page, "Conferir o preço de novo").focus();
        await page.keyboard.press("Enter");
        await expect(buyFor(page)).toBeEnabled();
        await expect(sheet(page).locator("h2")).toBeFocused();
        await close(page);
      },
    );
  /** Dia e hora daqui a `hours`, como o campo do formulário espera, em Brasília. */
  const local = (hours) =>
    new Date(Date.now() + (hours - 3) * 3600000).toISOString().slice(0, 16);
  const admin = () =>
    section("administração: prévia, criar, agendar e encerrar", async () => {
      const page = await open(1440, "/admin", "c10_admin");
      const link = page.getByRole("link", { name: "Abrir as promoções" });
      await link.scrollIntoViewIfNeeded();
      await shot(page, "admin-entrada", 1440, false);
      await link.click();
      const rows = page.locator(".ln-promo-list li");
      await expect(rows).toHaveCount(3);
      await expect(rows.filter({ hasText: "Poção de cura" })).toContainText(
        "Não muda o preço: o desconto permanente deste item é de 10%",
      );
      await shot(page, "admin-ativas", 1440);
      await button(page, "Nova promoção").click();
      await expect(page.getByLabel("Item")).toBeFocused();
      const create = button(page, "Criar promoção");
      await expect(create).toBeDisabled();
      await page.getByLabel("Item").selectOption("mock-item-2");
      await page.getByLabel(/^Desconto/).fill("8");
      await expect(
        page.getByText("já tem 10% de desconto permanente"),
      ).toBeVisible();
      await accessible(page, ".ln-promotions");
      await shot(page, "admin-permanente-maior", 1440);
      await page.getByLabel("Item").selectOption("mock-item-3");
      await page.getByLabel(/^Desconto/).fill("20");
      await page.getByLabel(/^Termina em/).fill(local(5));
      await expect(page.locator(".ln-promo-preview")).toContainText("16 PO");
      await create.dblclick();
      await expect(rows).toHaveCount(4);
      expect(await calls(page, "promotion_create")).toHaveLength(1);
      await expect(button(page, "Nova promoção")).toBeFocused();
      // O período já ocupado é recusado, e o formulário fica como estava.
      await button(page, "Nova promoção").click();
      await page.getByLabel("Item").selectOption("mock-item-3");
      await page.getByLabel(/^Desconto/).fill("50");
      await page.getByLabel("Marcar dia e hora").check();
      await page.getByLabel(/^Começa em/).fill(local(2));
      await page.getByLabel(/^Termina em/).fill(local(30));
      await create.click();
      await expect(
        page.getByText("já tem promoção nesse período"),
      ).toBeVisible();
      await expect(page.getByLabel(/^Desconto/)).toHaveValue("50");
      const start = local(6);
      await page.getByLabel(/^Começa em/).fill(start);
      await create.click();
      await expect(button(page, "Agendadas")).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      await expect(rows).toHaveCount(3);
      expect((await calls(page, "promotion_create")).at(-1).b.starts_at).toBe(
        new Date(start + ":00-03:00").toISOString(),
      );
      const end = page.getByRole("button", {
        name: "Encerrar a promoção de Mochila de viagem",
      });
      await end.click();
      await expect(dialog(page)).toContainText("não vai mais começar");
      await button(page, "Voltar").click();
      await expect(end).toBeFocused();
      await end.click();
      await dialog(page)
        .getByRole("button", { name: "Encerrar", exact: true })
        .click();
      await expect(rows).toHaveCount(2);
      await expect(page.locator(".ln-promo-section h2")).toBeFocused();
      await button(page, "Ativas").click();
      await page
        .getByRole("button", { name: "Encerrar a promoção de Espada longa" })
        .click();
      await expect(dialog(page)).toContainText("volta agora para 5 PO");
      await shot(page, "admin-encerrar", 1440, false);
      await dialog(page)
        .getByRole("button", { name: "Encerrar", exact: true })
        .click();
      await expect(rows).toHaveCount(3);
      await button(page, "Encerradas").click();
      await expect(rows).toHaveCount(4);
      await expect(rows.filter({ hasText: "Mochila" }).first()).toContainText(
        "cancelada antes",
      );
      await expect(rows.first()).toContainText("encerrada antes do prazo");
      await accessible(page, ".ln-promotions");
      await shot(page, "admin-encerradas", 1440);
      await page.getByRole("link", { name: "← Administração" }).click();
      await expect(page.getByText("Promoção criada")).toHaveCount(2);
      await expect(
        page.getByText("Promoção encerrada", { exact: true }),
      ).toHaveCount(2);
      await close(page);
      const player = await open(1440, "/admin/promocoes", "c10_player");
      await expect(player.locator(".ln-hall")).toBeVisible();
      expect(await calls(player, "guild_promotions")).toHaveLength(0);
      await close(player);
    });
  const pages = () =>
    section(
      "administração: páginas anteriores e promoção que começa sozinha",
      async () => {
        const page = await open(1440, "/admin/promocoes", "c10_admin", {
          clock: true,
        });
        await page.evaluate(async () => {
          const { supabase } = await import("/src/lib/supabase.ts");
          for (let n = 0; n < 30; n++) {
            const { data } = await supabase.rpc("guild_promotion", {
              a: "promotion_create",
              b: {
                item_id: "mock-item-3",
                percent: 10,
                ends_at: new Date(Date.now() + 3600000).toISOString(),
              },
            });
            await supabase.rpc("guild_promotion", {
              a: "promotion_end",
              b: { promotion_id: data.id },
            });
          }
        });
        const rows = page.locator(".ln-promo-list li");
        await button(page, "Encerradas").click();
        await expect(rows).toHaveCount(30);
        await button(page, "Ver promoções anteriores").click();
        await expect(rows).toHaveCount(32);
        await expect(page.locator(".ln-promo-section h2")).toBeFocused();
        await button(page, "Agendadas").click();
        await expect(rows).toHaveCount(2);
        await page.clock.fastForward(24 * 3600000 + 2000);
        await expect(rows).toHaveCount(1);
        await close(page);
      },
    );
  const widths = () =>
    section("sem rolagem horizontal em 360, 390 e 1440", async () => {
      for (const width of [360, 390, 1440])
        await Promise.all(
          [
            ["/mercado", "c10_player", ".ln-r3-item", "mercado", ".ln-market"],
            [
              "/mercado",
              "c10_player",
              ".ln-r3-item",
              "detalhe",
              ".ln-finish-sheet",
            ],
            [
              "/admin/promocoes",
              "c10_admin",
              ".ln-promo-list li",
              "admin-lista",
              ".ln-promotions",
            ],
            [
              "/admin/promocoes",
              "c10_admin",
              ".ln-promo-list li",
              "admin-nova",
              ".ln-promotions",
            ],
          ].map(async ([path, scenario, ready, name, scope]) => {
            const page = await open(width, path, scenario);
            await expect(page.locator(ready).first()).toBeVisible();
            if (name === "detalhe") await card(page, "Espada longa").click();
            if (name === "admin-nova") {
              await button(page, "Nova promoção").click();
              await page.getByLabel("Item").selectOption("mock-item-3");
              await page.getByLabel(/^Desconto/).fill("20");
              await page.getByLabel("Marcar dia e hora").check();
              await page.getByLabel(/^Começa em/).fill(local(2));
              await page.getByLabel(/^Termina em/).fill(local(50));
            }
            await assertViewport(page, name + " " + width);
            await accessible(page, scope);
            if (width !== 360)
              await shot(page, name, width, name !== "detalhe");
            if (name === "detalhe" && width === 390) {
              await buyFor(page).click();
              await accessible(page, ".ln-ui-dialog[open]");
              await assertViewport(page, "confirmação 390");
              await shot(page, "mercado-confirmar", 390, false);
            }
            await close(page);
          }),
        );
    });
  // Quatro de cada vez, num navegador só.
  const queue = [
    admin,
    turn,
    failure,
    widths,
    early,
    purchase,
    clockSkew,
    twice,
    slowOff,
    slowOn,
    switchError,
    pages,
    ...same,
  ];
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (queue.length) await queue.shift()();
    }),
  );
  if (failures.length) throw Error("Falhas:\n" + failures.join("\n"));
  console.log("Ciclo 10: verificações concluídas.");
} finally {
  await browser?.close();
  server.kill();
}
