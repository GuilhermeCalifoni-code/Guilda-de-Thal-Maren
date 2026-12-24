import test from "node:test";
import assert from "node:assert/strict";
import {
  createRefusals,
  isExpiredLogin,
  localLifetime,
  withClockGuard,
  withLocalExpiry,
  withRefusalRenewal,
} from "../src/lib/sessionClock.ts";

const HOUR = 3600,
  SERVER = 1_800_000_000;
const AUTH = "https://guilda.example.test/auth/v1/token?grant_type=password";
const login = (expires_in = HOUR) => ({
  access_token: "a.b.c",
  refresh_token: "r1",
  expires_in,
  expires_at: SERVER + expires_in,
});
const reply =
  (body, status = 200) =>
  async () =>
    new Response(JSON.stringify(body), {
      status,
      headers: { "x-teste": "sim" },
    });

test("vencimento segue o relógio do aparelho, certo, adiantado ou atrasado", async () => {
  for (const skew of [0, 2 * HOUR, -2 * HOUR]) {
    const local = SERVER + skew;
    const send = withLocalExpiry(reply(login()), () => local * 1000);
    const response = await send(AUTH);
    const body = await response.json();
    assert.equal(body.expires_at, local + HOUR);
    assert.equal(body.access_token, "a.b.c");
    assert.equal(response.headers.get("x-teste"), "sim");
  }
});

test("a contagem começa no envio, não na chegada", async () => {
  let now = SERVER * 1000;
  const send = withLocalExpiry(
    async () => {
      now += 20_000;
      return reply(login())();
    },
    () => now,
  );
  assert.equal((await (await send(AUTH)).json()).expires_at, SERVER + HOUR);
});

test("login curto não nasce vencido e renova antes de vencer de verdade", () => {
  assert.equal(localLifetime(HOUR), HOUR);
  for (const real of [30, 60, 90, 120]) {
    const renewsAfter = localLifetime(real) - 90;
    assert.ok(renewsAfter > 0 && renewsAfter < real, String(real));
  }
  assert.ok(localLifetime(60) > 120, "renovaria em dobro a cada tique do SDK");
});

test("recusas, outras respostas e o banco passam intactos", async () => {
  for (const [url, body, status] of [
    [AUTH, { error_code: "refresh_token_not_found" }, 400],
    [AUTH, login(), 403],
    [AUTH.replace("token", "user"), { id: "u1" }, 200],
    ["https://guilda.example.test/rest/v1/x", login(), 200],
  ]) {
    const original = await reply(body, status)();
    const response = await withLocalExpiry(async () => original)(url);
    assert.equal(response, original);
    assert.deepEqual(await response.json(), body);
  }
  const text = new Response("não é json");
  assert.equal(
    await (await withLocalExpiry(async () => text)(AUTH)).text(),
    "não é json",
  );
  await assert.rejects(
    withLocalExpiry(async () => {
      throw new TypeError("sem rede");
    })(AUTH),
    /sem rede/,
  );
});

test("relógio atrasado depois do login pede renovação; o normal não", () => {
  const map = new Map();
  const store = {
    getItem: (k) => map.get(k) ?? null,
    setItem: (k, v) => map.set(k, v),
    removeItem: (k) => map.delete(k),
  };
  let now = SERVER;
  const guard = withClockGuard(store, () => now * 1000);
  const raw = JSON.stringify(login());
  guard.setItem("s", raw);
  assert.equal(guard.getItem("s"), raw);
  now = SERVER - 1;
  assert.equal(guard.getItem("s"), raw, "arredondamento não renova");
  now = SERVER + 2 * HOUR;
  assert.equal(guard.getItem("s"), raw, "vencido de verdade: o SDK decide");
  now = SERVER - 2 * HOUR;
  assert.equal(JSON.parse(guard.getItem("s")).expires_at, 1);
  assert.equal(map.get("s"), raw, "a leitura não altera o que está guardado");
  guard.setItem("v", "verificador");
  assert.equal(guard.getItem("v"), "verificador");
  guard.setItem("q", '{"access_token"');
  assert.equal(guard.getItem("q"), '{"access_token"');
  guard.removeItem("s");
  assert.equal(guard.getItem("s"), null);
});

const jwt = (sub, n) =>
  [
    "h",
    Buffer.from(JSON.stringify({ sub, n })).toString("base64url"),
    "s",
  ].join(".");
const REST = "https://guilda.example.test/rest/v1/guild_items";
const EXPIRED = { code: "PGRST303", message: "JWT expired" };
const BAD_JWT = {
  code: "bad_jwt",
  message:
    "invalid JWT: unable to parse or verify signature, token has invalid claims: token is expired",
};
const answer = (status, body) => new Response(JSON.stringify(body), { status });
const bearer = (token) => ({ headers: { Authorization: "Bearer " + token } });
/** Servidor que recusa os logins de `dead` e uma sessão que renova. */
function setup(dead, refusal = [401, EXPIRED]) {
  const state = { sent: [], renewals: 0, token: jwt("u1", 0) };
  const refusals = createRefusals();
  const send = withRefusalRenewal(
    async (url, init) => {
      const token = new Headers(init?.headers).get("authorization").slice(7);
      state.sent.push([String(url), token, init?.body]);
      return dead(token, String(url))
        ? answer(...refusal)
        : answer(200, { ok: true });
    },
    refusals,
    async () => {
      if (refusals.isRefused(state.token))
        state.token = jwt("u1", ++state.renewals);
      return state.token;
    },
  );
  return { state, send, refusals };
}

test("só a recusa por vencimento conta como login vencido", () => {
  for (const error of [
    EXPIRED,
    { code: "PGRST301", message: "JWT expired" },
    BAD_JWT,
    { code: 403, error_code: "bad_jwt", msg: BAD_JWT.message },
  ])
    assert.ok(isExpiredLogin(error), JSON.stringify(error));
  for (const error of [
    null,
    { code: "PGRST301", message: "JWSError JWSInvalidSignature" },
    { code: "PGRST303", message: "JWT not yet valid" },
    { code: "bad_jwt", message: "invalid JWT: signature is invalid" },
    { code: "user_banned", message: "User is banned" },
    { code: "session_expired", message: "Session expired" },
    { code: "42501", message: "expired" },
  ])
    assert.ok(!isExpiredLogin(error), JSON.stringify(error));
});

test("consultas recusadas juntas renovam uma vez e se repetem com o login novo", async () => {
  const old = jwt("u1", 0);
  const { state, send } = setup((token) => token === old);
  const all = await Promise.all(
    [1, 2, 3].map((body) => send(REST, { ...bearer(old), body })),
  );
  assert.deepEqual(
    all.map((r) => r.status),
    [200, 200, 200],
  );
  assert.equal(state.renewals, 1);
  assert.equal(state.sent.length, 6);
  assert.deepEqual(
    state.sent
      .slice(3)
      .map((s) => s[2])
      .sort(),
    [1, 2, 3],
  );
});

test("servidor que recusa sempre: uma renovação só, até aceitar de novo", async () => {
  let down = true;
  const { state, send } = setup(() => down);
  for (let i = 0; i < 5; i++)
    assert.equal((await send(REST, bearer(state.token))).status, 401);
  assert.equal(state.renewals, 1);
  down = false;
  assert.equal((await send(REST, bearer(state.token))).status, 200);
  down = true;
  await send(REST, bearer(state.token));
  assert.equal(state.renewals, 2);
});

test("a recusa do Auth é anotada sem renovar dentro da chamada", async () => {
  const { state, send, refusals } = setup(() => true, [403, BAD_JWT]);
  const url = "https://guilda.example.test/auth/v1/user";
  assert.equal((await send(url, bearer(state.token))).status, 403);
  assert.equal(state.sent.length, 1);
  assert.equal(state.renewals, 0);
  assert.ok(refusals.isRefused(state.token));
});

test("outras recusas e a chave pública não renovam", async () => {
  for (const refusal of [
    [401, { code: "PGRST301", message: "JWSInvalidSignature" }],
    [403, { code: "42501", message: "permission denied" }],
    [403, { code: "user_banned", message: "User is banned" }],
  ]) {
    const { state, send } = setup(() => true, refusal);
    await send(REST, bearer(state.token));
    assert.equal(state.renewals, 0);
    assert.equal(state.sent.length, 1);
  }
  const { state, send } = setup(() => true);
  await send(REST, bearer("sb_publishable_x"));
  assert.equal(state.renewals, 0);
});

test("não repete a consulta com o login de outra pessoa", async () => {
  const { state, send } = setup(() => true);
  const old = state.token;
  state.token = jwt("u2", 9);
  assert.equal((await send(REST, bearer(old))).status, 401);
  assert.equal(state.sent.length, 1);
});

test("função: confirma o vencimento no Auth antes de renovar", async () => {
  const url = "https://guilda.example.test/functions/v1/guild-accounts";
  for (const expired of [true, false]) {
    const old = jwt("u1", 0);
    let calls = 0,
      renewals = 0;
    const send = withRefusalRenewal(
      async (to, init) => {
        const token = new Headers(init.headers).get("authorization").slice(7);
        if (String(to).endsWith("/auth/v1/user"))
          return expired ? answer(403, BAD_JWT) : answer(200, { id: "u1" });
        calls++;
        return token === old ? answer(401, { error: "x" }) : answer(200, {});
      },
      createRefusals(),
      async () => jwt("u1", ++renewals),
    );
    const response = await send(url, { ...bearer(old), method: "POST" });
    assert.equal(response.status, expired ? 200 : 401);
    assert.equal(calls, expired ? 2 : 1);
    assert.equal(renewals, expired ? 1 : 0);
  }
});

test("o guarda dá como vencido só o login recusado", () => {
  const refusals = createRefusals();
  const raw = JSON.stringify(login());
  const guard = withClockGuard(
    { getItem: () => raw, setItem() {}, removeItem() {} },
    () => SERVER * 1000,
    refusals.isRefused,
  );
  refusals.refuse("rest", "outro");
  assert.equal(guard.getItem("s"), raw);
  refusals.accept("rest", "novo");
  refusals.refuse("rest", "a.b.c");
  assert.equal(JSON.parse(guard.getItem("s")).expires_at, 1);
});

test("recusa de regra (400) na repetição libera a próxima renovação", async () => {
  const jwt = (n) =>
    ["h", btoa(JSON.stringify({ sub: "u1", n })), "s"].join(".");
  const reply = (status, body) =>
    new Response(JSON.stringify(body), { status });
  const expired = () => reply(401, { code: "PGRST303", message: "JWT expired" });
  const answers = [
    expired(),
    reply(400, { code: "P0001", message: "Ouro insuficiente" }),
    expired(),
    reply(200, []),
  ];
  let issued = 1;
  const send = withRefusalRenewal(
    async () => answers.shift(),
    createRefusals(),
    async () => jwt(++issued),
  );
  const ask = () =>
    send("https://x.test/rest/v1/rpc/guild_action", {
      headers: { Authorization: "Bearer " + jwt(issued) },
    });
  assert.equal((await ask()).status, 400);
  assert.equal((await ask()).status, 200);
  assert.equal(issued, 3);
});
