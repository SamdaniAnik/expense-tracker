import { describe, it, expect } from "vitest";
import { buildExpenseBreakdown } from "./expense-breakdown";

const accounts = [
  { id: "bkash", name: "bKash", type: "mobile" as const, archived: false, sort_order: 2 },
  { id: "scb", name: "Standard Chartered Bank", type: "bank" as const, archived: false, sort_order: 1 },
  { id: "nagad", name: "Nagad", type: "mobile" as const, archived: false, sort_order: 3 },
  { id: "cash", name: "Cash in hand", type: "cash" as const, archived: false, sort_order: 4 },
  { id: "old", name: "Old Bank", type: "bank" as const, archived: true, sort_order: 5 },
];

describe("buildExpenseBreakdown", () => {
  it("groups expenses by category and account in SCB, Cash in hand, bKash, Nagad order", () => {
    const txns = [
      { account_id: "scb", type: "expense" as const, amount: 15000, category: "Rent", is_transfer: false },
      { account_id: "cash", type: "expense" as const, amount: 1200.5, category: "Food", is_transfer: false },
      { account_id: "bkash", type: "expense" as const, amount: 800.25, category: "food", is_transfer: false },
      { account_id: "nagad", type: "expense" as const, amount: 250, category: "Mobile recharge", is_transfer: false },
      { account_id: "scb", type: "expense" as const, amount: 500, category: null, is_transfer: false },
      // Excluded rows: income, transfer, adjustment
      { account_id: "scb", type: "income" as const, amount: 50000, category: "Salary", is_transfer: false },
      { account_id: "scb", type: "expense" as const, amount: 3000, category: "Transfer", is_transfer: true },
      { account_id: "cash", type: "expense" as const, amount: 100, category: "Adjustment", is_transfer: false },
    ];

    const res = buildExpenseBreakdown(accounts, txns);

    expect(res.total).toBe(17750.75);
    expect(res.totalCount).toBe(5);

    // Excludes archived "Old Bank" with 0 expenses, orders SCB, Cash in hand, bKash, Nagad
    expect(res.accounts.map((a) => a.shortName)).toEqual([
      "SCB",
      "Cash in hand",
      "bKash",
      "Nagad",
    ]);

    expect(res.accounts.map((a) => ({ short: a.shortName, total: a.total, count: a.count }))).toEqual([
      { short: "SCB", total: 15500, count: 2 },
      { short: "Cash in hand", total: 1200.5, count: 1 },
      { short: "bKash", total: 800.25, count: 1 },
      { short: "Nagad", total: 250, count: 1 },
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
    expect(res.accounts.map((a) => a.id)).toEqual(["scb", "cash", "bkash", "nagad", "old"]);
    expect(res.accounts.find((a) => a.id === "nagad")?.total).toBe(0);
    expect(res.accounts.find((a) => a.id === "old")?.total).toBe(400);
  });

  it("handles empty transactions cleanly", () => {
    const res = buildExpenseBreakdown(accounts, []);
    expect(res.total).toBe(0);
    expect(res.totalCount).toBe(0);
    expect(res.rows).toEqual([]);
    expect(res.accounts.every((a) => a.total === 0 && a.pct === 0)).toBe(true);
  });
});
