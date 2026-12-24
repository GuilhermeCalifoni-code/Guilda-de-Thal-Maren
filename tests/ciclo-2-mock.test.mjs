import { test } from "node:test";
import assert from "node:assert/strict";
import { createMockSupabase } from "../src/dev/mockSupabase.ts";
import { currentCycle } from "../src/lib/rules.ts";

const adminOnly = "Acesso administrativo necessário";
const saldo =
  "O saldo mudou enquanto você editava. Confira o valor atual e tente de novo.";
const estoque =
  "O estoque mudou enquanto você editava. Confira o valor atual e tente de novo.";
const missing = "Registro não encontrado ou acesso não autorizado";

function mock(scenario) {
  globalThis.location = { search: "?mock=" + scenario };
  const data = new Map();
  globalThis.sessionStorage = {
    getItem: (key) => data.get(key) ?? null,
    setItem: (key, value) => data.set(key, value),
  };
  globalThis.window = {};
  return createMockSupabase();
}
const table = async (db, name) => (await db.from(name).select("*")).data;
const find = async (db, name, id) =>
  (await table(db, name)).find((r) => (r.id ?? r.owner_id) === id);
const names = {
  mission_edit: "guild_edit",
  mission_cancel: "guild_edit",
  lore_edit: "guild_edit",
  rumor_edit: "guild_edit",
  wait_join: "guild_extra",
  wait_leave: "guild_extra",
};
const rpc = (db, a, b) => db.rpc(names[a] ?? "guild_action", { a, b });
const accept = async (promise) => {
  const result = await promise;
  assert.equal(result.error, null);
  return result.data.id;
};
const reject = async (promise, message, code = "P0001") => {
  const { data, error } = await promise;
  assert.equal(data, null);
  if (message) assert.equal(error.message, message);
  assert.equal(error.code, code);
};
/** Muda o relógio para testar prazos e virada de mês sem esperar. */
const at = async (ms, fn) => {
  const real = Date.now;
  Date.now = () => ms;
  try {
    await fn();
  } finally {
    Date.now = real;
  }
};
const contract = {
  title: "Novo contrato",
  description: "Descrição",
  starts_at: new Date(Date.now() + 9 * 86400000).toISOString(),
  duration_minutes: 180,
  capacity: 4,
  band: 1,
  difficulty: 2,
  theme: "Exploração",
  hotmart_url: "",
  art: 1,
};

test("cancel: menos de 48h, reserva alheia e repetição são recusados", async () => {
  const late = "Cancelamento permitido até 48 horas antes da missão";
  const db = mock("r2");
  const before = await table(db, "guild_credits");
  await reject(rpc(db, "cancel", { reservation_id: "mock-res-1" }), late);
  await reject(rpc(db, "cancel", { reservation_id: "mock-res-5" }), late);
  await reject(
    rpc(db, "cancel", { reservation_id: "outra" }),
    "Reserva não encontrada",
  );
  assert.deepEqual(await table(db, "guild_credits"), before);
  await accept(rpc(db, "cancel", { reservation_id: "mock-res-8" }));
  await reject(rpc(db, "cancel", { reservation_id: "mock-res-8" }), late);
  const [credits] = await table(db, "guild_credits");
  assert.equal(credits.balance, before[0].balance + 1);
});

test("cancel: limite exato de 48h ainda cancela; um instante depois, não", async () => {
  for (const [late, ok] of [
    [0, true],
    [1, false],
  ]) {
    const db = mock("r4_player");
    const m = await find(db, "guild_missions", "mock-mission-1");
    await at(Date.parse(m.starts_at) - 48 * 3600000 + late, async () => {
      const { error } = await rpc(db, "cancel", {
        reservation_id: "mock-res-1",
      });
      assert.equal(error === null, ok);
    });
  }
});

test("cancel: crédito de outro ciclo não volta", async () => {
  const db = mock("r4_player");
  const [before] = await table(db, "guild_credits");
  // A reserva é do ciclo atual; no mês anterior, o ciclo dela não é o vigente.
  await at(Date.now() - 40 * 86400000, async () => {
    await accept(rpc(db, "cancel", { reservation_id: "mock-res-1" }));
  });
  assert.equal((await table(db, "guild_credits"))[0].balance, before.balance);
});

test("level_up: sem PEG suficiente é recusado", async () => {
  const denied = "Evolução indisponível";
  const db = mock("player");
  await reject(rpc(db, "level_up", { character_id: "mock-char-1" }), denied);
  await reject(rpc(db, "level_up", { character_id: "nenhum" }), denied);
  assert.equal(
    (await find(db, "guild_characters", "mock-char-1")).level,
    2,
    "8 PEG não bastam para o nível 3",
  );
});

test("level_up com PEG suficiente sobe uma vez só", async () => {
  const db = mock("r2_vacancy");
  const args = { character_id: "mock-char-1" };
  await accept(rpc(db, "level_up", args));
  const c = await find(db, "guild_characters", "mock-char-1");
  assert.deepEqual([c.level, c.peg, c.sheet_review], [3, 14, "pending"]);
  await reject(rpc(db, "level_up", args), "Evolução indisponível");
});

test("reserve encerra a própria fila; sair depois é recusado", async () => {
  const db = mock("r2_vacancy");
  await accept(
    rpc(db, "reserve", {
      mission_id: "mock-mission-7",
      character_id: "mock-char-1",
    }),
  );
  const [wait] = await table(db, "guild_waitlist");
  assert.equal(wait.status, "fulfilled");
  await reject(
    rpc(db, "wait_leave", { id: wait.id }),
    "Inscrição não encontrada",
  );
});

test("credit_set: cargo, limites, gravação e conflito", async () => {
  const args = { owner_id: "mock-gm", balance: 4, unlimited: false };
  for (const scenario of ["player", "gm"])
    await reject(rpc(mock(scenario), "credit_set", args), adminOnly);
  const db = mock("admin");
  await reject(
    rpc(db, "credit_set", { ...args, balance: 101 }),
    "Saldo inválido",
  );
  await reject(rpc(db, "credit_set", { ...args, expected_balance: 0 }), saldo);
  const unseen = { expected_balance: null, expected_unlimited: null };
  await accept(rpc(db, "credit_set", { ...args, ...unseen }));
  await reject(rpc(db, "credit_set", { ...args, ...unseen }), saldo);
  await reject(
    rpc(db, "credit_set", {
      ...args,
      expected_balance: 4,
      expected_unlimited: true,
    }),
    saldo,
  );
  await accept(
    rpc(db, "credit_set", {
      ...args,
      balance: 7,
      expected_balance: 4,
      expected_unlimited: false,
    }),
  );
  assert.deepEqual(await find(db, "guild_credits", "mock-gm"), {
    owner_id: "mock-gm",
    cycle: currentCycle(),
    balance: 7,
    unlimited: false,
  });
  await accept(rpc(db, "credit_set", { ...args, balance: 2 }));
  assert.equal((await find(db, "guild_credits", "mock-gm")).balance, 2);
  assert.equal((await table(db, "guild_events")).length, 3);
});

test("item_offer e item_create: cargo, limites, gravação e conflito", async () => {
  const offer = { item_id: "mock-item-0", stock: 9, discount: 5 };
  const item = {
    name: "Corda",
    description: "",
    category: "Equipamentos",
    price_cp: 100,
    stock: 3,
    discount: 0,
  };
  for (const scenario of ["player", "gm"]) {
    await reject(rpc(mock(scenario), "item_offer", offer), adminOnly);
    await reject(rpc(mock(scenario), "item_create", item), adminOnly);
  }
  const db = mock("super_admin");
  await reject(rpc(db, "item_offer", { ...offer, expected_stock: 4 }), estoque);
  await reject(
    rpc(db, "item_offer", { ...offer, discount: 11 }),
    null,
    "23514",
  );
  await reject(
    rpc(db, "item_offer", { ...offer, item_id: "x" }),
    "Item não encontrado",
  );
  assert.equal((await find(db, "guild_items", "mock-item-0")).stock, 5);
  await accept(rpc(db, "item_offer", { ...offer, expected_stock: 5 }));
  const saved = await find(db, "guild_items", "mock-item-0");
  assert.deepEqual([saved.stock, saved.discount], [9, 5]);
  const id = await accept(rpc(db, "item_create", item));
  assert.equal((await find(db, "guild_items", id)).name, "Corda");
  await reject(rpc(db, "item_create", { ...item, name: " " }), null, "23514");
});

test("mission_create, edit e cancel: cargo, data, reservas e devolução", async () => {
  const locked = "Contrato indisponível para alteração";
  const player = mock("player");
  await reject(
    rpc(player, "mission_create", contract),
    "Acesso restrito aos mestres",
  );
  await reject(
    rpc(player, "mission_cancel", { id: "mock-mission-2", reason: "x" }),
    locked,
  );
  const gm = mock("r4_gm");
  const past = { starts_at: new Date(0).toISOString() };
  await reject(
    rpc(gm, "mission_create", { ...contract, ...past }),
    "Escolha uma data futura",
  );
  const id = await accept(rpc(gm, "mission_create", contract));
  await accept(rpc(gm, "mission_edit", { ...contract, id, capacity: 6 }));
  assert.equal((await find(gm, "guild_missions", id)).capacity, 6);
  // Contrato de outro mestre: só a administração altera.
  await reject(
    rpc(gm, "mission_edit", { ...contract, id: "mock-mission-2" }),
    locked,
  );
  const adm = mock("admin");
  await reject(
    rpc(adm, "mission_edit", { ...contract, id: "mock-mission-2" }),
    "Não é possível editar um contrato com reservas ativas",
  );
  await reject(
    rpc(adm, "mission_cancel", { id: "mock-mission-1", reason: " " }),
    "Informe o motivo do cancelamento",
  );
  await accept(
    rpc(adm, "mission_cancel", { id: "mock-mission-1", reason: "Imprevisto" }),
  );
  const canceled = await find(adm, "guild_missions", "mock-mission-1");
  assert.deepEqual(
    [canceled.status, canceled.booked, canceled.cancel_reason],
    ["canceled", 0, "Imprevisto"],
  );
  assert.equal(
    (await find(adm, "guild_reservations", "mock-res-1")).status,
    "canceled",
  );
  assert.equal((await find(adm, "guild_credits", "mock-player")).balance, 21);
});

test("verbetes e boatos conferem cargo e autoria", async () => {
  const lore = { title: "T", category: "Locais", body: "B", art: 1 };
  const player = mock("player");
  await reject(rpc(player, "lore_create", lore), adminOnly);
  await reject(
    rpc(player, "lore_edit", { ...lore, id: "mock-lore-0" }),
    adminOnly,
  );
  await accept(rpc(player, "rumor_create", { title: "T", body: "B" }));
  await accept(
    rpc(player, "rumor_edit", { id: "mock-rumor-1", title: "Meu", body: "B" }),
  );
  // De outra pessoa e já confirmado.
  await reject(
    rpc(player, "rumor_edit", { id: "mock-rumor-2", title: "X", body: "B" }),
    missing,
  );
  const verdict = { id: "mock-rumor-1", status: "Confirmado" };
  for (const scenario of ["player", "gm", "admin"])
    await reject(
      rpc(mock(scenario), "rumor_review", verdict),
      "Somente Super ADM pode validar o cânone",
    );
  const boss = mock("super_admin");
  await accept(rpc(boss, "rumor_review", verdict));
  await reject(
    rpc(boss, "rumor_review", { ...verdict, id: "x" }),
    "Boato não encontrado",
  );
  await accept(rpc(boss, "lore_edit", { ...lore, id: "mock-lore-0" }));
  await reject(rpc(boss, "lore_edit", { ...lore, id: "x" }), missing);
});

test("guild_member_list só para a administração", async () => {
  for (const scenario of ["login", "player", "gm"])
    await reject(mock(scenario).rpc("guild_member_list"), adminOnly);
  for (const scenario of ["admin", "super_admin"])
    assert.equal(
      (await mock(scenario).rpc("guild_member_list")).data.length,
      2,
    );
});

test("sessão ausente e ação na função errada são recusadas", async () => {
  await reject(
    rpc(mock("login"), "rumor_create", { title: "T", body: "B" }),
    "Acesso não autorizado",
  );
  await reject(
    mock("player").rpc("guild_action", { a: "wait_leave", b: {} }),
    "Operação desconhecida",
  );
});
