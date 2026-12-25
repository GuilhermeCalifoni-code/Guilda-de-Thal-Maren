// Ciclo 8: o que fica no ar (prazo, agenda, já joguei, como funciona, primeiros passos,
// releitura ao voltar) e as funções com interruptor, ligadas uma a uma. Prova também que,
// com tudo desligado, a tela é a mesma de um banco sem a migração.
import { chromium, expect as baseExpect } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdir, readFile } from "node:fs/promises";
import { assertViewport } from "./check-round-2-widths.mjs";
const expect = baseExpect.configure({ timeout: 8000 });
const port = "4236",
  base = "http://127.0.0.1:" + port,
  dir = "shots/ciclo-8";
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
// Roda no navegador: anota as leituras e as chamadas ao servidor de teste.
const patch = () => {
  window.__reads = [];
  window.__calls = [];
  window.__patchServer = (db) => {
    const from = db.from.bind(db),
      rpc = db.rpc.bind(db);
    db.from = (table) => {
      window.__reads.push(table);
      return from(table);
    };
    db.rpc = (name, args) => {
      window.__calls.push({ name, ...args });
      return rpc(name, args);
    };
    return db;
  };
};
let browser;
async function open(width, path, scenario) {
  const context = await browser.newContext({
      viewport: { width, height: 900 },
      reducedMotion: "reduce",
      acceptDownloads: true,
    }),
    page = await context.newPage();
  page.on("pageerror", (e) => failures.push(scenario + ": " + e.message));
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
  await page.goto(
    base + path + (path.includes("?") ? "&" : "?") + "mock=" + scenario,
  );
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
const dialog = (page) => page.locator("dialog[open]");
const calls = (page, action) =>
  page.evaluate(
    (a) => window.__calls.filter((c) => c.a === a).map((c) => c.b),
    action,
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
        const target = el.matches("input[type=checkbox]")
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
const detail = (page) => page.locator(".ln-contract-detail");
const first = "/contratos/mock-mission-1",
  second = "/contratos/mock-mission-2";
const newTables = [
  "guild_session_info",
  "guild_item_uses",
  "guild_terms",
  "guild_terms_acceptances",
];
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
  await close(await open(1440, first, "c8_off"));
  // Desligado: mesmo HTML que o banco sem a migração, e nenhuma leitura nova.
  const offPages = [
    "/",
    "/contratos",
    first,
    second,
    "/contratos/mock-mission-3",
    "/personagens",
    "/personagens/mock-char-1/editar",
    "/mercado",
    "/mensagens",
    "/perfil",
    "/como-funciona",
  ];
  const html = (page) =>
    page.locator(".ln-shell").evaluate((el) =>
      el.outerHTML
        // Contagem regressiva em minutos e ids gerados pelo React.
        .replace(/«?_?r_?[a-z0-9]+_?»?(?=["\s])/g, ""),
    );
  const same = offPages.map((path) =>
    section("desligado é igual ao banco de hoje: " + path, async () => {
      const [off, old] = await Promise.all(
        ["c8_off", "c8_no_migration"].map((s) => open(1440, path, s)),
      );
      // As duas páginas terminam de carregar em momentos diferentes.
      await expect(async () =>
        expect(await html(off)).toBe(await html(old)),
      ).toPass({ timeout: 8000 });
      const reads = await off.evaluate(() => window.__reads);
      expect(reads.filter((t) => newTables.includes(t))).toEqual([]);
      const names = await off.evaluate(() => window.__calls.map((c) => c.name));
      expect(
        names.filter((n) =>
          ["guild_player", "guild_party", "guild_terms_status"].includes(n),
        ),
      ).toEqual([]);
      await Promise.all([close(off), close(old)]);
    }),
  );
  const run = async (list) => {
    // Em grupos: um navegador só, com poucas páginas ao mesmo tempo.
    for (let i = 0; i < list.length; i += 6)
      await Promise.all(list.slice(i, i + 6).map((task) => task()));
  };
  await Promise.all(same);
  await run([
    () =>
      section(
        "desligado: /regras não existe e o mestre não vê o editor",
        async () => {
          const page = await open(1440, "/regras", "c8_off");
          await expect(page).toHaveURL(/\/(\?.*)?$/);
          await expect(page.locator(".ln-hall")).toBeVisible();
          await close(page);
          const gm = await open(1440, "/mestres", "gm");
          await expect(gm.locator(".ln-session-editor")).toHaveCount(0);
          await close(gm);
        },
      ),
    ...[360, 390, 1440].flatMap((width) => [
      () =>
        section(
          "contrato reservado, agenda e já joguei em " + width,
          async () => {
            const page = await open(width, first, "player");
            await expect(detail(page)).toContainText("horário de Brasília");
            const [download] = await Promise.all([
              page.waitForEvent("download"),
              button(page, "Adicionar à agenda").click(),
            ]);
            expect(download.suggestedFilename()).toBe(
              "a-ponte-das-sombras.ics",
            );
            const ics = await readFile(await download.path(), "utf8");
            expect(ics).toMatch(/DTSTART:\d{8}T\d{6}Z\r\nDTEND:\d{8}T\d{6}Z/);
            await assertViewport(page, "contrato " + width);
            await accessible(page, ".ln-contract-detail");
            await shot(page, "contrato", width);
            await page.goto(base + "/contratos?mock=r2");
            await settled(page);
            await button(page, "Já joguei").click();
            await expect(page.locator(".ln-contract-card")).toContainText([
              /Aldric Vale · (Presente|Ausente)/,
            ]);
            await assertViewport(page, "já joguei " + width);
            await accessible(page, ".ln-contract-list-region .ln-ui-chips");
            await shot(page, "ja-joguei", width);
            await close(page);
          },
        ),
      () =>
        section("como funciona em " + width, async () => {
          const page = await open(width, "/perfil", "c8_cancel_24h");
          await page
            .locator(".dash-footer")
            .getByRole("link", { name: "Como funciona" })
            .click();
          await expect(
            page.getByRole("heading", { name: "Como funciona", level: 1 }),
          ).toBeVisible();
          await expect(page.locator(".ln-guide")).toContainText(
            "24 horas antes",
          );
          await expect(page.locator(".ln-guide")).toContainText("456 PEG");
          await assertViewport(page, "guia " + width);
          await accessible(page, ".ln-guide");
          await shot(page, "como-funciona", width);
          await close(page);
        }),
      () =>
        section("aceite das regras em " + width, async () => {
          const page = await open(width, second, "c8_terms");
          await detail(page)
            .getByRole("link", { name: "Ler e aceitar as regras" })
            .click();
          const send = button(page, "Registrar aceite");
          await expect(send).toBeDisabled();
          const boxes = page.locator(".ln-terms-accept input");
          await expect(boxes.nth(0)).not.toBeChecked();
          await expect(boxes.nth(1)).not.toBeChecked();
          await expect(page.locator(".ln-terms-version").first()).toContainText(
            /versão 1 · publicada em/,
          );
          await assertViewport(page, "regras " + width);
          await accessible(page, ".ln-terms");
          await shot(page, "regras", width);
          // Só teclado.
          await boxes.nth(0).focus();
          await page.keyboard.press("Space");
          await expect(send).toBeDisabled();
          await page.keyboard.press("Tab");
          await page.keyboard.press("Space");
          await expect(send).toBeEnabled();
          await page.keyboard.press("Tab");
          await page.keyboard.press("Enter");
          await expect(
            page.getByRole("heading", { name: "Regras da Guilda", level: 1 }),
          ).toBeFocused();
          const [sent] = await calls(page, "terms_accept");
          expect(sent.age_confirmed).toBe(true);
          expect(sent.documents).toHaveLength(2);
          expect(Object.keys(sent.documents[0]).sort()).toEqual(["hash", "id"]);
          await page.getByRole("link", { name: "Voltar ao contrato" }).click();
          await expect(
            detail(page).getByRole("button", { name: /^Reservar com/ }),
          ).toBeEnabled();
          await close(page);
        }),
      () =>
        section("sessão, companhia e desistência em " + width, async () => {
          const page = await open(width, first, "c8_all"),
            box = page.locator(".ln-session-info");
          await expect(box).toContainText("Entre 10 minutos antes");
          const call = box.getByRole("link", { name: /Entrar na chamada/ });
          await expect(call).toHaveAttribute("target", "_blank");
          await expect(call).toHaveAttribute("rel", "noopener noreferrer");
          await expect(page.locator(".ln-party li")).toHaveCount(3);
          await expect(page.locator(".ln-party")).toContainText(
            "Ladina · Nível 3",
          );
          await expect(page.locator(".ln-party")).not.toContainText("Conta de");
          await assertViewport(page, "sessão " + width);
          await accessible(page, ".ln-contract-detail");
          await shot(page, "sessao", width);
          await close(page);
          const late = await open(width, first, "c8_late_withdraw");
          await button(late, "Desistir da vaga").click();
          await expect(dialog(late)).toContainText("Não conta como falta");
          await shot(late, "desistir", width, false);
          await dialog(late)
            .getByRole("button", { name: "Desistir da vaga" })
            .click();
          await expect(late.locator(".ln-contract-feedback")).toContainText(
            "Você desistiu",
          );
          await expect(late.locator(".ln-contract-feedback")).toBeInViewport();
          await expect(button(late, "Desistir da vaga")).toHaveCount(0);
          await close(late);
        }),
      () =>
        section("usar item em " + width, async () => {
          const page = await open(width, "/personagens", "c8_item_use"),
            use = page.locator(".ln-backpack button").first();
          await use.click();
          await expect(dialog(page)).toContainText("não volta");
          await assertViewport(page, "item " + width);
          await shot(page, "usar-item", width, false);
          await dialog(page)
            .getByRole("button", { name: "Usar", exact: true })
            .click();
          await expect(page.locator(".ln-item-uses li")).toHaveCount(1);
          const [sent] = await calls(page, "item_use");
          expect(sent.quantity).toBe(1);
          await accessible(page, ".ln-item-uses");
          // Último item: o foco fica na mochila, não some.
          while (await use.count()) {
            await use.click();
            await dialog(page)
              .getByRole("button", { name: "Usar", exact: true })
              .click();
            await expect(dialog(page)).toHaveCount(0);
            await page.waitForTimeout(400);
          }
          expect(
            await page.evaluate(() => document.activeElement !== document.body),
          ).toBe(true);
          await assertViewport(page, "itens usados " + width);
          await close(page);
        }),
      () =>
        section("primeiros passos em " + width, async () => {
          const page = await open(width, "/", "empty");
          await expect(page.locator(".ln-first-steps li")).not.toHaveCount(0);
          // No computador, a cena do Salão sangra de propósito, cortada pela moldura.
          if (width < 960) await assertViewport(page, "salão " + width);
          else
            expect(
              await page.evaluate(() => document.documentElement.scrollWidth),
            ).toBe(width);
          await accessible(page, ".ln-next-table");
          await shot(page, "primeiros-passos", width);
          await close(page);
          const player = await open(width, "/", "player");
          await expect(player.locator(".ln-first-steps")).toHaveCount(0);
          await close(player);
        }),
    ]),
    () =>
      section(
        "confirmação da reserva: prazo vencido, aberto e 24 horas",
        async () => {
          const text = async (scenario, path) => {
            const page = await open(390, path, scenario);
            await detail(page)
              .getByRole("button", { name: /^Reservar com/ })
              .click();
            const found = await dialog(page).textContent();
            if (scenario === "c8_off") await shot(page, "reserva", 390, false);
            await close(page);
            return found;
          };
          const past = await text("c8_off", second);
          expect(past).toContain("48 horas antes");
          expect(past).toContain("não pode ser desfeita");
          expect(past).toContain("perde o crédito");
          expect(await text("c8_cancel_24h", second)).toContain(
            "Dá para cancelar até",
          );
          expect(await text("player", second)).toContain("horário de Brasília");
        },
      ),
    () =>
      section("mesmo horário: recusa na reserva e aviso na fila", async () => {
        const page = await open(390, second, "c8_no_overlap");
        await detail(page)
          .getByRole("button", { name: /^Reservar com/ })
          .click();
        await dialog(page).getByRole("button", { name: "Confirmar" }).click();
        const feedback = page.locator(".ln-contract-feedback");
        await expect(feedback).toContainText("Você já tem reserva em");
        await expect(feedback).toBeInViewport();
        await shot(page, "mesmo-horario", 390, false);
        await close(page);
        const wait = await open(
          390,
          "/contratos/mock-mission-3",
          "c8_no_overlap",
        );
        await button(wait, "Entrar na lista de espera").click();
        await expect(wait.locator(".ln-contract-feedback")).toContainText(
          /Nome inscrito.*Atenção: Você já tem reserva em/,
        );
        await close(wait);
      }),
    () =>
      section(
        "PV sem revisão: texto do editor e ficha segue aprovada",
        async () => {
          const page = await open(
            390,
            "/personagens/mock-char-1/editar",
            "c8_hp_no_review",
          );
          await expect(page.locator(".ln-sheet-editor")).toContainText(
            "Se você mudar só os PV atuais",
          );
          await page.locator("#hp_current").fill("5");
          await shot(page, "editor-pv", 390, false);
          await button(page, "Salvar os PV atuais").click();
          await expect(page.locator(".ln-character-content")).toContainText(
            "Ficha aprovada",
          );
          await expect(page.locator(".ln-character-content")).toContainText(
            "5 / ",
          );
          await close(page);
        },
      ),
    ...[390, 1440].map(
      (width) => () =>
        section("mestre escreve as instruções em " + width, async () => {
          const page = await open(width, "/mestres", "c8_gm");
          await button(page, "Gerenciar contrato").first().click();
          const form = page.locator(".ln-session-editor");
          await expect(form.getByLabel(/Link da chamada/)).toHaveValue(
            "https://chamada.example/mesa-1",
          );
          await form.getByLabel(/Link da chamada/).fill("http://sem-s.example");
          await expect(button(page, "Salvar para os inscritos")).toBeDisabled();
          await form
            .getByLabel(/Link da chamada/)
            .fill("https://chamada.example/nova");
          await form.scrollIntoViewIfNeeded();
          await assertViewport(page, "editor da sessão " + width);
          await accessible(page, ".ln-session-editor");
          await shot(page, "mestre-sessao", width);
          await button(page, "Salvar para os inscritos").click();
          await expect
            .poll(() => calls(page, "session_info_set"))
            .toEqual([
              {
                mission_id: "mock-mission-1",
                call_url: "https://chamada.example/nova",
                instructions: "Entre 10 minutos antes e deixe a ficha aberta.",
              },
            ]);
          await expect(button(page, "Salvar para os inscritos")).toBeDisabled();
          await close(page);
        }),
    ),
    ...[390, 1440].map(
      (width) => () =>
        section("Super ADM publica com prévia em " + width, async () => {
          const page = await open(width, "/regras", "c8_super_admin");
          const text = page.getByRole("textbox", { name: "Texto" });
          await text.fill("[PREENCHER: CNPJ]");
          await button(page, "Ver a prévia").click();
          await expect(button(page, "Publicar versão 1")).toBeDisabled();
          await text.fill(
            '# Regulamento\n\n**Em resumo:** curto.\n\n<img src=x onerror="window.__hacked=1">\n\n> **DESTAQUE: créditos**\n>\n> Não acumulam.\n\n| Cargo | Faz |\n|---|---|\n| Jogador | Joga |\n\n- um\n- dois',
          );
          await button(page, "Ver a prévia").click();
          const preview = page.locator(".ln-terms-preview");
          await expect(preview.locator(".ln-terms-highlight")).toContainText(
            "Não acumulam",
          );
          await expect(preview.locator("table")).toHaveCount(1);
          await expect(preview.locator("img")).toHaveCount(0);
          expect(await page.evaluate(() => window.__hacked)).toBeUndefined();
          await assertViewport(page, "publicação " + width);
          await accessible(page, ".ln-terms");
          await shot(page, "publicar", width);
          await button(page, "Publicar versão 1").click();
          await dialog(page).getByRole("button", { name: "Publicar" }).click();
          await expect(page.locator("article .ln-terms-version")).toContainText(
            "versão 1",
          );
          await close(page);
          // Com o aceite desligado, o Super ADM já prepara os textos; os outros não.
          const early = await open(width, "/perfil", "super_admin");
          await early.getByRole("link", { name: /Ler e publicar/ }).click();
          await expect(early.locator(".ln-terms")).toContainText(
            "O aceite está desligado",
          );
          await expect(early.locator(".ln-terms-publish")).toBeVisible();
          await accessible(early, ".ln-terms");
          await close(early);
          const other = await open(width, "/regras", "admin");
          await expect(other.locator(".ln-terms")).toHaveCount(0);
          await close(other);
          const admin = await open(width, "/regras", "c8_terms");
          await expect(admin.locator(".ln-terms-publish")).toHaveCount(0);
          await close(admin);
        }),
    ),
    () =>
      section("releitura no Perfil", async () => {
        const page = await open(390, "/perfil", "c8_all");
        await expect(page.locator("#regras")).toContainText("aceita em");
        await accessible(page, "#regras");
        await page.getByRole("link", { name: /Reler as regras/ }).click();
        await expect(page.locator(".ln-terms-text")).toHaveCount(2);
        await expect(page.locator(".ln-terms-accept")).toHaveCount(0);
        await close(page);
      }),
    () =>
      section("aviso abre o contrato", async () => {
        const page = await open(390, "/mensagens", "c7_absent");
        const note = page
          .locator(".ln-r3-message")
          .filter({ hasText: "Falta registrada" });
        await note.getByRole("link", { name: /Abrir o contrato/ }).click();
        await expect(detail(page)).toBeVisible();
        await close(page);
      }),
    () =>
      section("voltar à aba relê sem perder o que se escreve", async () => {
        const page = await open(1440, "/contratos", "player");
        await page.getByLabel("Buscar contratos").fill("Ecos");
        await page.evaluate(() => {
          window.__alive = true;
          window.__reads = [];
          document.dispatchEvent(new Event("visibilitychange"));
        });
        // Ida e volta imediata não relê.
        expect(await page.evaluate(() => window.__reads)).toEqual([]);
        await page.evaluate(() => {
          const real = Date.now;
          Date.now = () => real() + 10000;
          document.dispatchEvent(new Event("visibilitychange"));
          window.dispatchEvent(new Event("focus"));
        });
        await expect
          .poll(() => page.evaluate(() => [...window.__reads].sort()))
          .toEqual([
            "guild_missions",
            "guild_notifications",
            "guild_reservations",
            "guild_waitlist",
          ]);
        await expect(page.getByLabel("Buscar contratos")).toHaveValue("Ecos");
        expect(await page.evaluate(() => window.__alive)).toBe(true);
        await close(page);
      }),
  ]);
  if (failures.length) throw Error("Falhas:\n" + failures.join("\n"));
  console.log("Ciclo 8: verificações concluídas.");
} finally {
  await browser?.close();
  server.kill();
}
