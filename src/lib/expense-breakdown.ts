import { accountKeyFromName } from "./account-key";
import { fromCents, toCents } from "./money";
import { ACCOUNT_TYPE_LABEL, type Account, type AccountType, type Transaction } from "./types";

export interface ExpenseBreakdownAccount {
  id: string;
  name: string;
  shortName: string;
  key: string;
  type: AccountType;
  /** Month's opening balance as recorded (before transfers). */
  opening: number;
  /** Net inter-account transfers: + received from another account, − sent to another account. */
  transferNet: number;
  /** Beginning balance used for the month = opening + transferNet. */
  begin: number;
  income: number;
  /** Categorized expenses (excluding transfers & adjustments) for this account. */
  total: number;
  /** Net reconciliation adjustments (category "Adjustment"). */
  adjustmentNet: number;
  /** Current balance = begin − total + income + adjustmentNet (or closing override). */
  current: number;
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
  openingTotal: number;
  /** Sum of every account's begin (opening + transfers). */
  beginTotal: number;
  incomeTotal: number;
  total: number;
  transferNetTotal: number;
  adjustmentNetTotal: number;
  currentTotal: number;
  hasOpeningBalances: boolean;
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

export interface RunningBalanceRow {
  /** Amount of this expense type (for the whole month or one account). */
  amount: number;
  /** Beginning balance minus this and every earlier row's amount. */
  balanceAfter: number;
  /** Per-account remaining balance after this row (only for accounts in `openingByAccount`). */
  balanceAfterByAccount: Record<string, number>;
}

/**
 * Walk expense-type rows in order, deducting each one from the month's
 * beginning balance: Begin − type1 = left, left − type2 = left, …
 * `amountOf` picks the row's amount (total or one account's share);
 * `byAccountOf` gives the per-account split so each account column can run too.
 */
export function withRunningBalance<T>(
  rows: T[],
  opening: number,
  amountOf: (row: T) => number,
  openingByAccount: Record<string, number> = {},
  byAccountOf: (row: T) => Record<string, number> = () => ({}),
): (T & RunningBalanceRow)[] {
  let leftCents = toCents(opening);
  const leftByAccount = new Map<string, number>(
    Object.entries(openingByAccount).map(([id, v]) => [id, toCents(v)]),
  );
  return rows.map((row) => {
    const amtCents = toCents(amountOf(row));
    leftCents -= amtCents;
    const split = byAccountOf(row);
    const balanceAfterByAccount: Record<string, number> = {};
    for (const [id, cur] of leftByAccount) {
      const next = cur - toCents(split[id] ?? 0);
      leftByAccount.set(id, next);
      balanceAfterByAccount[id] = fromCents(next);
    }
    return {
      ...row,
      amount: fromCents(amtCents),
      balanceAfter: fromCents(leftCents),
      balanceAfterByAccount,
    };
  });
}

export function shortAccountLabel(name: string): string {
  const key = accountKeyFromName(name);
  return (key && KEY_SHORT_NAME[key]) || name;
}

/**
 * Group a month's expense transactions by category ("expense type") and account
 * (SCB, Cash in hand, bKash, Nagad, plus any other active/used accounts), and
 * compute each account's current amount from the month's beginning balance.
 * Excludes inter-account transfers and reconciliation Adjustments from expense types.
 */
export function buildExpenseBreakdown(
  accounts: Pick<Account, "id" | "name" | "type" | "archived" | "sort_order">[],
  txns: Pick<Transaction, "account_id" | "type" | "amount" | "category" | "is_transfer">[],
  accountOpenings?: Record<string, number>,
  accountClosings?: Record<string, number>,
): ExpenseBreakdown {
  const isExcludedFlow = (
    t: Pick<Transaction, "category" | "is_transfer">,
  ) =>
    Boolean(t.is_transfer) ||
    (t.category ?? "").trim().toLowerCase() === "adjustment";

  const expenseTxns = txns.filter((t) => {
    if (t.type !== "expense") return false;
    if (isExcludedFlow(t)) return false;
    return toCents(Number(t.amount) || 0) > 0;
  });

  const usedAccountIds = new Set(txns.map((t) => t.account_id));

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

  const accountIncomeCents = new Map<string, number>();
  const accountExpenseCents = new Map<string, number>();
  const accountTransferNetCents = new Map<string, number>();
  const accountAdjustmentCents = new Map<string, number>();
  const accountCounts = new Map<string, number>();

  for (const t of txns) {
    const cents = toCents(Number(t.amount) || 0);
    if (cents <= 0) continue;
    const signed = t.type === "income" ? cents : -cents;
    if (isExcludedFlow(t)) {
      // Transfers move money into/out of the account's beginning balance;
      // reconciliation adjustments are tracked separately.
      const bucket = t.is_transfer ? accountTransferNetCents : accountAdjustmentCents;
      bucket.set(t.account_id, (bucket.get(t.account_id) ?? 0) + signed);
      continue;
    }
    if (t.type === "income") {
      accountIncomeCents.set(
        t.account_id,
        (accountIncomeCents.get(t.account_id) ?? 0) + cents,
      );
    }
  }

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
    accountExpenseCents.set(
      t.account_id,
      (accountExpenseCents.get(t.account_id) ?? 0) + cents,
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
    } else if (
      rawCat &&
      entry.display === entry.display.toLowerCase() &&
      rawCat !== rawCat.toLowerCase()
    ) {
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

  let openingTotalCents = 0;
  let incomeTotalCents = 0;
  let transferNetTotalCents = 0;
  let adjustmentTotalCents = 0;
  let beginTotalCents = 0;
  let currentTotalCents = 0;

  const accountsOut: ExpenseBreakdownAccount[] = includedAccounts.map((a) => {
    const openingCents = toCents(accountOpenings?.[a.id] ?? 0);
    const incCents = accountIncomeCents.get(a.id) ?? 0;
    const expCents = accountExpenseCents.get(a.id) ?? 0;
    const xferCents = accountTransferNetCents.get(a.id) ?? 0;
    const adjCents = accountAdjustmentCents.get(a.id) ?? 0;
    const beginCents = openingCents + xferCents;
    const computedCurrentCents = beginCents - expCents + incCents + adjCents;
    const currentCents =
      typeof accountClosings?.[a.id] === "number"
        ? toCents(accountClosings[a.id])
        : computedCurrentCents;

    openingTotalCents += openingCents;
    incomeTotalCents += incCents;
    transferNetTotalCents += xferCents;
    adjustmentTotalCents += adjCents;
    beginTotalCents += beginCents;
    currentTotalCents += currentCents;

    const pct =
      grandTotalCents > 0
        ? Math.round((expCents / grandTotalCents) * 1000) / 10
        : 0;
    return {
      id: a.id,
      name: a.name,
      shortName: shortAccountLabel(a.name),
      key: accountKeyFromName(a.name),
      type: a.type,
      opening: fromCents(openingCents),
      transferNet: fromCents(xferCents),
      begin: fromCents(beginCents),
      income: fromCents(incCents),
      total: fromCents(expCents),
      adjustmentNet: fromCents(adjCents),
      current: fromCents(currentCents),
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
    openingTotal: fromCents(openingTotalCents),
    beginTotal: fromCents(beginTotalCents),
    incomeTotal: fromCents(incomeTotalCents),
    total: fromCents(grandTotalCents),
    transferNetTotal: fromCents(transferNetTotalCents),
    adjustmentNetTotal: fromCents(adjustmentTotalCents),
    currentTotal: fromCents(currentTotalCents),
    hasOpeningBalances: Boolean(accountOpenings),
    totalCount: expenseTxns.length,
  };
}

export interface AccountTypeBalance {
  type: AccountType;
  label: string;
  /** Account names of this type, in breakdown order. */
  accounts: string[];
  /** Month's beginning balance (opening + transfers) for every account of this type. */
  begin: number;
  income: number;
  expense: number;
  adjustmentNet: number;
  /** Current balance up to date (begin + income − expense ± adjustments, or closing override). */
  current: number;
}

const ACCOUNT_TYPE_ORDER: AccountType[] = ["bank", "mobile", "cash"];

/** Roll a month's per-account breakdown up by account type (Bank, Mobile wallet, Cash). */
export function buildAccountTypeBalances(data: ExpenseBreakdown): AccountTypeBalance[] {
  const byType = new Map<AccountType, { names: string[]; b: number; i: number; e: number; a: number; c: number }>();
  for (const acc of data.accounts) {
    let g = byType.get(acc.type);
    if (!g) {
      g = { names: [], b: 0, i: 0, e: 0, a: 0, c: 0 };
      byType.set(acc.type, g);
    }
    g.names.push(acc.shortName);
    g.b += toCents(acc.begin);
    g.i += toCents(acc.income);
    g.e += toCents(acc.total);
    g.a += toCents(acc.adjustmentNet);
    g.c += toCents(acc.current);
  }
  return [...byType.entries()]
    .sort(([a], [b]) => ACCOUNT_TYPE_ORDER.indexOf(a) - ACCOUNT_TYPE_ORDER.indexOf(b))
    .map(([type, g]) => ({
      type,
      label: ACCOUNT_TYPE_LABEL[type] ?? type,
      accounts: g.names,
      begin: fromCents(g.b),
      income: fromCents(g.i),
      expense: fromCents(g.e),
      adjustmentNet: fromCents(g.a),
      current: fromCents(g.c),
    }));
}

export interface AccountTypeEntry {
  id: string;
  date: string;
  description: string;
  category: string;
  account: string;
  type: "income" | "expense";
  amount: number;
}

/**
 * A month's income and expense entries grouped by account type, newest first.
 * Inter-account transfers are left out (they are already in the beginning balance);
 * reconciliation Adjustments are kept, since they move the current balance.
 */
export function buildAccountTypeEntries(
  txns: Pick<
    Transaction,
    "id" | "date" | "description" | "account_id" | "type" | "amount" | "category" | "is_transfer"
  >[],
  accounts: Pick<Account, "id" | "name" | "type">[],
): Partial<Record<AccountType, AccountTypeEntry[]>> {
  const accById = new Map(accounts.map((a) => [a.id, a]));
  const out: Partial<Record<AccountType, AccountTypeEntry[]>> = {};
  for (const t of txns) {
    if (t.is_transfer) continue;
    const acc = accById.get(t.account_id);
    if (!acc) continue;
    const cents = toCents(Number(t.amount) || 0);
    if (cents <= 0) continue;
    (out[acc.type] ??= []).push({
      id: t.id,
      date: t.date,
      description: t.description || "",
      category: (t.category ?? "").trim(),
      account: shortAccountLabel(acc.name),
      type: t.type,
      amount: fromCents(cents),
    });
  }
  for (const list of Object.values(out)) {
    list!.sort((a, b) => b.date.localeCompare(a.date));
  }
  return out;
}
