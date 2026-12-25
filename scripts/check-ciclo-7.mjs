// Ciclo 7: assistente de criação, evolução, comentário da revisão e créditos,
// com o banco novo e com o banco antigo (sem a migração do ciclo 7).
import { chromium, expect as baseExpect } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { assertViewport } from "./check-round-2-widths.mjs";
import { srdAttribution } from "../src/lib/srd/attribution.ts";
const expect = baseExpect.configure({ timeout: 8000 });
const port = "4235",
  base = "http://127.0.0.1:" + port,
  dir = "shots/ciclo-7";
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
// Roda no navegador: registra as chamadas e simula falhas do servidor.
const patch = (kind) => {
  window.__calls = [];
  window.__patchServer = (db) => {
    window.__db = db;
    const rpc = db.rpc.bind(db);
    let failed = false,
      applied = 0;
    const fail = { data: null, error: { code: "57014", message: "tempo" } };
    db.rpc = async (name, args) => {
      const action = args?.a ?? args?.action ?? name;
      window.__calls.push({ action, body: args?.b ?? args?.body ?? args });
      const once = (wanted) =>
        kind === wanted.kind &&
        action === wanted.action &&
        !failed &&
        (failed = true);
      if (once({ kind: "edit-fails", action: "character_edit" })) return fail;
      if (once({ kind: "save-fails", action: "sheet_save" })) return fail;
      if (once({ kind: "answer-lost", action: "character_create" })) {
        await rpc(name, args);
        return fail;
      }
      if (once({ kind: "save-answer-lost", action: "sheet_save" })) {
        await rpc(name, args);
        // A conexão continua fora: a releitura logo em seguida também falha.
        const from = db.from;
        db.from = () => {
          db.from = from;
          throw Error("Sem conexão.");
        };
        return fail;
      }
      if (
        kind?.startsWith("second-apply-fails") &&
        action === "ability_apply" &&
        ++applied === 2
      )
        return fail;
      if (once({ kind: "apply-answer-lost", action: "ability_apply" })) {
        await rpc(name, args);
        return fail;
      }
      return rpc(name, args);
    };
    return db;
  };
};
let browser;
async function open(width, path, scenario, kind, prepare) {
  const context = await browser.newContext({
      viewport: { width, height: 900 },
      reducedMotion: "reduce",
    }),
    page = await context.newPage();
  page.on("pageerror", (e) => failures.push(scenario + ": " + e.message));
  await page.addInitScript(patch, kind);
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
  await prepare?.(page);
  await page.goto(base + path + "?mock=" + scenario);
  await expect(page.locator(".ln-header").first()).toBeVisible();
  await expect(page.locator(".portal-loading")).toHaveCount(0);
  return page;
}
const button = (page, name) =>
  page.getByRole("button", { name, exact: true }).filter({ visible: true });
const calls = (page, action) =>
  page.evaluate(
    (a) => window.__calls.filter((c) => c.action === a).map((c) => c.body),
    action,
  );
const hpMax = (page) =>
  page.evaluate(async () => {
    const { data } = await window.__db
      .from("guild_characters")
      .select("*")
      .eq("name", "Aldric Vale")
      .single();
    return data.sheet_details.hp_max;
  });
const shot = (page, name, width) =>
  page.screenshot({ path: `${dir}/${name}-${width}.png`, fullPage: true });
const tall = async (page, selector) => {
  const low = await page.locator(selector).evaluateAll((els) =>
    els
      .filter((e) => e.getClientRects().length)
      .map((e) => [e.textContent.trim(), e.getBoundingClientRect().height])
      .filter(([, h]) => h < 43.9),
  );
  expect(low).toEqual([]);
};
/** Contraste de todo texto visível da área contra o fundo opaco mais próximo. */
const contrast = async (page, selector) => {
  const low = await page.locator(selector).evaluate((root) => {
    const canvas = document.createElement("canvas").getContext("2d", {
      willReadFrequently: true,
    });
    const rgba = (color) => {
      canvas.clearRect(0, 0, 1, 1);
      canvas.fillStyle = color;
      canvas.fillRect(0, 0, 1, 1);
      return [...canvas.getImageData(0, 0, 1, 1).data];
    };
    const light = ([r, g, b]) =>
      [r, g, b]
        .map((v) => v / 255)
        .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
        .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
    const bad = [];
    for (const el of root.querySelectorAll("*")) {
      const own = [...el.childNodes].some(
        (n) => n.nodeType === 3 && n.textContent.trim(),
      );
      if (!own || !el.getClientRects().length) continue;
      let back = el;
      while (back && rgba(getComputedStyle(back).backgroundColor)[3] < 255)
        back = back.parentElement;
      const a = light(rgba(getComputedStyle(el).color)),
        b = light(rgba(back ? getComputedStyle(back).backgroundColor : "#000")),
        ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      if (ratio < 4.5)
        bad.push([el.textContent.trim().slice(0, 40), ratio.toFixed(2)]);
    }
    return bad;
  });
  expect(low).toEqual([]);
};
const title = (page, name) =>
  expect(page.getByRole("heading", { name, exact: true })).toBeFocused();
const next = (page) => button(page, "Continuar").click();
async function start(page) {
  await button(page, "+ Novo personagem").click();
  await title(page, "De que povo você vem?");
}
/** Meio-Elfo ladino, com todas as escolhas; `each` roda em cada passo. */
async function fill(page, each = async () => {}, acolyte = true) {
  await page.getByRole("radio", { name: /^Meio-Elfo/ }).check();
  await each("1-raca");
  await next(page);
  await title(page, "Que caminho você trilha?");
  await page.getByRole("radio", { name: /^Ladino/ }).check();
  await each("2-classe");
  await next(page);
  await title(page, "Onde está a sua força?");
  await page.getByRole("checkbox", { name: "Destreza" }).check();
  await page.getByRole("checkbox", { name: "Constituição" }).check();
  await each("3-atributos");
  await next(page);
  await title(page, "Quem você foi antes da Guilda?");
  if (acolyte) await page.getByRole("radio", { name: /^Acólito/ }).check();
  await pickAll(page);
  await each("4-origem");
  await next(page);
  await title(page, "O que a estrada ensinou?");
  await pickAll(page);
  await each("5-pericias");
  await next(page);
  await title(page, "Assine o livro da Guilda");
  await page.getByLabel("Nome", { exact: true }).fill("Lia da Ponte");
  await each("6-revisao");
}
/** Marca a primeira opção livre de cada grupo até completar o limite. */
async function pickAll(page) {
  const groups = page.locator(".ln-wz-field:has(.ln-wz-count)");
  for (let g = 0; g < (await groups.count()); g++) {
    const group = groups.nth(g),
      free = group.locator("input:not(:checked):not(:disabled)");
    while (await free.count()) await free.first().check();
  }
}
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
  await (await open(1440, "/personagens", "c7_abilities")).context().close();
  const all = [360, 390, 1440].map((width) =>
    section("criação completa em " + width, async () => {
      const page = await open(width, "/personagens", "player");
      await start(page);
      await fill(page, async (name) => {
        await assertViewport(page, name + " " + width);
        await tall(
          page,
          ".ln-wizard button, .ln-wizard select, .ln-wizard input:not([type=radio]):not([type=checkbox]), .ln-wizard .ln-wz-option",
        );
        await contrast(page, ".ln-wizard");
        await shot(page, name, width);
      });
      await expect(page.locator(".ln-wizard")).not.toContainText(
        /D&D|Dungeons/,
      );
      await expect(page.locator(".ln-wizard")).toContainText(srdAttribution);
      await button(page, "Registrar personagem").click();
      await expect(page.locator(".ln-character-content")).toContainText(
        "Lia da Ponte",
      );
      await expect(page.locator(".ln-wizard")).toHaveCount(0);
      const [body] = await calls(page, "character_create");
      expect([...body.abilities].sort((a, b) => b - a)).toEqual([
        15, 14, 13, 12, 10, 8,
      ]);
      expect(body.bonus).toEqual([0, 1, 1, 0, 0, 2]);
      expect(Number(body.details.hp_max)).toBeGreaterThan(0);
      expect(body.details.hp_current).toBe(body.details.hp_max);
      const [edit] = await calls(page, "character_edit");
      expect(edit.background).toBe("Acólito");
      await shot(page, "7-ficha-pronta", width);
      await page.context().close();
    }),
  );
  await Promise.all([
    ...all,
    section("teclado, pendências e rascunho após recarregar", async () => {
      const page = await open(1440, "/personagens", "player");
      await start(page);
      await next(page);
      await expect(page.getByRole("alert").first()).toContainText(
        "Escolha uma raça",
      );
      await page.getByRole("radio", { name: /^Humano/ }).focus();
      await page.keyboard.press("Space");
      await button(page, "Continuar").focus();
      await page.keyboard.press("Enter");
      await title(page, "Que caminho você trilha?");
      await page.getByRole("radio", { name: /^Mago/ }).focus();
      await page.keyboard.press("Space");
      await button(page, "Continuar").focus();
      await page.keyboard.press("Enter");
      await title(page, "Onde está a sua força?");
      await expect(page.getByLabel("Inteligência")).toHaveValue("15");
      await page.getByLabel("Força").selectOption("15");
      await expect(page.getByLabel("Inteligência")).toHaveValue("8");
      await page.reload();
      await button(page, "Continuar rascunho").click();
      await title(page, "Onde está a sua força?");
      await expect(page.getByLabel("Força")).toHaveValue("15");
      await button(page, "Voltar").click();
      await expect(page.getByRole("radio", { name: /^Mago/ })).toBeChecked();
      await button(page, "Preencher à mão").click();
      await expect(
        page.getByRole("button", { name: "Voltar ao assistente" }),
      ).toBeVisible();
      await expect(page.locator(".ln-character-content form")).toBeVisible();
      await page.context().close();
    }),
    section("falha no antecedente não cria personagem em dobro", async () => {
      const page = await open(390, "/personagens", "player", "edit-fails");
      await start(page);
      await fill(page);
      await button(page, "Registrar personagem").click();
      await expect(page.locator(".ln-wizard")).toContainText(
        "não será criado outra vez",
      );
      await shot(page, "falha-parcial", 390);
      await button(page, "Tentar de novo").click();
      await expect(page.locator(".ln-wizard")).toHaveCount(0);
      expect(await calls(page, "character_create")).toHaveLength(1);
      expect(await calls(page, "character_edit")).toHaveLength(2);
      await page.context().close();
    }),
    section("resposta perdida na criação não cria em dobro", async () => {
      const page = await open(390, "/personagens", "player", "answer-lost");
      await start(page);
      await fill(page, undefined, false);
      await button(page, "Registrar personagem").click();
      await expect(page.locator(".ln-wizard [role=alert]")).toBeVisible();
      await button(page, "Registrar personagem").click();
      await expect(page.locator(".ln-wizard")).toHaveCount(0);
      expect(await calls(page, "character_create")).toHaveLength(1);
      await page.context().close();
    }),
    section("banco antigo: formulário de sempre, sem bônus", async () => {
      const page = await open(390, "/personagens", "c7_no_migration");
      await expect(page.locator(".ln-evolution")).toHaveCount(0);
      await button(page, "+ Novo personagem").click();
      await expect(page.locator(".ln-character-content form")).toBeVisible();
      await expect(page.locator(".ln-wizard")).toHaveCount(0);
      await expect(button(page, "Voltar ao assistente")).toHaveCount(0);
      await page.context().close();
    }),
    section("trecho ausente após publicação oferece Recarregar", async () => {
      const page = await open(390, "/personagens", "player", "", (p) =>
        p.route("**/CharacterWizard.tsx*", (r) => r.abort()),
      );
      await button(page, "+ Novo personagem").click();
      await expect(button(page, "Recarregar")).toBeVisible();
      await expect(button(page, "Preencher à mão")).toBeVisible();
      await shot(page, "recarregar", 390);
      await page.context().close();
    }),
    ...[360, 390, 1440].map((width) =>
      section("aumentos e bônus de raça em " + width, async () => {
        const kind = width === 390 ? "save-fails" : "",
          page = await open(width, "/personagens", "c7_abilities", kind);
        const area = page.locator(".ln-evolution");
        await expect(area).toBeVisible();
        await area.getByRole("checkbox").first().check();
        const sub = area.getByLabel("Sub-raça");
        if (await sub.count()) await sub.selectOption({ index: 1 });
        const first = area.getByLabel("Primeiro ponto"),
          second = area.getByLabel("Segundo ponto");
        for (let i = 0; i < (await first.count()); i++) {
          await first.nth(i).selectOption(i ? "1" : "2");
          await second.nth(i).selectOption(i ? "2" : "1");
        }
        // PV 22 escritos à mão: o portal não sabe se já contam o bônus.
        await button(page, "Registrar na ficha").click();
        await expect(area.getByRole("alert")).toContainText("já contam");
        await area
          .getByRole("radio", { name: width === 360 ? "Sim" : "Não" })
          .check();
        await assertViewport(page, "evolução " + width);
        await tall(page, ".ln-evolution :is(button, select, .ln-wz-option)");
        await contrast(page, ".ln-evolution");
        await shot(page, "evolucao", width);
        await button(page, "Registrar na ficha").click();
        if (kind) {
          await expect(area.getByRole("alert")).toContainText("tente de novo");
          await button(page, "Registrar na ficha").click();
        }
        await expect(page.locator(".ln-character-content")).toContainText(
          "Evolução registrada na ficha.",
        );
        const sources = (await calls(page, "ability_apply")).map(
          (c) => c.source,
        );
        expect(new Set(sources).size).toBe(sources.length);
        expect(sources).toContain("race");
        const hp = (await hpMax(page)) ?? "22";
        if (width === 360) expect(hp).toBe("22");
        else expect(Number(hp)).toBeGreaterThan(22);
        await page.context().close();
      }),
    ),
    ...[
      ["player", "Guerreiro", 390],
      ["player", "Artífice", 390],
      ["c7_no_migration", "Guerreiro", 1440],
    ].map(([scenario, name, width]) =>
      section(`subir de nível: ${scenario}, ${name}`, async () => {
        // Aldric com 14 PEG: pronto para o nível 3.
        const page = await open(width, "/personagens", scenario, "", (p) =>
          p.route("**/src/dev/mockSupabase.ts*", async (route) => {
            const response = await route.fetch(),
              body = await response.text();
            if (!/peg: level === 2 \? 8 : 0/.test(body))
              throw Error("PEG do mock mudou");
            await route.fulfill({
              contentType: "text/javascript",
              body: body
                .replace("peg: level === 2 ? 8 : 0", "peg: 14")
                .replace(
                  'class_name: "Guerreiro"',
                  'class_name: "' + name + '"',
                ),
            });
          }),
        );
        await button(page, "Subir para o nível 3").click();
        await page
          .locator("dialog[open]")
          .getByRole("button", { name: "Confirmar" })
          .click();
        const area = page.locator(".ln-evolution");
        await title(page, "Aldric Vale chegou ao nível 3");
        await assertViewport(page, "nível " + width);
        await contrast(page, ".ln-evolution");
        if (name === "Artífice") {
          await expect(area).toContainText("não está no catálogo");
          await shot(page, "nivel-manual", width);
          await button(page, "Já atualizei à mão").click();
          expect(await calls(page, "sheet_save")).toHaveLength(0);
        } else {
          await area.getByRole("radio", { name: "Campeão" }).check();
          await shot(page, "nivel-" + scenario, width);
          await button(page, "Registrar na ficha").click();
          await expect(page.locator(".ln-character-content")).toContainText(
            "Evolução registrada na ficha.",
          );
          const [saved] = await calls(page, "sheet_save");
          // 22 na ficha + 6 do d10 + 1 de Constituição.
          expect(saved.details.hp_max).toBe("29");
          expect(saved.details.features).toContain("(nível 3)");
          const [edit] = await calls(page, "character_edit");
          expect(edit.subclass).toBe("Campeão");
          expect(edit.background).toBe("Soldado");
          expect(await calls(page, "ability_apply")).toHaveLength(0);
        }
        await page.context().close();
      }),
    ),
    ...["save-answer-lost", "outra aba", "apply-answer-lost"].map((kind) =>
      section("PV não somam duas vezes: " + kind, async () => {
        const apply = kind === "apply-answer-lost",
          page = await open(
            390,
            "/personagens",
            apply ? "c7_abilities" : "player",
            kind,
            (p) =>
              p.route("**/src/dev/mockSupabase.ts*", async (route) => {
                const response = await route.fetch(),
                  body = await response.text();
                await route.fulfill({
                  contentType: "text/javascript",
                  body: body.replace("peg: level === 2 ? 8 : 0", "peg: 14"),
                });
              }),
          ),
          area = page.locator(".ln-evolution"),
          save = button(page, "Registrar na ficha");
        if (apply) {
          // Só o bônus de raça, que muda os PV. O jogador diz que já contam.
          await area.getByRole("checkbox").first().check();
          const sub = area.getByLabel("Sub-raça");
          if (await sub.count()) await sub.selectOption({ index: 1 });
          const yes = area.getByRole("radio", { name: "Sim" });
          if (await yes.count()) await yes.check();
          await save.click();
          await expect(area.getByRole("alert")).toBeVisible();
          if ((await save.count()) && (await save.isEnabled()))
            await save.click();
          await page.waitForTimeout(500);
          expect(await hpMax(page)).toBe("22");
          expect(await calls(page, "ability_apply")).toHaveLength(1);
          await page.context().close();
          return;
        }
        await button(page, "Subir para o nível 3").click();
        await page
          .locator("dialog[open]")
          .getByRole("button", { name: "Confirmar" })
          .click();
        await title(page, "Aldric Vale chegou ao nível 3");
        await area.getByRole("radio", { name: "Campeão" }).check();
        if (kind === "outra aba")
          await page.evaluate(async () => {
            const { data } = await window.__db
              .from("guild_characters")
              .select("*")
              .eq("name", "Aldric Vale")
              .single();
            await window.__db.rpc("guild_extra", {
              a: "sheet_save",
              b: {
                id: data.id,
                details: { ...data.sheet_details, hp_max: "29" },
              },
            });
            localStorage.removeItem("thalmaren:evolucao:" + data.id);
          });
        await save.click();
        await page.waitForTimeout(500);
        for (let i = 0; i < 2; i++)
          if ((await save.count()) && (await save.isEnabled())) {
            await save.click();
            await page.waitForTimeout(400);
          }
        expect(await hpMax(page)).toBe("29");
        await page.context().close();
      }),
    ),
    ...["Sim", "Não"].map((second) =>
      section("resposta dos PV após falha no meio: " + second, async () => {
        const page = await open(
            390,
            "/personagens",
            "c7_abilities",
            "second-apply-fails",
          ),
          area = page.locator(".ln-evolution"),
          save = button(page, "Registrar na ficha");
        await area.getByRole("checkbox").first().check();
        const sub = area.getByLabel("Sub-raça");
        if (await sub.count()) await sub.selectOption({ index: 1 });
        // Constituição duas vezes, no aumento do nível 6.
        await area.getByLabel("Primeiro ponto").first().selectOption("2");
        await area.getByLabel("Segundo ponto").first().selectOption("2");
        await area.getByRole("radio", { name: "Sim" }).check();
        await save.click();
        await expect(area.getByRole("alert")).toContainText("tente de novo");
        await area.getByRole("radio", { name: second }).check();
        await save.click();
        await expect(page.locator(".ln-character-content")).toContainText(
          "Evolução registrada na ficha.",
        );
        // Raça já contada; o aumento soma 1 por nível só se a resposta mudou para "Não".
        expect(await hpMax(page)).toBe(second === "Sim" ? "22" : "30");
        await page.context().close();
      }),
    ),
    section("navegador sem armazenamento: falha e repetição", async () => {
      const page = await open(
          390,
          "/personagens",
          "c7_abilities",
          "save-fails",
          (p) =>
            p.addInitScript(() => {
              const set = Storage.prototype.setItem;
              Storage.prototype.setItem = function (k, v) {
                if (String(k).startsWith("thalmaren:"))
                  throw new DOMException("cheio", "QuotaExceededError");
                return set.call(this, k, v);
              };
            }),
        ),
        area = page.locator(".ln-evolution"),
        save = button(page, "Registrar na ficha");
      await area.getByRole("checkbox").first().check();
      const sub = area.getByLabel("Sub-raça");
      if (await sub.count()) await sub.selectOption({ index: 1 });
      await area.getByRole("radio", { name: "Não" }).check();
      await save.click();
      await expect(area.getByRole("alert")).toContainText("tente de novo");
      await save.click();
      await expect(page.locator(".ln-character-content")).toContainText(
        "Evolução registrada na ficha.",
      );
      expect(await hpMax(page)).toBe("30");
      await page.context().close();
    }),
    section("comentário da revisão na ficha do dono", async () => {
      const page = await open(390, "/personagens", "c7_review");
      await expect(page.locator(".ln-character-content")).toContainText(
        "Comentário: Confira a classe de armadura com o escudo.",
      );
      await assertViewport(page, "comentário");
      await shot(page, "comentario", 390);
      await page.context().close();
    }),
    section("mestre envia comentário opcional", async () => {
      const page = await open(390, "/mestres", "c7_gm"),
        field = page.getByLabel("Comentário para o jogador (opcional)").first();
      await field.fill("Falta anotar o escudo.");
      await assertViewport(page, "mesa de revisão");
      await shot(page, "revisao-mestre", 390);
      await button(page, "Solicitar revisão").first().click();
      await expect
        .poll(async () => (await calls(page, "sheet_review"))[0]?.comment)
        .toBe("Falta anotar o escudo.");
      await page.context().close();
    }),
    ...[360, 1440].map((width) =>
      section("créditos pelo rodapé em " + width, async () => {
        const page = await open(width, "/personagens", "player");
        const footer = page.locator(".dash-footer");
        await expect(footer).toContainText("Compatível com a quinta edição");
        await tall(page, ".ln-footer-link");
        await footer.getByRole("link", { name: "Créditos" }).click();
        await expect(
          page.getByRole("heading", { name: "Créditos", level: 1 }).last(),
        ).toBeVisible();
        await expect(page.locator(".ln-credits")).toContainText(srdAttribution);
        await assertViewport(page, "créditos " + width);
        await contrast(page, ".ln-credits");
        await shot(page, "creditos", width);
        await page.context().close();
      }),
    ),
  ]);
  if (failures.length) throw Error("Falhas:\n" + failures.join("\n"));
  console.log("Ciclo 7: verificações concluídas.");
} finally {
  await browser?.close();
  server.kill();
}
