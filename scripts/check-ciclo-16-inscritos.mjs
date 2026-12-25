// Ciclo 16, mestre: inscritos de cada contrato aberto e a ficha de cada um, só para ler.
import { chromium, expect as baseExpect } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { assertViewport } from "./check-round-2-widths.mjs";
const expect = baseExpect.configure({ timeout: 8000 });
const port = "4761",
  base = "http://127.0.0.1:" + port,
  dir = process.env.SHOTS_DIR || "shots/ciclo-16-inscritos";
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
// Roda no navegador: segura, derruba ou completa a leitura das tabelas de window.__fault.
const patch = () => {
  window.__fault = JSON.parse(sessionStorage.getItem("fault") || "{}");
  window.__patchServer = (db) => {
    const from = db.from.bind(db);
    db.from = (table) => {
      const q = from(table),
        then = q.then.bind(q);
      q.then = (done, failed) => {
        const fault = window.__fault[table];
        if (fault === "hold") return new Promise(() => {});
        if (fault === "fail")
          return Promise.resolve({
            data: null,
            error: { code: "", message: "fetch failed" },
          }).then(done, failed);
        return then((r) => {
          if (fault === "hide")
            r.data = r.data.filter((c) => c.name !== "Bento");
          return done(r);
        }, failed);
      };
      return q;
    };
    return db;
  };
};
let browser;
async function open(width, fault = {}, scenario = "c16_gm") {
  const context = await browser.newContext({
      viewport: { width, height: 900 },
      reducedMotion: "reduce",
    }),
    page = await context.newPage();
  page.on("pageerror", (e) => failures.push("página: " + e.message));
  await page.addInitScript(
    (f) => sessionStorage.setItem("fault", JSON.stringify(f)),
    fault,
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
  await page.goto(base + "/mestres?mock=" + scenario);
  await expect(page.locator(".contract-paper").first()).toBeVisible();
  await page.evaluate(() => document.fonts.ready);
  return page;
}
const manage = async (page, title) => {
  await page
    .locator(".contract-paper")
    .filter({ hasText: title })
    .getByRole("button", { name: "Gerenciar contrato" })
    .click();
  return page.getByRole("region", { name: "Inscritos em " + title });
};
const heal = (page) => page.evaluate(() => (window.__fault = {}));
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
  for (const width of [1440, 390, 360])
    await section("lista e ficha " + width, async () => {
      const page = await open(width),
        list = await manage(page, "A Ponte das Sombras");
      await expect(list.getByRole("listitem")).toHaveCount(3);
      await expect(list).toContainText("3 aventureiros com reserva");
      const ayla = list.getByRole("listitem").first();
      await expect(ayla).toContainText(
        "Meio-elfa · Maga (Escola de Evocação) · Nível 2",
      );
      await expect(ayla).toContainText("PV 9 de 14 · CA 12");
      await expect(ayla).toContainText("Ficha aprovada");
      await expect(list.getByRole("listitem").nth(1)).toContainText(
        "Ficha incompleta. Falta: PV máximos e PV atuais.",
      );
      await expect(list.getByRole("listitem").nth(1)).not.toContainText("CA");
      // A fila só dá a contagem: a ficha de quem espera o servidor não entrega.
      await expect(list).toContainText("2 aventureiros aguardando vaga.");
      await expect(page.locator("body")).not.toContainText("Dario");
      // Nada da conta do jogador.
      await expect(list).not.toContainText(/Jogador \d|@/);
      await accessible(page, ".ln-enrolled");
      await assertViewport(page, "inscritos " + width);
      await list.scrollIntoViewIfNeeded();
      await list.screenshot({ path: `${dir}/inscritos-${width}.png` });

      const button = list.getByRole("button", {
        name: "Ver ficha de Ayla Ventobravo",
      });
      await button.focus();
      await page.keyboard.press("Enter");
      const sheet = page.getByRole("dialog", { name: "Ayla Ventobravo" });
      await expect(sheet.getByRole("button", { name: "Fechar" })).toBeFocused();
      const row = (name) =>
        sheet.locator(".ln-training-row").filter({ hasText: name });
      await expect(
        sheet.locator(".ln-ability-grid .ln-ui-stat").nth(3),
      ).toContainText(/Inteligência\+317/);
      // Especialista: +3 do atributo e o dobro da proficiência.
      await expect(row("Arcanismo")).toContainText("+7");
      await expect(row("Constituição")).toContainText("+1");
      for (const text of ["Mísseis Mágicos", "Grimório", "Recuperação Arcana"])
        await expect(sheet).toContainText(text);
      await expect(
        sheet.locator("input, textarea, select, a, form"),
      ).toHaveCount(0);
      await expect(sheet.getByRole("button")).toHaveCount(1);
      await accessible(page, ".ln-enrolled-dialog");
      await assertViewport(page, "ficha " + width);
      expect(
        await sheet.evaluate((d) => d.scrollWidth - d.clientWidth),
      ).toBeLessThanOrEqual(0);
      await page.screenshot({ path: `${dir}/ficha-${width}.png` });
      await sheet.evaluate((d) => (d.scrollTop = d.scrollHeight));
      await page.screenshot({ path: `${dir}/ficha-fim-${width}.png` });
      await page.keyboard.press("Escape");
      await expect(sheet).toHaveCount(0);
      await expect(button).toBeFocused();
      const bento = list.getByRole("button", { name: "Ver ficha de Bento" });
      await bento.click();
      const empty = page.getByRole("dialog", { name: "Bento" });
      await expect(empty).toContainText("Ficha incompleta");
      await expect(empty).toContainText("Não registrado");
      await page.screenshot({ path: `${dir}/incompleta-${width}.png` });
      await empty.getByRole("button", { name: "Fechar" }).click();
      await expect(bento).toBeFocused();
      await close(page);
    });
  await section("ninguém inscrito", async () => {
    const page = await open(390),
      list = await manage(page, "Ecos da Floresta");
    await expect(list).toContainText("Ninguém se inscreveu ainda.");
    await expect(list).toContainText("Nenhum aventureiro aguardando vaga.");
    await list.screenshot({ path: `${dir}/vazio-390.png` });
    await close(page);
  });
  await section("carregando", async () => {
    const page = await open(390, { guild_characters: "hold" }),
      list = await manage(page, "A Ponte das Sombras");
    await expect(list.getByRole("status")).toHaveText(
      "Consultando os inscritos…",
    );
    await expect(list).not.toContainText("Ninguém se inscreveu");
    await close(page);
  });
  for (const table of ["guild_reservations", "guild_characters"])
    await section("erro e nova tentativa: " + table, async () => {
      const page = await open(390, { [table]: "fail" }),
        list = await manage(page, "A Ponte das Sombras"),
        again = list.getByRole("button", { name: "Tentar novamente" });
      await expect(list.getByRole("alert")).toContainText("Sem conexão", {
        timeout: 20000,
      });
      await expect(list).not.toContainText("Ninguém se inscreveu");
      await accessible(page, ".ln-enrolled");
      await list.screenshot({ path: `${dir}/erro-390.png` });
      await heal(page);
      await again.click();
      await expect(list.getByRole("listitem")).toHaveCount(3);
      await close(page);
    });
  await section("ficha ainda não lida e fila fora do ar", async () => {
    const page = await open(390, {
        guild_characters: "hide",
        guild_waitlist: "fail",
      }),
      list = await manage(page, "A Ponte das Sombras");
    await expect(list).toContainText("consultar a fila de espera", {
      timeout: 20000,
    });
    await expect(list).not.toContainText("Nenhum aventureiro aguardando");
    await expect(list.getByRole("listitem").last()).toContainText(
      "Inscrito com ficha ainda não lida",
    );
    await heal(page);
    await list.getByRole("button", { name: "Consultar de novo" }).click();
    await expect(list).toContainText("Bento");
    await list.getByRole("button", { name: "Tentar novamente" }).click();
    await expect(list).toContainText("2 aventureiros aguardando vaga.");
    await close(page);
  });
  await section("contrato encerrado continua sem inscritos", async () => {
    const page = await open(1440, {}, "admin");
    const closed = page
      .locator(".contract-paper")
      .filter({ hasText: "A Patrulha Perdida" });
    await expect(closed).toContainText("Encerrada");
    await expect(
      closed.getByRole("button", { name: "Gerenciar contrato" }),
    ).toHaveCount(0);
    await expect(page.locator(".ln-enrolled")).toHaveCount(0);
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
console.log("\nCiclo 16, inscritos: tudo certo.");
