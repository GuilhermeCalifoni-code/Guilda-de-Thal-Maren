import test from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "vite";
import { allRows, byDate } from "../src/lib/allRows.ts";
import { firstSteps, planStep } from "../src/lib/firstSteps.ts";
import { watchRoom } from "../src/lib/nextTable.ts";
import { getContractAction } from "../src/lib/contractAction.ts";
import { hasPlan } from "../src/lib/account.ts";
import { readFailure } from "../src/lib/readFailure.ts";
import { clashFor } from "../src/lib/sessionClash.ts";
import {
  canceledText,
  cancelNotes,
  refundOf,
} from "../src/lib/reservationRules.ts";

/** Servidor que nunca devolve mais de `max` linhas, da maior id para a menor. */
const server = (rows, max) => {
  const calls = [];
  const read = async (after) => {
    calls.push(after);
    const page = rows
      .filter((r) => after === null || r.id < after)
      .sort((a, b) => (a.id < b.id ? 1 : -1))
      .slice(0, max);
    return { data: page, error: null };
  };
  return { calls, read };
};
const row = (i) => ({
  id: String(i).padStart(5, "0"),
  starts_at: new Date(Date.UTC(2026, 0, 1) + i * 3600000).toISOString(),
});
test("leitura em páginas: nada é cortado, nem repetido", async () => {
  const rows = Array.from({ length: 2345 }, (_, i) => row(i));
  const { calls, read } = server(rows, 1000);
  const { data } = await allRows(read);
  assert.equal(calls.length, 3);
  assert.deepEqual(data.sort(byDate("starts_at")), rows);
});
test("leitura em páginas: lista curta custa uma chamada; página cheia pede outra", async () => {
  for (const [size, calls] of [
    [0, 1],
    [999, 1],
    [1000, 2],
  ]) {
    const s = server(
      Array.from({ length: size }, (_, i) => row(i)),
      1000,
    );
    assert.equal((await allRows(s.read)).data.length, size);
    assert.equal(s.calls.length, calls);
  }
});
test("leitura em páginas: falha no meio não vira lista incompleta", async () => {
  const s = server([row(1), row(2), row(3)], 2);
  const result = await allRows(
    (after) =>
      after ? { data: null, error: { message: "caiu" } } : s.read(after),
    2,
  );
  assert.deepEqual(result, { data: null, error: { message: "caiu" } });
});
test("ordem fixa: data e, no empate, id", () => {
  const list = [
    { id: "c", starts_at: "2026-01-02T00:00:00+00:00" },
    { id: "b", starts_at: "2026-01-02T00:00:00Z" },
    { id: "z", starts_at: "2026-01-01T00:00:00Z" },
  ];
  assert.deepEqual(
    list.sort(byDate("starts_at")).map((m) => m.id),
    ["z", "b", "c"],
  );
});
test("mesa: acompanhada de 1 hora antes até 12 horas depois do início", () => {
  const start = Date.parse("2026-12-25T21:00:00Z"),
    at = (hours) =>
      watchRoom({ starts_at: "2026-12-25T21:00:00Z" }, start + hours * 3600000);
  assert.deepEqual([-48, -1.01, -1, 0, 4, 11.9, 12].map(at), [
    false,
    false,
    true,
    true,
    true,
    true,
    false,
  ]);
});
test("primeiros passos: sem plano ativo, diz a quem pedir", () => {
  const ready = { id: "c", sheet_details: { hp_max: "10", hp_current: "10" } },
    missions = [{ band: 1, session_level: null }],
    steps = (...plan) => firstSteps([ready], missions, [], planStep(...plan)),
    next = (list) => list.find((s) => !s.done);
  assert.deepEqual(next(steps(null, true)), {
    title: "Peça seu plano à administração",
    done: false,
    to: "/suporte",
    action: "Abrir um chamado",
  });
  assert.equal(next(steps(null, false)).to, "/perfil#assinatura");
  for (const status of ["past_due", "canceled"])
    assert.match(next(steps(status, true)).title, /^Regularize/);
  assert.equal(next(steps("active", true)).to, "/contratos");
  assert.deepEqual(
    firstSteps([ready], missions, [{}], planStep(null, true)),
    [],
  );
});

const mission = (over = {}) => ({
  id: "m",
  title: "A Ponte",
  status: "open",
  gm_id: "mestre",
  starts_at: "2027-01-02T21:00:00Z",
  duration_minutes: 180,
  capacity: 4,
  booked: 1,
  band: 1,
  session_level: null,
  ...over,
});
test("cancelar: a tela só promete o crédito que o servidor devolve", () => {
  const spent = (cycle) => ({ spent: true, cycle, status: "reserved" }),
    credit = (r, now, m = mission()) =>
      cancelNotes(m, r, 24, Date.parse(now)).credit;
  const dec = spent("2026-12-01");
  // Sessão em janeiro: em dezembro volta, com o limite do mês; depois, não.
  assert.equal(
    credit(dec, "2026-12-31T12:00:00Z"),
    "O crédito só volta se você cancelar até o fim de dezembro.",
  );
  // 23h59 e 0h de Brasília, e não do horário universal.
  assert.equal(refundOf(dec, Date.parse("2027-01-01T02:59:00Z")), "back");
  assert.equal(refundOf(dec, Date.parse("2027-01-01T03:00:00Z")), "lost");
  assert.match(credit(dec, "2027-01-01T03:00:00Z"), /não volta/);
  // Prazo dentro do próprio mês: sem ressalva.
  assert.equal(
    credit(
      dec,
      "2026-12-20T12:00:00Z",
      mission({ starts_at: "2026-12-28T21:00:00Z" }),
    ),
    "O crédito volta.",
  );
  // Plano ilimitado e staff não gastam, em qualquer mês.
  for (const cycle of ["2026-11-01", "2026-12-01"])
    assert.equal(
      credit({ spent: false, cycle }, "2026-12-20T12:00:00Z"),
      "Esta reserva não gastou crédito.",
    );
  assert.match(canceledText("back"), /voltou para/);
  assert.match(canceledText("lost"), /não voltou/);
  assert.match(canceledText("free"), /não tinha gastado/);
  const action = getContractAction({
    mission: mission(),
    reservation: spent("2026-11-01"),
    cancelHours: 24,
    now: Date.parse("2026-12-20T12:00:00Z"),
  });
  assert.equal(
    action.legend,
    "Dá para cancelar até Sex, 1 jan 2027 · 18h (horário de Brasília). O crédito foi gasto em um mês anterior e não volta.",
  );
});
test("choque: avisa antes, na regra do servidor", () => {
  const m = mission(),
    at = (time, over) =>
      mission({ id: "o", title: "O Farol", starts_at: time, ...over }),
    clash = (o, mine = ["o"]) => clashFor(m, [m, o], new Set(mine), "eu");
  assert.equal(
    clash(at("2027-01-02T23:59:00Z")),
    "Você já tem reserva em O Farol nesse horário (Sáb, 2 jan · 20h59).",
  );
  // Encostada, encerrada, de outra pessoa ou a própria: não choca.
  assert.equal(clash(at("2027-01-03T00:00:00Z")), undefined);
  assert.equal(clash(at("2027-01-02T18:00:00Z")), undefined);
  assert.equal(clash(at(m.starts_at, { status: "canceled" })), undefined);
  assert.equal(clash(at(m.starts_at), []), undefined);
  assert.equal(clashFor(m, [m], new Set(["m"]), "eu"), undefined);
  assert.match(
    clash(at(m.starts_at, { gm_id: "eu" }), []),
    /^Você mestra O Farol/,
  );
  const hero = {
      id: "c",
      name: "Lia",
      level: 1,
      sheet_details: { hp_max: "9", hp_current: "9" },
    },
    action = (over) =>
      getContractAction({
        mission: m,
        character: hero,
        wallet: { balance: 2 },
        clash: "Você já tem reserva em O Farol.",
        now: 0,
        ...over,
      });
  assert.deepEqual(
    [action().kind, action().legend],
    ["disabled", "Você já tem reserva em O Farol."],
  );
  // Na fila o servidor deixa entrar e avisa.
  const full = action({ mission: mission({ booked: 4 }) });
  assert.equal(full.kind, "wait_join");
  assert.match(full.legend, /Atenção: Você já tem/);
  assert.equal(action({ clash: undefined }).kind, "reserve");
});
test("sem resposta do banco, nada de falta de personagem ou de crédito", () => {
  const base = { mission: mission(), now: 0 },
    hero = {
      id: "c",
      name: "Lia",
      level: 1,
      sheet_details: { hp_max: "9", hp_current: "9" },
    };
  assert.match(
    getContractAction({ ...base, characterUnknown: "failed" }).label,
    /^Não foi possível consultar/,
  );
  assert.equal(getContractAction(base).label, "Crie um personagem");
  assert.match(
    getContractAction({ ...base, character: hero, walletUnknown: "failed" })
      .label,
    /^Não foi possível consultar/,
  );
  assert.equal(
    getContractAction({ ...base, character: hero }).label,
    "Sem créditos neste mês",
  );
});
test("falha de leitura: sempre em português", () => {
  for (const message of [
    "TypeError: Failed to fetch",
    "TypeError: Load failed",
    "NetworkError when attempting to fetch resource.",
  ])
    assert.match(readFailure({ code: "", message }).message, /^Sem conexão/);
  assert.match(
    readFailure({ code: "42501", message: "permission denied" }).message,
    /^Não foi possível consultar/,
  );
  assert.equal(
    readFailure({ code: "P0001", message: "Regra" }).message,
    "Regra",
  );
});

test("sem plano em vigor, a tela não promete que o saldo se renova", () => {
  const now = Date.parse("2026-12-25T12:00:00Z"),
    plan = { status: "active", plan: "veterano", current_period_end: null };
  assert.equal(hasPlan(plan, now), true);
  for (const change of [
    { plan: null },
    { status: "past_due" },
    { current_period_end: "2026-12-20T00:00:00Z" },
  ])
    assert.equal(hasPlan({ ...plan, ...change }, now), false);
  assert.equal(hasPlan(undefined, now), false);
  const action = (planless) =>
    getContractAction({
      mission: mission(),
      character: {
        id: "c",
        name: "Lia",
        level: 1,
        sheet_details: { hp_max: "9", hp_current: "9" },
      },
      planless,
      now,
    });
  assert.equal(action(true).label, "Sem plano ativo");
  assert.doesNotMatch(action(true).legend, /renova/);
  assert.equal(action(true).askAdmin, true);
  assert.match(action(false).legend, /renova/);
});

const b64 = (v) => Buffer.from(JSON.stringify(v)).toString("base64url");
const hour = 3600;
const session = (id, extra = {}) => ({
  access_token: [
    b64({ alg: "HS256", typ: "JWT" }),
    b64({
      sub: id,
      exp: Math.floor(Date.now() / 1000) + hour,
      aal: "aal1",
      ...extra,
    }),
    "c2ln",
  ].join("."),
  refresh_token: "renovar-" + id,
  token_type: "bearer",
  expires_in: hour,
  expires_at: Math.floor(Date.now() / 1000) + hour,
  user: { id, factors: [{ id: "f", factor_type: "totp", status: "verified" }] },
});
/** O módulo do site, com o SDK real, montado como na publicação. */
let code;
async function siteModule() {
  code ??= build({
    configFile: false,
    logLevel: "silent",
    define: {
      "import.meta.env.VITE_SUPABASE_URL": '"https://fixture.supabase.co"',
      "import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY": '"fixture"',
      "import.meta.env.VITE_MOCK": '""',
    },
    build: {
      write: false,
      minify: false,
      modulePreload: false,
      lib: { entry: "src/lib/supabase.ts", formats: ["es"] },
    },
  }).then(([{ output }]) => output[0].code);
  // Cada teste abre o site de novo: o endereço só é lido na abertura.
  const dir = await mkdtemp(join(tmpdir(), "guilda-"));
  await writeFile(join(dir, "site.mjs"), await code);
  try {
    return await import(pathToFileURL(join(dir, "site.mjs")).href);
  } finally {
    await rm(dir, { recursive: true });
  }
}
/** Abre o site num endereço que traz tokens. */
async function openAt(t, { hash, stored }) {
  const store = new Map(
    stored ? [["sb-fixture-auth-token", JSON.stringify(stored)]] : [],
  );
  const memory = {
    getItem: (k) => store.get(k) ?? null,
    setItem: (k, v) => void store.set(k, v),
    removeItem: (k) => void store.delete(k),
  };
  const location = new URL("https://guilda.example.test/" + hash);
  const calls = [];
  // Sem o canal entre abas, que manteria o processo aberto.
  const names = ["window", "document", "fetch", "BroadcastChannel"],
    originals = names.map((n) =>
      Object.getOwnPropertyDescriptor(globalThis, n),
    );
  const values = {
    window: {
      location,
      history: { replaceState() {}, state: null },
      localStorage: memory,
      sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
      addEventListener() {},
      removeEventListener() {},
    },
    document: { visibilityState: "visible" },
    fetch: async (input) => {
      const url = new URL(String(input));
      calls.push(url.pathname + url.search);
      const body = url.pathname.endsWith("/token")
        ? session("mira", { n: calls.length })
        : { id: "outra", factors: [] };
      return new Response(JSON.stringify(body), {
        headers: { "content-type": "application/json" },
      });
    },
  };
  values.window.fetch = values.fetch;
  for (const n of names)
    Object.defineProperty(globalThis, n, {
      value: values[n],
      configurable: true,
      writable: true,
    });
  const { supabase } = await siteModule();
  t.after(async () => {
    await supabase.auth.stopAutoRefresh();
    names.forEach((n, i) =>
      originals[i]
        ? Object.defineProperty(globalThis, n, originals[i])
        : delete globalThis[n],
    );
  });
  const who = async () =>
    (await supabase.auth.getSession()).data.session?.user.id ?? null;
  return { auth: supabase.auth, who, calls };
}
const other = session("outra"),
  hash =
    "#" +
    new URLSearchParams({
      access_token: other.access_token,
      refresh_token: other.refresh_token,
      expires_in: String(hour),
      expires_at: String(other.expires_at),
      token_type: "bearer",
    });
test("a sessão só nasce do login: o endereço não troca a conta aberta", async (t) => {
  const { auth, who, calls } = await openAt(t, {
    hash,
    stored: session("mira"),
  });
  assert.equal(await who(), "mira");
  assert.deepEqual(calls, []);
  // A conta aberta continua renovando e informando o nível do autenticador.
  const { data } = await auth.mfa.getAuthenticatorAssuranceLevel();
  assert.deepEqual([data.currentLevel, data.nextLevel], ["aal1", "aal2"]);
  const renewed = await auth.refreshSession();
  assert.equal(renewed.error, null);
  assert.match(calls.at(-1), /grant_type=refresh_token/);
  assert.equal(await who(), "mira");
});
test("a sessão só nasce do login: sem conta aberta, entra e sai pelo formulário", async (t) => {
  const { auth, who, calls } = await openAt(t, { hash });
  assert.equal(await who(), null);
  assert.deepEqual(calls, []);
  const { error } = await auth.signInWithPassword({
    email: "mira@example.test",
    password: "senha-de-teste-123",
  });
  assert.equal(error, null);
  assert.equal(await who(), "mira");
  await auth.signOut({ scope: "local" });
  assert.equal(await who(), null);
});
