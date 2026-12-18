// Loan affordability for car, home and personal loans:
// "given my income and existing debts, how much can I borrow, and in how many months can I repay it?"
//
// For each bank product we apply the STRICTER of the bank's rule and the regulator's rule (see products.js):
//   - minimum down payment %, financing limits, maximum tenure
//   - all monthly debt payments (existing + new EMI) must stay within the debt-burden limit of monthly income
//   - the bank's minimum income
// This is an ESTIMATE. The bank's real decision depends on its own checks.

const { emi, round2, monthlyRate } = require("./loan");
const { REGULATORS } = require("../products");

const INF = Infinity;
const lim = (v) => (v === null || v === undefined ? INF : v);
const out = (v) => (Number.isFinite(v) ? v : null);

// A product value may depend on the borrower: { salaried: x, self_employed: y }
function pick(v, employment) {
  if (v && typeof v === "object" && ("salaried" in v || "self_employed" in v)) return v[employment] ?? v.salaried;
  return v;
}
// A tenure limit may depend on engine size: { upTo1000cc, above1000cc }
function tenureLimit(v, cc) {
  if (v && typeof v === "object") return v[cc];
  return v;
}

// Largest loan whose EMI equals `emiCap`: L = EMI * (1 - (1+r)^-n) / r
function maxLoanForEmi(emiCap, apr, months) {
  if (!(emiCap > 0)) return 0;
  const r = monthlyRate(apr);
  if (r === 0) return round2(emiCap * months);
  return round2((emiCap * (1 - Math.pow(1 + r, -months))) / r);
}

// Rate for a tenure: that year's rate, else the nearest shorter year's rate, else the nearest longer one.
function rateFor(map, months) {
  const years = Math.ceil(months / 12);
  const keys = Object.keys(map).map(Number).sort((a, b) => a - b);
  let best = null;
  for (const k of keys) if (k <= years) best = k;
  if (best === null) best = keys[0];
  return map[best];
}

function rulesFor(product, { engineCc = "above1000cc", employment = "salaried" } = {}) {
  const reg = REGULATORS[product.loanType];
  const cc = engineCc === "upTo1000cc" ? "upTo1000cc" : "above1000cc";
  const emp = employment === "self_employed" ? "self_employed" : "salaried";
  const bankDown = pick(product.minDownPaymentPct, emp) ?? 0;
  return {
    loanType: product.loanType,
    engineCc: product.loanType === "car" ? cc : null,
    employment: emp,
    minDownPaymentPct: Math.max(bankDown, reg.minDownPaymentPct),
    maxFinancing: Math.min(lim(product.maxFinancing), lim(reg.maxFinancing)),
    minFinancing: product.minFinancing || 0,
    maxDbr: Math.min(product.maxDbr ?? 1, reg.maxDbr),
    maxTenure: Math.min(tenureLimit(product.maxTenureMonths, cc), tenureLimit(reg.maxTenureMonths, cc)),
    minTenure: product.minTenureMonths || 12,
    minIncome: pick(product.minIncome, emp) || 0,
  };
}

function tenureList(min, max, loanType) {
  const step = loanType === "home" ? 60 : 12; // home loans: 5, 10, 15, 20, 25 years
  const list = [];
  for (let m = Math.ceil(min / step) * step; m <= max; m += step) list.push(m);
  if (list.length === 0) list.push(max);
  return list;
}

// input: { income, existingMonthlyDebt, price, downPayment?, product, engineCc?, employment?, aprOverride? }
// "price" = car price / property price / the personal-loan amount you want.
function assess({ income, existingMonthlyDebt = 0, price, downPayment, product, engineCc, employment, aprOverride }) {
  if (!(income > 0)) throw new Error("income must be > 0");
  if (!(price > 0)) throw new Error("amount must be > 0");
  const rules = rulesFor(product, { engineCc, employment });
  const meta = {
    id: product.id, name: product.name, bank: product.bank, loanType: product.loanType, type: product.type,
    rateType: product.rateType, sourceUrl: product.sourceUrl, checkedOn: product.checkedOn, notes: product.notes,
  };
  const publicRules = { ...rules, maxFinancing: out(rules.maxFinancing) };

  const rateMap = product.rateByEmployment ? product.rateByEmployment[rules.employment] : product.ratesByYear;
  const customRate = aprOverride !== undefined && aprOverride !== null;
  if (!rateMap && !customRate) {
    return { product: meta, rules: publicRules, verdict: "needs_rate", price, issues: [`${product.bank} does not publish a rate for this loan. Enter the rate the bank quoted you.`], options: [], recommended: null, advice: null, warnings: [], disclaimer: DISCLAIMER };
  }
  const aprFor = (months) => (customRate ? aprOverride : rateFor(rateMap, months));

  const minDown = round2(price * (rules.minDownPaymentPct / 100));
  const down = downPayment === undefined || downPayment === null ? minDown : downPayment;
  if (down > price) throw new Error("down payment cannot exceed the price");
  const warnings = [];
  if (down < minDown) warnings.push(`At least ${rules.minDownPaymentPct}% down payment (${minDown}) is required.`);

  const loanNeeded = round2(price - down);
  const emiCap = round2(Math.max(0, income * rules.maxDbr - existingMonthlyDebt));
  const tenures = tenureList(rules.minTenure, rules.maxTenure, product.loanType);

  // The table shows the loan the bank could actually give (never above its financing limit)
  const loanForTable = Math.min(loanNeeded, rules.maxFinancing);
  const fee = product.processingFee && loanForTable > 0
    ? round2(Math.max(product.processingFee.min || 0, loanForTable * (product.processingFee.pct / 100))) : 0;
  const options = tenures.map((months) => {
    const apr = aprFor(months);
    const installment = loanForTable > 0 ? emi(loanForTable, apr, months) : 0;
    return {
      months, apr, emi: installment,
      totalInterest: round2(installment * months - loanForTable),
      totalPaid: round2(installment * months + down + (loanNeeded - loanForTable) + fee),
      dbrAfter: Math.round(((existingMonthlyDebt + installment) / income) * 1000) / 1000,
      affordable: existingMonthlyDebt + installment <= income * rules.maxDbr + 0.005,
      maxLoanAtThisTenure: Math.min(maxLoanForEmi(emiCap, apr, months), rules.maxFinancing),
    };
  });

  const maxLoan = Math.max(...options.map((o) => o.maxLoanAtThisTenure));
  const issues = [];
  if (income < rules.minIncome) issues.push(`${product.bank} asks for a minimum income of ${rules.minIncome} per month.`);
  if (loanNeeded > rules.maxFinancing) issues.push(`The loan needed (${loanNeeded}) is above the financing limit of ${rules.maxFinancing}.`);
  if (loanNeeded < rules.minFinancing) issues.push(`The loan needed (${loanNeeded}) is below this bank's minimum financing of ${rules.minFinancing}.`);
  if (loanNeeded > maxLoan && loanNeeded <= rules.maxFinancing) issues.push("Your income cannot support this loan at any allowed tenure.");

  const recommended = issues.length === 0 ? options.find((o) => o.affordable) || null : null;
  const verdict = recommended ? "affordable" : "not_affordable";

  let advice = null;
  if (!recommended) {
    const loanCapped = Math.min(loanNeeded, rules.maxFinancing);
    const requiredDown = price - Math.min(maxLoan, rules.maxFinancing);
    const neededIncome = loanCapped > 0
      ? Math.ceil((existingMonthlyDebt + Math.min(...options.map((o) => emi(loanCapped, o.apr, o.months)))) / rules.maxDbr)
      : 0;
    advice = {
      extraDownPaymentNeeded: round2(Math.max(0, requiredDown - down)),
      // more income only helps when the loan is within the bank's financing limit
      orIncomeNeeded: loanNeeded <= rules.maxFinancing ? Math.max(neededIncome, rules.minIncome) : null,
      orBuyUpTo: round2(maxLoan + down), // keeping the same down payment
    };
  }

  return {
    product: meta, rules: publicRules,
    price, downPayment: down, loanNeeded, processingFee: fee,
    monthlyIncome: income, existingMonthlyDebt,
    maxAffordableEmi: emiCap, maxLoan,
    maxPriceWithYourDownPayment: round2(maxLoan + down),
    verdict, issues, recommended, advice, warnings, options,
    disclaimer: DISCLAIMER,
  };
}

const DISCLAIMER = "Estimate only. The bank's final approval depends on its own policy and checks. Rates change; confirm with the bank.";

module.exports = { assess, maxLoanForEmi, rulesFor, rateFor };
