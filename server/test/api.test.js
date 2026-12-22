const test = require("node:test");
const assert = require("node:assert");
delete process.env.NESSIE_API_KEY; // force offline mock bank in tests
const { openDb } = require("../src/db");
const { createApp } = require("../src/app");

let server, base;
const db = openDb(":memory:");

test.before(async () => {
  await new Promise((resolve) => { server = createApp(db).listen(0, resolve); });
  base = `http://localhost:${server.address().port}`;
});
test.after(() => server.close());

async function api(method, path, body, token) {
  const res = await fetch(base + path, {
    method,
    headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json().catch(() => null) };
}

let ahmed, sara;

test("register stores a hashed password and returns a token", async () => {
  const r = await api("POST", "/api/auth/register", { name: "Ahmed", email: "Ahmed@Test.com", password: "Secret123!" });
  assert.strictEqual(r.status, 201);
  assert.ok(r.body.token);
  ahmed = r.body.token;
  const row = db.prepare("SELECT password_hash FROM users WHERE email = ?").get("ahmed@test.com");
  assert.notStrictEqual(row.password_hash, "Secret123!");
  assert.ok(row.password_hash.startsWith("$2"));
  sara = (await api("POST", "/api/auth/register", { name: "Sara", email: "sara@test.com", password: "Secret456!" })).body.token;
});

test("duplicate email, weak password and bad email are rejected", async () => {
  assert.strictEqual((await api("POST", "/api/auth/register", { name: "A", email: "ahmed@test.com", password: "Secret123!" })).status, 409);
  assert.strictEqual((await api("POST", "/api/auth/register", { name: "B", email: "b@test.com", password: "short" })).status, 400);
  assert.strictEqual((await api("POST", "/api/auth/register", { name: "B", email: "not-an-email", password: "Secret123!" })).status, 400);
});

test("password rules: 8+ characters, one uppercase letter and one special character", async () => {
  const reg = (password) => api("POST", "/api/auth/register", { name: "P", email: "p" + Math.random().toString(36).slice(2) + "@test.com", password });
  const tooShort = await reg("Ab1!");
  assert.strictEqual(tooShort.status, 400);
  assert.match(tooShort.body.error, /^Invalid password/);
  assert.match(tooShort.body.error, /8 characters/);
  const noSpecial = await reg("Abcdefgh1");
  assert.strictEqual(noSpecial.status, 400);
  assert.match(noSpecial.body.error, /special character/);
  const noUpper = await reg("abcdefg1!");
  assert.strictEqual(noUpper.status, 400);
  assert.match(noUpper.body.error, /uppercase/);
  const all = await reg("abc");
  assert.match(all.body.error, /8 characters.*uppercase.*special/);
  assert.strictEqual((await reg("Abcdefg1!")).status, 201);
});

test("login works; wrong password and unknown email give the same error", async () => {
  assert.strictEqual((await api("POST", "/api/auth/login", { email: "ahmed@test.com", password: "Secret123!" })).status, 200);
  const wrong = await api("POST", "/api/auth/login", { email: "ahmed@test.com", password: "nope" });
  const unknown = await api("POST", "/api/auth/login", { email: "ghost@test.com", password: "nope" });
  assert.strictEqual(wrong.status, 401);
  assert.deepStrictEqual(wrong.body, unknown.body);
});

test("protected routes need a valid token", async () => {
  assert.strictEqual((await api("GET", "/api/debts")).status, 401);
  assert.strictEqual((await api("GET", "/api/debts", null, "garbage")).status, 401);
});

test("debt validation rejects negative balance and apr over 100 (Scenario 10)", async () => {
  assert.strictEqual((await api("POST", "/api/debts", { name: "X", balance: -5000, apr: 10 }, ahmed)).status, 400);
  assert.strictEqual((await api("POST", "/api/debts", { name: "X", balance: 5000, apr: 150 }, ahmed)).status, 400);
  assert.strictEqual((await api("POST", "/api/debts", { name: "X", balance: 5000, apr: 15 }, ahmed)).status, 201);
});

test("SQL injection text is stored as plain text, not executed", async () => {
  const r = await api("POST", "/api/debts", { name: "x'); DROP TABLE users;--", balance: 100, apr: 5 }, ahmed);
  assert.strictEqual(r.status, 201);
  assert.ok(db.prepare("SELECT COUNT(*) AS c FROM users").get().c >= 2);
});

test("a user cannot see, edit or delete another user's debts", async () => {
  const mine = (await api("GET", "/api/debts", null, ahmed)).body;
  const id = mine[0].id;
  assert.deepStrictEqual((await api("GET", "/api/debts", null, sara)).body, []);
  assert.strictEqual((await api("PUT", `/api/debts/${id}`, { name: "hacked", balance: 1, apr: 1 }, sara)).status, 404);
  assert.strictEqual((await api("DELETE", `/api/debts/${id}`, null, sara)).status, 404);
  assert.strictEqual((await api("GET", "/api/debts", null, ahmed)).body.length, mine.length);
});

test("profile warns when income cannot cover minimum payments + extra budget", async () => {
  const r = await api("PUT", "/api/profile", { income: 100, extraBudget: 500, strategy: "avalanche" }, ahmed);
  assert.strictEqual(r.status, 200);
  assert.ok(r.body.warning);
});

test("bank import (offline mock) adds accounts once, no duplicates", async () => {
  const s = await api("GET", "/api/bank/status", null, sara);
  assert.strictEqual(s.body.mode, "mock");
  const first = await api("POST", "/api/bank/import", null, sara);
  assert.strictEqual(first.body.imported, 3);
  const second = await api("POST", "/api/bank/import", null, sara);
  assert.strictEqual(second.body.imported, 0);
  assert.strictEqual(second.body.debts.length, 3);
});

test("simulate, compare and score work on imported debts", async () => {
  await api("PUT", "/api/profile", { income: 200000, extraBudget: 20000, strategy: "avalanche" }, sara);
  const sim = await api("POST", "/api/simulate", { strategy: "snowball" }, sara);
  assert.strictEqual(sim.status, 200);
  assert.ok(sim.body.simulation.monthsToPayoff > 0);
  assert.ok(sim.body.score.finalScore >= 300 && sim.body.score.finalScore <= 850);
  const cmp = await api("GET", "/api/compare", null, sara);
  assert.ok(cmp.body.avalanche && cmp.body.snowball);
  const late = await api("POST", "/api/simulate", { strategy: "avalanche", latePaymentMonths: [3] }, sara);
  assert.ok(late.body.simulation.timeline.find((t) => t.month === 3).late);
  assert.strictEqual((await api("GET", "/api/simulations", null, sara)).body.length, 2);
});

test("simulate with no debts gives a clear error", async () => {
  const r = await api("POST", "/api/auth/register", { name: "Zed", email: "zed@test.com", password: "Secret789!" });
  const sim = await api("POST", "/api/simulate", {}, r.body.token);
  assert.strictEqual(sim.status, 400);
});

test("loan calculator is public and validates input", async () => {
  const ok = await api("POST", "/api/loan/calc", { amount: 2000000, apr: 15, months: 60 });
  assert.strictEqual(ok.status, 200);
  assert.ok(Math.abs(ok.body.emi - 47579.74) < 1);
  assert.strictEqual((await api("POST", "/api/loan/calc", { amount: -1, apr: 15, months: 60 })).status, 400);
  assert.strictEqual((await api("POST", "/api/loan/calc", { amount: 1000, apr: 15, months: 0 })).status, 400);
});

// ---------------------------------------------------------------- loan planner (car / home / personal)
test("products endpoint is public: three loan types, real banks, regulator rules, SBP KIBOR", async () => {
  const p = await api("GET", "/api/loan/products");
  assert.strictEqual(p.status, 200);
  const t = p.body.loanTypes;
  assert.deepStrictEqual(Object.keys(t).sort(), ["car", "home", "personal"]);
  assert.deepStrictEqual(t.car.products.map((x) => x.bank).sort(), ["Bank Alfalah", "Faysal Bank", "HBL", "Meezan Bank", "UBL"]);
  assert.strictEqual(t.car.regulator.maxFinancing, 3000000);
  assert.strictEqual(t.home.regulator.maxDbr, 0.65);
  assert.ok(p.body.kibor.source.includes("sbp.org.pk"));
});

let planner;
test("planner: needs login and income first", async () => {
  planner = (await api("POST", "/api/auth/register", { name: "Planner", email: "planner@test.com", password: "Secret999!" })).body.token;
  assert.strictEqual((await api("POST", "/api/loan/affordability", { loanType: "car", price: 4000000 })).status, 401);
  assert.strictEqual((await api("POST", "/api/loan/affordability", { loanType: "car", price: 4000000 }, planner)).status, 400);
  await api("PUT", "/api/profile", { income: 300000, extraBudget: 0, strategy: "avalanche" }, planner);
});

test("planner: car loan uses saved debts and compares all 3 banks; engine size changes tenure", async () => {
  await api("POST", "/api/debts", { name: "Card", balance: 50000, apr: 24, minPayment: 5000 }, planner);
  const r = await api("POST", "/api/loan/affordability", { loanType: "car", price: 4000000 }, planner);
  assert.strictEqual(r.status, 200);
  assert.strictEqual(r.body.existingMonthlyDebt, 5000);
  assert.strictEqual(r.body.results.length, 5);
  const big = await api("POST", "/api/loan/affordability", { price: 2000000, productId: "hbl-car-loan" }, planner); // loanType defaults to car
  const small = await api("POST", "/api/loan/affordability", { price: 2000000, productId: "hbl-car-loan", engineCc: "upTo1000cc" }, planner);
  assert.strictEqual(big.body.results[0].rules.maxTenure, 36);
  assert.strictEqual(small.body.results[0].rules.maxTenure, 60);
});

test("planner: home loan (salaried vs self-employed) and personal loan", async () => {
  const sal = await api("POST", "/api/loan/affordability", { loanType: "home", price: 15000000, productId: "alfalah-home-finance" }, planner);
  const biz = await api("POST", "/api/loan/affordability", { loanType: "home", price: 15000000, productId: "alfalah-home-finance", employment: "self_employed" }, planner);
  assert.strictEqual(sal.body.results[0].verdict, "affordable");
  assert.ok(biz.body.results[0].options[0].apr > sal.body.results[0].options[0].apr);
  const all = await api("POST", "/api/loan/affordability", { loanType: "personal", price: 300000 }, planner);
  assert.strictEqual(all.body.results.length, 3);
  const alfalah = all.body.results.find((x) => x.product.id === "alfalah-personal-loan");
  assert.strictEqual(alfalah.verdict, "needs_rate");
  const quoted = await api("POST", "/api/loan/affordability", { loanType: "personal", price: 300000, productId: "alfalah-personal-loan", aprOverride: 30 }, planner);
  assert.strictEqual(quoted.body.results[0].verdict, "affordable");
});

test("planner: you can add your own bank's offer, and the regulator's limits still apply to it", async () => {
  const r = await api("POST", "/api/loan/affordability", {
    loanType: "car", price: 4000000, productId: "hbl-car-loan",
    custom: { name: "My Bank", apr: 15, maxTenureMonths: 84, minDownPaymentPct: 10, maxFinancing: 9000000 },
  }, planner);
  assert.strictEqual(r.status, 200);
  const mine = r.body.results.find((x) => x.product.id === "custom");
  assert.strictEqual(mine.product.name, "My Bank");
  assert.strictEqual(mine.rules.minDownPaymentPct, 30); // SBP 30% beats the 10% typed in
  assert.strictEqual(mine.rules.maxFinancing, 3000000);
  assert.strictEqual((await api("POST", "/api/loan/affordability", { loanType: "car", price: 1000000, custom: { apr: 500, maxTenureMonths: 60 } }, planner)).status, 400);
});

test("planner: bad input is rejected", async () => {
  const bad = (body) => api("POST", "/api/loan/affordability", body, planner).then((r) => r.status);
  assert.strictEqual(await bad({ loanType: "boat", price: 1000000 }), 400);
  assert.strictEqual(await bad({ loanType: "car", price: -1 }), 400);
  assert.strictEqual(await bad({ loanType: "car", price: 1000000, downPayment: 9000000 }), 400);
  assert.strictEqual(await bad({ loanType: "car", price: 1000000, productId: "hbl-personal-loan" }), 400);
  assert.strictEqual(await bad({ loanType: "personal", price: 100000, productId: "alfalah-personal-loan", aprOverride: 900 }), 400);
});

test("security headers are set and the framework is not advertised", async () => {
  const res = await fetch(base + "/api/loan/products");
  assert.strictEqual(res.headers.get("x-content-type-options"), "nosniff");
  assert.strictEqual(res.headers.get("x-frame-options"), "DENY");
  assert.strictEqual(res.headers.get("referrer-policy"), "no-referrer");
  assert.strictEqual(res.headers.get("x-powered-by"), null);
});
