import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  holdToken,
  needsRenewal,
  renewalResult,
  settleAccess,
  tokenExpired,
} from "../src/lib/accessCheck.ts";
import { returnFocus } from "../src/lib/returnFocus.ts";

const now = Date.UTC(2026, 11, 24, 12),
  at = (seconds) => now / 1000 + seconds;
const read = (path) =>
  readFileSync(new URL("../" + path, import.meta.url), "utf8");

test("login: vence com a mesma folga de 90 s do SDK", () => {
  assert.equal(tokenExpired(at(3600), now), false);
  assert.equal(tokenExpired(at(91), now), false);
  assert.equal(tokenExpired(at(89), now), true);
  assert.equal(tokenExpired(at(-1), now), true);
  assert.equal(tokenExpired(undefined, now), false);
});
test("login: renova só o token que venceu em mãos, sem laço com relógio errado", () => {
  const held = holdToken(null, "t1", at(3600), now);
  assert.equal(needsRenewal(held, at(3600), now), false);
  const later = now + 3600000;
  const same = holdToken(held, "t1", at(3600), later);
  assert.equal(same, held);
  assert.equal(needsRenewal(same, at(3600), later), true);
  // O token renovado chega dentro da validade: nada a renovar.
  const renewed = holdToken(same, "t2", at(7200), later);
  assert.equal(needsRenewal(renewed, at(7200), later), false);
  // Relógio local adiantado: todo token já chega "vencido".
  const skewed = holdToken(null, "t3", at(-60), now);
  assert.equal(needsRenewal(skewed, at(-60), now), false);
});
test("login: rede mantém o acesso; renovação recusada, ausente ou alheia fecha", () => {
  const session = (id) => ({ access_token: "t2", user: { id } });
  const result = (value, error = null) =>
    renewalResult({ data: { session: value }, error }, "a");
  assert.deepEqual(result(session("a")), { token: "t2" });
  const previous = {
    uid: "a",
    profile: { display_name: "Mira", role: "player" },
    factor: null,
  };
  const kept = ({ failure }) =>
    settleAccess(previous, "a", { type: failure, message: "x" }).access ===
    previous;
  for (const error of [
    { name: "AuthRetryableFetchError", status: 0 },
    { name: "AuthRetryableFetchError", status: 503 },
  ])
    assert.equal(kept(result(null, error)), true);
  for (const refused of [
    result(null, {
      name: "AuthApiError",
      status: 400,
      code: "refresh_token_not_found",
    }),
    result(null, { name: "AuthSessionMissingError", status: 400 }),
    result(null),
    result(session("b")),
  ])
    assert.equal(kept(refused), false);
});

test("foco: volta ao botão, espera reativar e nunca rouba de outro", () => {
  const saved = {};
  for (const key of ["document", "HTMLElement", "MutationObserver"])
    saved[key] = globalThis[key];
  let notify, listener;
  class Element {
    isConnected = true;
    disabled = false;
    matches = () => this.disabled;
    focus() {
      document.activeElement = this;
    }
  }
  globalThis.HTMLElement = Element;
  globalThis.MutationObserver = class {
    constructor(fn) {
      notify = fn;
    }
    observe() {}
    disconnect() {
      notify = undefined;
    }
  };
  const body = new Element();
  globalThis.document = {
    body,
    activeElement: body,
    addEventListener: (_, fn) => (listener = fn),
    removeEventListener: () => (listener = undefined),
  };
  try {
    const opener = new Element(),
      other = new Element();
    returnFocus(opener);
    assert.equal(document.activeElement, opener);
    other.focus();
    returnFocus(opener);
    assert.equal(document.activeElement, other);
    // Desativado durante o envio: volta quando reativa.
    document.activeElement = body;
    opener.disabled = true;
    returnFocus(opener);
    notify();
    assert.equal(document.activeElement, body);
    opener.disabled = false;
    notify();
    assert.equal(document.activeElement, opener);
    assert.equal(listener, undefined);
    // Outro elemento recebeu o foco durante a espera: desiste.
    document.activeElement = body;
    opener.disabled = true;
    returnFocus(opener);
    other.focus();
    listener();
    assert.equal(notify, undefined);
    assert.equal(document.activeElement, other);
    // Fora do DOM ou sem quem abriu: nada a fazer.
    document.activeElement = body;
    opener.disabled = false;
    opener.isConnected = false;
    returnFocus(opener);
    returnFocus(body);
    returnFocus(null);
    assert.equal(document.activeElement, body);
  } finally {
    Object.assign(globalThis, saved);
  }
});

test("versão: package.json, package-lock.json e rodapé são a mesma", () => {
  const { version } = JSON.parse(read("package.json")),
    lock = JSON.parse(read("package-lock.json"));
  assert.equal(lock.version, version);
  assert.equal(lock.packages[""].version, version);
  assert.deepEqual(read("src/app/Layout.tsx").match(/V\d+\.\d+\.\d+/g), [
    "V" + version,
  ]);
});
