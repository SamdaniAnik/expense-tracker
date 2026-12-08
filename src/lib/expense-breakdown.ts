import { accountKeyFromName } from "./account-key";
import { fromCents, toCents } from "./money";
import type { Account, Transaction } from "./types";

export interface ExpenseBreakdownAccount {
  id: string;
  name: string;
  shortName: string;
  key: string;
  total: number;
  pct: number;
  count: number;
}

export interface ExpenseBreakdownRow {
  category: string;
  total: number;
  pct: number;
  count: number;
  byAccount: Record<string, number>;
  /** True when every transaction in this row had an explicit category string. */
  filterableCategory: boolean;
}

export interface ExpenseBreakdown {
  accounts: ExpenseBreakdownAccount[];
  rows: ExpenseBreakdownRow[];
  total: number;
  totalCount: number;
}

const KEY_ORDER: Record<string, number> = {
  SCB: 0,
  CASH: 1,
  BKASH: 2,
  NAGAD: 3,
};

const KEY_SHORT_NAME: Record<string, string> = {
  SCB: "SCB",
  CASH: "Cash in hand",
  BKASH: "bKash",
  NAGAD: "Nagad",
};

export function shortAccountLabel(name: string): string {
  const key = accountKeyFromName(name);
  return (key && KEY_SHORT_NAME[key]) || name;
}

/**
 * Group a month's expense transactions by category ("expense type") and account
 * (SCB, Cash in hand, bKash, Nagad, plus any other active/used accounts).
 * Excludes inter-account transfers and reconciliation Adjustments.
 */
export function buildExpenseBreakdown(
  accounts: Pick<Account, "id" | "name" | "type" | "archived" | "sort_order">[],
  txns: Pick<Transaction, "account_id" | "type" | "amount" | "category" | "is_transfer">[],
): ExpenseBreakdown {
  const expenseTxns = txns.filter((t) => {
    if (t.type !== "expense") return false;
    if (t.is_transfer) return false;
    if ((t.category ?? "").trim().toLowerCase() === "adjustment") return false;
    return toCents(Number(t.amount) || 0) > 0;
  });

  const usedAccountIds = new Set(expenseTxns.map((t) => t.account_id));

  const includedAccounts = accounts
    .filter((a) => !a.archived || usedAccountIds.has(a.id))
    .sort((a, b) => {
      const ka = accountKeyFromName(a.name);
      const kb = accountKeyFromName(b.name);
      const oa = ka in KEY_ORDER ? KEY_ORDER[ka] : 10;
      const ob = kb in KEY_ORDER ? KEY_ORDER[kb] : 10;
      if (oa !== ob) return oa - ob;
      if (a.sort_order !== b.sort_order) return a.sort_order - b.sort_order;
      return a.name.localeCompare(b.name);
    });

  const accountTotalsCents = new Map<string, number>();
  const accountCounts = new Map<string, number>();

  interface CatAcc {
    display: string;
    totalCents: number;
    count: number;
    byAccountCents: Map<string, number>;
    hasUncategorized: boolean;
  }

  const byCat = new Map<string, CatAcc>();
  let grandTotalCents = 0;

  for (const t of expenseTxns) {
    const cents = toCents(Number(t.amount) || 0);
    if (cents <= 0) continue;

    grandTotalCents += cents;
    accountTotalsCents.set(
      t.account_id,
      (accountTotalsCents.get(t.account_id) ?? 0) + cents,
    );
    accountCounts.set(t.account_id, (accountCounts.get(t.account_id) ?? 0) + 1);

    const rawCat = (t.category ?? "").trim();
    const display = rawCat || "Other";
    const key = display.toLowerCase();

    let entry = byCat.get(key);
    if (!entry) {
      entry = {
        display,
        totalCents: 0,
        count: 0,
        byAccountCents: new Map<string, number>(),
        hasUncategorized: false,
      };
      byCat.set(key, entry);
    } else if (rawCat && entry.display === entry.display.toLowerCase() && rawCat !== rawCat.toLowerCase()) {
      entry.display = rawCat;
    }

    if (!rawCat) entry.hasUncategorized = true;
    entry.totalCents += cents;
    entry.count += 1;
    entry.byAccountCents.set(
      t.account_id,
      (entry.byAccountCents.get(t.account_id) ?? 0) + cents,
    );
  }

  const accountsOut: ExpenseBreakdownAccount[] = includedAccounts.map((a) => {
    const cents = accountTotalsCents.get(a.id) ?? 0;
    const pct =
      grandTotalCents > 0
        ? Math.round((cents / grandTotalCents) * 1000) / 10
        : 0;
    return {
      id: a.id,
      name: a.name,
      shortName: shortAccountLabel(a.name),
      key: accountKeyFromName(a.name),
      total: fromCents(cents),
      pct,
      count: accountCounts.get(a.id) ?? 0,
    };
  });

  const rows: ExpenseBreakdownRow[] = [...byCat.values()]
    .sort((a, b) => b.totalCents - a.totalCents || a.display.localeCompare(b.display))
    .map((c) => {
      const byAccount: Record<string, number> = {};
      for (const a of includedAccounts) {
        const ac = c.byAccountCents.get(a.id) ?? 0;
        if (ac > 0) byAccount[a.id] = fromCents(ac);
      }
      const pct =
        grandTotalCents > 0
          ? Math.round((c.totalCents / grandTotalCents) * 1000) / 10
          : 0;
      return {
        category: c.display,
        total: fromCents(c.totalCents),
        pct,
        count: c.count,
        byAccount,
        filterableCategory: !c.hasUncategorized,
      };
    });

  return {
    accounts: accountsOut,
    rows,
    total: fromCents(grandTotalCents),
    totalCount: expenseTxns.length,
  };
}
