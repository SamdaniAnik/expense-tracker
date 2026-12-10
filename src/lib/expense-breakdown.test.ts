import { describe, it, expect } from "vitest";
import {
  buildAccountTypeBalances,
  buildAccountTypeEntries,
  buildExpenseBreakdown,
  withRunningBalance,
} from "./expense-breakdown";

const accounts = [
  { id: "bkash", name: "bKash", type: "mobile" as const, archived: false, sort_order: 2 },
  { id: "scb", name: "Standard Chartered Bank", type: "bank" as const, archived: false, sort_order: 1 },
  { id: "nagad", name: "Nagad", type: "mobile" as const, archived: false, sort_order: 3 },
  { id: "cash", name: "Cash in hand", type: "cash" as const, archived: false, sort_order: 4 },
  { id: "old", name: "Old Bank", type: "bank" as const, archived: true, sort_order: 5 },
];

describe("buildExpenseBreakdown", () => {
  it("groups expenses by category and account in SCB, Cash in hand, bKash, Nagad order and calculates current amount from beginning balance", () => {
    const openings = {
      scb: 75000,
      cash: 4500,
      bkash: 1000,
      nagad: 500,
    };
    const txns = [
      { account_id: "scb", type: "expense" as const, amount: 15000, category: "Rent", is_transfer: false },
      { account_id: "cash", type: "expense" as const, amount: 1200.5, category: "Food", is_transfer: false },
      { account_id: "bkash", type: "expense" as const, amount: 800.25, category: "food", is_transfer: false },
      { account_id: "nagad", type: "expense" as const, amount: 250, category: "Mobile recharge", is_transfer: false },
      { account_id: "scb", type: "expense" as const, amount: 500, category: null, is_transfer: false },
      // Income + transfer + adjustment
      { account_id: "scb", type: "income" as const, amount: 50000, category: "Salary", is_transfer: false },
      { account_id: "scb", type: "expense" as const, amount: 3000, category: "Transfer", is_transfer: true },
      { account_id: "bkash", type: "income" as const, amount: 3000, category: "Transfer", is_transfer: true },
      { account_id: "cash", type: "expense" as const, amount: 100, category: "Adjustment", is_transfer: false },
    ];

    const res = buildExpenseBreakdown(accounts, txns, openings);

    expect(res.hasOpeningBalances).toBe(true);
    expect(res.openingTotal).toBe(81000);
    expect(res.incomeTotal).toBe(50000);
    expect(res.total).toBe(17750.75);
    // SCB → bKash 3000 nets to zero overall; the cash Adjustment is separate.
    expect(res.transferNetTotal).toBe(0);
    expect(res.adjustmentNetTotal).toBe(-100);
    expect(res.beginTotal).toBe(81000);
    // 81000 + 50000 - 17750.75 - 100 = 113149.25
    expect(res.currentTotal).toBe(113149.25);
    expect(res.totalCount).toBe(5);

    expect(res.accounts.map((a) => a.shortName)).toEqual([
      "SCB",
      "Cash in hand",
      "bKash",
      "Nagad",
    ]);

    expect(
      res.accounts.map((a) => ({
        short: a.shortName,
        opening: a.opening,
        begin: a.begin,
        income: a.income,
        total: a.total,
        transferNet: a.transferNet,
        adjustmentNet: a.adjustmentNet,
        current: a.current,
        count: a.count,
      })),
    ).toEqual([
      {
        short: "SCB",
        opening: 75000,
        begin: 72000,
        income: 50000,
        total: 15500,
        transferNet: -3000,
        adjustmentNet: 0,
        current: 106500,
        count: 2,
      },
      {
        short: "Cash in hand",
        opening: 4500,
        begin: 4500,
        income: 0,
        total: 1200.5,
        transferNet: 0,
        adjustmentNet: -100,
        current: 3199.5,
        count: 1,
      },
      {
        short: "bKash",
        opening: 1000,
        begin: 4000,
        income: 0,
        total: 800.25,
        transferNet: 3000,
        adjustmentNet: 0,
        current: 3199.75,
        count: 1,
      },
      {
        short: "Nagad",
        opening: 500,
        begin: 500,
        income: 0,
        total: 250,
        transferNet: 0,
        adjustmentNet: 0,
        current: 250,
        count: 1,
      },
    ]);

    expect(res.rows.map((r) => r.category)).toEqual([
      "Rent",
      "Food",
      "Other",
      "Mobile recharge",
    ]);

    const food = res.rows.find((r) => r.category === "Food")!;
    expect(food.total).toBe(2000.75);
    expect(food.count).toBe(2);
    expect(food.byAccount).toEqual({ cash: 1200.5, bkash: 800.25 });
    expect(food.filterableCategory).toBe(true);

    const other = res.rows.find((r) => r.category === "Other")!;
    expect(other.total).toBe(500);
    expect(other.filterableCategory).toBe(false);
  });

  it("includes an archived account when it has expenses in the month, and keeps zero-spend active accounts", () => {
    const txns = [
      { account_id: "old", type: "expense" as const, amount: 400, category: "Bills", is_transfer: false },
    ];

    const res = buildExpenseBreakdown(accounts, txns);
    expect(res.total).toBe(400);
    expect(res.hasOpeningBalances).toBe(false);
    expect(res.accounts.map((a) => a.id)).toEqual(["scb", "cash", "bkash", "nagad", "old"]);
    expect(res.accounts.find((a) => a.id === "nagad")?.total).toBe(0);
    expect(res.accounts.find((a) => a.id === "old")?.total).toBe(400);
  });

  it("handles empty transactions cleanly while preserving opening balances", () => {
    const res = buildExpenseBreakdown(accounts, [], {
      scb: 10000,
      cash: 2000,
      bkash: 500,
      nagad: 0,
    });
    expect(res.total).toBe(0);
    expect(res.totalCount).toBe(0);
    expect(res.openingTotal).toBe(12500);
    expect(res.currentTotal).toBe(12500);
    expect(res.rows).toEqual([]);
    expect(res.accounts.every((a) => a.total === 0 && a.pct === 0)).toBe(true);
    expect(res.accounts.find((a) => a.id === "scb")?.current).toBe(10000);
  });
});

describe("withRunningBalance", () => {
  it("deducts each expense type from the beginning balance in order, overall and per account", () => {
    const rows: { category: string; total: number; byAccount: Record<string, number> }[] = [
      { category: "Rent", total: 15000, byAccount: { scb: 15000 } },
      { category: "Food", total: 2000.75, byAccount: { cash: 1200.5, bkash: 800.25 } },
      { category: "Mobile", total: 250, byAccount: { nagad: 250 } },
    ];
    const res = withRunningBalance(
      rows,
      81000,
      (r) => r.total,
      { scb: 75000, cash: 4500, bkash: 1000, nagad: 500 },
      (r) => r.byAccount,
    );
    expect(res.map((r) => r.balanceAfter)).toEqual([66000, 63999.25, 63749.25]);
    expect(res[0].balanceAfterByAccount).toEqual({ scb: 60000, cash: 4500, bkash: 1000, nagad: 500 });
    expect(res[1].balanceAfterByAccount).toEqual({ scb: 60000, cash: 3299.5, bkash: 199.75, nagad: 500 });
    expect(res[2].balanceAfterByAccount).toEqual({ scb: 60000, cash: 3299.5, bkash: 199.75, nagad: 250 });
  });

  it("can run against a single account's share", () => {
    const rows = [
      { total: 3000, byAccount: { cash: 1000, scb: 2000 } as Record<string, number> },
      { total: 500, byAccount: { cash: 500 } as Record<string, number> },
    ];
    const res = withRunningBalance(rows, 4500, (r) => r.byAccount.cash ?? 0);
    expect(res.map((r) => [r.amount, r.balanceAfter])).toEqual([
      [1000, 3500],
      [500, 3000],
    ]);
  });
});

describe("account type balances", () => {
  const txns = [
    { id: "1", date: "2026-12-02", description: "Rent", account_id: "scb", type: "expense" as const, amount: 15000, category: "Rent", is_transfer: false },
    { id: "2", date: "2026-12-05", description: "Salary", account_id: "scb", type: "income" as const, amount: 50000, category: "Salary", is_transfer: false },
    { id: "3", date: "2026-12-03", description: "Lunch", account_id: "bkash", type: "expense" as const, amount: 300, category: "Food", is_transfer: false },
    { id: "4", date: "2026-12-04", description: "Top up", account_id: "nagad", type: "expense" as const, amount: 200, category: "Recharge", is_transfer: false },
    { id: "5", date: "2026-12-06", description: "Move", account_id: "scb", type: "expense" as const, amount: 1000, category: "Transfer", is_transfer: true },
    { id: "6", date: "2026-12-06", description: "Move", account_id: "cash", type: "income" as const, amount: 1000, category: "Transfer", is_transfer: true },
  ];
  const openings = { scb: 75000, bkash: 1000, nagad: 500, cash: 4500 };

  it("rolls accounts up by type from the month's beginning balance", () => {
    const res = buildAccountTypeBalances(buildExpenseBreakdown(accounts, txns, openings));
    expect(res.map((r) => r.type)).toEqual(["bank", "mobile", "cash"]);
    const [bank, mobile, cash] = res;
    expect(bank).toMatchObject({ begin: 74000, income: 50000, expense: 15000, current: 109000 });
    expect(mobile).toMatchObject({ begin: 1500, income: 0, expense: 500, current: 1000 });
    expect(mobile.accounts).toEqual(["bKash", "Nagad"]);
    expect(cash).toMatchObject({ begin: 5500, current: 5500 });
  });

  it("lists each type's income and expenses newest first, without transfers", () => {
    const res = buildAccountTypeEntries(txns, accounts);
    expect(res.bank?.map((e) => e.id)).toEqual(["2", "1"]);
    expect(res.mobile?.map((e) => e.id)).toEqual(["4", "3"]);
    expect(res.cash).toBeUndefined();
  });
});
