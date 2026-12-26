// Ciclo 17, jogador: contrato remarcado, extrato corrigido, nome da compra e mensagens.
// Prova também que o banco sem a migração (c17_no_migration) continua como antes.
import { chromium, expect as baseExpect } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { assertViewport } from "./check-round-2-widths.mjs";
const expect = baseExpect.configure({ timeout: 8000 });
const port = "4782",
  base = "http://127.0.0.1:" + port,
  dir = process.env.SHOTS_DIR || "shots/ciclo-17-jogador";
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
const longReason =
  "O mestre precisou viajar para longe e só volta no fim da semana; a mesa combinou esperar por ele, com os mesmos personagens e a mesma história. ".repeat(3).slice(0, 300);
// Roda no navegador: muda o que o servidor de teste devolve, sem mexer nele.
const patch = (edit) => {
  window.__calls = [];
  window.__patchServer = (db) => {
    const from = db.from.bind(db),
      rpc = db.rpc.bind(db);
    db.rpc = (name, args) => {
      window.__calls.push(args?.a ?? name);
      return rpc(name, args);
    };
    db.from = (table) => {
      const query = from(table),
        then = query.then.bind(query);
      query.then = (done, failed) =>
        then((result) => {
          const rows = Array.isArray(result.data) ? result.data : [];
          let data = rows.map((row) => ({
            ...row,
            ...(table === "guild_missions" && row.id === "mock-c17-moved" ? edit.moved : {}),
            ...(table === "guild_reservations" && row.id === "mock-c17-res-moved" ? edit.reservation : {}),
          }));
          if (edit.clash && table === "guild_missions") {
            const moved = data.find((m) => m.id === "mock-c17-moved");
            if (moved)
              data.push({ ...moved, id: "outra", title: "A Ponte dos Ossos", rescheduled_at: null, rescheduled_from: null, reschedule_reason: null });
          }
          if (edit.clash && table === "guild_reservations") {
            const mine = data.find((r) => r.id === "mock-c17-res-moved");
            if (mine) data.push({ ...mine, id: "res-outra", mission_id: "outra", rescheduled_at: null });
          }
          if (edit.records && table === "guild_ledger") {
            const row = (id, more) => ({
              id, character_id: "mock-char-1", owner_id: "x", kind: "ajuste", gold_delta_cp: -2000, gold_balance_cp: 3000,
              peg_delta: 1, peg_balance: 5, reference_id: null, note: null, created_at: new Date().toISOString(), ...more,
            });
            data = [
              row(9003, { reference_id: "mock-c17-closed", note: edit.records }),
              row(9002, {}),
              row(9001, { kind: "compra", peg_delta: 0, reference_id: "compra-1" }),
            ];
          }
          if (edit.records && table === "guild_purchases")
            data = [{ id: "compra-1", character_id: "mock-char-1", item_id: "mock-item-1", price_cp: 2000, item_name: "Nome antigo do item", created_at: new Date().toISOString() }];
          if (edit.records && table === "guild_notifications")
            data = [
              ["n1", "notice", "O contrato A Maré Remarcada foi remarcado de 25/12/2026 às 15:00 para 27/12/2026 às 15:00. Você pode cancelar até o início, e o crédito volta. Motivo: viagem", "mock-c17-moved"],
              ["n2", "reward", "A recompensa de O Selo Partido foi corrigida de 1 PEG e 50 PO para 2 PEG e 30 PO. Motivo: erro de conta", "mock-char-1"],
            ].map(([id, kind, message, target_id]) => ({ id, kind, message, target_id, read_at: null, created_at: new Date().toISOString() }));
          return done(Array.isArray(result.data) ? { ...result, data } : result);
        }, failed);
      return query;
    };
    return db;
  };
};
let browser;
async function open(width, path, edit = {}, scenario = "c17_player") {
  const context = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: "reduce" }),
    page = await context.newPage();
  page.on("pageerror", (e) => failures.push(path + ": " + e.message));
  await page.addInitScript(patch, edit);
  await page.route(
    (u) => u.pathname === "/src/lib/supabase.ts",
    async (route) => {
      const response = await route.fetch(),
        body = await response.text();
      if (!body.includes("createMockSupabase()")) throw Error("Mock ausente");
      await route.fulfill({
        contentType: "text/javascript",
        body: body.replace("createMockSupabase()", "window.__patchServer(createMockSupabase())"),
      });
    },
  );
  await page.goto(base + path + "?mock=" + scenario);
  await page.locator(".ln-shell").first().waitFor();
  await page.evaluate(() => document.fonts.ready);
  return page;
}
const shot = (page, name) => page.screenshot({ path: `${dir}/${name}.png`, fullPage: true });
const close = (page) => page.context().close();
/** Contraste 4,5:1 sobre o fundo da página e alvos de 44 px. */
const accessible = (page, selector) =>
  page.locator(selector).first().evaluate((root) => {
    const canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    const light = (color) => {
      canvas.clearRect(0, 0, 1, 1);
      canvas.fillStyle = color;
      canvas.fillRect(0, 0, 1, 1);
      return [...canvas.getImageData(0, 0, 1, 1).data]
        .slice(0, 3)
        .map((v) => v / 255)
        .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4))
        .reduce((sum, v, i) => sum + v * [0.2126, 0.7152, 0.0722][i], 0);
    };
    // O fundo mais claro em que estes textos aparecem.
    const back = light(getComputedStyle(root).getPropertyValue("--ln-surface-2"));
    for (const el of [root, ...root.querySelectorAll("*")]) {
      if (el.matches("a,button") && el.getBoundingClientRect().height < 43.9)
        throw Error("Alvo de toque: " + el.textContent);
      if (![...el.childNodes].some((n) => n.nodeType === 3 && n.data.trim())) continue;
      const text = light(getComputedStyle(el).color);
      if ((text + 0.05) / (back + 0.05) < 4.5) throw Error("Contraste: " + el.textContent);
    }
  });
const contract = "/contratos/mock-c17-moved";
try {
  await mkdir(dir, { recursive: true });
  for (let i = 0; ; i++) {
    try { if ((await fetch(base)).ok) break; } catch { /* subindo */ }
    if (i > 100) throw Error("O servidor não subiu");
    await new Promise((r) => setTimeout(r, 200));
  }
  browser = await chromium.launch({ executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH });
  const long = { moved: { reschedule_reason: longReason }, clash: true };
  for (const width of [360, 390, 1440])
    await section("remarcado em " + width + " px: contrato e Salão", async () => {
      let page = await open(width, contract, long);
      const box = page.getByRole("complementary", { name: "Contrato remarcado" });
      await expect(box).toContainText("Data anterior");
      await expect(box).toContainText("Nova data");
      await expect(box).toContainText(longReason.trim());
      await expect(box).toContainText("Você já tem reserva em A Ponte dos Ossos");
      await expect(page.locator(".ln-contract-detail")).toContainText("mesmo sendo de um mês anterior");
      await expect(page.getByRole("button", { name: "Desistir da vaga" })).toHaveCount(0);
      await accessible(page, ".ln-rescheduled");
      await assertViewport(page, "contrato " + width);
      await shot(page, "contrato-" + width);
      await close(page);
      page = await open(width, "/", long);
      const table = page.getByRole("complementary", { name: "Sua próxima mesa" });
      await expect(table).toContainText("Remarcado · antes era");
      await expect(table).toContainText("Motivo: O mestre precisou viajar");
      await expect(table).toContainText("bate com outra mesa sua");
      await accessible(page, ".ln-next-moved");
      // Na cena larga, a arte passa da borda de propósito e é cortada: ali vale só a rolagem.
      if (width > 960) expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      else await assertViewport(page, "Salão " + width);
      await shot(page, "salao-" + width);
      await close(page);
    });
  await section("Salão em cena: o painel remarcado não cobre os locais", async () => {
    // 120 letras é o limite do título de um contrato.
    const title = "A longa travessia das montanhas geladas e o segredo guardado pelos anciãos da fortaleza esquecida de Thal’Maren ao norte".slice(0, 120);
    const page = await open(1440, "/", { ...long, moved: { ...long.moved, title } });
    await page.locator(".ln-next-moved").waitFor();
    await page.locator(".ln-place-market small").waitFor();
    const found = [];
    for (const [width, height] of [[961, 600], [1024, 600], [1201, 600], [1280, 720], [1366, 768], [1366, 861], [1366, 900], [1440, 900], [1920, 1080]]) {
      await page.setViewportSize({ width, height });
      found.push(...(await page.evaluate((size) => {
        const a = document.querySelector(".ln-next-table").getBoundingClientRect();
        return [...document.querySelectorAll(".ln-emblem, .ln-place-plaque, .ln-character-pill")]
          .filter((e) => {
            const b = e.getBoundingClientRect();
            return a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
          })
          .map((e) => size + ": " + e.textContent);
      }, width + "x" + height)));
      if (height === 600) await page.screenshot({ path: `${dir}/salao-${width}x600.png` });
    }
    expect(found).toEqual([]);
    await close(page);
  });
  await section("cancelar pelo teclado: ação da remarcação e crédito de volta", async () => {
    const page = await open(390, contract);
    const cancel = page.getByRole("button", { name: "Cancelar reserva" });
    await cancel.focus();
    await page.keyboard.press("Enter");
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("dá para cancelar até o início");
    await expect(dialog).toContainText("O crédito volta");
    await shot(page, "cancelar-390");
    await dialog.getByRole("button", { name: "Confirmar" }).focus();
    await page.keyboard.press("Enter");
    await expect(page.locator(".ln-contract-feedback")).toContainText("O crédito voltou para o seu saldo.");
    const calls = await page.evaluate(() => window.__calls);
    expect(calls).toContain("reschedule_cancel");
    expect(calls).not.toContain("cancel");
    await close(page);
  });
  await section("reservou depois da remarcação: prazo normal", async () => {
    const page = await open(390, contract, { reservation: { rescheduled_at: null } });
    await expect(page.locator(".ln-rescheduled")).toBeVisible();
    await expect(page.locator(".ln-contract-detail")).toContainText("Prazo de cancelamento encerrado");
    await expect(page.getByRole("button", { name: "Cancelar reserva" })).toHaveCount(0);
    await close(page);
  });
  for (const width of [360, 390, 1440])
    await section("extrato, compra e mensagens em " + width + " px", async () => {
      const page = await open(width, "/mensagens", { records: longReason });
      const first = page.locator(".ln-r3-message").filter({ hasText: "A Maré Remarcada" });
      await expect(first).toContainText("Contrato remarcado");
      await expect(first.getByRole("link")).toHaveAttribute("href", contract);
      const fix = page.locator(".ln-r3-message").filter({ hasText: "O Selo Partido" });
      await expect(fix).toContainText("Recompensa corrigida");
      await assertViewport(page, "mensagens " + width);
      await shot(page, "mensagens-" + width);
      await fix.getByRole("link").click();
      const heading = page.getByRole("heading", { name: "Extrato de ouro e PEG" });
      await expect(heading).toBeFocused();
      await expect(heading).toBeInViewport();
      // Abaixo do cabeçalho fixo, de 72 px.
      expect((await heading.boundingBox()).y).toBeGreaterThan(72);
      const ledger = page.locator(".ln-ledger");
      await expect(ledger.getByRole("link", { name: "Recompensa corrigida: O Selo Partido" })).toHaveAttribute("href", "/contratos/mock-c17-closed");
      await expect(ledger).toContainText("Motivo: " + longReason.trim());
      await expect(ledger).toContainText("Ajuste feito pela Guilda");
      await expect(ledger).toContainText("Comprou Nome antigo do item");
      await expect(page.locator(".ln-recent-purchases")).toContainText("Nome antigo do item");
      await assertViewport(page, "extrato " + width);
      await page.screenshot({ path: `${dir}/extrato-${width}.png` });
      await close(page);
    });
  await section("sem a migração: as telas seguem como antes", async () => {
    for (const path of ["/", "/contratos", "/contratos/mock-mission-1", "/personagens/mock-char-1", "/mercado", "/mensagens"]) {
      const page = await open(390, path, {}, "c17_no_migration");
      await expect(page.locator("h1").first()).toBeAttached();
      await page.waitForLoadState("networkidle");
      await expect(page.locator(".ln-rescheduled, .ln-next-moved")).toHaveCount(0);
      const text = await page.locator("body").innerText();
      expect(text).not.toMatch(/undefined|Remarcado|Invalid Date|Recompensa corrigida/);
      await assertViewport(page, "sem migração " + path);
      await close(page);
    }
  });
} finally {
  await browser?.close();
  server.kill();
}
if (failures.length) console.log("\n" + failures.length + " falha(s): " + failures.join("; "));
process.exitCode = failures.length ? 1 : 0;
