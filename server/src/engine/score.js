// Simplified, documented credit-score projection model (educational, NOT a real bureau score).
// Score range 300-850, built from 4 weighted factors loosely modelled on public FICO weightings:
//   Payment history 35%, Utilization 30%, Debt burden/length of payoff 20%, Recent new debt 15%.
// Each factor yields 0..1; score = 300 + 550 * weighted sum.

const { round2 } = require("./loan");

const WEIGHTS = { payment: 0.35, utilization: 0.30, burden: 0.20, newDebt: 0.15 };
const clamp01 = (x) => Math.max(0, Math.min(1, x));

// utilization = total debt / total original limit (or original balance when limit unknown)
function utilizationFactor(balance, original) {
  if (!(original > 0)) return 1;
  const u = balance / original;
  return clamp01(1 - u); // 0% used => 1, fully used => 0
}

// More late payments in the past 12 months => lower score. 0 late => 1, 6+ late => 0.
function paymentFactor(lateCount) {
  return clamp01(1 - lateCount / 6);
}

// Debt-to-income burden: monthly debt payments / monthly income. <=10% good, >=50% bad.
function burdenFactor(monthlyDebtPayments, monthlyIncome) {
  if (!(monthlyIncome > 0)) return 0.5;
  const ratio = monthlyDebtPayments / monthlyIncome;
  return clamp01(1 - (ratio - 0.1) / 0.4);
}

// New debt taken recently lowers score a bit. 0 new => 1, 3+ new => 0.
function newDebtFactor(newDebtCount) {
  return clamp01(1 - newDebtCount / 3);
}

function scoreFromFactors({ lateCount = 0, balance, original, monthlyDebtPayments, monthlyIncome, newDebtCount = 0 }) {
  const f = {
    payment: paymentFactor(lateCount),
    utilization: utilizationFactor(balance, original),
    burden: burdenFactor(monthlyDebtPayments, monthlyIncome),
    newDebt: newDebtFactor(newDebtCount),
  };
  const w = f.payment * WEIGHTS.payment + f.utilization * WEIGHTS.utilization +
            f.burden * WEIGHTS.burden + f.newDebt * WEIGHTS.newDebt;
  return Math.round(300 + 550 * w);
}

// Project the score over the payoff timeline produced by payoff.simulate().
// input: { simulation, debts, monthlyIncome, startingLateCount, newDebtCount }
// Late months in the simulation add to the late count for the following 12 months.
function projectScore({ simulation, debts, monthlyIncome, startingLateCount = 0, newDebtCount = 0 }) {
  const original = debts.reduce((s, d) => s + d.balance, 0);
  const minTotal = debts.reduce((s, d) => s + d.minPayment, 0);
  const lateMonths = simulation.timeline.filter((t) => t.late).map((t) => t.month);
  const points = [];
  const start = scoreFromFactors({
    lateCount: startingLateCount, balance: original, original,
    monthlyDebtPayments: minTotal, monthlyIncome, newDebtCount,
  });
  points.push({ month: 0, score: start });

  for (const t of simulation.timeline) {
    const lateInWindow = lateMonths.filter((m) => m <= t.month && m > t.month - 12).length;
    // debt payment obligation shrinks as debts are cleared
    const activeMin = debts.reduce((s, d) => s + (t.balances[d.id] > 0 ? d.minPayment : 0), 0);
    const score = scoreFromFactors({
      lateCount: startingLateCount + lateInWindow,
      balance: t.totalBalance, original,
      monthlyDebtPayments: activeMin, monthlyIncome,
      newDebtCount: t.month > 12 ? 0 : newDebtCount, // "recent" fades after a year
    });
    points.push({ month: t.month, score });
  }
  const final = points[points.length - 1].score;
  return { startScore: start, finalScore: final, change: final - start, points, weights: WEIGHTS };
}

module.exports = { projectScore, scoreFromFactors, WEIGHTS };
