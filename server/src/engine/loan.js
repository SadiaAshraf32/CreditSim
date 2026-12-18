// Loan amortization (reducing-balance method).
// apr is a percentage (e.g. 18 means 18% per year). Money rounded to 2 decimals.

const round2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;

function monthlyRate(apr) {
  return apr / 100 / 12;
}

// EMI = P*r*(1+r)^n / ((1+r)^n - 1); if r = 0 then P/n
function emi(principal, apr, months) {
  if (!(principal > 0) || !(months > 0)) throw new Error("principal and months must be > 0");
  const r = monthlyRate(apr);
  if (r === 0) return round2(principal / months);
  const f = Math.pow(1 + r, months);
  return round2((principal * r * f) / (f - 1));
}

// Full month-by-month schedule for a new loan
function amortizationSchedule(principal, apr, months) {
  const payment = emi(principal, apr, months);
  const r = monthlyRate(apr);
  let balance = principal;
  const rows = [];
  let totalInterest = 0;
  for (let m = 1; m <= months && balance > 0.005; m++) {
    const interest = round2(balance * r);
    let principalPart = round2(payment - interest);
    let pay = payment;
    if (m === months || principalPart > balance) {
      principalPart = round2(balance);
      pay = round2(principalPart + interest);
    }
    balance = round2(balance - principalPart);
    totalInterest = round2(totalInterest + interest);
    rows.push({ month: m, payment: pay, principal: principalPart, interest, balance });
  }
  return { emi: payment, months: rows.length, totalInterest, totalPaid: round2(principal + totalInterest), schedule: rows };
}

module.exports = { emi, amortizationSchedule, round2, monthlyRate };
