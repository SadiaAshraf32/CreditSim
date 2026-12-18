import React, { useEffect, useRef, useState } from "react";
import { api } from "../api.js";
import { rs, duration, pct } from "../format.js";

const TYPES = [
  { id: "car", label: "Car loan", price: "Car price (Rs)", down: "Down payment you can pay (Rs)", downHint: "Leave empty to use the bank's minimum." },
  { id: "home", label: "Home loan", price: "Property price (Rs)", down: "Down payment you can pay (Rs)", downHint: "Leave empty to use the bank's minimum." },
  { id: "personal", label: "Personal loan", price: "Loan amount you want (Rs)", down: null },
];
const DEBT_TYPE = { car: "car", home: "home", personal: "personal" };

export default function Planner({ onDebtAdded, goDebts }) {
  const [loanType, setLoanType] = useState("car");
  const [profile, setProfile] = useState(null);
  const [catalog, setCatalog] = useState(null);
  const [f, setF] = useState({ income: "", price: "", downPayment: "", engineCc: "above1000cc", employment: "salaried", quoted: "" });
  const [useCustom, setUseCustom] = useState(false);
  const [custom, setCustom] = useState({ name: "", apr: "", maxTenureMonths: "", minDownPaymentPct: "", maxFinancing: "" });
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const type = TYPES.find((t) => t.id === loanType);
  const resultsRef = useRef(null);
  const scrollToResults = useRef(false);

  useEffect(() => {
    api("GET", "/profile").then((p) => { setProfile(p); if (p.income > 0) setF((x) => ({ ...x, income: String(p.income) })); }).catch(() => {});
    api("GET", "/loan/products").then(setCatalog).catch(() => {});
  }, []);

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const setC = (k) => (e) => setCustom({ ...custom, [k]: e.target.value });

  // after "Check what I can get", slide down to the first bank result
  useEffect(() => {
    if (result && scrollToResults.current) {
      scrollToResults.current = false;
      resultsRef.current && resultsRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [result]);

  function switchType(id) { setLoanType(id); setResult(null); setError(""); }

  async function calculate(e) {
    e.preventDefault();
    setError(""); setBusy(true);
    try {
      const income = Number(f.income);
      // keep the saved income in sync so "My Debts" uses the same number
      if (profile && income > 0 && income !== profile.income) {
        const saved = await api("PUT", "/profile", { income, extraBudget: profile.extraBudget, strategy: profile.strategy, lateCount: profile.lateCount });
        setProfile({ ...profile, income: saved.income });
      }
      const body = { loanType, price: Number(f.price), income, employment: f.employment };
      if (type.down && f.downPayment !== "") body.downPayment = Number(f.downPayment);
      if (loanType === "car") body.engineCc = f.engineCc;
      if (f.quoted !== "") body.aprOverride = Number(f.quoted);
      if (useCustom) {
        body.custom = { name: custom.name, apr: Number(custom.apr), maxTenureMonths: Number(custom.maxTenureMonths) };
        if (custom.minDownPaymentPct !== "") body.custom.minDownPaymentPct = Number(custom.minDownPaymentPct);
        if (custom.maxFinancing !== "") body.custom.maxFinancing = Number(custom.maxFinancing);
      }
      if (e && e.type === "submit") scrollToResults.current = true;
      setResult(await api("POST", "/loan/affordability", body));
    } catch (err) {
      setError(err.message); setResult(null);
    } finally { setBusy(false); }
  }

  const sorted = result ? [...result.results].sort(rank) : [];
  const bestId = sorted.length && sorted[0].verdict === "affordable" ? sorted[0].product.id : null;
  const reg = catalog && catalog.loanTypes[loanType];

  return (
    <>
      <h1>Loan Planner</h1>
      <p className="muted">Tell us your income and what you want to buy. We check it against the real rules of five Pakistani banks (HBL, Bank Alfalah, Meezan, UBL, Faysal) and the State Bank of Pakistan.</p>

      <div className="segmented" role="tablist" aria-label="Loan type" style={{ marginBottom: "1rem" }}>
        {TYPES.map((t) => (
          <button key={t.id} role="tab" aria-selected={loanType === t.id} className={loanType === t.id ? "active" : ""} onClick={() => switchType(t.id)}>{t.label}</button>
        ))}
      </div>

      <form className="card stack" onSubmit={calculate}>
        <div className="grid">
          <div>
            <label htmlFor="income">Your monthly income (Rs)</label>
            <input id="income" type="number" min="1" step="any" value={f.income} onChange={set("income")} required />
            <div className="hint">After tax, the amount you take home.</div>
          </div>
          <div>
            <label htmlFor="price">{type.price}</label>
            <input id="price" type="number" min="1" step="any" value={f.price} onChange={set("price")} required />
          </div>
          {type.down && (
            <div>
              <label htmlFor="down">{type.down}</label>
              <input id="down" type="number" min="0" step="any" value={f.downPayment} onChange={set("downPayment")} />
              <div className="hint">{type.downHint}</div>
            </div>
          )}
          {loanType === "car" && (
            <div>
              <label htmlFor="cc">Engine size</label>
              <select id="cc" value={f.engineCc} onChange={set("engineCc")}>
                <option value="above1000cc">Above 1000cc (max 3 years)</option>
                <option value="upTo1000cc">Up to 1000cc (max 5 years)</option>
              </select>
            </div>
          )}
          {(loanType === "home" || loanType === "car") && (
            <div>
              <label htmlFor="emp">You are</label>
              <select id="emp" value={f.employment} onChange={set("employment")}>
                <option value="salaried">Salaried</option>
                <option value="self_employed">Self-employed / business</option>
              </select>
            </div>
          )}
        </div>

        <label style={{ fontWeight: 400 }}>
          <input type="checkbox" checked={useCustom} onChange={(e) => setUseCustom(e.target.checked)} style={{ width: "auto", marginRight: ".4rem" }} />
          Also compare with my own bank's offer
        </label>
        {useCustom && (
          <div className="grid">
            <div><label htmlFor="cn">Bank name</label><input id="cn" value={custom.name} onChange={setC("name")} maxLength={60} placeholder="My Bank" /></div>
            <div><label htmlFor="ca">Yearly rate (%)</label><input id="ca" type="number" step="any" min="0" max="100" value={custom.apr} onChange={setC("apr")} required /></div>
            <div><label htmlFor="ct">Longest repayment (months)</label><input id="ct" type="number" min="12" max="480" value={custom.maxTenureMonths} onChange={setC("maxTenureMonths")} required /></div>
            {type.down && <div><label htmlFor="cd">Minimum down payment (%)</label><input id="cd" type="number" min="0" max="90" step="any" value={custom.minDownPaymentPct} onChange={setC("minDownPaymentPct")} /></div>}
            <div><label htmlFor="cm">Maximum loan (Rs, optional)</label><input id="cm" type="number" min="1" step="any" value={custom.maxFinancing} onChange={setC("maxFinancing")} /></div>
          </div>
        )}

        {error && <div className="error" role="alert">{error}</div>}
        <div><button className="primary" disabled={busy}>{busy ? "Calculating..." : "Check what I can get"}</button></div>
      </form>

      {result && (
        <div ref={resultsRef} className="results-anchor">
          <p className="muted">
            Monthly income {rs(result.income)}. You already pay {rs(result.existingMonthlyDebt)} a month on your saved debts
            {result.existingMonthlyDebt > 0 ? " (this reduces how much new loan you can get)" : ""}.
          </p>
          {sorted.map((r) => (
            <BankCard key={r.product.id} r={r} loanType={loanType} best={r.product.id === bestId}
              quoted={f.quoted} setQuoted={(v) => setF({ ...f, quoted: v })} recalc={calculate}
              onDebtAdded={onDebtAdded} goDebts={goDebts} />
          ))}
          <p className="muted">{sorted[0] && sorted[0].disclaimer}</p>
        </div>
      )}

      {reg && (
        <details className="card">
          <summary>Rules and data used for {reg.label.toLowerCase()}s</summary>
          <div className="stack" style={{ marginTop: ".6rem" }}>
            <div>
              <b>Regulator rules:</b> {reg.regulator.basis}
              <div className="muted">
                {reg.regulator.verified ? "Read from the official document." : "Not read from an official document: double-check."}{" "}
                Sources: {reg.regulator.sources.map((s, i) => <span key={s}>{i ? ", " : ""}<a href={s} target="_blank" rel="noreferrer">{new URL(s).hostname}</a></span>)}
              </div>
              {reg.regulator.note && <div className="muted">{reg.regulator.note}</div>}
            </div>
            <div>
              <b>KIBOR:</b> {catalog.kibor.ratePct}% ({catalog.kibor.tenor}, {catalog.kibor.asOf}) from the{" "}
              <a href={catalog.kibor.source} target="_blank" rel="noreferrer">State Bank of Pakistan</a>. Floating-rate banks add a spread to it.
            </div>
            <div className="muted">Bank rates and rules change often. Confirm with the bank before you decide.</div>
          </div>
        </details>
      )}
    </>
  );
}

// affordable first (cheapest total interest), then "needs your rate", then not affordable
function rank(a, b) {
  const order = { affordable: 0, needs_rate: 1, not_affordable: 2 };
  if (order[a.verdict] !== order[b.verdict]) return order[a.verdict] - order[b.verdict];
  if (a.verdict === "affordable") return a.recommended.totalInterest - b.recommended.totalInterest;
  return 0;
}

function BankCard({ r, loanType, best, quoted, setQuoted, recalc, onDebtAdded, goDebts }) {
  const [added, setAdded] = useState(false);
  const [err, setErr] = useState("");
  const rec = r.recommended;

  async function addToDebts() {
    setErr("");
    try {
      await api("POST", "/debts", {
        name: `${r.product.bank} ${loanType === "car" ? "car" : loanType === "home" ? "home" : "personal"} loan`,
        type: DEBT_TYPE[loanType], balance: r.loanNeeded, apr: rec.apr, minPayment: rec.emi,
      });
      setAdded(true); onDebtAdded();
    } catch (e) { setErr(e.message); }
  }

  const pill = r.verdict === "affordable" ? <span className="pill ok">You can afford this</span>
    : r.verdict === "needs_rate" ? <span className="pill warn">Needs your rate</span>
    : <span className="pill bad">Not possible</span>;

  return (
    <div className={"card" + (best ? " best" : "")}>
      <div className="bank-head">
        <h3>{r.product.name} {best && <span className="pill ok">Cheapest</span>}</h3>
        <div className="row">
          <span className="pill tag">{r.product.type === "islamic" ? "Islamic" : "Conventional"}</span>
          {pill}
        </div>
      </div>

      {r.verdict === "needs_rate" && (
        <div className="stack">
          <div className="notice">{r.issues[0]}</div>
          <div className="row">
            <div style={{ maxWidth: 220 }}>
              <label htmlFor={"q" + r.product.id}>Rate quoted to you (% per year)</label>
              <input id={"q" + r.product.id} type="number" step="any" min="0" max="100" value={quoted} onChange={(e) => setQuoted(e.target.value)} />
            </div>
            <button type="button" className="ghost" style={{ alignSelf: "flex-end" }} onClick={recalc}>Calculate</button>
          </div>
        </div>
      )}

      {r.verdict === "affordable" && (
        <>
          <p style={{ margin: ".2rem 0" }}>
            You can repay <b>{rs(r.loanNeeded)}</b> in <b>{duration(rec.months)}</b>, paying <b>{rs(rec.emi)}</b> a month.
          </p>
          <div className="facts">
            <div className="fact"><b>{rs(rec.emi)}</b><span>Monthly instalment</span></div>
            <div className="fact"><b>{rs(rec.totalInterest)}</b><span>Total {r.product.type === "islamic" ? "profit" : "interest"}</span></div>
            <div className="fact"><b>{rs(r.downPayment)}</b><span>Down payment</span></div>
            <div className="fact"><b>{pct(rec.dbrAfter * 100)}</b><span>Of your income goes to debts</span></div>
          </div>
          <div className="row">
            {!added
              ? <button className="ghost" onClick={addToDebts}>Add this loan to My Debts</button>
              : <span className="success">Added. <a href="#" onClick={(e) => { e.preventDefault(); goDebts(); }}>See your payoff plan</a></span>}
            {err && <span className="error">{err}</span>}
          </div>
        </>
      )}

      {r.verdict === "not_affordable" && (
        <>
          <ul className="clean">
            {r.issues.map((i) => <li key={i}>{i}</li>)}
            {r.issues.length === 0 && <li>Your income cannot cover this loan within the bank's limits.</li>}
          </ul>
          {r.advice && (
            <div className="notice">
              <b>What could work:</b>
              <ul className="clean">
                {loanType !== "personal" && r.advice.extraDownPaymentNeeded > 0 && <li>Pay <b>{rs(r.advice.extraDownPaymentNeeded)}</b> more as down payment.</li>}
                {r.advice.orIncomeNeeded !== null && <li>Or have a monthly income of at least <b>{rs(r.advice.orIncomeNeeded)}</b>.</li>}
                <li>{loanType === "personal" ? "Or ask for " : "Or choose one priced up to "}<b>{rs(r.advice.orBuyUpTo)}</b>{loanType === "personal" ? " or less." : " (keeping the same down payment)."}</li>
              </ul>
            </div>
          )}
        </>
      )}

      {r.warnings.map((w) => <div className="notice" key={w}>{w}</div>)}

      {r.options.length > 0 && (
        <details>
          <summary>Compare repayment periods</summary>
          <div className="table-wrap">
            <table>
              <thead><tr><th>Repay in</th><th>Rate</th><th>Per month</th><th>{r.product.type === "islamic" ? "Profit" : "Interest"}</th><th>You pay in total</th><th>Fits income?</th></tr></thead>
              <tbody>
                {r.options.map((o) => (
                  <tr key={o.months} className={rec && rec.months === o.months ? "rec" : ""}>
                    <td>{duration(o.months)}</td><td>{pct(o.apr)}</td><td>{rs(o.emi)}</td><td>{rs(o.totalInterest)}</td><td>{rs(o.totalPaid)}</td>
                    <td>{o.affordable ? "Yes" : "No"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {r.processingFee > 0 && <div className="muted">Includes a processing fee of {rs(r.processingFee)}.</div>}
        </details>
      )}

      <details>
        <summary>Rate, rules and source</summary>
        <div className="muted" style={{ marginTop: ".4rem" }}>
          {r.product.rateType}. Limits used: at least {r.rules.minDownPaymentPct}% down, {r.rules.maxFinancing === null ? "no loan limit" : "loan up to " + rs(r.rules.maxFinancing)},
          up to {duration(r.rules.maxTenure)}, all debt payments at most {Math.round(r.rules.maxDbr * 100)}% of income.
        </div>
        <ul className="clean">{r.product.notes.map((n) => <li key={n}>{n}</li>)}</ul>
        <div className="muted">
          {r.product.sourceUrl ? <>Source: <a href={r.product.sourceUrl} target="_blank" rel="noreferrer">{new URL(r.product.sourceUrl).hostname}</a>. </> : null}
          Checked on {r.product.checkedOn}.
        </div>
      </details>
    </div>
  );
}
