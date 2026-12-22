import React, { useEffect, useState, useCallback } from "react";
import { api, getToken, setToken, setUnauthorizedHandler } from "./api.js";
import Auth from "./pages/Auth.jsx";
import Planner from "./pages/Planner.jsx";
import Debts from "./pages/Debts.jsx";
import { LogoIcon, LogoWord } from "./Logo.jsx";

export default function App() {
  const [user, setUser] = useState(null);
  const [checking, setChecking] = useState(!!getToken());
  const [tab, setTab] = useState("planner");
  // bump this when debts change elsewhere so other pages reload
  const [debtVersion, setDebtVersion] = useState(0);

  const logout = useCallback(() => { setToken(null); setUser(null); }, []);

  useEffect(() => {
    setUnauthorizedHandler(logout);
    if (getToken()) {
      api("GET", "/me").then(setUser).catch(() => setToken(null)).finally(() => setChecking(false));
    }
  }, [logout]);

  if (checking) return <div className="page muted">Loading...</div>;
  if (!user) return <Auth onLogin={(u, token) => { setToken(token); setUser(u); }} />;

  return (
    <>
      <header className="topbar">
        <div className="topbar-inner">
          <span className="brand"><LogoIcon size={34} /><LogoWord dark /><span className="partner-logos"><img src="/ptut-logo.png" alt="PTUT - Punjab Tianjin University of Technology" /></span></span>
          <nav className="tabs">
            <button className={"tab" + (tab === "planner" ? " active" : "")} onClick={() => setTab("planner")}>Loan Planner</button>
            <button className={"tab" + (tab === "debts" ? " active" : "")} onClick={() => setTab("debts")}>My Debts</button>
          </nav>
          <span className="who">{user.name}</span>
          <button className="link-btn" onClick={logout}>Log out</button>
          <img className="corner-logo" src="/team-logo.png" alt="Team logo" />
        </div>
      </header>
      <main className="page">
        {tab === "planner"
          ? <Planner onDebtAdded={() => setDebtVersion((v) => v + 1)} goDebts={() => setTab("debts")} />
          : <Debts key={debtVersion} />}
      </main>
    </>
  );
}
