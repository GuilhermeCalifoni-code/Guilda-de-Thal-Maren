// Ciclo 13: correções finais do jogador. Os casos que o modo de teste não tem são
// montados aqui, mudando o que o servidor simulado responde.
import { chromium, expect as baseExpect } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { assertViewport } from "./check-round-2-widths.mjs";
const expect = baseExpect.configure({ timeout: 8000 });
const port = "4241",
  base = "http://127.0.0.1:" + port,
  dir = process.env.SHOTS_DIR || "shots/ciclo-13";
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
// Roda no navegador, antes do site: conta as leituras e altera as respostas.
const patch = (options) => {
  window.__reads = [];
  window.__set = options;
  const lost = { code: "", message: "TypeError: Failed to fetch" };
  window.__patchServer = (db) => {
    const rpc = db.rpc.bind(db),
      from = db.from.bind(db);
    db.rpc = async (name, args) => {
      const set = window.__set;
      window.__reads.push(name);
      if (args?.a === "buy") {
        (window.__buys ??= []).push(args.b);
        // A compra entra, mas a resposta se perde no caminho.
        if (set.lose) return { data: null, error: lost };
      }
      if (set.fail?.includes(name)) return { data: null, error: lost };
      const result = await rpc(name, args);
      if (name === "guild_features") Object.assign(result.data, set.features);
      if (name === "guild_vtt" && set.room && result.data)
        result.data = { ...result.data, open: true };
      return result;
    };
    db.from = (table) => {
      window.__reads.push(table);
      const q = from(table),
        then = q.then.bind(q);
      q.then = (done, failed) =>
        then((r) => {
          const set = window.__set;
          if (set.fail?.includes(table))
            return done({ data: null, error: lost });
          for (const row of [r.data ?? []].flat())
            Object.assign(
              row,
              set.rows?.[table]?.[row.id] ?? set.rows?.[table]?.all,
            );
          return done(r);
        }, failed);
      return q;
    };
    return db;
  };
};
let browser;
async function open(width, path, scenario, options = {}) {
  const context = await browser.newContext({
      viewport: { width, height: 900 },
      reducedMotion: "reduce",
    }),
    page = await context.newPage();
  page.on("pageerror", (e) => failures.push(scenario + ": " + e.message));
  if (options.clock) await page.clock.install();
  await page.addInitScript(patch, options);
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
  await expect(
    page.locator(scenario === "login" ? ".ln-login h1" : ".ln-header"),
  ).toBeVisible();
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
const detail = (page) => page.locator(".ln-contract-detail");
const shot = (page, name, width) =>
  page.screenshot({
    path: `${dir}/${name}-${width}.png`,
    animations: "disabled",
    fullPage: true,
  });
const count = (page, name) =>
  page.evaluate((n) => window.__reads.filter((x) => x === n).length, name);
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
const HOUR = 3600000,
  at = (hours) => new Date(Date.now() + hours * HOUR).toISOString();
const month = (back) => {
  const [y, m] = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
  })
    .format(new Date())
    .split("-");
  return new Date(Date.UTC(+y, +m - 1 - back, 1)).toISOString().slice(0, 10);
};
const mine = "/contratos/mock-mission-1";
/** A reserva do cenário, com o crédito gasto como o caso pede. */
const booked = (row, extra) => ({
  ...extra,
  rows: {
    guild_reservations: { all: row },
    guild_missions: { "mock-mission-1": { starts_at: at(48) } },
  },
});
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
  await close(await open(1440, mine, "player"));
  const queue = [
    ...[
      [
        "mês anterior",
        { spent: true, cycle: month(1) },
        "não volta",
        "não voltou",
      ],
      [
        "mês corrente",
        { spent: true, cycle: month(0) },
        /volta/,
        "voltou para",
      ],
      [
        "sem gasto",
        { spent: false, cycle: month(1) },
        "não gastou",
        "não tinha gastado",
      ],
    ].map(
      ([name, row, before, after]) =>
        () =>
          section("cancelar reserva: " + name, async () => {
            const page = await open(390, mine, "c8_cancel_24h", booked(row));
            await expect(detail(page)).toContainText(before);
            await expect(detail(page)).not.toContainText(
              "Sem perder o crédito",
            );
            await button(page, "Cancelar reserva").click();
            await expect(dialog(page)).toContainText("Dá para cancelar até");
            await expect(dialog(page)).toContainText(before);
            await assertViewport(page, "cancelar " + name);
            await button(page, "Confirmar").click();
            await expect(page.locator(".ln-contract-feedback")).toContainText(
              after,
            );
            await close(page);
          }),
    ),
    () =>
      section("sem conexão: em português, sem valores falsos", async () => {
        for (const [path, scenario] of [
          ["/contratos", "player"],
          ["/mercado", "player"],
        ]) {
          const page = await open(390, path, scenario, {
            fail: ["guild_characters", "guild_credits"],
          });
          const main = page.locator(".dash-content");
          await expect(main).toContainText("Sem conexão com a Guilda");
          await expect(main).toContainText("Personagens indisponíveis");
          for (const wrong of [
            /fetch/i,
            "Escolha um personagem",
            "0 PO",
            "0 créditos",
          ])
            await expect(main).not.toContainText(wrong);
          await assertViewport(page, "sem conexão " + path);
          await shot(page, "sem-conexao" + path.replace("/", "-"), 390);
          await page.evaluate(() => (window.__set.fail = []));
          await button(page, "Tentar novamente").first().click();
          await expect(main).not.toContainText("Sem conexão");
          await expect(main).not.toContainText("Personagens indisponíveis");
          await close(page);
        }
      }),
    () =>
      section("sem personagem: o mural não parece vazio", async () => {
        const hall = await open(390, "/", "r2_no_character");
        await expect(hall.locator(".ln-place-missions small")).toHaveText(
          /^\d+ contratos? abertos?$/,
        );
        await close(hall);
        const page = await open(390, "/contratos", "r2_no_character");
        await expect(
          page.getByRole("link", { name: "Criar personagem" }),
        ).toHaveAttribute("href", "/personagens");
        await assertViewport(page, "mural sem personagem");
        await accessible(page, ".ln-ui-empty");
        await shot(page, "sem-personagem", 390);
        await close(page);
      }),
    () =>
      section(
        "choque de horário: avisa antes, só com a função ligada",
        async () => {
          const start = at(72);
          const rows = {
            guild_missions: {
              "mock-mission-1": { starts_at: start },
              "mock-mission-2": { starts_at: start },
            },
          };
          const on = await open(390, "/contratos/mock-mission-2", "player", {
            rows,
            features: { no_overlap: true },
          });
          await expect(button(on, "Choque de horário")).toBeDisabled();
          await expect(detail(on)).toContainText("Você já tem reserva em ");
          await assertViewport(on, "choque");
          await shot(on, "choque", 390);
          await close(on);
          const off = await open(390, "/contratos/mock-mission-2", "player", {
            rows,
            features: { no_overlap: false },
          });
          await expect(
            off.getByRole("button", { name: /^Reservar com/ }),
          ).toBeEnabled();
          await close(off);
        },
      ),
    ...[390, 1440].map(
      (width) => () =>
        section(
          "mesa aberta: entrar longe de cancelar em " + width,
          async () => {
            const page = await open(
              width,
              mine,
              "c8_cancel_24h",
              booked({ spent: true, cycle: month(0) }, { room: true }),
            );
            const enter = page.getByRole("link", { name: "Entrar na mesa" });
            await expect(enter).toHaveClass(/ln-ui-primary/);
            await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
            const [a, b] = await Promise.all([
              enter.boundingBox(),
              button(page, "Cancelar reserva").boundingBox(),
            ]);
            const gap = Math.max(b.y - a.y - a.height, a.y - b.y - b.height);
            expect(gap).toBeGreaterThan(23);
            await assertViewport(page, "mesa aberta " + width);
            await accessible(page, ".ln-contract-apart, .ln-contract-sticky");
            await shot(page, "mesa-aberta", width);
            await close(page);
          },
        ),
    ),
    ...[360, 1440].map(
      (width) => () =>
        section("sem plano: a quem pedir, em " + width, async () => {
          const page = await open(width, "/", "r4_missing_subscription", {
            features: { support: true },
            rows: { guild_reservations: { all: { owner_id: "outra" } } },
          });
          await expect(page.locator(".ln-first-steps")).toContainText(
            "Peça seu plano à administração",
          );
          await expect(
            page.locator(".ln-next-table .ln-primary-link"),
          ).toHaveAttribute("href", "/suporte");
          await accessible(page, ".ln-next-table, .ln-subscription-notice");
          expect(
            await page.evaluate(() => document.documentElement.scrollWidth),
          ).toBe(width);
          await shot(page, "sem-plano", width);
          await close(page);
        }),
    ),
    () =>
      section("staff não vê o passo do plano", async () => {
        const page = await open(390, "/", "r4_gm", {
          features: { support: true },
          rows: { guild_reservations: { all: { owner_id: "outra" } } },
        });
        await expect(page.locator(".ln-next-table")).not.toContainText("plano");
        await close(page);
      }),
    () =>
      section("mesa: só é acompanhada perto da sessão", async () => {
        const reads = async (hours) => {
          const page = await open(1440, "/", "player", {
            clock: true,
            rows: {
              guild_missions: { "mock-mission-1": { starts_at: at(hours) } },
              guild_reservations: { all: { mission_id: "mock-mission-1" } },
            },
          });
          const first = await count(page, "guild_vtt");
          for (let i = 0; i < 4; i++) {
            await page.clock.runFor(31000);
            await page.waitForTimeout(50);
          }
          const later = await count(page, "guild_vtt");
          await close(page);
          return [first, later - first];
        };
        expect(await reads(72)).toEqual([1, 0]);
        expect((await reads(0.5))[1]).toBeGreaterThan(2);
        expect((await reads(-1))[1]).toBeGreaterThan(2);
      }),
    () =>
      section(
        "voltar à aba: recompensa e crédito novos, rascunho intacto",
        async () => {
          const page = await open(1440, "/", "player");
          const pill = page.locator(".ln-character-pill");
          const back = (rows) =>
            page.evaluate((next) => {
              window.__set.rows = next;
              window.__reads = [];
              const real = Date.now;
              Date.now = () => real() + 6000;
              document.dispatchEvent(new Event("visibilitychange"));
              window.dispatchEvent(new Event("focus"));
              window.dispatchEvent(new Event("focus"));
            }, rows);
          await back({
            guild_characters: { all: { gold_cp: 98700 } },
            guild_credits: { all: { balance: 5, unlimited: false } },
          });
          await expect(pill).toContainText("987 PO");
          await expect(pill).toContainText("5 créditos");
          for (const table of ["guild_characters", "guild_credits"])
            expect(await count(page, table)).toBe(1);
          await close(page);
          const editor = await open(
            1440,
            "/personagens/mock-char-1/editar",
            "player",
          );
          const name = editor.getByLabel("Nome", { exact: true });
          await name.fill("Rascunho Vivo");
          await editor.evaluate(() => {
            window.__set.rows = {
              guild_characters: { all: { name: "Do banco" } },
            };
            const real = Date.now;
            Date.now = () => real() + 6000;
            window.dispatchEvent(new Event("focus"));
          });
          await expect(editor.locator(".ln-r2-pagehead")).toContainText(
            "Do banco",
          );
          await expect(name).toHaveValue("Rascunho Vivo");
          await close(editor);
        },
      ),
    () =>
      section("compra: a mesma chave até concluir", async () => {
        const page = await open(1440, "/mercado", "player");
        const items = page.locator(".ln-r3-item:not([class*=sold])");
        const buy = async () => {
          await page
            .locator(".ln-finish-sheet")
            .getByRole("button", { name: /^Comprar por/ })
            .click();
          await dialog(page)
            .getByRole("button", { name: "Comprar", exact: true })
            .click();
          await expect(
            page
              .locator(".ln-finish-sheet")
              .getByRole("button", { name: /^Comprar por/ }),
          ).toBeEnabled();
        };
        const names = await items.evaluateAll((all) =>
          all.map((el) => el.querySelector("h3").textContent),
        );
        const pick = (name) =>
          items.filter({ has: page.getByText(name, { exact: true }) }).click();
        // As mercadorias que a bolsa compra mais de uma vez.
        const usable = [];
        for (const name of names) {
          await pick(name);
          if (
            await page
              .locator(".ln-finish-sheet")
              .getByRole("button", { name: /^Comprar por/ })
              .isEnabled()
          )
            usable.push(name);
        }
        await pick(usable[0]);
        await page.evaluate(() => (window.__set.lose = true));
        await buy();
        await buy();
        await pick(usable[1]);
        await buy();
        await page.evaluate(() => (window.__set.lose = false));
        await buy();
        await buy();
        const keys = await page.evaluate(() => window.__buys.map((b) => b.key));
        expect(keys).toHaveLength(5);
        for (const key of keys) expect(key).toMatch(/^[0-9a-f-]{36}$/);
        // Repetição, repetição | outro item, conclusão | outra compra do mesmo item.
        expect(keys.map((k) => keys.indexOf(k))).toEqual([0, 0, 2, 2, 4]);
        await close(page);
      }),
    () =>
      section("Como funciona segue os interruptores", async () => {
        const words = [
          "mesmo horário",
          "Devolução de compra",
          "Abrir um chamado",
        ];
        for (const on of [true, false]) {
          const page = await open(360, "/como-funciona", "player", {
            features: { no_overlap: on, purchase_refund: on, support: on },
          });
          const guide = page.locator(".ln-guide");
          for (const word of words)
            if (on) await expect(guide).toContainText(word);
            else await expect(guide).not.toContainText(word);
          await assertViewport(page, "guia " + on);
          if (on) await accessible(page, ".ln-support-link");
          if (on) await shot(page, "guia", 360);
          await close(page);
        }
      }),
    ...[360, 390, 1440].map(
      (width) => () =>
        section("login e rodapé em " + width, async () => {
          const page = await open(width, "/", "login");
          await accessible(page, ".ln-login-content");
          const center = (selector) =>
            page.locator(selector).evaluate((el) => {
              const r = el.getBoundingClientRect();
              return r.left + r.width / 2;
            });
          expect(
            Math.abs(
              (await center(".ln-login-crest")) -
                (await center(".ln-login h1")),
            ),
          ).toBeLessThan(2);
          await assertViewport(page, "login " + width);
          await shot(page, "login", width);
          await close(page);
          const inside = await open(width, "/perfil", "player", {
            features: { support: true },
          });
          const footer = inside.locator(".dash-footer");
          expect(
            await footer.evaluate((el) => getComputedStyle(el).fontFamily),
          ).toContain("Alegreya Sans");
          await accessible(inside, ".dash-footer, .ln-support-link");
          await assertViewport(inside, "perfil " + width);
          await close(inside);
        }),
    ),
  ];
  // Quatro de cada vez, num navegador só.
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (queue.length) await queue.shift()();
    }),
  );
  if (failures.length) throw Error("Falhas:\n" + failures.join("\n"));
  console.log("Ciclo 13: verificações concluídas.");
} finally {
  await browser?.close();
  server.kill();
}
