// REAL Pakistani bank loan rules for CreditSim's loan planner: car, home, personal.
// Collected 2026-11-06 (UBL and Faysal Bank added 2026-11-27) from each bank's own website, the SBP's own documents, and (where marked) third-party sites.
// These CHANGE OFTEN: re-check before submission/demo. Each product lists its source URL and notes about anything
// unclear or contradictory. The effective rule is always the STRICTER of the bank's rule and the regulator's rule.
//
// A value that depends on the borrower is written { salaried: x, self_employed: y }.
// null for a limit means "no limit stated".

// ---------------------------------------------------------------------------------------------------------
// KIBOR: read directly from the SBP's daily KIBOR document (Refinitiv data). Offer rate is what banks lend at.
// KIBOR changes daily: update this number before demo.
const KIBOR = {
  ratePct: 13.04,
  tenor: "1-year offer",
  bid: 12.54,
  asOf: "2026-11-04",
  source: "https://www.sbp.org.pk/assets/document/kibor-rates-4-november-2026.pdf",
  verified: true,
};

// ---------------------------------------------------------------------------------------------------------
// Regulator rules per loan type
const REGULATORS = {
  car: {
    label: "Car loan",
    minDownPaymentPct: 30,        // bank finances at most 70% of the vehicle value
    maxFinancing: 3000000,        // per person, all banks together (PKR)
    maxDbr: 0.40,                 // all consumer-loan instalments <= 40% of net income
    maxTenureMonths: { upTo1000cc: 60, above1000cc: 36 },
    verified: true,
    basis: "Read from the SBP's own BPRD Circular Letter No. 29 of 2021 (23 Sep 2021): minimum down payment for auto financing 30% (up from 15%), maximum tenure 5 years (down from 7), total monthly instalments at most 40% of net disposable income, and auto financing per person across all banks at most Rs 3,000,000. The 3-year limit above 1000cc is stated by HBL's, UBL's, Faysal's and Meezan's own pages; the circular exempts locally made cars up to 1000cc from its amendments, but the banks still ask 30% down, which is used here.",
    note: "Only locally manufactured/assembled vehicles can be financed (imported cars are not financed).",
    sources: [
      "https://www.sbp.org.pk/bprd/2021/CL29.htm",
      "https://pakera.pk/car-financing-record-august-2026/",
      "https://www.toolsfluent.com/blog/car-loan-pakistan-2026-complete-guide",
      "https://carloan.com.pk/car-loan-pakistan-2026-bank-markup-rates/",
    ],
  },
  home: {
    label: "Home loan",
    minDownPaymentPct: 10,        // maximum LTV 90:10 (HF-5)
    maxFinancing: null,
    maxDbr: 0.65,                 // HF-6: all monthly instalments <= 65% of net disposable income
    maxTenureMonths: 360,         // HF-4: 30 years
    verified: true,
    basis: "Read from the SBP's own 'Prudential Regulations for Housing Finance 2026' (page updated 18 Aug 2026): HF-4 tenor 30 years, HF-5 LTV 90:10, HF-6 DBR 65%. Banks are usually stricter than this ceiling.",
    note: "Residential property only for most banks. Age limits at maturity (usually 60-65) can shorten the tenure; not modelled here.",
    sources: ["https://www.sbp.org.pk/assets/documents/circulars/SHSFD-C4-2026-Annex.pdf"],
  },
  personal: {
    label: "Personal loan",
    minDownPaymentPct: 0,
    maxFinancing: null,
    maxDbr: 0.40,
    maxTenureMonths: 48,
    verified: true,
    basis: "Read from the SBP's own BPRD Circular Letter No. 29 of 2021 (23 Sep 2021): total monthly instalments of a consumer borrower at most 40% of net disposable income (rule R-3), and personal financing tenure at most 4 years (down from 5; educational financing is exempt). Banks apply their own, often stricter, limits.",
    note: "Unsecured loan: the bank decides mainly from salary credited to its account and its own risk policy.",
    sources: ["https://www.sbp.org.pk/bprd/2021/CL29.htm"],
  },
};

const flat = (apr) => ({ 1: apr }); // one rate for every tenure
const kiborPlus = (spread) => +(KIBOR.ratePct + spread).toFixed(2);

const PRODUCTS = [
  // ============================== CAR ==============================
  {
    id: "hbl-car-loan", loanType: "car", name: "HBL CarLoan", bank: "HBL", type: "conventional",
    rateType: "fixed", ratesByYear: flat(13.99),
    minTenureMonths: 12, maxTenureMonths: { upTo1000cc: 60, above1000cc: 60 },
    minDownPaymentPct: 30, minFinancing: 200000, maxFinancing: 3000000, maxDbr: 0.40, minIncome: 35000,
    sourceUrl: "https://www.hbl.com/personal/loans/hbl-car-loan", checkedOn: "2026-11-06",
    notes: [
      "Fixed markup for the whole tenure. HBL's page advertises 11.99%, but its own calculator uses 13.50% and its summary says 13.99%. 13.99% is used here to stay on the safe side. Confirm the rate with HBL.",
      "HBL's page says up to 5 years with no engine-size limit; the SBP rule (3 years above 1000cc) is applied on top.",
      "Minimum income PKR 35,000/month (salaried, pensioner or self-employed). Applicant must be 22+.",
    ],
  },
  {
    id: "alfalah-auto-loan", loanType: "car", name: "Bank Alfalah Auto Loan", bank: "Bank Alfalah", type: "conventional",
    rateType: "floating (KIBOR + spread)",
    ratesByYear: { 2: kiborPlus(3.5), 3: kiborPlus(4.0), 4: kiborPlus(4.5), 5: kiborPlus(4.5) },
    minTenureMonths: 24, maxTenureMonths: { upTo1000cc: 60, above1000cc: 36 },
    minDownPaymentPct: 30, minFinancing: 200000, maxFinancing: 3000000, maxDbr: 0.40, minIncome: 30000,
    sourceUrl: "https://www.bankalfalah.com/personal-banking/loans/auto-loan/", checkedOn: "2026-11-06",
    notes: [
      `Floating rate: 1-year KIBOR (${KIBOR.ratePct}% on ${KIBOR.asOf}, from the SBP) + 3.5% (2 yr) / 4.0% (3 yr) / 4.5% (4-5 yr). It resets monthly, so your real rate can change.`,
      "Bank Alfalah's page does not state a minimum down payment; 30% (SBP rule) is used.",
      "Minimum gross income PKR 30,000 (salaried); PKR 50,000 for self-employed (its page also says 100,000 in one place). Extra 1% markup if insurance/registration is financed (not included).",
    ],
  },
  {
    id: "meezan-car-ijarah", loanType: "car", name: "Meezan Bank Car Ijarah (Islamic)", bank: "Meezan Bank", type: "islamic",
    rateType: "fixed rental by tenure", ratesByYear: { 1: 22.26, 2: 18.96, 3: 18.40, 4: 18.00, 5: 17.08 },
    minTenureMonths: 12, maxTenureMonths: { upTo1000cc: 60, above1000cc: 60 },
    minDownPaymentPct: 15, minFinancing: null, maxFinancing: 10000000, maxDbr: 0.40, minIncome: 0,
    sourceUrl: "https://www.meezanbank.com/car-ijarah/", checkedOn: "2026-11-06",
    notes: [
      "Islamic lease (Ijarah), not an interest loan; the 'rate' is the rental rate. Rates exclude Takaful (insurance) and can be revised at disbursement.",
      "Meezan's page shows 15% security deposit for salaried (25% for businessmen), up to 10 million and up to 7 years, but also 'as low as 30%'. These conflict with the SBP limits, so the stricter SBP rules are applied (30% down, 3 million cap, max 5 years).",
      "Net take-home income must be more than 2x the monthly rental. Not checked separately here (the 40% limit is stricter).",
      "The page's header could mean these rates are for Roshan Digital Account holders; confirm with Meezan.",
    ],
  },

  // ============================== PERSONAL ==============================
  {
    id: "hbl-personal-loan", loanType: "personal", name: "HBL Personal Loan", bank: "HBL", type: "conventional",
    rateType: "fixed (35.99% is the MAXIMUM; your rate depends on your customer category)", ratesByYear: flat(35.99),
    minTenureMonths: 12, maxTenureMonths: 48,
    minDownPaymentPct: 0, minFinancing: 25000, maxFinancing: 3000000, maxDbr: 0.40, minIncome: 35000,
    processingFee: { pct: 1.25, min: 6000 },
    sourceUrl: "https://www.hbl.com/personal/loans/hbl-personal-loan", checkedOn: "2026-11-06",
    notes: [
      "35.99% is the highest rate HBL's page mentions ('varies according to the category of customer'). Your actual rate may be lower: ask HBL, or type your quoted rate in the app.",
      "Amount PKR 25,000 to 3,000,000; tenure 12-48 months (the page also lists 60 months in one place). Pensioners: up to PKR 1 million.",
      "Salary must be credited to an HBL account; age 21+ and at most 61 at maturity. Minimum salary PKR 35,000.",
      "Processing fee: PKR 6,000 or 1.25% of the loan, whichever is higher (50% discount for female account holders). Included in the total cost here.",
    ],
  },
  {
    id: "alfalah-personal-loan", loanType: "personal", name: "Bank Alfalah Personal Loan", bank: "Bank Alfalah", type: "conventional",
    rateType: "not published (fixed or variable)", rateUnpublished: true, ratesByYear: null,
    minTenureMonths: 12, maxTenureMonths: 48,
    minDownPaymentPct: 0, minFinancing: 50000, maxFinancing: 3000000, maxDbr: 0.40, minIncome: 50000,
    sourceUrl: "https://www.bankalfalah.com/personal-banking/loans/alfalah-personal-loan/", checkedOn: "2026-11-06",
    notes: [
      "Bank Alfalah's page gives NO rate ('competitive rates', fixed or variable). Enter the rate the bank quotes you and CreditSim will calculate the plan.",
      "Amount PKR 50,000 to 3 million; tenure 1 to 4 years; minimum salary PKR 50,000 (self-employed: 'monthly balance' PKR 75,000, which may be a typo on their page).",
      "Salaried age 21-60, self-employed 21-65. Processing fee is not stated on the page; check the bank's schedule of charges.",
    ],
  },

  // ============================== HOME ==============================
  {
    id: "alfalah-home-finance", loanType: "home", name: "Bank Alfalah Home Finance", bank: "Bank Alfalah", type: "conventional",
    rateType: "floating (1-year KIBOR + spread)",
    rateByEmployment: { salaried: flat(kiborPlus(3)), self_employed: flat(kiborPlus(4)) },
    minTenureMonths: 60, maxTenureMonths: 300,
    minDownPaymentPct: 20, minFinancing: null, maxFinancing: null, maxDbr: 0.65,
    minIncome: { salaried: 75000, self_employed: 150000 },
    sourceUrl: "https://www.bankalfalah.com/personal-banking/loans/home-finance/", checkedOn: "2026-11-06",
    notes: [
      "Floating: 1-year KIBOR + 3% (local salaried) or + 4% (self-employed / business). It reprices, so your real rate can change. Fixed or hybrid options 'may also be available'.",
      "About 20% equity is 'generally required' (Home Buyer: up to 80% of property value); maximum tenure 25 years.",
      "Net monthly income at least PKR 75,000 (salaried) or 150,000 (self-employed). Age 25+; salaried need 2 years' experience, self-employed 3. Residential property only.",
      "The page does not state the bank's own debt-burden limit, so the SBP ceiling (65%) is used. Banks often apply less: confirm.",
    ],
  },
  {
    id: "hbl-islamic-homefinance", loanType: "home", name: "HBL Islamic HomeFinance", bank: "HBL", type: "islamic",
    rateType: "floating (1-year KIBOR + spread)",
    rateByEmployment: { salaried: flat(kiborPlus(3.2)), self_employed: flat(kiborPlus(4.2)) },
    minTenureMonths: 60, maxTenureMonths: 300,
    minDownPaymentPct: 30, minFinancing: 2000000, maxFinancing: 100000000, maxDbr: 0.65,
    minIncome: { salaried: 50000, self_employed: 100000 },
    sourceUrl: "https://www.hbl.com/islamic/finance/personal-financing/hbl-islamic-homefinance", checkedOn: "2026-11-06",
    notes: [
      "Islamic home finance. Rate: 1-year KIBOR + 3.2% (new-to-bank salaried) or + 4.2% (new-to-bank businessman), repriced annually. Existing HBL customers get slightly lower spreads (+3.0% / +4.0%); the higher 'new customer' spread is used to stay on the safe side.",
      "HBL's own calculator shows 14.30% (an older KIBOR); it is not used.",
      "Financing up to 70% of the property value (so at least 30% down), PKR 2 million to 100 million, 3 to 25 years.",
      "Minimum income PKR 50,000 (salaried) or 100,000 (self-employed). The page does not state a debt-burden limit; the SBP ceiling (65%) is used.",
    ],
  },
  {
    id: "meezan-easy-home", loanType: "home", name: "Meezan Bank Easy Home (Islamic)", bank: "Meezan Bank", type: "islamic",
    rateType: "floating (1-year KIBOR + spread)",
    rateByEmployment: { salaried: flat(kiborPlus(3)), self_employed: flat(kiborPlus(4)) },
    minTenureMonths: 60, maxTenureMonths: 240,
    minDownPaymentPct: { salaried: 25, self_employed: 35 }, minFinancing: null, maxFinancing: null, maxDbr: 0.65,
    minIncome: { salaried: 50000, self_employed: 100000 },
    sourceUrl: "https://www.meezanbank.com/easy-home/", checkedOn: "2026-11-06",
    notes: [
      "Islamic home finance (diminishing musharakah). Rent = 1-year KIBOR + 3% (salaried) or + 4% (businessmen), revised yearly; floor 8%, cap 30%.",
      "Meezan finances up to 75% (salaried) or 65% (businessmen) of the property value, so the minimum down payment is 25% or 35% (worked out from its financing limit, not stated directly).",
      "CAUTION: this page shows no date, and its fixed-rate offer expired on 31 July 2024, so some of it may be out of date. It does not state a tenure for residents: 20 years (the NRP figure on the page) is used as a cautious assumption.",
      "Minimum gross income PKR 50,000 (salaried) or 100,000 (self-employed). The page does not state a debt-burden limit; the SBP ceiling (65%) is used.",
    ],
  },

  // ======================= ADDED 2026-11-27: UBL and Faysal Bank =======================
  {
    id: "ubl-drive", loanType: "car", name: "UBL Drive", bank: "UBL", type: "conventional",
    rateType: "floating (1-year KIBOR + spread)",
    ratesByYear: { 1: kiborPlus(4.75), 4: kiborPlus(5.25) },
    minTenureMonths: 12, maxTenureMonths: { upTo1000cc: 60, above1000cc: 36 },
    minDownPaymentPct: 30, minFinancing: null, maxFinancing: null, minIncome: { salaried: 35000, self_employed: 50000 },
    sourceUrl: "https://ubldigital.com/Loans/Consumer-Loans/UBL-Drive", checkedOn: "2026-11-27",
    notes: [
      `Floating rate: 1-year KIBOR (${KIBOR.ratePct}% on ${KIBOR.asOf}, from the SBP) + spread. For customers new to UBL: +4.75% for 1-3 years and +5.25% for 4-5 years (existing UBL customers pay 0.5% less: +4.25% / +4.75%). The higher 'new customer' spread is used to stay on the safe side.`,
      "UBL's page says 'Additional 1% to be charged for all cases with any deviation'. Not included here.",
      "UBL's page says 'finance up to 70% of the value of your car', so at least 30% down is used. Tenure: up to 5 years up to 1000cc, up to 3 years above 1000cc. Locally assembled/manufactured new or used cars (up to 9 years old).",
      "Minimum gross income PKR 35,000 (salaried) or PKR 50,000 (self-employed). Age 21-60 (salaried) or 21-70 (self-employed).",
      "UBL's page also offers a balloon (residual value) option of up to 50%, which lowers the instalment. It is not modelled here. The page also mentions a fixed-rate option without giving a rate. The processing fee is not stated on the page (its key-facts sheet shows Rs 14,000 + FED), so it is not included.",
    ],
  },
  {
    id: "faysal-islami-car", loanType: "car", name: "Faysal Islami Car Finance (Islamic)", bank: "Faysal Bank", type: "islamic",
    rateType: "floating (1-year KIBOR + spread)",
    rateByEmployment: { salaried: flat(kiborPlus(4.5)), self_employed: flat(kiborPlus(6.5)) },
    minTenureMonths: 12, maxTenureMonths: { upTo1000cc: 60, above1000cc: 36 },
    minDownPaymentPct: 30, minFinancing: null, maxFinancing: 3000000, maxDbr: 0.40, minIncome: { salaried: 30000, self_employed: 40000 },
    processingFee: { pct: 0, min: 12000 },
    sourceUrl: "https://www.faysalbank.com/car-finance/faysal-islami-car-finance", checkedOn: "2026-11-27",
    notes: [
      `Islamic car finance. Rental = 1-year KIBOR (${KIBOR.ratePct}% on ${KIBOR.asOf}) + 4.5% for a NEW car (salaried / self-employed professional) or + 6.5% (self-employed businessman). For a used car the spread is 1% lower. New car rates are used here. Repriced on every anniversary.`,
      "Minimum 30% down payment ('or higher according to the make and model'); financing up to PKR 3 million; up to 5 years up to 1000cc, up to 3 years above 1000cc. The page states a maximum debt burden of 40% of net income.",
      "Minimum income PKR 30,000 (permanent salaried; contractual PKR 50,000) or PKR 40,000 (self-employed). Age at maturity 21-65 (salaried) or 21-70 (self-employed).",
      "Processing fee PKR 12,000 once the case is approved (included in the total cost). Late payment: PKR 1,000 per late payment, paid to charity.",
      "In the planner, choose 'You are: Self-employed / business' to see the self-employed businessman rate and income minimum.",
    ],
  },
  {
    id: "ubl-cashplus", loanType: "personal", name: "UBL CashPlus", bank: "UBL", type: "conventional",
    rateType: "fixed (1-year KIBOR + spread, set at approval)", ratesByYear: flat(kiborPlus(22)),
    minTenureMonths: 12, maxTenureMonths: 48,
    minDownPaymentPct: 0, minFinancing: 50000, maxFinancing: 3000000, maxDbr: 0.40, minIncome: 40000,
    processingFee: { pct: 1.25, min: 5000 },
    sourceUrl: "https://ubldigital.com/Loans/Consumer-Loans/UBL-Cash-Plus", checkedOn: "2026-11-27",
    notes: [
      `The page says only 'competitive rates'. Its key-facts sheet shows a markup of 1-year KIBOR (${KIBOR.ratePct}% on ${KIBOR.asOf}) + 22% for salaried customers, which is used here (about ${kiborPlus(22)}%). UBL employee-banking customers pay KIBOR + 12%, and Urooj / UBL FreeLancer account holders KIBOR + 10%. Your rate may be lower: ask UBL, or use your own bank's offer in the app.`,
      "The key-facts sheet adds 2% more markup for 'any deviation'. Not included here.",
      "Amount PKR 50,000 to 3 million; tenure 1 to 4 years; minimum net income PKR 40,000; age 21-60. For salaried people whose salary is credited to UBL or another bank in Pakistan; self-employed are not listed.",
      "Processing fee: PKR 5,000 or 1.25% of the loan, whichever is higher (+ FED, not included). Included in the total cost.",
    ],
  },
  {
    id: "ubl-ameen-address", loanType: "home", name: "UBL Ameen Address (Islamic)", bank: "UBL", type: "islamic",
    rateType: "floating (1-year KIBOR + spread)",
    rateByEmployment: { salaried: flat(kiborPlus(3.5)), self_employed: flat(kiborPlus(3.5)) },
    minTenureMonths: 36, maxTenureMonths: 240,
    minDownPaymentPct: 20, minFinancing: 1000000, maxFinancing: 50000000,
    minIncome: { salaried: 25000, self_employed: 75000 },
    processingFee: { pct: 0, min: 10000 },
    sourceUrl: "https://ubldigital.com/Banking/UBL-Ameen/UBL-Ameen-Network/Consumer-Banking/UBL-Ameen-Address", checkedOn: "2026-11-27",
    notes: [
      `Islamic home finance. Rental = 1-year KIBOR (${KIBOR.ratePct}% on ${KIBOR.asOf}) + 3.5% for both salaried and self-employed people; repriced every year.`,
      "UBL's key-facts sheet allows 80% financing for properties up to Rs 20 million, 75% above Rs 20 million and 70% above Rs 30 million, so the minimum down payment rises for expensive properties. Only the 20% (up to Rs 20 million) is modelled here: for a bigger property the real down payment can be higher.",
      "Tenure 3 to 20 years; amount Rs 1 million to Rs 50 million (home purchase). Processing fee Rs 10,000 + FED for a fresh booking (included, FED not).",
      "CAUTION: UBL's page for the conventional 'UBL Address' loan states a higher minimum income of PKR 150,000 for everyone (and KIBOR + 4% for self-employed). This Islamic page says PKR 25,000 (salaried) / PKR 75,000 (self-employed), which is used here as stated. These two pages disagree, so confirm the minimum income with UBL.",
    ],
  },
  {
    id: "faysal-islami-home", loanType: "home", name: "Faysal Islami Home Finance (Islamic)", bank: "Faysal Bank", type: "islamic",
    rateType: "floating (1-year KIBOR + spread)",
    rateByEmployment: { salaried: flat(kiborPlus(3)), self_employed: flat(kiborPlus(4)) },
    minTenureMonths: 60, maxTenureMonths: 240,
    minDownPaymentPct: 20, minFinancing: 500000, maxFinancing: 150000000,
    minIncome: { salaried: 100000, self_employed: 200000 },
    sourceUrl: "https://www.faysalbank.com/home-finance/faysal-islami-home-finance", checkedOn: "2026-11-27",
    notes: [
      `Islamic home finance. Rental = 1-year KIBOR (${KIBOR.ratePct}% on ${KIBOR.asOf}) + 3% for salaried people, + 4% for self-employed professionals and businessmen.`,
      "Financing up to 80% of the appraised property value (so at least 20% down); amount PKR 500,000 to 150 million; tenure up to 20 years, subject to the debt burden ratio.",
      "Minimum income: salaried in an approved company PKR 100,000 (permanent) or 150,000 (contractual); self-employed professionals PKR 150,000 and self-employed businessmen PKR 200,000. The higher businessman figure (200,000) is used for 'self-employed' to stay on the safe side.",
      "Age at maturity 21-60 (salaried) or 21-70 (self-employed); not modelled. The page does not state the processing fee or the bank's own debt-burden limit, so the SBP ceiling (65%) is used.",
    ],
  },
];

module.exports = {
  PRODUCTS, REGULATORS, KIBOR,
  byId: (id) => PRODUCTS.find((p) => p.id === id),
  forType: (t) => PRODUCTS.filter((p) => p.loanType === t),
};
