import { test } from "node:test";
import assert from "node:assert/strict";
import { getContractAction } from "../src/lib/contractAction.ts";
import {
  modeForPath,
  effectiveWallet,
  isStaff,
  subscriptionStatus,
  PLANS,
  readMode,
  saveMode,
} from "../src/lib/account.ts";
import {
  noticeKind,
  resultTone,
  resultLabel,
  chronicleResults,
} from "../src/lib/lanternaRecords.ts";
const now = Date.UTC(2026, 11, 21, 12);
const mission = {
  id: "x",
  gm_id: "master",
  status: "open",
  starts_at: new Date(now + 72 * 3600000).toISOString(),
  capacity: 4,
  booked: 2,
  band: 1,
};
const character = { id: "c", name: "Mira", level: 2 };
const wallet = { balance: 2, unlimited: false };
const action = (params = {}) =>
  getContractAction({
    mission,
    character,
    wallet,
    now,
    uid: "player",
    ...params,
  });
test("próprio contrato não permite reserva nem espera, mesmo para staff sem assinatura", () => {
  for (const booked of [2, 4]) {
    const a = action({
      uid: "master",
      staff: true,
      subscription: "past_due",
      wallet: undefined,
      mission: { ...mission, booked },
    });
    assert.equal(a.status, "own");
    assert.equal(a.kind, "disabled");
    assert.equal(a.label, "Você mestra este contrato");
    assert.equal(a.to, "/mestres");
  }
});
test("assinatura inativa bloqueia reserva e nova fila; reserva existente e saída da fila permanecem", () => {
  for (const status of ["past_due", "canceled", null]) {
    for (const booked of [2, 4]) {
      const a = action({
        subscription: status,
        mission: { ...mission, booked },
      });
      assert.equal(a.status, "inactive");
      assert.equal(a.kind, "disabled");
    }
    assert.equal(
      action({ subscription: status, reservation: { status: "reserved" } })
        .kind,
      "cancel",
    );
    assert.equal(
      action({ subscription: status, wait: { status: "waiting" } }).kind,
      "wait_leave",
    );
    assert.equal(
      action({
        subscription: status,
        reservation: { status: "reserved" },
        roomOpen: true,
        mission: {
          ...mission,
          starts_at: new Date(now + 3600000).toISOString(),
        },
      }).to,
      "/mesa/x",
    );
  }
  assert.equal(
    action({ subscription: "past_due" }).label,
    "Assinatura em atraso",
  );
  assert.equal(
    action({ subscription: "canceled" }).label,
    "Assinatura cancelada",
  );
  assert.equal(action({ subscriptionReady: false }).kind, "disabled");
});
test("staff: benefício por cargo, inclusive sem carteira ou assinatura; jogador não ganha benefício pelo plano", () => {
  for (const role of ["gm", "admin", "super_admin"]) {
    assert.equal(isStaff(role), true);
    assert.equal(subscriptionStatus(role, { status: "past_due" }), "active");
    assert.equal(effectiveWallet(role, undefined, "staff").unlimited, true);
    assert.equal(
      action({
        staff: true,
        wallet: undefined,
        subscription: null,
        subscriptionReady: false,
      }).kind,
      "reserve",
    );
    assert.equal(
      action({
        staff: true,
        wallet: undefined,
        subscription: "past_due",
        mission: { ...mission, booked: 4 },
      }).kind,
      "wait_join",
    );
  }
  assert.equal(
    subscriptionStatus("player", { plan: "lendario", status: "past_due" }),
    "past_due",
  );
  assert.equal(effectiveWallet("player", undefined, "player"), undefined);
  assert.deepEqual(
    Object.values(PLANS).map((p) => [p.credits, p.price]),
    [
      [2, 59.9],
      [4, 109.9],
      [6, 149.9],
      [null, 199.9],
    ],
  );
});
test("modo: rotas de staff e jogador, neutras, VTT, papel comum", () => {
  for (const role of ["gm", "admin", "super_admin"]) {
    for (const p of ["/mestres", "/admin", "/acessos"])
      assert.equal(modeForPath(p, "player", role), "master");
    for (const p of ["/", "/contratos/x", "/personagens/x/editar", "/mercado"])
      assert.equal(modeForPath(p, "master", role), "player");
    for (const p of [
      "/perfil",
      "/mensagens",
      "/biblioteca/x",
      "/boatos",
      "/cronicas/x",
      "/mesa/x",
    ])
      for (const mode of ["master", "player"])
        assert.equal(modeForPath(p, mode, role), mode);
  }
  assert.equal(modeForPath("/mestres", "master", "player"), "player");
});
test("preferência por uid e falha de armazenamento não bloqueiam o uso", () => {
  const values = new Map();
  globalThis.localStorage = {
    getItem: (k) => values.get(k),
    setItem: (k, v) => values.set(k, v),
  };
  assert.equal(readMode("a", "gm"), "player");
  saveMode("a", "master");
  assert.equal(values.get("thal-maren:modo:a"), "master");
  assert.equal(readMode("a", "gm"), "master");
  assert.equal(readMode("a", "player"), "player");
  assert.equal(readMode("b", "gm"), "player");
  globalThis.localStorage = {
    getItem() {
      throw Error("blocked");
    },
    setItem() {
      throw Error("blocked");
    },
  };
  assert.equal(readMode("a", "gm"), "player");
  assert.doesNotThrow(() => saveMode("a", "master"));
});
test("sete avisos com título, rótulo, rota e desconhecido sem link", () => {
  const kinds = [
    ["reservation", "Reserva confirmada", "Abrir o contrato", "/contratos/"],
    ["cancellation", "Reserva cancelada", "Abrir o contrato", "/contratos/"],
    ["vacancy", "Abriu uma vaga", "Abrir o contrato", "/contratos/"],
    ["reward", "Recompensa recebida", "Ver personagem", "/personagens/"],
    ["level", "Nível disponível", "Evoluir personagem", "/personagens/"],
    ["purchase", "Compra entregue", "Ver mochila", "/personagens/"],
    ["sheet", "Ficha revisada", "Ver ficha", "/personagens/"],
  ];
  for (const [key, title, link, path] of kinds)
    assert.deepEqual(
      [noticeKind(key).title, noticeKind(key).link, noticeKind(key).path],
      [title, link, path],
    );
  assert.equal(noticeKind("constructor").title, "Aviso da Guilda");
  assert.equal(noticeKind("unknown").link, undefined);
});
test("crônicas: Interrompida tem rótulo e linha neutra própria", () => {
  assert.equal(resultLabel("Interrompida"), "Interrompida");
  assert.equal(resultTone("Interrompida"), "neutral");
  assert.ok(chronicleResults.includes("Interrompida"));
  assert.equal(resultLabel("Outro"), "Outro");
});
