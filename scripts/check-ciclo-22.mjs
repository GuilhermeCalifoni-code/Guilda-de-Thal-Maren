// Ciclo 22: ficha automática. Ficha e editor sem rolagem horizontal, perícias com contador,
// lista de magias com filtros e limites, ataques calculados, espaços de magia pelo teclado,
// anotações antigas recolhidas, assistente com o passo "Magias" e banco sem a migração.
import { chromium, expect as baseExpect } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { assertViewport } from "./check-round-2-widths.mjs";
const expect = baseExpect.configure({ timeout: 10000 });
const port = "4792",
  base = "http://127.0.0.1:" + port,
  dir = process.env.SHOTS_DIR || "shots/ciclo-22";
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
const wait = async () => {
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(base)).ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error("vite não respondeu");
};
await mkdir(dir, { recursive: true });
await wait();
const browser = await chromium.launch({
  executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined,
});
const open = async (path, width, height = 900) => {
  const context = await browser.newContext({ viewport: { width, height } });
  const page = await context.newPage();
  await page.goto(base + path);
  return { page, context };
};
const actions = (page, a) =>
  page.evaluate((x) => window.__guildMockActions.filter((c) => c.a === x).map((c) => c.b), a);
/** Alvos de toque de pelo menos 44 px nos controles da ficha automática. */
const tall = (page, selector) =>
  page.$$eval(selector, (els) =>
    els
      .filter((el) => el.offsetParent !== null)
      .map((el) => {
        const t = el.closest("label") ?? el;
        return { text: (t.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 40), h: t.getBoundingClientRect().height };
      })
      .filter((x) => x.h < 43.5),
  );
const hero = "/personagens/mock-char-1",
  lyra = "/personagens/mock-char-2";

try {
  // Aquece: o primeiro acesso compila os módulos sob demanda.
  {
    const { page, context } = await open(hero + "/editar?mock=c22_player", 1440);
    await expect(page.getByRole("heading", { name: "Proficiências" })).toBeVisible({ timeout: 30000 });
    await context.close();
  }

  for (const width of [360, 390, 1440])
    await section("ficha do mago sem rolagem horizontal em " + width, async () => {
      const { page, context } = await open(hero + "?mock=c22_player", width);
      const attacks = page.locator(".ln-sb-attacks");
      await expect(attacks).toContainText("Adaga");
      // DES 15 (+2) com acuidade, proficiência +2 no nível 3, adaga na lista do mago.
      await expect(attacks).toContainText("+4 para acertar · 1d4+2 perfurante");
      // INT 16 (+3): ataque de magia +5; truque escala no nível 5, aqui ainda 1d10.
      await expect(attacks).toContainText("Raio de Fogo");
      await expect(attacks).toContainText("Truque · +5 para acertar · 1d10 fogo");
      await expect(attacks).toContainText("Mísseis Mágicos");
      await expect(attacks).toContainText("acerta sempre · 3d4+3 força");
      await expect(attacks).not.toContainText("Sono");
      await assertViewport(page, "visão geral " + width);
      if (width !== 360) await page.screenshot({ path: `${dir}/ficha-${width}.png`, fullPage: true });
      await page.getByRole("tab", { name: "Magias" }).click();
      await expect(page.getByText("Inteligência: +5 para acertar · CD 13")).toBeVisible();
      await expect(page.locator(".ln-sb-slots")).toContainText("3 de 4 livres");
      await assertViewport(page, "magias " + width);
      expect(await tall(page, ".ln-sb-play button, .ln-sb-play summary")).toEqual([]);
      if (width !== 360) await page.screenshot({ path: `${dir}/magias-${width}.png`, fullPage: true });
      await context.close();
    });

  await section("espaços de magia pelo teclado e descanso longo", async () => {
    const { page, context } = await open(hero + "?mock=c22_player", 390);
    await page.getByRole("tab", { name: "Magias" }).click();
    const second = page.getByRole("button", { name: "Espaço 2 de 4 do 1º círculo, livre" });
    await second.focus();
    await page.keyboard.press("Enter");
    await expect(page.locator(".ln-sb-slots")).toContainText("2 de 4 livres");
    await expect(page.getByRole("button", { name: "Espaço 2 de 4 do 1º círculo, gasto" })).toHaveAttribute("aria-pressed", "true");
    const [play] = await actions(page, "play_save");
    expect(play.play.slots_used).toEqual([2, 0, 0, 0, 0, 0, 0, 0, 0]);
    await page.getByRole("button", { name: "Descanso longo" }).focus();
    await page.keyboard.press("Space");
    await expect(page.locator(".ln-sb-slots")).toContainText("4 de 4 livres");
    await context.close();
  });

  for (const width of [360, 390, 1440])
    await section("editor do mago: seções, contadores e filtros em " + width, async () => {
      const { page, context } = await open(hero + "/editar?mock=c22_player", width);
      for (const name of ["Perícias e resistências", "Proficiências", "Magias", "Ataques", "Equipamento"])
        await expect(page.getByRole("heading", { name, exact: true, level: 2 })).toBeVisible();
      const picker = page.locator(".ln-sb-picker");
      await expect(picker).toContainText("Truques 3/3");
      await expect(picker).toContainText("No grimório 8/10");
      await expect(picker).toContainText("Faltam 2 magias");
      // Truques cheios: o que não está marcado fica bloqueado.
      await expect(picker.getByRole("checkbox", { name: /Raio de Gelo/ })).toBeDisabled();
      // Só a lista do mago e só até o 2º círculo (nível 3).
      await expect(picker).not.toContainText("Curar Ferimentos");
      await expect(picker).not.toContainText("Bola de Fogo");
      await picker.getByLabel("Buscar magia").fill("raio");
      await expect(picker.getByRole("checkbox", { name: /Raio de Fogo/ })).toBeChecked();
      await expect(picker.getByRole("checkbox", { name: /Raio Ardente/ })).toBeVisible();
      await expect(picker.getByRole("checkbox", { name: /Mísseis/ })).toHaveCount(0);
      await picker.getByLabel("Buscar magia").fill("");
      await picker.getByLabel("Círculo", { exact: true }).selectOption({ label: "Truques" });
      await expect(picker.locator(".ln-sb-spells li")).not.toHaveCount(0);
      expect(await picker.locator(".ln-sb-spells li label small").allTextContents()).toEqual(
        expect.arrayContaining([expect.stringMatching(/^Truque/)]),
      );
      for (const t of await picker.locator(".ln-sb-spells li label small").allTextContents())
        expect(t).toMatch(/^Truque/);
      await picker.getByLabel("Círculo", { exact: true }).selectOption({ label: "Todos" });
      await picker.getByLabel("Escola", { exact: true }).selectOption("Ilusão");
      for (const t of await picker.locator(".ln-sb-spells li label small").allTextContents())
        expect(t).toContain("Ilusão");
      await picker.getByLabel("Escola", { exact: true }).selectOption("all");
      // Uma magia a mais e o contador anda.
      await picker.getByRole("checkbox", { name: /Teia/ }).check();
      await expect(picker).toContainText("No grimório 9/10");
      await expect(page.locator(".ln-save-bar")).toContainText("1 alteração não salva");
      // Ataques calculados, sem digitar nada.
      await expect(page.locator(".ln-sb-attacks")).toContainText("+4 para acertar · 1d4+2 perfurante");
      // Anotações antigas recolhidas.
      const old = page.locator("details.ln-sb-old");
      await expect(old).not.toHaveAttribute("open", "");
      await old.locator("summary").focus();
      await page.keyboard.press("Enter");
      await expect(old).toHaveAttribute("open", "");
      await expect(old).toContainText("Percepção, Atletismo");
      await assertViewport(page, "editor " + width);
      expect(await tall(page, ".ln-sb-picker input[type=checkbox], .ln-sb-picker select, .ln-sb-picker input[type=search], .ln-sb-tags button, details.ln-sb-old summary")).toEqual([]);
      if (width !== 360) await page.screenshot({ path: `${dir}/editor-${width}.png`, fullPage: true });
      await context.close();
    });

  await section("salvar o editor envia a ficha montada e o texto da mesa", async () => {
    const { page, context } = await open(hero + "/editar?mock=c22_player", 1440);
    await page.locator(".ln-sb-picker").getByRole("checkbox", { name: /Teia/ }).check();
    await page.getByRole("button", { name: "Salvar e enviar para revisão" }).click();
    await expect(page).toHaveURL(/\/personagens\/mock-char-1$/);
    const [saved] = await actions(page, "build_save");
    expect(saved.build.spells_known).toContain("web");
    expect(saved.expected.spells_known).not.toContain("web");
    const [sheet] = await actions(page, "sheet_save");
    expect(sheet.details.skills).toBe("Arcanismo, História");
    expect(sheet.details.saving_throws).toBe("Inteligência, Sabedoria");
    await expect(page.locator(".ln-sheet-identity")).toContainText("Aguardando revisão");
    await context.close();
  });

  await section("ficha montada salva e o resto recusado: dá para enviar de novo", async () => {
    const { page, context } = await open(hero + "/editar?mock=c22_player", 1440);
    await page.evaluate(() => (window.__guildMockSheetFail = 1));
    await page.locator(".ln-sb-picker").getByRole("checkbox", { name: /Teia/ }).check();
    const save = page.getByRole("button", { name: "Salvar e enviar para revisão" });
    await save.click();
    await expect(page.getByText(/A ficha montada foi salva, mas o resto não/)).toBeVisible();
    await expect(page.getByText("1 alteração não salva")).toBeVisible();
    await save.click();
    await expect(page).toHaveURL(/\/personagens\/mock-char-1$/);
    expect((await actions(page, "build_save")).length).toBe(1);
    await context.close();
  });

  await section("clériga com a ficha antiga: primeira abertura organiza sozinha", async () => {
    const { page, context } = await open(lyra + "/editar?mock=c22_player", 390);
    await expect(page.getByText("Primeira vez na ficha automática")).toBeVisible();
    // Perícias do texto antigo, contadas contra as opções da classe.
    for (const s of ["Intuição", "Religião", "Medicina"])
      await expect(page.getByRole("checkbox", { name: new RegExp("^" + s) })).toBeChecked();
    await expect(page.locator(".ln-sb-counters").first()).toContainText("Da classe 3/2");
    await expect(page.locator(".ln-sb-counters").first()).toContainText("1 a mais do que a classe permite");
    // Perícia fora das opções do clérigo fica bloqueada.
    await expect(page.getByRole("checkbox", { name: /^Furtividade/ })).toBeDisabled();
    // Armadura pesada pelo Domínio da Vida.
    await expect(page.getByRole("checkbox", { name: /^Armaduras pesadas/ })).toBeChecked();
    // Truques do texto antigo; a lista do 1º círculo entra inteira.
    const picker = page.locator(".ln-sb-picker");
    await expect(picker).toContainText("Truques 3/3");
    await expect(picker.getByRole("checkbox", { name: /^Chama Sagrada/ })).toBeChecked();
    await expect(page.getByText(/Toda a lista desses círculos fica na ficha/)).toBeVisible();
    await page.getByRole("checkbox", { name: /^Medicina/ }).uncheck();
    await page.getByRole("button", { name: "Salvar e enviar para revisão" }).click();
    await expect(page).toHaveURL(/\/personagens\/mock-char-2$/);
    const [saved] = await actions(page, "build_save");
    expect(saved.build.spells_known).toEqual(expect.arrayContaining(["sacred-flame", "bless", "cure-wounds", "healing-word"]));
    expect(saved.build.armor_prof).toEqual(["leve", "media", "escudo", "pesada"]);
    expect(saved.build.spell_ability).toBe(4);
    // Agora a ficha prepara as do dia: Sabedoria +3 e nível 1 dão 4.
    await page.getByRole("tab", { name: "Magias" }).click();
    await expect(page.locator(".ln-sb-prepared")).toContainText("Preparadas 0/4");
    await expect(page.locator(".ln-sb-prepared")).toContainText("Sempre preparadas pela subclasse: Bênção, Curar Ferimentos");
    await page.locator(".ln-sb-prepared").getByRole("checkbox", { name: /^Palavra Curativa/ }).check();
    await expect(page.locator(".ln-sb-prepared")).toContainText("Preparadas 1/4");
    const [play] = await actions(page, "play_save");
    expect(play.play.prepared).toEqual(["healing-word"]);
    await assertViewport(page, "clériga magias 390");
    await page.screenshot({ path: `${dir}/preparadas-390.png`, fullPage: true });
    await context.close();
  });

  await section("guerreiro: estilo Defesa e ataques sem conta à mão", async () => {
    for (const width of [360, 1440]) {
      const { page, context } = await open(hero + "?mock=c22_martial", width);
      await expect(page.locator(".ln-sb-attacks")).toContainText("Espada longa");
      await expect(page.locator(".ln-sb-attacks")).toContainText("+5 para acertar · 1d8+3 cortante");
      await expect(page.locator(".ln-combat-grid")).toContainText("Estilo Defesa 1");
      await assertViewport(page, "guerreiro " + width);
      await context.close();
    }
  });

  await section("assistente: passo Magias do mago e ficha montada na criação", async () => {
    const { page, context } = await open("/personagens?mock=c22_player", 390);
    const next = () => page.getByRole("button", { name: "Continuar", exact: true }).click();
    await page.getByRole("button", { name: "+ Novo personagem" }).click();
    await page.getByRole("radio", { name: /^Humano/ }).check();
    await next();
    await page.getByRole("radio", { name: /^Mago/ }).check();
    await next();
    await next();
    const pickAll = async () => {
      const groups = page.locator(".ln-wz-field:has(.ln-wz-count)");
      for (let g = 0; g < (await groups.count()); g++) {
        const free = groups.nth(g).locator("input:not(:checked):not(:disabled)");
        while (await free.count()) await free.first().check();
      }
    };
    await pickAll();
    await next();
    await pickAll();
    await next();
    await expect(page.getByRole("heading", { name: "Que magias você leva?" })).toBeFocused();
    await expect(page.locator(".ln-wz-head")).toContainText("Passo 6 de 7");
    await next();
    await expect(page.locator(".ln-wz-alert")).toContainText("Magias: escolha mais 3 truques.");
    await expect(page.locator(".ln-wz-alert")).toContainText("Magias: escolha mais 6 magias.");
    const free = page.locator(".ln-sb-picker input[type=checkbox]:not(:checked):not(:disabled)");
    while (await free.count()) await free.first().check();
    await expect(page.locator(".ln-sb-picker")).toContainText("Truques 3/3");
    await expect(page.locator(".ln-sb-picker")).toContainText("No grimório 6/6");
    await assertViewport(page, "assistente magias 390");
    await page.screenshot({ path: `${dir}/assistente-magias-390.png`, fullPage: true });
    await next();
    await page.getByLabel("Nome", { exact: true }).fill("Ivo do Grimório");
    await page.getByRole("button", { name: "Registrar personagem" }).click();
    await expect(page.locator(".ln-character-content")).toContainText("Ivo do Grimório");
    const [create] = await actions(page, "character_create");
    expect(create.details.spells.split(", ").length).toBe(9);
    const [saved] = await actions(page, "build_save");
    expect(saved.build.spells_known.length).toBe(9);
    expect(saved.build.spell_ability).toBe(3);
    expect(saved.build.saves).toEqual([3, 4]);
    await context.close();
  });

  await section("assistente: guerreiro não vê o passo Magias", async () => {
    const { page, context } = await open("/personagens?mock=c22_martial", 1440);
    await page.getByRole("button", { name: "+ Novo personagem" }).click();
    await page.getByRole("radio", { name: /^Humano/ }).check();
    await page.getByRole("button", { name: "Continuar", exact: true }).click();
    await page.getByRole("radio", { name: /^Guerreiro/ }).check();
    await expect(page.locator(".ln-wz-head")).toContainText("Passo 2 de 6");
    await expect(page.locator(".ln-wz-steps")).not.toContainText("Magias");
    await context.close();
  });

  await section("banco sem a migração: o editor antigo continua", async () => {
    const { page, context } = await open(hero + "/editar?mock=c22_no_migration", 390);
    await expect(page.getByLabel("Outras anotações de perícias")).toBeVisible();
    await expect(page.getByRole("heading", { name: "Proficiências" })).toHaveCount(0);
    await expect(page.locator(".ln-sb-picker")).toHaveCount(0);
    await assertViewport(page, "sem migração 390");
    await page.goto(base + hero + "?mock=c22_no_migration");
    await expect(page.locator(".ln-sb-attacks")).toHaveCount(0);
    await context.close();
  });

  await section("biblioteca: atribuição do SRD em português, original recolhido", async () => {
    for (const width of [360, 390]) {
      const { page, context } = await open("/biblioteca?mock=c22_player", width);
      const credits = page.locator(".ln-library-credits");
      await expect(credits).toContainText("Este site inclui material do System Reference Document 5.1");
      await expect(credits).toContainText("traduzido para o português e adaptado pela Guilda de Thal'Maren");
      await credits.locator("summary").click();
      await expect(credits.locator("[lang=en]")).toBeVisible();
      await assertViewport(page, "biblioteca " + width);
      await context.close();
    }
  });
} finally {
  await browser.close();
  server.kill();
}
if (failures.length) {
  console.log("\nFalharam: " + failures.join(", "));
  process.exit(1);
}
console.log("\nCiclo 22: tudo certo.");
