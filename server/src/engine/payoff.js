// Debt payoff simulation: avalanche (highest APR first) and snowball (smallest balance first).
// debts: [{ id, name, balance, apr, minPayment }]
// extraBudget: extra money per month on top of all minimum payments.
// options.latePaymentMonths: months (1-based) in which minimums are skipped (for credit score simulation).

const { round2, monthlyRate } = require("./loan");

const MAX_MONTHS = 600; // safety cap (50 years)

function order(strategy, debts) {
  const d = [...debts];
  if (strategy === "avalanche") d.sort((a, b) => b.apr - a.apr || a.balance - b.balance);
  else if (strategy === "snowball") d.sort((a, b) => a.balance - b.balance || b.apr - a.apr);
  else throw new Error("strategy must be 'avalanche' or 'snowball'");
  return d.map((x) => x.id);
}

function validate(debts, extraBudget) {
  if (!Array.isArray(debts) || debts.length === 0) throw new Error("at least one debt is required");
  if (!(extraBudget >= 0)) throw new Error("extraBudget must be >= 0");
  for (const d of debts) {
    if (!(d.balance >= 0)) throw new Error(`balance must be >= 0 (${d.name})`);
    if (!(d.apr >= 0 && d.apr <= 100)) throw new Error(`apr must be between 0 and 100 (${d.name})`);
    if (!(d.minPayment >= 0)) throw new Error(`minPayment must be >= 0 (${d.name})`);
  }
}

function simulate(strategy, debtsIn, extraBudget = 0, options = {}) {
  validate(debtsIn, extraBudget);
  const late = new Set(options.latePaymentMonths || []);
  const priority = order(strategy, debtsIn);
  const debts = debtsIn.map((d) => ({ ...d, balance: round2(d.balance) }));
  const byId = new Map(debts.map((d) => [d.id, d]));

  const timeline = [];
  const payoffMonth = {};
  let totalInterest = 0;
  let warning = null;

  for (let month = 1; month <= MAX_MONTHS; month++) {
    if (debts.every((d) => d.balance <= 0.005)) break;

    // 1) interest accrues
    let monthInterest = 0;
    for (const d of debts) {
      if (d.balance <= 0.005) continue;
      const i = round2(d.balance * monthlyRate(d.apr));
      d.balance = round2(d.balance + i);
      monthInterest = round2(monthInterest + i);
    }
    totalInterest = round2(totalInterest + monthInterest);

    // 2) minimum payments (skipped in late months), then extra goes to priority debt
    const isLate = late.has(month);
    let freed = 0;
    let paid = 0;
    for (const d of debts) {
      if (d.balance <= 0.005) { freed = round2(freed + d.minPayment); continue; }
      if (isLate) continue;
      const p = Math.min(d.minPayment, d.balance);
      d.balance = round2(d.balance - p);
      paid = round2(paid + p);
      if (d.balance <= 0.005) { d.balance = 0; freed = round2(freed + (d.minPayment - p)); }
    }
    // snowball effect: minimums of cleared debts roll into the pool too
    let pool = round2(extraBudget + freed);
    if (!isLate) {
      for (const id of priority) {
        const d = byId.get(id);
        if (pool <= 0.005) break;
        if (d.balance <= 0.005) continue;
        const p = Math.min(pool, d.balance);
        d.balance = round2(d.balance - p);
        pool = round2(pool - p);
        paid = round2(paid + p);
      }
    }
    for (const d of debts) {
      if (d.balance <= 0.005 && payoffMonth[d.id] === undefined) { d.balance = 0; payoffMonth[d.id] = month; }
    }

    timeline.push({
      month,
      paid,
      interest: monthInterest,
      late: isLate,
      totalBalance: round2(debts.reduce((s, d) => s + d.balance, 0)),
      balances: Object.fromEntries(debts.map((d) => [d.id, d.balance])),
    });
  }

  const remaining = round2(debts.reduce((s, d) => s + d.balance, 0));
  if (remaining > 0.005) {
    warning = "Debts are not paid off within 50 years. Minimum payments may not cover monthly interest; increase the budget.";
  }
  const totalMin = debts.reduce((s, d) => s + d.minPayment, 0);
  if (extraBudget === 0 && !warning && timeline.length > 60) {
    warning = "Only minimum payments are being made, so payoff is very slow. Adding an extra monthly budget will shorten it.";
  }

  return {
    strategy,
    monthsToPayoff: remaining > 0.005 ? null : timeline.length,
    totalInterest,
    totalPaid: round2(timeline.reduce((s, t) => s + t.paid, 0)),
    payoffOrder: priority,
    payoffMonth,
    monthlyOutlay: round2(totalMin + extraBudget),
    warning,
    timeline,
  };
}

// Compare both strategies side by side
function compare(debts, extraBudget = 0) {
  const avalanche = simulate("avalanche", debts, extraBudget);
  const snowball = simulate("snowball", debts, extraBudget);
  let best = null;
  let interestSaved = 0;
  if (avalanche.monthsToPayoff !== null && snowball.monthsToPayoff !== null) {
    interestSaved = round2(Math.abs(snowball.totalInterest - avalanche.totalInterest));
    best = avalanche.totalInterest <= snowball.totalInterest ? "avalanche" : "snowball";
  }
  return { avalanche, snowball, cheaper: best, interestDifference: interestSaved };
}

module.exports = { simulate, compare };
