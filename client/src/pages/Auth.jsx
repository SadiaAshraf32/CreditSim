import React, { useState } from "react";
import { api } from "../api.js";
import { LogoIcon, LogoWord } from "../Logo.jsx";

export default function Auth({ onLogin }) {
  const [mode, setMode] = useState("login");
  const [form, setForm] = useState({ name: "", email: "", password: "" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const set = (k) => (e) => setForm({ ...form, [k]: e.target.value });

  async function submit(e) {
    e.preventDefault();
    setError(""); setBusy(true);
    try {
      const body = mode === "login" ? { email: form.email, password: form.password } : form;
      const r = await api("POST", `/auth/${mode === "login" ? "login" : "register"}`, body);
      onLogin(r.user, r.token);
    } catch (err) {
      setError(err.message);
    } finally { setBusy(false); }
  }

  return (
    <div className="auth-page"><div className="auth-wrap">
      <div className="auth-logo"><LogoIcon size={64} /><h1 style={{ margin: 0 }}><LogoWord dark /></h1></div>
      <p className="auth-sub">Loan Affordability Planner &amp; Debt Payoff Optimizer</p>
      <form className="card stack" onSubmit={submit}>
        <h2>{mode === "login" ? "Log in" : "Create your account"}</h2>
        {mode === "register" && (
          <div><label htmlFor="name">Name</label><input id="name" value={form.name} onChange={set("name")} maxLength={60} required /></div>
        )}
        <div><label htmlFor="email">Email</label><input id="email" type="email" value={form.email} onChange={set("email")} required /></div>
        <div>
          <label htmlFor="password">Password</label>
          <input id="password" type="password" value={form.password} onChange={set("password")} required />
          {mode === "register" && (
            <ul className="clean hint" aria-label="Password rules" style={{ listStyle: "none", margin: ".3rem 0 0", padding: 0 }}>
              <li>{form.password.length >= 8 ? "\u2713" : "\u2022"} At least 8 characters</li>
              <li>{/[A-Z]/.test(form.password) ? "\u2713" : "\u2022"} One uppercase letter (A-Z)</li>
              <li>{/[^A-Za-z0-9\s]/.test(form.password) ? "\u2713" : "\u2022"} One special character</li>
            </ul>
          )}
        </div>
        {error && <div className="error" role="alert">{error}</div>}
        <button className="primary" disabled={busy}>{busy ? "Please wait..." : mode === "login" ? "Log in" : "Sign up"}</button>
        <div className="muted">
          {mode === "login" ? "New here? " : "Already have an account? "}
          <a href="#" onClick={(e) => { e.preventDefault(); setError(""); setMode(mode === "login" ? "register" : "login"); }}>
            {mode === "login" ? "Create an account" : "Log in"}
          </a>
        </div>
      </form>
    </div></div>
  );
}
