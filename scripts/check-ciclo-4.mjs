// Ciclo 4: presença, plano do jogador, contrato vencido e segundo fator do Super ADM,
// com o banco novo e com o banco antigo (sem as migrações do ciclo 4).
import { chromium, expect as baseExpect } from "@playwright/test";
import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import { assertViewport } from "./check-round-2-widths.mjs";
const expect = baseExpect.configure({ timeout: 8000 });
const port = "4232",
  base = "http://127.0.0.1:" + port,
  dir = "shots/ciclo-4";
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
// Roda no navegador: altera as respostas do servidor de teste.
const patch = (kind) => {
  window.__patchServer = (db) => {
    const rpc = db.rpc.bind(db);
    const no = (code, message) => ({ data: null, error: { code, message } });
    if (kind === "zero-peg") {
      const from = db.from.bind(db);
      db.from = (table) => {
        const query = from(table),
          then = query.then;
        if (table === "guild_reservations")
          query.then = (resolve) =>
            then((result) => {
              for (const r of result.data)
                if (r.status === "attended")
                  Object.assign(r, { peg_awarded: 0, gold_awarded_cp: 0 });
              resolve(result);
            });
        return query;
      };
    }
    db.rpc = async (name, args) => {
      if (kind === "mfa-down" && name === "guild_mfa_required")
        return { ...no("57014", "tempo esgotado"), status: 500 };
      if (kind === "ensure-down" && name === "guild_credits_ensure")
        return no("57014", "tempo esgotado");
      if (kind === "old") {
        if (["guild_credits_ensure", "guild_mfa_required"].includes(name))
          return no("PGRST202", "função inexistente");
        // Antes do ciclo 4 o campo "present" não tinha efeito.
        if (args?.a === "mission_close")
          for (const r of Object.values(args.b.rewards)) delete r.present;
      }
      return rpc(name, args);
    };
    return db;
  };
};
let browser;
async function open(width, path, scenario, kind) {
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
  await page.goto(base + path + "?mock=" + scenario);
  await expect(
    page.locator(".ln-header, .ln-login header").first(),
  ).toBeVisible();
  await expect(page.locator(".portal-loading, .login-progress")).toHaveCount(0);
  return page;
}
const box = (page, title) =>
  page
    .locator(".portal-form")
    .filter({ has: page.getByRole("heading", { name: title }) });
const dialog = (page) => page.locator("dialog[open]");
const toast = (page, text, role = "status") =>
  expect(page.locator(`.ln-toast-live[role=${role}]`)).toContainText(text);
const last = (page, name) =>
  page.evaluate(
    (a) => window.__guildMockActions.filter((x) => x.a === a).at(-1)?.b,
    name,
  );
const shot = (page, name, width) =>
  page.screenshot({
    path: `${dir}/${name}-${width}.png`,
    animations: "disabled",
  });
const tall = (page, selector) =>
  page.locator(selector).evaluateAll((all) => {
    for (const el of all) {
      const r = el.getBoundingClientRect();
      if (r.width && r.height < 44)
        throw Error("Alvo de toque: " + el.textContent + " " + r.height);
    }
  });
const overdue = "A Vigília que Não Houve";
const resolve = (page) =>
  page.getByRole("button", { name: "Resolver " + overdue }).click();
const row = (page, name) => page.getByRole("group", { name, exact: true });

try {
  await mkdir(dir, { recursive: true });
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(base)).ok) break;
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  browser = await chromium.launch({
    args: ["--no-sandbox"],
    executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH || undefined,
  });
  // Aquece o Vite antes das páginas em paralelo.
  await (await open(1440, "/mestres", "c4_gm")).context().close();

  const attendance = (width) =>
    section("presença " + width, async () => {
      const page = await open(width, "/mestres", "c4_gm");
      await expect(
        page.getByText("1 contrato vencido espera desfecho"),
      ).toBeVisible();
      await shot(page, "vencidos", width);
      await resolve(page);
      await expect(box(page, "A sessão não aconteceu")).toHaveCount(0);
      const form = box(page, /^Encerrar — /),
        end = form.getByRole("button"),
        ayla = row(page, "Ayla"),
        bento = row(page, "Bento");
      await form.locator("[name=narrative]").fill("Relato.");
      // Sem marcar a presença de todos, nada segue.
      await end.click();
      await expect(dialog(page)).toHaveCount(0);
      const peg = ayla.getByLabel("PEG"),
        gold = ayla.getByLabel("Ouro (PO)");
      // Ciclo 19: os campos ficam à mostra antes de marcar a presença.
      await expect(peg).toBeEnabled();
      await ayla.getByLabel("Presente").focus();
      await page.keyboard.press("Space");
      await expect(peg).toHaveValue("2");
      await peg.selectOption("0");
      await gold.fill("10.5");
      await bento.getByLabel("Presente").check();
      await bento.getByLabel("Ouro (PO)").fill("7");
      await bento.getByLabel("Ausente").check();
      // Ausente continua Ausente ao mexer no ouro, e a tela avisa.
      await bento.getByLabel("Ouro (PO)").fill("8");
      await expect(bento.getByLabel("Ausente")).toBeChecked();
      await expect(bento).toContainText("Ausente não recebe PEG nem ouro");
      await tall(page, ".ln-attendance-choice label, .ln-overdue button");
      await ayla.scrollIntoViewIfNeeded();
      await shot(page, "presenca", width);
      await assertViewport(page, "presença " + width);
      await end.click();
      await expect(dialog(page)).toContainText("1 presente e 1 ausente");
      await expect(dialog(page)).toContainText(
        /Ayla Presente · 0 PEG · 10,5\sPO/,
      );
      await expect(dialog(page)).toContainText("Bento Ausente");
      await assertViewport(page, "resumo " + width);
      await shot(page, "resumo", width);
      await dialog(page).getByRole("button", { name: "Voltar" }).click();
      await expect(end).toBeFocused();
      expect(await last(page, "mission_close")).toBeUndefined();
      await end.click();
      await dialog(page).getByRole("button", { name: "Confirmar" }).click();
      await toast(page, "Missão encerrada.");
      expect((await last(page, "mission_close")).rewards).toEqual({
        "mock-c4-res-1": { present: true, peg: 0, gold_cp: 1050 },
        "mock-c4-res-2": { present: false, peg: 0, gold_cp: 0 },
      });
      await expect(page.locator(".ln-overdue")).toHaveCount(0);
      await page.context().close();
    });
  const plan = (width) =>
    section("plano do jogador " + width, async () => {
      const page = await open(width, "/admin", "c4_admin");
      const form = box(page, "Plano do jogador"),
        save = form.getByRole("button", { name: "Salvar plano" });
      await expect(form).toContainText("1 jogador sem plano");
      await expect(
        form
          .locator("[name=plan_owner] option")
          .filter({ hasText: "Mestre Eridan" }),
      ).toHaveCount(0);
      await form.locator("[name=plan_owner]").selectOption("mock-c4-ayla");
      await expect(form).toContainText(
        "Situação atual: Explorador · Ativa · sem vencimento.",
      );
      await expect(form.locator("[name=plan]")).toHaveValue("explorador");
      await form.locator("[name=plan]").selectOption("veterano");
      await form.locator("[name=period_end]").fill("2099-01-31");
      await form.scrollIntoViewIfNeeded();
      await tall(page, ".ln-without-plan button");
      await shot(page, "plano", width);
      await assertViewport(page, "plano " + width);
      await save.click();
      await expect(dialog(page)).toContainText(
        "De Explorador · Ativa · sem vencimento para Veterano · Ativa · vence em Sáb, 31 jan 2099.",
      );
      await expect(dialog(page)).toContainText("a partir do mês seguinte");
      await shot(page, "plano-confirmar", width);
      await assertViewport(page, "confirmar plano " + width);
      await dialog(page).getByRole("button", { name: "Voltar" }).click();
      expect(await last(page, "subscription_set")).toBeUndefined();
      await save.click();
      await dialog(page).getByRole("button", { name: "Confirmar" }).click();
      await toast(page, "Plano do jogador atualizado.");
      await expect(form).toContainText("Situação atual: Veterano · Ativa");
      expect(await last(page, "subscription_set")).toEqual({
        owner_id: "mock-c4-ayla",
        plan: "veterano",
        status: "active",
        current_period_end: "2099-02-01T02:59:59.000Z",
      });
      // Crédito manual continua como ajuste, com o saldo já lançado intacto.
      const credit = box(page, "Definir créditos do ciclo atual");
      await credit.locator("[name=owner_id]").selectOption("mock-c4-ayla");
      await expect(credit).toContainText("Situação atual: 3 créditos.");
      await page
        .getByRole("button", { name: "Ver na Sala dos Mestres" })
        .click();
      await expect(page).toHaveURL(/\/mestres/);
      await page.context().close();
    });
  const notHeld = (width) =>
    section("sessão que não aconteceu " + width, async () => {
      const page = await open(width, "/mestres", "c4_admin");
      await resolve(page);
      const form = box(page, "A sessão não aconteceu"),
        send = form.getByRole("button");
      await expect(send).toBeEnabled();
      await form.locator("[name=reason]").fill("   ");
      await send.click();
      await expect(form.getByRole("alert")).toContainText("Informe o motivo");
      await form.locator("[name=reason]").fill("Faltou quórum");
      await form.scrollIntoViewIfNeeded();
      await shot(page, "nao-aconteceu", width);
      await assertViewport(page, "não aconteceu " + width);
      await send.click();
      for (const text of [
        "1 crédito gasto neste mês volta ao jogador.",
        "1 crédito gasto em mês anterior não volta.",
        "Motivo: Faltou quórum",
      ])
        await expect(dialog(page)).toContainText(text);
      await shot(page, "nao-aconteceu-confirmar", width);
      await assertViewport(page, "confirmar cancelamento " + width);
      await dialog(page)
        .getByRole("button", { name: "Cancelar contrato" })
        .click();
      await toast(page, "a sessão não aconteceu");
      expect(await last(page, "mission_cancel")).toEqual({
        id: "mock-c4-past",
        reason: "Faltou quórum",
      });
      // Em andamento: a ação aparece bloqueada, com o horário.
      await page
        .locator(".contract-paper")
        .filter({ hasText: "O Cerco em Curso" })
        .getByRole("button", { name: "Gerenciar contrato" })
        .click();
      await expect(send).toBeDisabled();
      await expect(send).toHaveAccessibleDescription(/em andamento/);
      await page.context().close();
    });
  const factor = (width) =>
    section("segundo fator exigido " + width, async () => {
      const page = await open(width, "/admin", "c4_super_no_mfa");
      const title = page.getByRole("heading", {
        name: "Cadastre o autenticador",
      });
      await expect(title).toBeFocused();
      await expect(page.locator(".ln-header")).toHaveCount(0);
      const asked = await page.evaluate(() => window.__guildMockRequests);
      expect([...new Set(asked)].sort()).toEqual([
        "guild_mfa_required",
        "profiles",
      ]);
      await page.getByRole("button", { name: "Começar o cadastro" }).click();
      const code = page.getByLabel("Código de seis dígitos");
      await code.fill("000000");
      await page.getByRole("button", { name: "Confirmar e entrar" }).click();
      await expect(page.getByRole("alert")).toContainText("Código inválido");
      await expect(page.locator(".ln-header")).toHaveCount(0);
      await tall(page, ".auth-enrollment summary, .ln-login-content .primary");
      await shot(page, "autenticador", width);
      await assertViewport(page, "autenticador " + width);
      await code.fill("123456");
      await code.press("Enter");
      await expect(page.locator(".ln-header")).toBeVisible();
      await expect(box(page, "Plano do jogador")).toBeVisible();
      await expect(page.locator(".ln-factor-tip")).toHaveCount(0);
      await page.context().close();
    });
  const closed = async (page, heading) => {
    await expect(page.getByRole("heading", { name: heading })).toBeVisible();
    await expect(page.locator(".ln-header")).toHaveCount(0);
  };
  await Promise.all([attendance(390), attendance(1440), plan(390), plan(1440)]);
  await Promise.all([notHeld(390), notHeld(1440), factor(390), factor(1440)]);
  await Promise.all([
    section("360 px sem rolagem", async () => {
      for (const [path, scenario] of [
        ["/admin", "c4_admin"],
        ["/mestres", "c4_admin"],
        ["/admin", "super_admin"],
        ["/", "c4_super_no_mfa"],
      ]) {
        const page = await open(360, path, scenario);
        if (path === "/mestres") {
          await resolve(page);
          await expect(box(page, /^Encerrar — /)).toBeVisible();
        }
        await assertViewport(page, path + " 360 " + scenario);
        await page.context().close();
      }
    }),
    section(
      "segundo fator: sair, código pendente e falha na consulta",
      async () => {
        const out = await open(1440, "/admin", "c4_super_no_mfa");
        await out.getByRole("button", { name: "Sair da conta" }).click();
        await expect(out.locator("#guild-email")).toBeVisible();
        await out.context().close();
        const pending = await open(1440, "/admin", "c4_super_mfa");
        await closed(pending, "Segundo fator");
        await pending.context().close();
        const down = await open(1440, "/admin", "super_admin", "mfa-down");
        await closed(down, "Acesso não validado");
        await expect(
          down.getByRole("button", { name: "Tentar novamente" }),
        ).toBeVisible();
        await down.context().close();
      },
    ),
    section("falha ao gerar o crédito não esconde o saldo", async () => {
      const page = await open(1440, "/perfil", "player", "ensure-down");
      await expect(page.locator(".ln-plan-credits")).toContainText("20");
      await page.context().close();
      const empty = await open(1440, "/perfil", "c4_month", "ensure-down");
      await expect(empty.locator("#assinatura")).toContainText(
        "Não foi possível",
      );
      await empty.context().close();
    }),
    section(
      "presente com 0 PEG na crônica, na ficha e no contrato",
      async () => {
        for (const width of [390, 1440])
          for (const [path, where] of [
            ["/cronicas/mock-mission-5", ".ln-chronicle-own"],
            ["/personagens/mock-char-1", ".ln-sheet-history"],
            ["/contratos/mock-mission-5", ".ln-contract-result"],
          ]) {
            const page = await open(width, path, "r2", "zero-peg");
            const target = page.locator(where).first();
            await expect(target).toContainText("Presente · sem recompensas");
            await target.scrollIntoViewIfNeeded();
            await shot(page, "zero-peg" + path.replaceAll("/", "-"), width);
            await assertViewport(page, path + " " + width);
            await page.context().close();
          }
      },
    ),
    section("crédito do mês aparece sozinho", async () => {
      const page = await open(1440, "/perfil", "c4_month");
      await expect(page.locator(".ln-plan-credits")).toContainText("4");
      await page.context().close();
    }),
  ]);
  await Promise.all([
    section("banco antigo: jogador e Super ADM entram", async () => {
      const player = await open(1440, "/perfil", "player", "old");
      await expect(player.locator(".ln-plan-credits")).toContainText("20");
      await player.context().close();
      const page = await open(1440, "/admin", "super_admin", "old");
      await expect(page.locator(".ln-factor-tip")).toContainText(
        "recomendamos ligar",
      );
      await shot(page, "aviso-fator", 1440);
      const form = box(page, "Plano do jogador");
      await form.locator("[name=plan]").selectOption("explorador");
      await form.getByRole("button", { name: "Salvar plano" }).click();
      await expect(dialog(page)).toContainText("à mão");
      await page.context().close();
    }),
    section("banco antigo: presença com 0 PEG não vira ausência", async () => {
      const page = await open(1440, "/mestres", "c4_gm", "old");
      await resolve(page);
      const form = box(page, /^Encerrar — /),
        end = form.getByRole("button"),
        ayla = row(page, "Ayla");
      await form.locator("[name=narrative]").fill("Relato.");
      await ayla.getByLabel("Presente").check();
      await ayla.getByLabel("PEG").selectOption("0");
      await row(page, "Bento").getByLabel("Ausente").check();
      await end.click();
      await expect(form.getByRole("alert")).toContainText("gravaria ausência");
      await expect(dialog(page)).toHaveCount(0);
      expect(await last(page, "mission_close")).toBeUndefined();
      await shot(page, "banco-antigo", 1440);
      await ayla.getByLabel("PEG").selectOption("1");
      await expect(form.getByRole("alert")).toHaveCount(0);
      await end.click();
      await dialog(page).getByRole("button", { name: "Confirmar" }).click();
      await toast(page, "Missão encerrada.");
      await page.context().close();
    }),
    section("banco antigo: contrato vencido explica a espera", async () => {
      const page = await open(1440, "/mestres", "c4_admin", "old");
      await resolve(page);
      const send = box(page, "A sessão não aconteceu").getByRole("button");
      await expect(send).toBeDisabled();
      await expect(send).toHaveAccessibleDescription(/ainda não aceita/);
      await page.context().close();
    }),
  ]);
  if (failures.length) throw Error("Falhas:\n" + failures.join("\n"));
  console.log("Ciclo 4: verificações concluídas.");
} finally {
  await browser?.close();
  server.kill();
}
