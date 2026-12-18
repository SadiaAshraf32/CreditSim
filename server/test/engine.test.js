const test = require("node:test");
const assert = require("node:assert");
const { emi, amortizationSchedule } = require("../src/engine/loan");
const { simulate, compare } = require("../src/engine/payoff");
const { projectScore } = require("../src/engine/score");

const debts = [
  { id: "a", name: "Credit Card A", balance: 80000, apr: 28, minPayment: 3000 },
  { id: "b", name: "Credit Card B", balance: 30000, apr: 22, minPayment: 1200 },
  { id: "c", name: "Student Loan", balance: 150000, apr: 8, minPayment: 2500 },
];

test("EMI matches the standard formula (20 lakh, 15%, 5 years)", () => {
  // Known value: 2,000,000 @ 15% for 60 months -> about 47,579.74
  assert.ok(Math.abs(emi(2000000, 15, 60) - 47579.74) < 1);
});

test("zero-interest loan splits evenly", () => {
  assert.strictEqual(emi(12000, 0, 12), 1000);
});

test("amortization schedule ends at zero and totals add up", () => {
  const r = amortizationSchedule(2000000, 15, 60);
  assert.strictEqual(r.schedule.at(-1).balance, 0);
  assert.strictEqual(r.months, 60);
  const principalSum = r.schedule.reduce((s, x) => s + x.principal, 0);
  assert.ok(Math.abs(principalSum - 2000000) < 0.05);
});

test("avalanche pays no more interest than snowball", () => {
  const c = compare(debts, 15000);
  assert.ok(c.avalanche.totalInterest <= c.snowball.totalInterest);
  assert.strictEqual(c.cheaper, "avalanche");
  assert.ok(c.avalanche.monthsToPayoff > 0);
});

test("every debt reaches zero and payoff order follows APR", () => {
  const r = simulate("avalanche", debts, 15000);
  assert.deepStrictEqual(r.payoffOrder, ["a", "b", "c"]);
  assert.strictEqual(r.timeline.at(-1).totalBalance, 0);
});

test("only minimum payments is slower than with extra budget", () => {
  const slow = simulate("avalanche", debts, 0);
  const fast = simulate("avalanche", debts, 15000);
  assert.ok(slow.monthsToPayoff > fast.monthsToPayoff);
  assert.ok(slow.totalInterest > fast.totalInterest);
});

test("minimum below monthly interest never pays off and warns", () => {
  const r = simulate("avalanche", [{ id: "x", name: "X", balance: 100000, apr: 36, minPayment: 500 }], 0);
  assert.strictEqual(r.monthsToPayoff, null);
  assert.ok(r.warning);
});

test("validation rejects negative balance and apr over 100", () => {
  assert.throws(() => simulate("avalanche", [{ id: "x", name: "X", balance: -5, apr: 10, minPayment: 1 }], 0));
  assert.throws(() => simulate("avalanche", [{ id: "x", name: "X", balance: 5, apr: 150, minPayment: 1 }], 0));
});

test("score improves as debt is paid and drops with a late payment", () => {
  const sim = simulate("avalanche", debts, 15000);
  const clean = projectScore({ simulation: sim, debts, monthlyIncome: 60000 });
  assert.ok(clean.finalScore > clean.startScore);
  assert.ok(clean.finalScore <= 850 && clean.startScore >= 300);

  const lateSim = simulate("avalanche", debts, 15000, { latePaymentMonths: [6] });
  const late = projectScore({ simulation: lateSim, debts, monthlyIncome: 60000 });
  const atMonth6Clean = clean.points.find((p) => p.month === 6).score;
  const atMonth6Late = late.points.find((p) => p.month === 6).score;
  assert.ok(atMonth6Late < atMonth6Clean);
});
