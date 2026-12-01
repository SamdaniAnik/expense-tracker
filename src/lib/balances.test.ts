import { describe, it, expect } from "vitest";
import {
  accountBalance,
  overallBalance,
  monthTotals,
  resolveMonthSummary,
  resolveMonthChain,
  toOverrideMap,
} from "./balances";

const scb = { id: "a1", opening_balance: 1000 };
const bkash = { id: "a2", opening_balance: 50 };

const txns = [
  { account_id: "a1", date: "2026-01-05", type: "income" as const, amount: 500 },
  { account_id: "a1", date: "2026-01-10", type: "expense" as const, amount: 200 },
  { account_id: "a1", date: "2026-02-01", type: "expense" as const, amount: 2000 },
  { account_id: "a2", date: "2026-01-15", type: "expense" as const, amount: 20 },
];

describe("accountBalance", () => {
  it("adds income and subtracts expense onto opening balance", () => {
    // 1000 + 500 - 200 - 2000 = -700
    expect(accountBalance(scb, txns)).toBe(-700);
  });
  it("ignores transactions for other accounts", () => {
    expect(accountBalance(bkash, txns)).toBe(30);
  });
  it("can go negative", () => {
    expect(accountBalance({ id: "a1", opening_balance: 0 }, txns)).toBeLessThan(0);
  });
});

describe("overallBalance", () => {
  it("sums every account balance", () => {
    expect(overallBalance([scb, bkash], txns)).toBe(-670);
  });
});

describe("monthTotals", () => {
  it("filters by year and month and returns income/expense/net", () => {
    expect(monthTotals(txns, 2026, 1)).toEqual({
      income: 500,
      expense: 220,
      net: 280,
    });
  });
  it("returns zeros for an empty month", () => {
    expect(monthTotals(txns, 2026, 7)).toEqual({ income: 0, expense: 0, net: 0 });
  });
});

describe("resolveMonthSummary & monthly rollover", () => {
  const accounts = [
    { id: "scb", name: "Standard Chartered Bank", opening_balance: 63960.36, opening_date: "2020-06-05" },
    { id: "bkash", name: "bKash", opening_balance: 9660, opening_date: "2020-06-05" },
    { id: "cash", name: "Cash in hand", opening_balance: 4000, opening_date: "2021-12-01" },
  ];

  const sheets = {
    "2026-10": {
      opening: 75688,
      income: 64661,
      expense: 60163,
      closing: 80186,
      accounts: { SCB: 68453, BKASH: 235, CASH: 7000 },
    },
    "2026-11": {
      opening: 79586,
      income: 33404,
      expense: 33529,
      closing: 79461,
      accounts: { SCB: 75027, BKASH: 59, CASH: 4500 },
    },
  };

  it("uses last month's closing balance as this month's beginning balance (per account & overall)", () => {
    const novTxns = [
      { account_id: "scb", date: "2026-11-05", type: "income" as const, amount: 33404 },
      { account_id: "scb", date: "2026-11-10", type: "expense" as const, amount: 30000 },
      { account_id: "bkash", date: "2026-11-12", type: "expense" as const, amount: 29 },
      { account_id: "cash", date: "2026-11-15", type: "expense" as const, amount: 3500 },
    ];
    const decTxns = [
      { account_id: "cash", date: "2026-12-01", type: "expense" as const, amount: 200 },
    ];

    const dec = resolveMonthSummary("2026-12", accounts, [...novTxns, ...decTxns], {}, sheets);
    expect(dec.opening).toBe(79461);
    expect(dec.autoOpening).toBe(79461);
    expect(dec.accountOpenings).toEqual({
      scb: 75027 + 33404 - 30000, // 78431
      bkash: 59 - 29, // 30
      cash: 4500 - 3500, // 1000
    });
    expect(dec.income).toBe(0);
    expect(dec.expense).toBe(200);
    expect(dec.closing).toBe(79261);
    expect(dec.accountClosings.cash).toBe(800);
    expect(dec.isOverridden).toBe(false);
    expect(dec.source).toBe("rollover");
  });

  it("chains modified beginning balance forward into subsequent months", () => {
    const novTxns = [
      { account_id: "scb", date: "2026-11-05", type: "income" as const, amount: 1000 },
    ];
    const decTxns = [
      { account_id: "cash", date: "2026-12-02", type: "expense" as const, amount: 500 },
    ];
    const overrides = toOverrideMap([
      { month: "2026-12", account_id: "scb", balance: 80000 },
      { month: "2026-12", account_id: "bkash", balance: 100 },
      { month: "2026-12", account_id: "cash", balance: 2000 },
    ]);

    const chain = resolveMonthChain("2027-01", accounts, [...novTxns, ...decTxns], overrides, sheets);
    const dec = chain.find((m) => m.ym === "2026-12")!;
    const jan = chain.find((m) => m.ym === "2027-01")!;

    // Nov opening 79586 + 1000 = 80586
    expect(dec.autoOpening).toBe(80586);
    expect(dec.isOverridden).toBe(true);
    expect(dec.opening).toBe(82100);
    expect(dec.closing).toBe(81600);
    expect(dec.source).toBe("override");

    // Jan automatically starts from Dec's closing
    expect(jan.isOverridden).toBe(false);
    expect(jan.opening).toBe(81600);
    expect(jan.accountOpenings).toEqual({
      scb: 80000,
      bkash: 100,
      cash: 1500,
    });
    expect(jan.source).toBe("rollover");
  });

  it("cascades overrides on an earlier sheet month forward", () => {
    const overrides = toOverrideMap([
      { month: "2026-10", account_id: "scb", balance: 70000 },
      { month: "2026-10", account_id: "bkash", balance: 500 },
      { month: "2026-10", account_id: "cash", balance: 5000 },
    ]);
    const octTxns = [
      { account_id: "scb", date: "2026-10-10", type: "income" as const, amount: 1000 },
    ];
    const nov = resolveMonthSummary("2026-11", accounts, octTxns, overrides, sheets);
    // 70000+500+5000 + 1000 = 76500
    expect(nov.opening).toBe(76500);
    expect(nov.accountOpenings.scb).toBe(71000);
  });

  it("isolates a new user whose accounts opened after historical Excel sheets", () => {
    const newUserAccounts = [
      { id: "w1", name: "Standard Chartered Bank", opening_balance: 5000, opening_date: "2026-12-01" },
    ];
    const dec = resolveMonthSummary("2026-12", newUserAccounts, [], {}, sheets);
    expect(dec.opening).toBe(5000);
    expect(dec.closing).toBe(5000);
    expect(dec.source).toBe("computed");
  });

  it("supports negative overrides and accounts added mid-month", () => {
    const allAccounts = [
      ...accounts,
      { id: "new1", name: "City Bank", opening_balance: 2500, opening_date: "2026-12-10" },
    ];
    const overrides = toOverrideMap([
      { month: "2026-12", account_id: "cash", balance: -200 },
    ]);
    const dec = resolveMonthSummary("2026-12", allAccounts, [], overrides, sheets);
    // Nov closing was 79461 (from sheet fallback), cash overridden from 4500 to -200 (diff -4700), plus City Bank 2500
    expect(dec.accountOpenings.cash).toBe(-200);
    expect(dec.accountOpenings.new1).toBe(2500);

    const jan = resolveMonthSummary("2027-01", allAccounts, [], overrides, sheets);
    expect(jan.accountOpenings.new1).toBe(2500);
    expect(jan.accountOpenings.cash).toBe(-200);
  });
});
