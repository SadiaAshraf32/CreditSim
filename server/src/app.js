const express = require("express");
const cors = require("cors");
const bcrypt = require("bcryptjs");
const rateLimit = require("express-rate-limit");
const { sign, requireAuth } = require("./auth");
const V = require("./validate");
const { amortizationSchedule, round2 } = require("./engine/loan");
const { simulate, compare } = require("./engine/payoff");
const { projectScore } = require("./engine/score");
const bank = require("./bank");
const { assess } = require("./engine/affordability");
const { REGULATORS, KIBOR, byId: productById, forType } = require("./products");

const LOAN_TYPES = ["car", "home", "personal"];

function createApp(db, opts = {}) {
  const app = express();
  app.disable("x-powered-by"); // do not advertise the framework
  app.set("trust proxy", 1); // behind the host's HTTPS proxy: rate limit per real visitor
  app.use((req, res, next) => { // basic security headers (OWASP A05: security misconfiguration)
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("X-Frame-Options", "DENY");
    res.setHeader("Referrer-Policy", "no-referrer");
    next();
  });
  app.use(express.json({ limit: "50kb" }));
  app.use(cors({ origin: process.env.FRONTEND_ORIGIN || "http://localhost:5173" }));

  const authLimiter = rateLimit({ windowMs: 15 * 60 * 1000, limit: 50, standardHeaders: true, legacyHeaders: false });

  const toDebt = (r) => ({ id: r.id, name: r.name, type: r.type, balance: r.balance, apr: r.apr, minPayment: r.min_payment, source: r.source });
  const getDebts = (uid) => db.prepare("SELECT * FROM debts WHERE user_id = ? ORDER BY id").all(uid).map(toDebt);
  const getProfile = (uid) => db.prepare("SELECT * FROM profiles WHERE user_id = ?").get(uid);

  app.get("/api/health", (req, res) => {
    try { db.prepare("SELECT 1").get(); res.json({ status: "ok" }); }
    catch { res.status(503).json({ status: "error" }); }
  });

  // ---------- auth ----------
  app.post("/api/auth/register", authLimiter, (req, res) => {
    const { value, error } = V.registerInput(req.body);
    if (error) return res.status(400).json({ error });
    if (db.prepare("SELECT id FROM users WHERE email = ?").get(value.email)) {
      return res.status(409).json({ error: "An account with this email already exists" });
    }
    const hash = bcrypt.hashSync(value.password, 10);
    const r = db.prepare("INSERT INTO users (name, email, password_hash) VALUES (?, ?, ?)").run(value.name, value.email, hash);
    const id = Number(r.lastInsertRowid);
    db.prepare("INSERT INTO profiles (user_id) VALUES (?)").run(id);
    res.status(201).json({ token: sign({ id }), user: { id, name: value.name, email: value.email } });
  });

  app.post("/api/auth/login", authLimiter, (req, res) => {
    const email = typeof req.body?.email === "string" ? req.body.email.trim().toLowerCase() : "";
    const password = typeof req.body?.password === "string" ? req.body.password : "";
    const u = db.prepare("SELECT * FROM users WHERE email = ?").get(email);
    // same message for unknown email and wrong password, so attackers can't tell which emails exist
    if (!u || !bcrypt.compareSync(password, u.password_hash)) return res.status(401).json({ error: "Incorrect email or password" });
    res.json({ token: sign(u), user: { id: u.id, name: u.name, email: u.email } });
  });

  // ---------- loan calculator (no login needed, no stored data) ----------
  app.post("/api/loan/calc", (req, res) => {
    const { value, error } = V.loanInput(req.body);
    if (error) return res.status(400).json({ error });
    res.json(amortizationSchedule(value.amount, value.apr, value.months));
  });

  // Every loan type with the regulator's rules and the real bank products (public, no login)
  app.get("/api/loan/products", (req, res) => {
    const loanTypes = {};
    for (const t of LOAN_TYPES) loanTypes[t] = { label: REGULATORS[t].label, regulator: REGULATORS[t], products: forType(t) };
    res.json({ kibor: KIBOR, loanTypes });
  });

  // everything below needs login
  app.use("/api", requireAuth);

  // ---------- "How much loan can I get?" for a car, a home or a personal loan ----------
  // Uses saved income + saved debts. Compares every real bank for that loan type.
  // body: { loanType: "car"|"home"|"personal", price (car price / property price / loan amount wanted),
  //         downPayment?, income?, productId?, engineCc? ("upTo1000cc"|"above1000cc"), employment? ("salaried"|"self_employed"),
  //         aprOverride? (rate your bank quoted, for banks that do not publish one),
  //         custom?: { name?, apr, maxTenureMonths, minDownPaymentPct?, maxFinancing? } (compare your own bank's offer) }
  app.post("/api/loan/affordability", (req, res) => {
    const b = req.body || {};
    const loanType = b.loanType === undefined ? "car" : b.loanType;
    if (!LOAN_TYPES.includes(loanType)) return res.status(400).json({ error: "Loan type must be car, home or personal" });
    const label = { car: "Car price", home: "Property price", personal: "Loan amount" }[loanType];
    const price = Number(b.price);
    if (!Number.isFinite(price) || price <= 0) return res.status(400).json({ error: `${label} must be more than 0` });

    let down;
    if (loanType !== "personal" && b.downPayment !== undefined && b.downPayment !== null && b.downPayment !== "") {
      down = Number(b.downPayment);
      if (!Number.isFinite(down) || down < 0 || down > price) return res.status(400).json({ error: `Down payment must be between 0 and the ${label.toLowerCase()}` });
    }
    const income = b.income !== undefined && b.income !== "" ? Number(b.income) : getProfile(req.userId).income;
    if (!Number.isFinite(income) || income <= 0) return res.status(400).json({ error: "Enter your monthly income first" });

    const engineCc = b.engineCc === "upTo1000cc" ? "upTo1000cc" : "above1000cc"; // default: the stricter case
    const employment = b.employment === "self_employed" ? "self_employed" : "salaried";
    let aprOverride;
    if (b.aprOverride !== undefined && b.aprOverride !== null && b.aprOverride !== "") {
      aprOverride = Number(b.aprOverride);
      if (!Number.isFinite(aprOverride) || aprOverride < 0 || aprOverride > 100) return res.status(400).json({ error: "Rate must be between 0 and 100" });
    }

    let list = forType(loanType);
    if (b.productId) {
      const p = productById(b.productId);
      if (!p || p.loanType !== loanType) return res.status(400).json({ error: "Unknown bank product for this loan type" });
      list = [p];
    }
    if (b.custom) {
      const c = b.custom, apr = Number(c.apr), months = Number(c.maxTenureMonths);
      const pct = c.minDownPaymentPct === undefined || c.minDownPaymentPct === "" ? 0 : Number(c.minDownPaymentPct);
      const cap = c.maxFinancing === undefined || c.maxFinancing === "" || c.maxFinancing === null ? null : Number(c.maxFinancing);
      if (!Number.isFinite(apr) || apr < 0 || apr > 100) return res.status(400).json({ error: "Your bank's rate must be between 0 and 100" });
      if (!Number.isInteger(months) || months < 12 || months > 480) return res.status(400).json({ error: "Your bank's maximum tenure must be 12-480 months" });
      if (!Number.isFinite(pct) || pct < 0 || pct > 90) return res.status(400).json({ error: "Down payment % must be 0-90" });
      if (cap !== null && (!Number.isFinite(cap) || cap <= 0)) return res.status(400).json({ error: "Financing limit must be more than 0" });
      const name = typeof c.name === "string" && c.name.trim() ? c.name.trim().slice(0, 60) : "Your bank";
      list = [...list, {
        id: "custom", loanType, name, bank: name, type: "conventional", rateType: "as quoted by you",
        ratesByYear: { 1: apr }, minTenureMonths: 12, maxTenureMonths: months,
        minDownPaymentPct: pct, minFinancing: null, maxFinancing: cap, maxDbr: 1, minIncome: 0,
        sourceUrl: null, checkedOn: new Date().toISOString().slice(0, 10),
        notes: ["These numbers were typed in by you. The regulator's limits are still applied on top."],
      }];
    }

    const existing = round2(getDebts(req.userId).reduce((s, d) => s + d.minPayment, 0));
    const results = list.map((product) => assess({
      income, existingMonthlyDebt: existing, price, downPayment: down, product, engineCc, employment,
      aprOverride: product.rateUnpublished ? aprOverride : undefined,
    }));
    res.json({ loanType, income, existingMonthlyDebt: existing, results });
  });

  app.get("/api/me", (req, res) => {
    const u = db.prepare("SELECT id, name, email FROM users WHERE id = ?").get(req.userId);
    res.json(u);
  });

  // ---------- debts ----------
  app.get("/api/debts", (req, res) => res.json(getDebts(req.userId)));

  app.post("/api/debts", (req, res) => {
    const { value: d, error } = V.debtInput(req.body);
    if (error) return res.status(400).json({ error });
    const r = db.prepare("INSERT INTO debts (user_id, name, type, balance, apr, min_payment) VALUES (?, ?, ?, ?, ?, ?)")
      .run(req.userId, d.name, d.type, d.balance, d.apr, d.minPayment);
    res.status(201).json({ id: Number(r.lastInsertRowid), debts: getDebts(req.userId) });
  });

  app.put("/api/debts/:id", (req, res) => {
    const { value: d, error } = V.debtInput(req.body);
    if (error) return res.status(400).json({ error });
    const r = db.prepare("UPDATE debts SET name=?, type=?, balance=?, apr=?, min_payment=? WHERE id=? AND user_id=?")
      .run(d.name, d.type, d.balance, d.apr, d.minPayment, Number(req.params.id), req.userId);
    if (r.changes === 0) return res.status(404).json({ error: "Debt not found" });
    res.json(getDebts(req.userId));
  });

  app.delete("/api/debts/:id", (req, res) => {
    const r = db.prepare("DELETE FROM debts WHERE id=? AND user_id=?").run(Number(req.params.id), req.userId);
    if (r.changes === 0) return res.status(404).json({ error: "Debt not found" });
    res.json(getDebts(req.userId));
  });

  // ---------- income / budget ----------
  app.get("/api/profile", (req, res) => {
    const p = getProfile(req.userId);
    res.json({ income: p.income, extraBudget: p.extra_budget, strategy: p.strategy, lateCount: p.late_count });
  });

  app.put("/api/profile", (req, res) => {
    const { value: p, error } = V.profileInput(req.body);
    if (error) return res.status(400).json({ error });
    const minTotal = getDebts(req.userId).reduce((s, d) => s + d.minPayment, 0);
    db.prepare("UPDATE profiles SET income=?, extra_budget=?, strategy=?, late_count=? WHERE user_id=?")
      .run(p.income, p.extraBudget, p.strategy, p.lateCount, req.userId);
    const warning = p.income < minTotal + p.extraBudget
      ? `Your income (${p.income}) is less than minimum payments (${round2(minTotal)}) plus extra budget (${p.extraBudget}).`
      : null;
    res.json({ ...p, warning });
  });

  // ---------- simulation ----------
  function loadForSim(req, res) {
    const debts = getDebts(req.userId).filter((d) => d.balance > 0);
    if (debts.length === 0) { res.status(400).json({ error: "Add at least one debt with a balance first" }); return null; }
    return { debts, profile: getProfile(req.userId) };
  }

  app.post("/api/simulate", (req, res) => {
    const ctx = loadForSim(req, res); if (!ctx) return;
    const strategy = req.body?.strategy === "snowball" ? "snowball" : req.body?.strategy === "avalanche" ? "avalanche" : ctx.profile.strategy;
    const late = Array.isArray(req.body?.latePaymentMonths)
      ? req.body.latePaymentMonths.filter((m) => Number.isInteger(m) && m >= 1 && m <= 600).slice(0, 24) : [];
    const sim = simulate(strategy, ctx.debts, ctx.profile.extra_budget, { latePaymentMonths: late });
    const score = projectScore({ simulation: sim, debts: ctx.debts, monthlyIncome: ctx.profile.income, startingLateCount: ctx.profile.late_count });
    db.prepare("INSERT INTO simulations (user_id, strategy, months_to_payoff, total_interest) VALUES (?, ?, ?, ?)")
      .run(req.userId, strategy, sim.monthsToPayoff, sim.totalInterest);
    res.json({ simulation: sim, score });
  });

  app.get("/api/compare", (req, res) => {
    const ctx = loadForSim(req, res); if (!ctx) return;
    res.json(compare(ctx.debts, ctx.profile.extra_budget));
  });

  app.get("/api/simulations", (req, res) => {
    res.json(db.prepare("SELECT id, strategy, months_to_payoff AS monthsToPayoff, total_interest AS totalInterest, created_at AS createdAt FROM simulations WHERE user_id=? ORDER BY id DESC LIMIT 20").all(req.userId));
  });

  // ---------- bank link (mock or Nessie) ----------
  app.get("/api/bank/status", (req, res) => res.json({ mode: bank.mode() }));

  // Import bank accounts as debts. Already-imported accounts are skipped (no duplicates).
  app.post("/api/bank/import", async (req, res) => {
    try {
      const profile = getProfile(req.userId);
      const { mode, accounts, customerId } = await bank.fetchAccounts(profile);
      if (customerId && customerId !== profile.nessie_customer_id) {
        db.prepare("UPDATE profiles SET nessie_customer_id=? WHERE user_id=?").run(customerId, req.userId);
      }
      let imported = 0;
      for (const a of accounts) {
        const tag = `bank:${a.externalId}`;
        if (db.prepare("SELECT id FROM debts WHERE user_id=? AND source=?").get(req.userId, tag)) continue;
        db.prepare("INSERT INTO debts (user_id, name, type, balance, apr, min_payment, source) VALUES (?, ?, ?, ?, ?, ?, ?)")
          .run(req.userId, a.name, a.type, a.balance, a.apr, a.minPayment, tag);
        imported++;
      }
      res.json({ mode, imported, debts: getDebts(req.userId) });
    } catch (e) {
      console.error("[bank]", e.message);
      res.status(502).json({ error: "Could not reach the bank service. Try again later." });
    }
  });

  // ---------- fallbacks ----------
  if (opts.staticDir) {
    const path = require("path");
    app.use(express.static(opts.staticDir));
    app.use((req, res, next) => (req.method === "GET" && !req.path.startsWith("/api") ? res.sendFile(path.join(opts.staticDir, "index.html")) : next()));
  }
  app.use((req, res) => res.status(404).json({ error: "Not found" }));
  app.use((err, req, res, next) => {
    if (err.type === "entity.parse.failed") return res.status(400).json({ error: "Invalid JSON" });
    console.error(err);
    res.status(500).json({ error: "Something went wrong" });
  });
  return app;
}

module.exports = { createApp };
