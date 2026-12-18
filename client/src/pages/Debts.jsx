import React, { useCallback, useEffect, useState } from "react";
import { LineChart, Line, XAxis, YAxis, Tooltip, Legend, CartesianGrid, ResponsiveContainer } from "recharts";
import { api } from "../api.js";
import { rs, duration } from "../format.js";

const DEBT_TYPES = [
  ["credit_card", "Credit card"], ["personal", "Personal loan"], ["student", "Student loan"],
  ["car", "Car loan"], ["home", "Home loan"], ["other", "Other"],
];
const emptyDebt = { name: "", type: "credit_card", balance: "", apr: "", minPayment: "" };

export default function Debts() {
  const [debts, setDebts] = useState([]);
  const [profile, setProfile] = useState({ income: "", extraBudget: "", strategy: "avalanche", lateCount: 0 });
  const [cmp, setCmp] = useState(null);
  const [score, setScore] = useState(null);
  const [lateText, setLateText] = useState("");
  const [form, setForm] = useState(emptyDebt);
  const [editing, setEditing] = useState(null);
  const [msg, setMsg] = useState({ type: "", text: "" });
  const [busy, setBusy] = useState(false);

  const say = (type, text) => setMsg({ type, text });

  const refresh = useCallback(async (late = lateText) => {
    const [d, p] = await Promise.all([api("GET", "/debts"), api("GET", "/profile")]);
    setDebts(d); setProfile(p);
    if (d.some((x) => x.balance > 0)) {
      const months = late.split(",").map((s) => parseInt(s.trim(), 10)).filter((n) => Number.isInteger(n) && n > 0);
      const [c, s] = await Promise.all([
        api("GET", "/compare"),
        api("POST", "/simulate", { strategy: p.strategy, latePaymentMonths: months }),
      ]);
      setCmp(c); setScore(s);
    } else { setCmp(null); setScore(null); }
  }, [lateText]);

  useEffect(() => { refresh().catch((e) => say("error", e.message)); /* eslint-disable-next-line */ }, []);

  async function run(fn, okText) {
    setBusy(true); say("", "");
    try { await fn(); await refresh(); if (okText) say("success", okText); }
    catch (e) { say("error", e.message); }
    finally { setBusy(false); }
  }

  const saveDebt = (e) => {
    e.preventDefault();
    const body = { name: form.name, type: form.type, balance: Number(form.balance), apr: Number(form.apr), minPayment: form.minPayment === "" ? 0 : Number(form.minPayment) };
    run(async () => {
      if (editing) await api("PUT", `/debts/${editing}`, body); else await api("POST", "/debts", body);
      setForm(emptyDebt); setEditing(null);
    }, editing ? "Debt updated." : "Debt added.");
  };
  const startEdit = (d) => { setEditing(d.id); setForm({ name: d.name, type: d.type, balance: String(d.balance), apr: String(d.apr), minPayment: String(d.minPayment) }); window.scrollTo({ top: 0, behavior: "smooth" }); };
  const remove = (d) => { if (window.confirm(`Delete "${d.name}"?`)) run(() => api("DELETE", `/debts/${d.id}`), "Debt deleted."); };

  const saveProfile = (e) => {
    e.preventDefault();
    run(async () => {
      const r = await api("PUT", "/profile", { income: Number(profile.income), extraBudget: Number(profile.extraBudget), strategy: profile.strategy, lateCount: Number(profile.lateCount) });
      if (r.warning) say("notice", r.warning);
    }, "Saved.");
  };

  const importBank = () => run(async () => {
    const r = await api("POST", "/bank/import");
    say("success", r.imported > 0 ? `Imported ${r.imported} account(s) from the ${r.mode === "mock" ? "demo (mock)" : "Nessie"} bank.` : "Nothing new to import.");
  });

  const pf = (k) => (e) => setProfile({ ...profile, [k]: e.target.value });
  const ff = (k) => (e) => setForm({ ...form, [k]: e.target.value });
  const total = debts.reduce((s, d) => s + d.balance, 0);
  const minTotal = debts.reduce((s, d) => s + d.minPayment, 0);

  return (
    <>
      <h1>My Debts</h1>
      <p className="muted">Add everything you owe. We show the fastest, cheapest way to become debt-free, and how your credit score may change.</p>
      {msg.text && <div className={msg.type === "error" ? "error" : msg.type === "notice" ? "notice" : "success"} role="alert">{msg.text}</div>}

      <form className="card stack" onSubmit={saveProfile}>
        <h2>Income and budget</h2>
        <div className="grid">
          <div><label htmlFor="pi">Monthly income (Rs)</label><input id="pi" type="number" min="0" step="any" value={profile.income} onChange={pf("income")} required /></div>
          <div>
            <label htmlFor="pe">Extra money for debts each month (Rs)</label>
            <input id="pe" type="number" min="0" step="any" value={profile.extraBudget} onChange={pf("extraBudget")} required />
            <div className="hint">On top of the minimum payments.</div>
          </div>
          <div>
            <label htmlFor="ps">Payoff method</label>
            <select id="ps" value={profile.strategy} onChange={pf("strategy")}>
              <option value="avalanche">Avalanche (highest rate first)</option>
              <option value="snowball">Snowball (smallest balance first)</option>
            </select>
          </div>
          <div>
            <label htmlFor="pl">Late payments in the last year</label>
            <input id="pl" type="number" min="0" max="24" value={profile.lateCount} onChange={pf("lateCount")} />
          </div>
        </div>
        <div><button className="primary" disabled={busy}>Save</button></div>
      </form>

      <form className="card stack" onSubmit={saveDebt}>
        <h2>{editing ? "Edit debt" : "Add a debt"}</h2>
        <div className="grid">
          <div><label htmlFor="dn">Name</label><input id="dn" value={form.name} onChange={ff("name")} maxLength={60} required placeholder="e.g. HBL credit card" /></div>
          <div>
            <label htmlFor="dt">Type</label>
            <select id="dt" value={form.type} onChange={ff("type")}>{DEBT_TYPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
          </div>
          <div><label htmlFor="db">Amount you owe (Rs)</label><input id="db" type="number" min="0" step="any" value={form.balance} onChange={ff("balance")} required /></div>
          <div><label htmlFor="da">Yearly rate (%)</label><input id="da" type="number" min="0" max="100" step="any" value={form.apr} onChange={ff("apr")} required /></div>
          <div><label htmlFor="dm">Minimum monthly payment (Rs)</label><input id="dm" type="number" min="0" step="any" value={form.minPayment} onChange={ff("minPayment")} /></div>
        </div>
        <div className="row">
          <button className="primary" disabled={busy}>{editing ? "Save changes" : "Add debt"}</button>
          {editing && <button type="button" className="ghost" onClick={() => { setEditing(null); setForm(emptyDebt); }}>Cancel</button>}
          {!editing && <button type="button" className="ghost" onClick={importBank} disabled={busy}>Import accounts from bank (demo)</button>}
        </div>
      </form>

      <div className="card">
        <h2>Your debts</h2>
        {debts.length === 0 ? <p className="muted">No debts yet. Add one above, or use the Loan Planner to try a new loan.</p> : (
          <div className="table-wrap">
            <table>
              <thead><tr><th>Name</th><th>Type</th><th>Owed</th><th>Rate</th><th>Minimum / month</th><th></th></tr></thead>
              <tbody>
                {debts.map((d) => (
                  <tr key={d.id}>
                    <td>{d.name}{d.source !== "manual" && <span className="pill tag" style={{ marginLeft: ".4rem" }}>bank</span>}</td>
                    <td>{(DEBT_TYPES.find(([v]) => v === d.type) || [0, d.type])[1]}</td>
                    <td>{rs(d.balance)}</td><td>{d.apr}%</td><td>{rs(d.minPayment)}</td>
                    <td><button className="ghost" onClick={() => startEdit(d)}>Edit</button> <button className="danger" onClick={() => remove(d)}>Delete</button></td>
                  </tr>
                ))}
              </tbody>
              <tfoot><tr><td colSpan={2}><b>Total</b></td><td><b>{rs(total)}</b></td><td></td><td><b>{rs(minTotal)}</b></td><td></td></tr></tfoot>
            </table>
          </div>
        )}
      </div>

      {cmp && <Compare cmp={cmp} debts={debts} chosen={profile.strategy} extra={Number(profile.extraBudget)} />}
      {score && (
        <ScoreCard score={score} strategy={profile.strategy} lateText={lateText} setLateText={setLateText}
          rerun={() => refresh(lateText).catch((e) => say("error", e.message))} />
      )}
    </>
  );
}

function Compare({ cmp, debts, chosen, extra }) {
  const a = cmp.avalanche, s = cmp.snowball;
  const startTotal = debts.reduce((sum, d) => sum + d.balance, 0);
  const nameOf = (id) => (debts.find((d) => d.id === id) || {}).name || `Debt #${id}`;
  const at = (r, i) => (i === 0 ? startTotal : r.timeline[i - 1] ? r.timeline[i - 1].totalBalance : 0); // 0 once paid off
  const n = Math.max(a.timeline.length, s.timeline.length);
  const data = Array.from({ length: n + 1 }, (_, i) => ({ month: i, Avalanche: at(a, i), Snowball: at(s, i) }));
  const card = (name, key, r) => (
    <div className={"card strat" + (cmp.cheaper === key ? " best" : "")} style={{ marginBottom: 0 }}>
      <div className="bank-head"><h3>{name}</h3>{cmp.cheaper === key && <span className="pill ok">Costs less</span>}{chosen === key && <span className="pill tag">Your choice</span>}</div>
      <div className="facts">
        <div className="fact"><b>{duration(r.monthsToPayoff)}</b><span>Until debt-free</span></div>
        <div className="fact"><b>{rs(r.totalInterest)}</b><span>Total interest</span></div>
      </div>
      <div className="muted">Pay off in this order: {r.payoffOrder.map(nameOf).join(" → ")}</div>
      {r.warning && <div className="notice">{r.warning}</div>}
    </div>
  );
  return (
    <div className="card">
      <h2>Fastest way out of debt</h2>
      <p className="muted">
        Paying {rs(a.monthlyOutlay)} a month in total
        {cmp.cheaper ? <>. <b>{cmp.cheaper === "avalanche" ? "Avalanche" : "Snowball"}</b> saves you {rs(cmp.interestDifference)} in interest.</> : "."}
        {extra === 0 && " You are paying only the minimums: even a small extra amount shortens this a lot."}
      </p>
      <div className="two" style={{ marginBottom: "1rem" }}>{card("Avalanche (highest rate first)", "avalanche", a)}{card("Snowball (smallest balance first)", "snowball", s)}</div>
      <h3>Total you owe over time</h3>
      <div style={{ width: "100%", height: 280 }}>
        <ResponsiveContainer>
          <LineChart data={data} margin={{ top: 8, right: 16, bottom: 4, left: 8 }}>
            <CartesianGrid stroke="#d6e6fb" strokeDasharray="3 3" />
            <XAxis dataKey="month" label={{ value: "Months", position: "insideBottom", offset: -2 }} />
            <YAxis tickFormatter={(v) => (v >= 1000000 ? (v / 1000000).toFixed(1) + "M" : Math.round(v / 1000) + "k")} width={56} />
            <Tooltip formatter={(v) => rs(v)} labelFormatter={(m) => `Month ${m}`} />
            <Legend />
            <Line type="monotone" dataKey="Avalanche" stroke="#1d4ed8" dot={false} strokeWidth={2} />
            <Line type="monotone" dataKey="Snowball" stroke="#0ea5e9" dot={false} strokeWidth={2} strokeDasharray="6 3" />
          </LineChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
function ScoreCard({ score, strategy, lateText, setLateText, rerun }) {
  const sc = score.score;
  const data = sc.points;
  return (
    <div className="card">
      <h2>Estimated credit score</h2>
      <p className="muted">A simplified teaching model (300-850), not a real credit bureau score. It looks at late payments, how much of your debt remains, your debt-to-income ratio and recent new debt.</p>
      <div className="facts">
        <div className="fact"><b>{sc.startScore}</b><span>Now</span></div>
        <div className="fact"><b>{sc.finalScore}</b><span>When debt-free ({strategy})</span></div>
        <div className="fact"><b>{sc.change >= 0 ? "+" : ""}{sc.change}</b><span>Change</span></div>
        <div className="fact"><b>{duration(score.simulation.monthsToPayoff)}</b><span>Time to get there</span></div>
      </div>
      <div style={{ width: "100%", height: 260 }}>
        <ResponsiveContainer>
          <LineChart data={data} margin={{ top: 8, right: 16, bottom: 4, left: 0 }}>
            <CartesianGrid stroke="#d6e6fb" strokeDasharray="3 3" />
            <XAxis dataKey="month" label={{ value: "Months", position: "insideBottom", offset: -2 }} />
            <YAxis domain={[300, 850]} width={44} />
            <Tooltip labelFormatter={(m) => `Month ${m}`} />
            <Line type="monotone" dataKey="score" name="Score" stroke="#0b1f4d" dot={false} strokeWidth={2} />
          </LineChart>
        </ResponsiveContainer>
      </div>
      <div className="row" style={{ marginTop: ".8rem" }}>
        <div style={{ maxWidth: 320 }}>
          <label htmlFor="late">What if I miss payments? (month numbers)</label>
          <input id="late" value={lateText} onChange={(e) => setLateText(e.target.value)} placeholder="e.g. 6, 7" />
        </div>
        <button className="ghost" style={{ alignSelf: "flex-end" }} onClick={rerun}>Show effect</button>
      </div>
    </div>
  );
}
