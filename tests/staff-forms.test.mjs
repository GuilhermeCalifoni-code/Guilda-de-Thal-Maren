import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createServer } from "vite";
import { createElement as h } from "react";
import { renderToStaticMarkup } from "react-dom/server";

let vite, portal, admin, master, query, router, keys, rules;
before(async () => {
  process.env.VITE_SUPABASE_URL = "";
  process.env.VITE_SUPABASE_PUBLISHABLE_KEY = "";
  process.env.VITE_MOCK = "";
  vite = await createServer({
    server: { middlewareMode: true, hmr: false, ws: false },
    optimizeDeps: { noDiscovery: true },
    appType: "custom",
    logLevel: "error",
  });
  [portal, admin, master, keys, rules, query, router] = await Promise.all([
    vite.ssrLoadModule("/src/components/portal.tsx"),
    vite.ssrLoadModule("/src/features/admin/AdminScreen.tsx"),
    vite.ssrLoadModule("/src/features/master/MasterScreen.tsx"),
    vite.ssrLoadModule("/src/lib/queries.ts"),
    vite.ssrLoadModule("/src/lib/rules.ts"),
    import("@tanstack/react-query"),
    import("react-router"),
  ]);
});
after(() => vite?.close());

const submitButton = (html, title) => {
  const form = html.slice(html.indexOf("<h3>" + title));
  return form.match(/<button type="submit"[^>]*>[^<]*<\/button>/)[0];
};
const box = (props) =>
  renderToStaticMarkup(
    h(portal.FormBox, { title: "T", submit: "Salvar", ...props }),
  );
/** Renderiza a tela com o cache já preenchido, sem rede nem banco. */
const screen = (Screen, role, rows, uid = "adm") => {
  const client = new query.QueryClient();
  const scope = { uid, role };
  for (const [key, data] of Object.entries(rows))
    client.setQueryData(
      key === "credits"
        ? [...keys.resourceKey(scope, key), rules.currentCycle()]
        : keys.resourceKey(scope, key),
      data,
    );
  return renderToStaticMarkup(
    h(
      query.QueryClientProvider,
      { client },
      h(
        router.MemoryRouter,
        null,
        h(Screen, { uid, profile: { role }, navigate() {} }),
      ),
    ),
  );
};
const members = [
  { id: "a", display_name: "Mira", role: "player" },
  { id: "b", display_name: "Lyra", role: "player" },
];
const input = (html, name, from = 0) =>
  html.slice(from).match(new RegExp(`<input[^>]*name="${name}"[^>]*>`))[0];

test("FormBox: ocupado troca o rótulo, bloqueado mantém e explica", () => {
  assert.match(box({ busy: true }), /disabled=""[^>]*>Processando…</);
  const blocked = box({ busy: false, blocked: "Ainda não começou." });
  const id = blocked.match(/aria-describedby="([^"]+)"/)[1];
  assert.match(blocked, /<button[^>]*disabled=""[^>]*>Salvar</);
  assert.ok(blocked.includes(`id="${id}">Ainda não começou.`));
  const free = box({ busy: false });
  assert.doesNotMatch(free, /disabled|aria-describedby|ln-ui-reason/);
});
test("créditos: texto do saldo, plural, ilimitado e ausência de linha", () => {
  const { creditText } = admin;
  assert.equal(creditText(), "nenhum crédito lançado neste ciclo");
  assert.equal(creditText({ balance: 0, unlimited: false }), "0 créditos");
  assert.equal(creditText({ balance: 1, unlimited: false }), "1 crédito");
  assert.equal(
    creditText({ balance: 3, unlimited: true }),
    "plano ilimitado (saldo registrado: 3 créditos)",
  );
});
test("créditos: o formulário abre com o saldo real do membro", () => {
  const html = screen(admin.AdminScreen, "admin", {
    members,
    credits: [
      { owner_id: "b", balance: 9, unlimited: false },
      { owner_id: "a", balance: 7, unlimited: true },
    ],
  });
  assert.match(input(html, "balance"), /value="7"/);
  assert.match(input(html, "unlimited"), /checked=""/);
});
test("créditos: sem linha no ciclo não inventa saldo", () => {
  const html = screen(admin.AdminScreen, "admin", { members, credits: [] });
  assert.match(html, /nenhum crédito lançado neste ciclo/);
  assert.doesNotMatch(input(html, "balance"), /value=/);
  assert.doesNotMatch(input(html, "unlimited"), /checked/);
});
test("créditos: consulta pendente bloqueia em vez de dizer que não há saldo", () => {
  const html = screen(admin.AdminScreen, "admin", { members });
  assert.doesNotMatch(html, /nenhum crédito lançado/);
  assert.match(html, /Consultando os créditos atuais…/);
  assert.match(
    submitButton(html, "Definir créditos"),
    /disabled=""[^>]*>Salvar saldo</,
  );
});
test("oferta: estoque e desconto atuais do item", () => {
  const html = screen(admin.AdminScreen, "admin", {
    items: [{ id: "i", name: "Poção", stock: 42, discount: 8 }],
  });
  const from = html.indexOf("Atualizar oferta");
  assert.match(input(html, "stock", from), /value="42"/);
  assert.match(input(html, "discount", from), /value="8"/);
});
test("mestres: a tela renderiza para o cargo e publica sem bloqueio", () => {
  const html = screen(master.MasterScreen, "gm", { missions: [] });
  assert.match(
    submitButton(html, "Publicar nova missão"),
    />Publicar contrato</,
  );
});

const css = (path) =>
  readFileSync(new URL("../src/" + path, import.meta.url), "utf8");
test("cartão de contrato: textos em token com contraste de 4,5:1 no fundo real", () => {
  const luminance = (hex) => {
    const [r, g, b] = [1, 3, 5]
      .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const legacy = css("styles/legacy-admin.css"),
    tokens = css("styles/lanterna/tokens.css"),
    panel = css("codex.css").match(/--ink-panel:\s*(#[0-9a-f]{6})/)[1];
  for (const selector of [
    ".contract-letterhead",
    ".contract-paper .portal-meta",
    ".contract-seats",
  ]) {
    const rule = legacy.slice(legacy.indexOf("\n" + selector + " {"));
    const token = rule.match(/\n  color: var\((--ln-[\w-]+)\);/)[1];
    const color = tokens.match(new RegExp(token + ":\\s*(#[0-9a-f]{6})"))[1];
    const [hi, lo] = [luminance(color), luminance(panel)].sort((a, b) => b - a);
    assert.ok((hi + 0.05) / (lo + 0.05) >= 4.5, selector);
  }
});
