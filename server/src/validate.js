// Server-side input validation. Every function returns { value } or { error }.
const isNum = (x) => typeof x === "number" && Number.isFinite(x);

function debtInput(b) {
  b = b || {};
  const name = typeof b.name === "string" ? b.name.trim() : "";
  if (!name || name.length > 60) return { error: "Name is required (max 60 characters)" };
  const balance = Number(b.balance);
  const apr = Number(b.apr);
  const minPayment = b.minPayment === undefined || b.minPayment === "" ? 0 : Number(b.minPayment);
  if (!isNum(balance) || balance < 0) return { error: "Balance must be a number, 0 or more" };
  if (!isNum(apr) || apr < 0 || apr > 100) return { error: "APR must be between 0 and 100" };
  if (!isNum(minPayment) || minPayment < 0) return { error: "Minimum payment must be 0 or more" };
  const type = ["credit_card", "personal", "student", "car", "home", "other"].includes(b.type) ? b.type : "other";
  return { value: { name, type, balance, apr, minPayment } };
}

// Password rules for new accounts: at least 8 characters, one uppercase letter, one special character (max 100).
function passwordProblems(pw) {
  const p = [];
  if (pw.length < 8) p.push("at least 8 characters");
  if (pw.length > 100) p.push("at most 100 characters");
  if (!/[A-Z]/.test(pw)) p.push("one uppercase letter");
  if (!/[^A-Za-z0-9\s]/.test(pw)) p.push("one special character");
  return p;
}

function registerInput(b) {
  b = b || {};
  const name = typeof b.name === "string" ? b.name.trim() : "";
  const email = typeof b.email === "string" ? b.email.trim().toLowerCase() : "";
  const password = typeof b.password === "string" ? b.password : "";
  if (!name || name.length > 60) return { error: "Name is required (max 60 characters)" };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 120) return { error: "Enter a valid email" };
  const problems = passwordProblems(password);
  if (problems.length) return { error: "Invalid password: it needs " + problems.join(", ") + "." };
  return { value: { name, email, password } };
}

function profileInput(b) {
  b = b || {};
  const income = Number(b.income);
  const extraBudget = Number(b.extraBudget);
  if (!isNum(income) || income < 0) return { error: "Income must be 0 or more" };
  if (!isNum(extraBudget) || extraBudget < 0) return { error: "Extra budget must be 0 or more" };
  const strategy = b.strategy === "snowball" ? "snowball" : "avalanche";
  const lateCount = b.lateCount === undefined ? 0 : Number(b.lateCount);
  if (!Number.isInteger(lateCount) || lateCount < 0 || lateCount > 24) return { error: "Late payments must be a whole number 0-24" };
  return { value: { income, extraBudget, strategy, lateCount } };
}

function loanInput(b) {
  b = b || {};
  const amount = Number(b.amount), apr = Number(b.apr), months = Number(b.months);
  if (!isNum(amount) || amount <= 0) return { error: "Loan amount must be more than 0" };
  if (!isNum(apr) || apr < 0 || apr > 100) return { error: "APR must be between 0 and 100" };
  if (!Number.isInteger(months) || months < 1 || months > 600) return { error: "Months must be a whole number 1-600" };
  return { value: { amount, apr, months } };
}

module.exports = { passwordProblems, debtInput, registerInput, profileInput, loanInput };
