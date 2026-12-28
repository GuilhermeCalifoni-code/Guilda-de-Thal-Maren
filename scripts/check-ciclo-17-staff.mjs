// Ciclo 17, staff: remarcar, duas mesas, corrigir recompensa, item e conta de jogador.
import { chromium, expect as baseExpect } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { assertViewport } from "./check-round-2-widths.mjs";
const expect = baseExpect.configure({ timeout: 8000 });
const port = "4781",
  base = "http://127.0.0.1:" + port,
  dir = process.env.SHOTS_DIR || "shots/ciclo-17-staff";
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
// Roda no navegador: conta os envios e, com window.__refuse, recusa a próxima conta.
const patch = () => {
  window.__sent = [];
  const setup = JSON.parse(sessionStorage.getItem("setup") || "{}");
  window.__patchServer = (db) => {
    const rpc = db.rpc.bind(db),
      invoke = db.functions.invoke.bind(db.functions);
    db.rpc = (name, args) => {
      if (args?.a) window.__sent.push({ action: args.a, ...args.b });
      // Banco sem a migração do ciclo 17: as chaves nem existem.
      if (setup.old && name === "guild_features")
        return Promise.resolve({ data: { support: true }, error: null });
      return rpc(name, args);
    };
    const from = db.from.bind(db);
    db.from = (table) => {
      const q = from(table),
        then = q.then.bind(q);
      if (setup.queue && table === "guild_waitlist")
        q.then = (done, failed) =>
          then((r) => {
            for (const w of r.data)
              if (w.id === "mock-c17-wait") w.mission_id = setup.queue;
            return done(r);
          }, failed);
      return q;
    };
    db.functions.invoke = async (name, options) => {
      window.__sent.push(options.body);
      const error = window.__refuse;
      window.__refuse = "";
      return error
        ? {
            data: null,
            error: { context: new Response(JSON.stringify({ error })) },
          }
        : invoke(name, options);
    };
    return db;
  };
};
let browser;
async function open(width, scenario, path = "/mestres", ready, setup = {}) {
  const context = await browser.newContext({
      viewport: { width, height: 900 },
      reducedMotion: "reduce",
    }),
    page = await context.newPage();
  page.on("pageerror", (e) => failures.push("página: " + e.message));
  await page.addInitScript(
    (x) => sessionStorage.setItem("setup", JSON.stringify(x)),
    setup,
  );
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
  await page.goto(base + path + "?mock=" + scenario);
  await expect(page.locator(ready ?? ".contract-paper").first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  return page;
}
const card = (page, title) =>
  page.locator(".contract-paper").filter({ hasText: title });
const manage = (page, title) =>
  card(page, title).getByRole("button", { name: "Gerenciar contrato" }).click();
const sent = (page, action) =>
  page.evaluate(
    (a) => window.__sent.filter((x) => x.action === a).length,
    action,
  );
/** Data e hora de Brasília daqui a tantos dias, no formato do campo. */
const local = (days, hour = "18:00") =>
  new Date(Date.now() + days * 86400000)
    .toLocaleString("sv-SE", { timeZone: "America/Sao_Paulo" })
    .slice(0, 10) +
  "T" +
  hour;
/** Dois cliques seguidos, sem acertar o que está atrás da janela que fecha. */
const twice = (button) => {
  button.click();
  button.click();
};
const startOf = (page, id) =>
  page.evaluate(async (id) => {
    const { supabase } = await import("/src/lib/supabase.ts");
    const { data } = await supabase.from("guild_missions").select("*");
    return data.find((m) => m.id === id).starts_at;
  }, id);
const fieldOf = async (page, id) =>
  new Date(await startOf(page, id))
    .toLocaleString("sv-SE", { timeZone: "America/Sao_Paulo" })
    .slice(0, 16)
    .replace(" ", "T");
const close = (page) => page.context().close();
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

const shot = async (page, target, name) => {
  await target.scrollIntoViewIfNeeded();
  await target.screenshot({ path: `${dir}/${name}.png` });
};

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
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined,
  });
  for (const width of [1440, 390, 360]) {
    await section("remarcar " + width, async () => {
      const page = await open(width, "c17_gm");
      await manage(page, "O Farol sem Chama");
      // A edição comum leva à remarcação.
      await expect(
        page.getByRole("button", { name: "Editar contrato" }),
      ).toHaveCount(0);
      const panel = page.getByRole("region", {
        name: "Remarcar — O Farol sem Chama",
      });
      await page.getByRole("button", { name: "Ir para a remarcação" }).click();
      await expect(panel.first()).toBeFocused();
      const form = page.locator(".ln-manage"),
        date = form.getByLabel(/Nova data e horário/),
        reason = form.getByLabel(/^Motivo/),
        send = form.getByRole("button", { name: "Conferir remarcação" });
      await reason.fill("O mestre viaja nessa data.");
      await expect(form).toContainText("26 de 300 caracteres");
      await send.click();
      await expect(form.getByRole("alert")).toContainText("já está marcado");
      await date.fill(local(9));
      await expect(form.getByRole("alert")).toHaveCount(0);
      await accessible(page, ".ln-manage");
      await assertViewport(page, "remarcar " + width);
      await shot(page, form, "remarcar-" + width);
      await send.focus();
      await page.keyboard.press("Enter");
      const dialog = page.getByRole("dialog", { name: "Remarcar contrato" });
      await expect(dialog).toContainText("2 inscritos serão avisados.");
      await expect(dialog).toContainText("1 pessoa na fila será avisada.");
      await expect(dialog).toContainText("sem perder o crédito");
      await accessible(page, ".ln-ui-dialog");
      await page.screenshot({ path: `${dir}/remarcar-resumo-${width}.png` });
      await dialog
        .getByRole("button", { name: "Remarcar e avisar" })
        .evaluate(twice);
      await expect(
        card(page, "O Farol sem Chama").locator(".ln-rescheduled"),
      ).toContainText("O mestre viaja nessa data.");
      await expect(reason).toHaveValue("");
      expect(await sent(page, "mission_reschedule")).toBe(1);
      await expect(send).toBeFocused();
      await shot(page, card(page, "O Farol sem Chama"), "remarcado-" + width);
      await assertViewport(page, "remarcado " + width);
      await close(page);
    });
    await section("corrigir recompensa " + width, async () => {
      const page = await open(width, "c17_admin");
      await page
        .getByRole("button", { name: "Corrigir recompensa em O Selo Partido" })
        .click();
      const form = page.locator(".ln-manage"),
        who = form.getByLabel("Personagem"),
        gold = form.getByLabel(/Novo ouro/),
        reason = form.getByLabel(/^Motivo/),
        send = form.getByRole("button", { name: "Conferir correção" });
      await expect(who.getByRole("option")).toHaveCount(2);
      await who.selectOption({ label: "Bento" });
      await expect(form).toContainText("Presente · 2 PEG · 50 PO");
      await gold.fill("0");
      await reason.fill("Ouro lançado em dobro.");
      await send.click();
      const dialog = page.getByRole("dialog", { name: "Corrigir recompensa" });
      await expect(dialog).toContainText("Ouro: de 50 PO para 0 PO (−50 PO)");
      await expect(dialog).toContainText("PEG: 2, sem mudança");
      await accessible(page, ".ln-ui-dialog");
      await page.screenshot({ path: `${dir}/recompensa-resumo-${width}.png` });
      const confirm = dialog.getByRole("button", {
        name: "Corrigir recompensa",
      });
      await confirm.click();
      // Bento já gastou: a recusa aparece e nada do que foi digitado some.
      await expect(form.getByRole("alert")).toContainText("já gastou parte");
      await expect(gold).toHaveValue("0");
      await expect(reason).toHaveValue("Ouro lançado em dobro.");
      await accessible(page, ".ln-manage");
      await assertViewport(page, "recompensa " + width);
      await shot(page, form, "recompensa-" + width);
      await who.selectOption({ label: "Ayla" });
      // O jogador lê o motivo: ele não passa de um personagem para outro.
      await expect(reason).toHaveValue("");
      await gold.fill("25,5");
      await reason.fill("Ouro lançado a menos.");
      await send.click();
      await confirm.evaluate(twice);
      await expect(form).toContainText("Presente · 2 PEG · 25,5 PO");
      expect(await sent(page, "reward_fix")).toBe(2);
      await close(page);
    });
    await section("nome e preço " + width, async () => {
      const page = await open(width, "c17_admin", "/admin", ".ln-manage"),
        // Ciclo 19: o lançamento manual também é um formulário .ln-manage.
        form = page
          .locator(".ln-manage")
          .filter({ hasText: "Nome e preço de um item" }),
        name = form.getByLabel("Novo nome"),
        price = form.getByLabel(/Novo preço/);
      const before = await name.inputValue();
      await expect(form).toContainText("Hoje: " + before);
      await name.fill("Lanterna do Farol");
      await price.fill("12,5");
      await accessible(page, ".ln-manage");
      await assertViewport(page, "item " + width);
      await shot(page, form, "item-" + width);
      await form.getByRole("button", { name: "Conferir mudança" }).click();
      const dialog = page.getByRole("dialog", { name: "Mudar nome e preço" });
      await expect(dialog).toContainText(`de ${before} para Lanterna do Farol`);
      await expect(dialog).toContainText("Compras já feitas não mudam");
      await page.screenshot({ path: `${dir}/item-resumo-${width}.png` });
      await dialog
        .getByRole("button", { name: "Salvar mudança" })
        .evaluate(twice);
      await expect(form).toContainText("Hoje: Lanterna do Farol, 12,5 PO");
      expect(await sent(page, "item_edit")).toBe(1);
      await close(page);
    });
    await section("ADM cria jogador " + width, async () => {
      const page = await open(width, "c17_admin", "/admin", ".ln-manage");
      await expect(page.locator(".ln-header")).not.toContainText(
        "Gestão de acessos",
      );
      await page.getByRole("link", { name: "Criar conta de jogador" }).click();
      const screen = page.locator(".ln-new-player"),
        name = screen.getByLabel("Nome"),
        send = screen.getByRole("button", { name: "Criar jogador" });
      await expect(screen.getByRole("heading", { level: 1 })).toHaveText(
        "Criar conta de jogador",
      );
      await expect(screen.locator("select, table")).toHaveCount(0);
      await name.fill("Nara");
      await screen.getByLabel("E-mail").fill("nara@example.com");
      await screen.getByLabel(/Senha inicial/).fill("lanterna-acesa-1");
      await page.evaluate(
        () =>
          (window.__refuse =
            "Confirme o segundo fator para administrar a Guilda."),
      );
      await send.click();
      await expect(screen.getByRole("alert")).toContainText(
        "Confirme o segundo fator para administrar a Guilda.",
      );
      await expect(name).toHaveValue("Nara");
      await accessible(page, ".ln-new-player");
      await assertViewport(page, "conta " + width);
      await page.screenshot({ path: `${dir}/conta-${width}.png` });
      await send.evaluate(twice);
      await expect(screen.getByRole("status")).toContainText(
        "Conta de Nara criada",
      );
      await expect(name).toHaveValue("");
      expect(await sent(page, "create")).toBe(2);
      expect(await sent(page, "list")).toBe(0);
      await page.screenshot({ path: `${dir}/conta-criada-${width}.png` });
      await close(page);
    });
  }
  await section("duas mesas: publicar, duplicar e editar", async () => {
    const page = await open(390, "c17_gm");
    const create = page
        .locator(".portal-form")
        .filter({ hasText: "Publicar nova missão" }),
      date = create.getByLabel(/^Data e horário/);
    // A Ponte dos Ossos já é desse mestre.
    const taken = await fieldOf(page, "mock-c17-other");
    await create.getByLabel("Título").fill("Mesa dupla");
    await create.getByLabel("Sinopse").fill("Duas ao mesmo tempo.");
    await date.fill(taken);
    const note = create.locator(".ln-schedule-clash");
    await expect(note).toContainText("A Ponte dos Ossos");
    await expect(note).not.toContainText("você pode continuar");
    await create.getByRole("button", { name: "Publicar contrato" }).click();
    await expect(date).toBeFocused();
    expect(
      await date.evaluate((el) => [
        el.validity.customError,
        el.validationMessage,
      ]),
    ).toEqual([
      true,
      expect.stringContaining("Você já mestra A Ponte dos Ossos"),
    ]);
    expect(await sent(page, "mission_create")).toBe(0);
    await accessible(page, ".ln-schedule-note");
    await shot(page, create, "duas-mesas-390");
    // A cópia usa o mesmo formulário.
    await card(page, "A Ponte dos Ossos")
      .getByRole("button", { name: /Duplicar/ })
      .click();
    await page.getByRole("dialog").getByRole("button").last().click();
    const copy = page
      .locator(".portal-form")
      .filter({ hasText: "Publicar cópia de contrato" });
    await copy.getByLabel(/^Data e horário/).fill(taken);
    await copy.getByRole("button", { name: "Publicar contrato" }).click();
    expect(await sent(page, "mission_create")).toBe(0);
    // Editar sem mudar a data continua valendo; mudar para o horário ocupado, não.
    await manage(page, "A Ponte dos Ossos");
    await page.getByRole("button", { name: "Editar contrato" }).click();
    const edit = page
      .locator(".portal-form")
      .filter({ hasText: "Salvar alterações" });
    const farol = await fieldOf(page, "mock-c17-booked");
    await edit.getByLabel(/^Data e horário/).fill(farol);
    await edit.getByRole("button", { name: "Salvar alterações" }).click();
    expect(await sent(page, "mission_edit")).toBe(0);
    await edit.getByLabel(/^Data e horário/).fill(taken);
    await edit.getByRole("button", { name: "Salvar alterações" }).click();
    await expect.poll(() => sent(page, "mission_edit")).toBe(1);
    await expect(edit).toHaveCount(0);
    await close(page);
  });
  await section("só fila: a data fica fixa e o resto é salvo", async () => {
    const page = await open(390, "c17_gm", undefined, undefined, {
      queue: "mock-c17-other",
    });
    await manage(page, "A Ponte dos Ossos");
    await page.getByRole("button", { name: "Editar contrato" }).click();
    const edit = page
      .locator(".portal-form")
      .filter({ hasText: "Salvar alterações" });
    await expect(edit.getByLabel(/Data e horário/)).toHaveCount(0);
    await expect(edit).toContainText("ela só muda pela remarcação");
    await accessible(page, ".ln-fixed-date");
    await shot(page, edit, "so-fila-390");
    await edit.getByRole("button", { name: "Ir para a remarcação" }).click();
    await expect(
      page.getByRole("region", { name: "Remarcar — A Ponte" }).first(),
    ).toBeFocused();
    const before = await startOf(page, "mock-c17-other");
    await edit.getByLabel("Título").fill("A Ponte Refeita");
    await edit.getByRole("button", { name: "Salvar alterações" }).click();
    await expect(card(page, "A Ponte Refeita")).toBeVisible();
    const body = await page.evaluate(() =>
      window.__sent.find((x) => x.action === "mission_edit"),
    );
    expect(body.starts_at).toBe(before);
    await close(page);
  });
  await section("interruptores desligados e banco antigo", async () => {
    for (const setup of [{}, { old: true }]) {
      const page = await open(1440, "admin", undefined, undefined, setup);
      await expect(
        page.getByRole("button", { name: /^Corrigir recompensa/ }),
      ).toHaveCount(0);
      await page
        .getByRole("button", { name: "Gerenciar contrato" })
        .first()
        .click();
      await expect(page.locator(".ln-enrolled")).toBeVisible();
      await expect(page.locator(".ln-manage")).toHaveCount(0);
      await page.goto(base + "/admin?mock=admin");
      await expect(page.getByText("Atividades recentes")).toBeVisible();
      await expect(
        page
          .locator(".ln-manage")
          .filter({ hasText: "Nome e preço de um item" }),
      ).toHaveCount(0);
      await expect(
        page.getByRole("link", { name: "Criar conta de jogador" }),
      ).toHaveCount(setup.old ? 0 : 1);
      await close(page);
    }
    // Desligado, o choque de mesas continua só avisando.
    const page = await open(390, "c16_gm"),
      create = page
        .locator(".portal-form")
        .filter({ hasText: "Publicar nova missão" }),
      date = create.getByLabel(/^Data e horário/);
    const own = await page.evaluate(async () => {
      const { supabase } = await import("/src/lib/supabase.ts");
      const { data } = await supabase.from("guild_missions").select("*");
      return data.find((m) => m.gm_id === "mock-player" && m.status === "open")
        ?.id;
    });
    if (!own) throw Error("O cenário não tem mesa própria");
    await date.fill(await fieldOf(page, own));
    await expect(create).toContainText("É só um aviso: você pode continuar.");
    expect(await date.evaluate((el) => el.validity.customError)).toBe(false);
    await close(page);
  });
  await section("mestre e Super ADM", async () => {
    let page = await open(1440, "c17_gm");
    await expect(
      page.getByRole("button", { name: /^Corrigir recompensa/ }),
    ).toHaveCount(0);
    await page.goto(base + "/admin/novo-jogador?mock=c17_gm");
    await expect(page).toHaveURL(base + "/");
    await close(page);
    page = await open(
      1440,
      "c17_super_admin",
      "/admin/novo-jogador",
      ".account-page",
    );
    await expect(page).toHaveURL(/acessos/);
    await page.goto(base + "/mestres?mock=c17_super_admin");
    await expect(
      page.getByRole("button", { name: /^Corrigir recompensa/ }),
    ).toHaveCount(1);
    await close(page);
    page = await open(390, "c17_admin", "/acessos", ".ln-header");
    await expect(page).toHaveURL(base + "/");
    await expect(page.locator(".account-page")).toHaveCount(0);
    await close(page);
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
console.log("\nCiclo 17, staff: tudo certo.");
