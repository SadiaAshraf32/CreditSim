const test = require("node:test");
const assert = require("node:assert");
const { assess, maxLoanForEmi, rulesFor, rateFor } = require("../src/engine/affordability");
const { emi } = require("../src/engine/loan");
const { byId, forType, PRODUCTS, REGULATORS, KIBOR } = require("../src/products");

const HBL = byId("hbl-car-loan");
const ALFALAH_CAR = byId("alfalah-auto-loan");
const MEEZAN_CAR = byId("meezan-car-ijarah");
const HBL_PL = byId("hbl-personal-loan");
const ALFALAH_PL = byId("alfalah-personal-loan");
const ALFALAH_HOME = byId("alfalah-home-finance");
const HBL_HOME = byId("hbl-islamic-homefinance");
const MEEZAN_HOME = byId("meezan-easy-home");

test("maxLoanForEmi is the inverse of the EMI formula", () => {
  assert.ok(Math.abs(maxLoanForEmi(emi(2500000, 14, 48), 14, 48) - 2500000) < 5);
});

test("catalogue: every loan type has real products with sources and notes; KIBOR comes from the SBP", () => {
  assert.strictEqual(forType("car").length, 5);
  assert.strictEqual(forType("personal").length, 3);
  assert.strictEqual(forType("home").length, 5);
  for (const p of PRODUCTS) assert.ok(p.sourceUrl.startsWith("https://") && p.checkedOn && p.notes.length > 0, p.id);
  assert.ok(KIBOR.source.startsWith("https://www.sbp.org.pk/") && KIBOR.ratePct > 5 && KIBOR.ratePct < 25);
  assert.strictEqual(REGULATORS.home.verified, true);
});

// ---------------------------------------------------------------- CAR
test("CAR: SBP rules override a more generous bank (Meezan page says 15% down / 10M)", () => {
  const r = rulesFor(MEEZAN_CAR, { engineCc: "above1000cc" });
  assert.strictEqual(r.minDownPaymentPct, 30);
  assert.strictEqual(r.maxFinancing, 3000000);
  assert.strictEqual(r.maxTenure, 36);
  assert.strictEqual(r.maxDbr, 0.4);
});

test("CAR: engine size changes the maximum tenure (5 years up to 1000cc, 3 years above)", () => {
  assert.strictEqual(rulesFor(HBL, { engineCc: "upTo1000cc" }).maxTenure, 60);
  assert.strictEqual(rulesFor(HBL, { engineCc: "above1000cc" }).maxTenure, 36);
  const small = assess({ income: 200000, price: 2000000, product: HBL, engineCc: "upTo1000cc" });
  assert.deepStrictEqual(small.options.map((o) => o.months), [12, 24, 36, 48, 60]);
});

test("CAR: good income is affordable; shortest tenure that fits is recommended; EMI is correct", () => {
  const r = assess({ income: 300000, price: 4000000, product: HBL });
  assert.strictEqual(r.verdict, "affordable");
  assert.strictEqual(r.downPayment, 1200000);
  assert.strictEqual(r.loanNeeded, 2800000);
  assert.strictEqual(r.recommended.months, 36);
  assert.strictEqual(r.recommended.apr, 13.99);
  assert.ok(Math.abs(r.recommended.emi - emi(2800000, 13.99, 36)) < 0.01);
  assert.ok(r.recommended.dbrAfter <= 0.4);
  assert.ok(r.options.filter((o) => o.months < 36).every((o) => !o.affordable));
});

test("CAR: loan above the 30 lakh limit is refused; advice = bigger down payment, not more income", () => {
  const r = assess({ income: 1000000, price: 6000000, product: HBL });
  assert.strictEqual(r.verdict, "not_affordable");
  assert.ok(r.issues.some((i) => i.includes("financing limit")));
  assert.strictEqual(r.advice.extraDownPaymentNeeded, 1200000);
  assert.strictEqual(r.advice.orIncomeNeeded, null);
  const fixed = assess({ income: 1000000, price: 6000000, downPayment: 3000000, product: HBL });
  assert.strictEqual(fixed.verdict, "affordable");
});

test("CAR: income too low: not affordable, and every piece of advice really fixes it", () => {
  const r = assess({ income: 120000, price: 4000000, product: HBL });
  assert.strictEqual(r.verdict, "not_affordable");
  assert.ok(r.advice.extraDownPaymentNeeded > 0);
  const moreDown = assess({ income: 120000, price: 4000000, downPayment: 1200000 + r.advice.extraDownPaymentNeeded + 10, product: HBL });
  assert.strictEqual(moreDown.verdict, "affordable");
  assert.strictEqual(assess({ income: r.advice.orIncomeNeeded, price: 4000000, product: HBL }).verdict, "affordable");
  // "buy up to X" means: keep the same down payment (1,200,000) and buy a cheaper car
  const cheaper = assess({ income: 120000, price: r.advice.orBuyUpTo - 10, downPayment: 1200000, product: HBL });
  assert.strictEqual(cheaper.verdict, "affordable");
});

test("CAR: income below the bank's minimum is flagged; existing debts reduce the loan", () => {
  const low = assess({ income: 25000, price: 500000, product: HBL });
  assert.ok(low.issues.some((i) => i.includes("minimum income")));
  const free = assess({ income: 200000, existingMonthlyDebt: 0, price: 3000000, product: HBL });
  const busy = assess({ income: 200000, existingMonthlyDebt: 40000, price: 3000000, product: HBL });
  assert.ok(busy.maxLoan < free.maxLoan && busy.maxAffordableEmi < free.maxAffordableEmi);
});

test("CAR: Alfalah uses KIBOR-based rates and starts at 2 years; Meezan rate depends on tenure", () => {
  const a = assess({ income: 300000, price: 3000000, product: ALFALAH_CAR });
  assert.deepStrictEqual(a.options.map((o) => o.months), [24, 36]);
  assert.strictEqual(a.options[0].apr, +(KIBOR.ratePct + 3.5).toFixed(2));
  const m = assess({ income: 300000, price: 3000000, product: MEEZAN_CAR });
  assert.ok(m.options[0].apr > m.options[2].apr);
});

test("CAR: bigger down payment lowers the EMI (same tenure); too-small down payment warns", () => {
  const low = assess({ income: 300000, price: 4000000, downPayment: 100000, product: HBL });
  assert.ok(low.warnings.length > 0);
  const normal = assess({ income: 300000, price: 4000000, product: HBL });
  const big = assess({ income: 300000, price: 4000000, downPayment: 2000000, product: HBL });
  const at36 = (r) => r.options.find((o) => o.months === 36).emi;
  assert.ok(at36(big) < at36(normal));
});

// ---------------------------------------------------------------- PERSONAL
test("PERSONAL: no down payment; rate 35.99%; processing fee 1.25% or 6,000 (higher) is added to the cost", () => {
  const r = assess({ income: 100000, price: 500000, product: HBL_PL });
  assert.strictEqual(r.downPayment, 0);
  assert.strictEqual(r.loanNeeded, 500000);
  assert.strictEqual(r.processingFee, 6250);
  assert.deepStrictEqual(r.options.map((o) => o.months), [12, 24, 36, 48]);
  assert.strictEqual(r.verdict, "affordable");
  assert.strictEqual(r.recommended.months, 24);
  const o = r.recommended;
  assert.ok(Math.abs(o.totalPaid - (o.emi * 24 + 6250)) < 0.01);
  const small = assess({ income: 100000, price: 100000, product: HBL_PL });
  assert.strictEqual(small.processingFee, 6000);
});

test("PERSONAL: limits are enforced (minimum income, amount above 30 lakh)", () => {
  assert.ok(assess({ income: 20000, price: 100000, product: HBL_PL }).issues.some((i) => i.includes("minimum income")));
  const big = assess({ income: 2000000, price: 4000000, product: HBL_PL });
  assert.strictEqual(big.verdict, "not_affordable");
  assert.ok(big.issues.some((i) => i.includes("financing limit")));
  assert.ok(assess({ income: 200000, price: 10000, product: HBL_PL }).issues.some((i) => i.includes("minimum financing")));
});

test("PERSONAL: Bank Alfalah publishes no rate, so it asks for yours and then works", () => {
  const none = assess({ income: 150000, price: 500000, product: ALFALAH_PL });
  assert.strictEqual(none.verdict, "needs_rate");
  assert.strictEqual(none.options.length, 0);
  const ok = assess({ income: 150000, price: 500000, product: ALFALAH_PL, aprOverride: 28 });
  assert.strictEqual(ok.verdict, "affordable");
  assert.ok(ok.options.every((o) => o.apr === 28));
});

// ---------------------------------------------------------------- HOME
test("HOME: rules come from the SBP housing regulation (90:10, 30 years, 65% DBR) and the stricter bank rule", () => {
  const a = rulesFor(ALFALAH_HOME, { employment: "salaried" });
  assert.strictEqual(a.minDownPaymentPct, 20);   // bank (20%) is stricter than SBP (10%)
  assert.strictEqual(a.maxTenure, 300);          // bank 25 years < SBP 30 years
  assert.strictEqual(a.maxDbr, 0.65);
  assert.strictEqual(a.maxFinancing, Infinity);
  assert.strictEqual(rulesFor(HBL_HOME, {}).minDownPaymentPct, 30);
  assert.strictEqual(rulesFor(MEEZAN_HOME, { employment: "salaried" }).minDownPaymentPct, 25);
  assert.strictEqual(rulesFor(MEEZAN_HOME, { employment: "self_employed" }).minDownPaymentPct, 35);
});

test("HOME: 1.5 crore house, 3 lakh income: affordable, tenure in 5-year steps, KIBOR + 3% for salaried", () => {
  const r = assess({ income: 300000, price: 15000000, product: ALFALAH_HOME });
  assert.strictEqual(r.downPayment, 3000000);
  assert.strictEqual(r.loanNeeded, 12000000);
  assert.deepStrictEqual(r.options.map((o) => o.months), [60, 120, 180, 240, 300]);
  assert.strictEqual(r.options[0].apr, +(KIBOR.ratePct + 3).toFixed(2));
  assert.strictEqual(r.verdict, "affordable");
  assert.strictEqual(r.recommended.months, 180);
  assert.ok(r.recommended.dbrAfter <= 0.65);
});

test("HOME: self-employed pay a higher spread, need more income and (Meezan) more down payment", () => {
  const sal = assess({ income: 300000, price: 15000000, product: MEEZAN_HOME, employment: "salaried" });
  const biz = assess({ income: 300000, price: 15000000, product: MEEZAN_HOME, employment: "self_employed" });
  assert.ok(biz.options[0].apr > sal.options[0].apr);
  assert.ok(biz.downPayment > sal.downPayment);
  const low = assess({ income: 100000, price: 5000000, product: ALFALAH_HOME, employment: "self_employed" });
  assert.ok(low.issues.some((i) => i.includes("minimum income"))); // 150,000 needed
});

test("HOME: HBL Islamic needs a financing of at least 2 million", () => {
  const r = assess({ income: 300000, price: 2200000, product: HBL_HOME }); // loan 1.54M after 30% down
  assert.ok(r.issues.some((i) => i.includes("minimum financing")));
  assert.strictEqual(r.verdict, "not_affordable");
});

test("HOME: low income gets advice that works (more down payment)", () => {
  const r = assess({ income: 100000, price: 15000000, product: ALFALAH_HOME });
  assert.strictEqual(r.verdict, "not_affordable");
  const fixed = assess({ income: 100000, price: 15000000, downPayment: r.downPayment + r.advice.extraDownPaymentNeeded + 10, product: ALFALAH_HOME });
  assert.strictEqual(fixed.verdict, "affordable");
});

// ---------------------------------------------------------------- general
test("rateFor picks the nearest shorter year's rate", () => {
  assert.strictEqual(rateFor({ 2: 10, 4: 12 }, 36), 10);
  assert.strictEqual(rateFor({ 2: 10, 4: 12 }, 48), 12);
  assert.strictEqual(rateFor({ 1: 9 }, 300), 9);
});

test("rejects bad input", () => {
  assert.throws(() => assess({ income: 0, price: 1000000, product: HBL }));
  assert.throws(() => assess({ income: 100000, price: -5, product: HBL }));
  assert.throws(() => assess({ income: 100000, price: 1000000, downPayment: 2000000, product: HBL }));
});

// ---- UBL and Faysal Bank (added 2026-11-27) ----
test("UBL Drive: KIBOR + 4.75% (new customer, 1-3 years), 30% down, 3 years above 1000cc, income minimum 35,000", () => {
  const p = byId("ubl-drive");
  assert.strictEqual(rulesFor(p, { engineCc: "above1000cc" }).maxTenure, 36);
  assert.strictEqual(rulesFor(p, { engineCc: "upTo1000cc" }).maxTenure, 60);
  const r = assess({ income: 300000, price: 4000000, product: p });
  assert.strictEqual(r.verdict, "affordable");
  assert.strictEqual(r.recommended.months, 36);
  assert.strictEqual(r.recommended.apr, +(KIBOR.ratePct + 4.75).toFixed(2));
  assert.ok(Math.abs(r.recommended.emi - emi(2800000, KIBOR.ratePct + 4.75, 36)) < 0.01);
  const poor = assess({ income: 30000, price: 1000000, product: p });
  assert.ok(poor.issues.some((x) => x.includes("minimum income")));
  // 4-5 year rate is higher than the 1-3 year rate (checked on a small-engine car)
  const small = assess({ income: 300000, price: 2000000, product: p, engineCc: "upTo1000cc" });
  const o3 = small.options.find((o) => o.months === 36).apr, o5 = small.options.find((o) => o.months === 60).apr;
  assert.ok(o5 > o3);
});

test("Faysal Islami Car: self-employed pay a higher rental and need a higher income; PKR 12,000 fee is added", () => {
  const p = byId("faysal-islami-car");
  const sal = assess({ income: 300000, price: 4000000, product: p, employment: "salaried" });
  const biz = assess({ income: 300000, price: 4000000, product: p, employment: "self_employed" });
  assert.ok(biz.options[0].apr > sal.options[0].apr);
  assert.strictEqual(sal.processingFee, 12000);
  assert.strictEqual(rulesFor(p, { employment: "self_employed" }).minIncome, 40000);
});

test("UBL CashPlus: KIBOR + 22%, fee max(5,000, 1.25%), up to 48 months, 3 million cap", () => {
  const p = byId("ubl-cashplus");
  const r = assess({ income: 150000, price: 500000, product: p });
  assert.strictEqual(r.processingFee, 6250);
  assert.strictEqual(r.rules.maxTenure, 48);
  assert.ok(r.options.every((o) => o.apr === +(KIBOR.ratePct + 22).toFixed(2)));
  const big = assess({ income: 1000000, price: 4000000, product: p });
  assert.ok(big.issues.some((x) => x.includes("financing limit")));
});

test("HOME: UBL Ameen Address and Faysal Islami Home use the SBP limits and their own minimums", () => {
  const ubl = byId("ubl-ameen-address"), faysal = byId("faysal-islami-home");
  assert.strictEqual(rulesFor(ubl).maxTenure, 240);
  assert.strictEqual(rulesFor(ubl).minDownPaymentPct, 20);
  assert.strictEqual(rulesFor(faysal).maxTenure, 240);
  assert.strictEqual(rulesFor(faysal, { employment: "self_employed" }).minIncome, 200000);
  const r = assess({ income: 300000, price: 15000000, product: faysal });
  assert.strictEqual(r.verdict, "affordable");
  assert.ok(r.options.every((o) => o.apr === +(KIBOR.ratePct + 3).toFixed(2)));
  assert.deepStrictEqual(r.options.map((o) => o.months), [60, 120, 180, 240]);
  const small = assess({ income: 400000, price: 400000, product: faysal });
  assert.ok(small.issues.some((x) => x.includes("below")), "Faysal's minimum financing is 500,000");
});
