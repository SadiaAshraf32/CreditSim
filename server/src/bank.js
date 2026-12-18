// Bank adapter. Two modes, same output shape:
//   - "mock":   fixed demo accounts, works offline, no key needed (default)
//   - "nessie": Capital One Nessie mock-bank API, used when NESSIE_API_KEY is set in .env
// Output: [{ externalId, name, type, balance, apr, minPayment }]
// Note: Nessie has no "minimum payment" field, so we estimate 3% of balance (documented assumption).

const MOCK_ACCOUNTS = [
  { externalId: "mock-cc-1", name: "Demo Bank Credit Card", type: "credit_card", balance: 45000, apr: 24, minPayment: 1350 },
  { externalId: "mock-cc-2", name: "Demo Bank Store Card", type: "credit_card", balance: 18000, apr: 30, minPayment: 540 },
  { externalId: "mock-car-1", name: "Demo Bank Car Loan", type: "car", balance: 600000, apr: 15, minPayment: 14300 },
];

function mode() {
  return process.env.NESSIE_API_KEY ? "nessie" : "mock";
}

async function fetchAccounts(profile) {
  if (mode() === "mock") return { mode: "mock", accounts: MOCK_ACCOUNTS, customerId: null };

  const nessie = require("../../../nessie-integration/nessieClient");
  let customerId = profile && profile.nessie_customer_id;
  if (!customerId) {
    // First link for this user: create a demo customer with two accounts in the mock bank.
    const c = await nessie.createCustomer({ firstName: "CreditSim", lastName: "Demo" });
    customerId = c.objectCreated._id;
    await nessie.createAccount(customerId, { type: "Credit Card", nickname: "Nessie Credit Card", balance: 52000, rate: 0.26 });
    await nessie.createAccount(customerId, { type: "Credit Card", nickname: "Nessie Store Card", balance: 21000, rate: 0.31 });
  }
  const list = await nessie.getAccountsForCustomer(customerId);
  const accounts = list
    .filter((a) => a.type === "Credit Card" && a.balance > 0)
    .map((a) => ({
      externalId: a._id,
      name: a.nickname || "Nessie account",
      type: "credit_card",
      balance: a.balance,
      apr: Math.min(100, Math.max(0, (a.rate || 0) * 100)),
      minPayment: Math.round(a.balance * 0.03),
    }));
  return { mode: "nessie", accounts, customerId };
}

module.exports = { fetchAccounts, mode };
