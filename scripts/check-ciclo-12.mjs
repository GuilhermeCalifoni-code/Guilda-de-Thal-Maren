// Ciclo 12, mestre: horário de Brasília em qualquer aparelho, cópia de contrato, aviso de
// choque e rascunho do encerramento.
import { chromium, expect as baseExpect } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { assertViewport } from "./check-round-2-widths.mjs";
const expect = baseExpect.configure({ timeout: 8000 });
const port = "4262",
  base = "http://127.0.0.1:" + port,
  dir = process.env.SHOTS_DIR || "shots/ciclo-12";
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
// Roda no navegador: anota as chamadas, derruba a rede e altera o que o servidor responde.
const patch = () => {
  window.__calls = [];
  window.__patchServer = (db) => {
    const rpc = db.rpc.bind(db);
    db.rpc = async (name, args) => {
      window.__calls.push({ name, ...args });
      if (window.__fail === args?.a)
        return { data: null, error: { code: "", message: "fetch failed" } };
      return rpc(name, args);
    };
    const from = db.from.bind(db);
    db.from = (table) => {
      const q = from(table);
      if (table === "guild_reservations" || table === "guild_missions") {
        const then = q.then.bind(q);
        q.then = (done, failed) =>
          then((r) => {
            if (table === "guild_missions")
              for (const m of r.data) {
                // Um encerrado e um cancelado do próprio mestre.
                if (m.id === "mock-mission-5") m.gm_id = "mock-player";
                if (m.id === "mock-mission-1")
                  Object.assign(m, {
                    gm_id: "mock-player",
                    status: "canceled",
                    cancel_reason: "Remarcado.",
                    session_level: 7,
                    band: 5,
                    difficulty: 3,
                    capacity: 5,
                    duration_minutes: 150,
                    theme: "Investigação",
                    hotmart_url: "https://pay.hotmart.com/teste",
                  });
              }
            // Bento desistiu e outra reserva entrou no lugar.
            else if (localStorage.getItem("trocar"))
              for (const x of r.data)
                if (x.id === "mock-c4-res-2")
                  Object.assign(x, {
                    id: "mock-c4-res-9",
                    character_id: "mock-char-2",
                  });
            return done(r);
          }, failed);
      }
      return q;
    };
    return db;
  };
};
let browser;
async function open(width, scenario, timezoneId = "America/Sao_Paulo") {
  const context = await browser.newContext({
      viewport: { width, height: 900 },
      reducedMotion: "reduce",
      timezoneId,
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
  await page.goto(base + "/mestres?mock=" + scenario);
  await settled(page);
  return page;
}
const settled = async (page) => {
  await expect(page.locator(".contract-paper").first()).toBeVisible();
  await expect(page.locator(".portal-loading")).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
};
const card = (page, title) =>
  page.locator(".contract-paper").filter({ hasText: title });
const box = (page, title) =>
  page.locator(".portal-form").filter({
    has: page.getByRole("heading", { name: title }),
  });
const publishing = (page) => box(page, /^Publicar/);
const field = (form, name) => form.locator(`[name=${name}]`);
const last = (page, action) =>
  page.evaluate(
    (a) => window.__calls.filter((c) => c.a === a).at(-1)?.b,
    action,
  );
const toast = (page, text) =>
  expect(page.locator(".ln-toast-host")).toContainText(text);
const shot = async (page, target, name, width) => {
  await target.scrollIntoViewIfNeeded();
  await target.screenshot({
    path: `${dir}/${name}-${width}.png`,
    animations: "disabled",
  });
};
const drafts = (page) =>
  page.evaluate(() =>
    Object.keys(sessionStorage).filter((k) => k.includes("encerramento")),
  );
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
  await close(await open(1440, "c5_gm"));
  const year = new Date().getUTCFullYear() + 1;

  const zone = (timezoneId) =>
    section("horário de Brasília em " + timezoneId, async () => {
      const page = await open(1440, "c5_gm", timezoneId),
        form = publishing(page);
      await expect(form).toContainText("horário de Brasília");
      await field(form, "title").fill("Virada do Ano");
      await field(form, "description").fill("Sinopse.");
      await field(form, "session_level").selectOption("3");
      await field(form, "starts_at").fill(year + "-12-31T23:30");
      await expect(form).toContainText("31 dez · 23h30, horário de Brasília");
      await form.getByRole("button", { name: "Publicar contrato" }).click();
      await toast(page, "Missão publicada");
      expect((await last(page, "mission_create")).starts_at).toBe(
        year + 1 + "-01-01T02:30:00.000Z",
      );
      await expect(field(form, "title")).toHaveValue("");
      await expect(field(form, "starts_at")).toHaveValue("");
      // O cartão, o mesmo texto que o jogador vê, e o campo de edição concordam.
      await expect(card(page, "Virada do Ano")).toContainText("31 dez · 23h30");
      await card(page, "Virada do Ano")
        .getByRole("button", { name: "Gerenciar contrato" })
        .click();
      await page.getByRole("button", { name: "Editar contrato" }).click();
      const edit = box(page, "Editar contrato");
      await expect(field(edit, "starts_at")).toHaveValue(year + "-12-31T23:30");
      await edit.getByRole("button", { name: "Salvar" }).click();
      await toast(page, "Alteração registrada");
      expect((await last(page, "mission_edit")).starts_at).toBe(
        year + 1 + "-01-01T02:30:00.000Z",
      );
      await page.getByRole("button", { name: "Editar contrato" }).click();
      await field(edit, "starts_at").fill(year + "-06-10T00:00");
      await edit.getByRole("button", { name: "Salvar" }).click();
      await expect(card(page, "Virada do Ano")).toContainText("10 jun · 00h");
      expect((await last(page, "mission_edit")).starts_at).toBe(
        year + "-06-10T03:00:00.000Z",
      );
      await close(page);
    });

  const duplicate = (width) =>
    section("duplicar contrato " + width, async () => {
      const page = await open(width, "c5_gm"),
        form = publishing(page);
      // Só os próprios: o contrato 2 é de outro mestre e nem aparece.
      await page
        .getByRole("button", { name: "Duplicar contrato A Ponte das Sombras" })
        .focus();
      await page.keyboard.press("Enter");
      await expect(
        page.getByRole("region", {
          name: "Publicar cópia de A Ponte das Sombras",
        }),
      ).toBeFocused();
      for (const [name, value] of Object.entries({
        title: "A Ponte das Sombras",
        starts_at: "",
        session_level: "7",
        difficulty: "3",
        capacity: "5",
        duration: "150",
        theme: "Investigação",
        hotmart_url: "https://pay.hotmart.com/teste",
      }))
        await expect(field(form, name)).toHaveValue(value);
      await expect(field(form, "description")).toHaveValue(/Investigue/);
      expect(await last(page, "mission_create")).toBeUndefined();
      await accessible(page, ".ln-draft-note, .ln-schedule-note");
      await assertViewport(page, "cópia " + width);
      if (width !== 360) await shot(page, form, "duplicar", width);
      // Texto digitado não se perde sem confirmação.
      await field(form, "title").fill("Outro título");
      await page
        .getByRole("button", { name: "Duplicar contrato A Patrulha Perdida" })
        .click();
      await page.getByRole("button", { name: "Voltar" }).click();
      await expect(field(form, "title")).toHaveValue("Outro título");
      await page
        .getByRole("button", { name: "Duplicar contrato A Patrulha Perdida" })
        .click();
      await page.getByRole("button", { name: "Confirmar" }).click();
      // Encerrado e antigo: sem nível, o servidor não recebe nada.
      await expect(field(form, "title")).toHaveValue("A Patrulha Perdida");
      await expect(field(form, "session_level")).toHaveValue("");
      await field(form, "starts_at").fill(year + "-05-10T19:00");
      const send = form.getByRole("button", { name: "Publicar contrato" });
      await send.click();
      expect(await last(page, "mission_create")).toBeUndefined();
      await field(form, "session_level").selectOption("2");
      // Falha de rede: a cópia continua preenchida.
      await page.evaluate(() => (window.__fail = "mission_create"));
      await send.click();
      await expect(send).toBeEnabled();
      await expect(field(form, "title")).toHaveValue("A Patrulha Perdida");
      await expect(field(form, "starts_at")).toHaveValue(year + "-05-10T19:00");
      await page.evaluate(() => (window.__fail = ""));
      await send.click();
      await toast(page, "Missão publicada");
      await expect(field(form, "title")).toHaveValue("");
      await close(page);
    });

  const clash = (width) =>
    section("choque de horário " + width, async () => {
      const page = await open(width, "c5_gm", "Asia/Tokyo"),
        form = publishing(page);
      const fill = async (title, time) => {
        await field(form, "title").fill(title);
        await field(form, "description").fill("Sinopse.");
        await field(form, "session_level").selectOption("3");
        await field(form, "starts_at").fill(year + "-05-10T" + time);
      };
      await fill("Primeira Mesa", "18:00");
      await expect(form.locator(".ln-schedule-clash")).toHaveCount(0);
      await form.getByRole("button", { name: "Publicar contrato" }).click();
      await expect(card(page, "Primeira Mesa")).toBeVisible();
      await expect(field(form, "title")).toHaveValue("");
      const warning = form.locator(".ln-schedule-clash");
      // A primeira vai das 18h às 22h.
      await fill("Segunda Mesa", "22:00");
      await expect(warning).toHaveCount(0);
      await field(form, "starts_at").fill(year + "-05-10T21:59");
      await expect(warning).toContainText("Primeira Mesa");
      await expect(warning).toContainText("10 mai · 18h às 22h");
      await accessible(page, ".ln-schedule-note");
      await assertViewport(page, "choque " + width);
      if (width !== 360) await shot(page, form, "choque", width);
      // Avisa, mas não bloqueia.
      await form.getByRole("button", { name: "Publicar contrato" }).click();
      await expect(card(page, "Segunda Mesa")).toBeVisible();
      // Editar não se choca consigo, só com a outra.
      await card(page, "Primeira Mesa")
        .getByRole("button", { name: "Gerenciar contrato" })
        .click();
      await page.getByRole("button", { name: "Editar contrato" }).click();
      const edit = box(page, "Editar contrato").locator(
        ".ln-schedule-clash li",
      );
      await expect(edit).toHaveCount(1);
      await expect(edit).toContainText("Segunda Mesa");
      await close(page);
    });

  const draft = (width) =>
    section("rascunho do encerramento " + width, async () => {
      const page = await open(width, "c4_gm"),
        form = box(page, /^Encerrar — /),
        row = (name) =>
          page.locator(".ln-attendance").filter({ hasText: name });
      const resolve = () =>
        page.getByRole("button", { name: /^Resolver / }).click();
      const reload = async () => {
        await page.reload();
        await settled(page);
        await resolve();
      };
      await resolve();
      await expect(form).not.toContainText("Rascunho recuperado");
      await row("Ayla").getByLabel("Presente").check();
      await row("Ayla").getByLabel("PEG").selectOption("1");
      await row("Ayla").getByLabel("Ouro (PO)").fill("12.5");
      await row("Bento").getByLabel("Ausente").check();
      await field(form, "result").selectOption("Fracasso");
      await field(form, "narrative").fill("A ponte caiu.");
      const kept = async () => {
        await expect(row("Ayla").getByLabel("Presente")).toBeChecked();
        await expect(row("Ayla").getByLabel("PEG")).toHaveValue("1");
        await expect(row("Ayla").getByLabel("Ouro (PO)")).toHaveValue("12.5");
        await expect(field(form, "result")).toHaveValue("Fracasso");
        await expect(field(form, "narrative")).toHaveValue("A ponte caiu.");
      };
      await reload();
      await kept();
      await expect(row("Bento").getByLabel("Ausente")).toBeChecked();
      await expect(form).toContainText("Rascunho recuperado");
      expect(await last(page, "mission_close")).toBeUndefined();
      // Outro contrato não herda nada.
      await card(page, "O Cerco em Curso")
        .getByRole("button", { name: "Gerenciar contrato" })
        .click();
      await expect(field(form, "narrative")).toHaveValue("");
      await resolve();
      await kept();
      const send = form.getByRole("button", { name: /^Confirmar/ }),
        confirm = () =>
          page
            .locator(".ln-ui-dialog[open]")
            .getByRole("button", { name: "Confirmar encerramento" })
            .click();
      await page.evaluate(() => (window.__fail = "mission_close"));
      await send.click();
      await confirm();
      await expect(send).toBeEnabled();
      await kept();
      expect(await drafts(page)).toHaveLength(1);
      // A lista mudou: Bento saiu, Lyra entrou.
      await page.evaluate(() => localStorage.setItem("trocar", "1"));
      await reload();
      const note = form.locator(".ln-draft-note");
      await expect(note).toContainText("Entrou: Lyra Brumavento. Saiu: Bento.");
      await kept();
      await expect(row("Lyra").getByLabel("Presente")).not.toBeChecked();
      await expect(row("Lyra").getByLabel("Ausente")).not.toBeChecked();
      await accessible(page, ".ln-draft-note, .ln-attendance");
      await assertViewport(page, "rascunho " + width);
      if (width !== 360) await shot(page, form, "rascunho", width);
      // Continuar preenchendo não apaga o aviso; só conferir apaga.
      await field(form, "narrative").fill("A ponte caiu.");
      await expect(note).toBeVisible();
      await note.getByRole("button").click();
      await expect(note).toHaveCount(0);
      await expect(row("Ayla").getByLabel("Presente")).toBeFocused();
      // Sucesso: o rascunho some.
      await page.evaluate(() => localStorage.removeItem("trocar"));
      await reload();
      await note.getByRole("button").click();
      await send.click();
      await confirm();
      await toast(page, "Missão encerrada");
      await expect(form).toHaveCount(0);
      expect((await last(page, "mission_close")).rewards).toEqual({
        "mock-c4-res-1": { present: true, peg: 1, gold_cp: 1250 },
        "mock-c4-res-2": { present: false, peg: 0, gold_cp: 0 },
      });
      expect(await drafts(page)).toEqual([]);
      if (width === 1440) {
        await reload();
        await expect(field(form, "narrative")).toHaveValue("");
        await field(form, "narrative").fill("Outro.");
        expect(await drafts(page)).toHaveLength(1);
        await page.getByRole("button", { name: "Menu da conta" }).click();
        await page.getByRole("button", { name: "Sair", exact: true }).click();
        await expect(page.locator(".ln-login")).toBeVisible();
        expect(await drafts(page)).toEqual([]);
      }
      await close(page);
    });

  // Quatro de cada vez, num navegador só.
  const queue = [
    () => zone("Asia/Tokyo"),
    () => zone("America/Los_Angeles"),
    ...[360, 390, 1440].flatMap((w) => [
      () => duplicate(w),
      () => clash(w),
      () => draft(w),
    ]),
  ];
  await Promise.all(
    Array.from({ length: 4 }, async () => {
      while (queue.length) await queue.shift()();
    }),
  );
  if (failures.length) throw Error("Falhas:\n" + failures.join("\n"));
  console.log("Ciclo 12: verificações concluídas.");
} finally {
  await browser?.close();
  server.kill();
}
