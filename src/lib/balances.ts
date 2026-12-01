import type { Account, MonthOpeningBalance, Transaction } from "./types";
import { toCents, fromCents } from "./money";
import { accountKeyFromName } from "./account-key";
import type { MonthSummary } from "./month-summaries";

/** Signed cents delta of a transaction: income adds, expense subtracts. */
function signedCents(t: Pick<Transaction, "type" | "amount">): number {
  const p = toCents(t.amount);
  return t.type === "income" ? p : -p;
}

/** Balance of one account = opening balance + all its transactions.
 * Can be negative (overspend). */
export function accountBalance(
  account: Pick<Account, "id" | "opening_balance">,
  txns: Pick<Transaction, "account_id" | "type" | "amount">[],
): number {
  let cents = toCents(account.opening_balance);
  for (const t of txns) {
    if (t.account_id === account.id) cents += signedCents(t);
  }
  return fromCents(cents);
}

/** Sum of every account's balance. */
export function overallBalance(
  accounts: Pick<Account, "id" | "opening_balance">[],
  txns: Pick<Transaction, "account_id" | "type" | "amount">[],
): number {
  let cents = 0;
  for (const a of accounts) cents += toCents(accountBalance(a, txns));
  return fromCents(cents);
}

export interface MonthTotals {
  income: number;
  expense: number;
  net: number;
}

/** Income, expense and net for a given year + month (month is 1-12). */
export function monthTotals(
  txns: Pick<Transaction, "date" | "type" | "amount">[],
  year: number,
  month: number,
): MonthTotals {
  let incomeP = 0;
  let expenseP = 0;
  const prefix = `${year}-${String(month).padStart(2, "0")}`;
  for (const t of txns) {
    if (!t.date.startsWith(prefix)) continue;
    if (t.type === "income") incomeP += toCents(t.amount);
    else expenseP += toCents(t.amount);
  }
  const income = fromCents(incomeP);
  const expense = fromCents(expenseP);
  return { income, expense, net: fromCents(incomeP - expenseP) };
}

/** Total income and expense across all transactions. */
export function totals(
  txns: Pick<Transaction, "type" | "amount">[],
): MonthTotals {
  let incomeP = 0;
  let expenseP = 0;
  for (const t of txns) {
    if (t.type === "income") incomeP += toCents(t.amount);
    else expenseP += toCents(t.amount);
  }
  return {
    income: fromCents(incomeP),
    expense: fromCents(expenseP),
    net: fromCents(incomeP - expenseP),
  };
}

/** Day before YYYY-MM-01, as ISO date. */
export function dayBeforeMonth(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1, 0)); // day 0 of this month = last day of prev
  return d.toISOString().slice(0, 10);
}

/** Last day of YYYY-MM. */
export function lastDayOfMonth(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m, 0));
  return d.toISOString().slice(0, 10);
}

/** Overall balance using openings started by `asOfDate` + txns on/before it. */
export function overallBalanceAsOf(
  accounts: Pick<Account, "id" | "opening_balance" | "opening_date">[],
  txns: Pick<Transaction, "account_id" | "type" | "amount" | "date">[],
  asOfDate: string,
): number {
  let cents = 0;
  for (const a of accounts) {
    if (a.opening_date > asOfDate) continue;
    cents += toCents(a.opening_balance);
  }
  for (const t of txns) {
    if (t.date <= asOfDate) cents += signedCents(t);
  }
  return fromCents(cents);
}

/** Balance of one account as of a date (inclusive). */
export function accountBalanceAsOf(
  account: Pick<Account, "id" | "opening_balance" | "opening_date">,
  txns: Pick<Transaction, "account_id" | "type" | "amount" | "date">[],
  asOfDate: string,
): number {
  if (account.opening_date > asOfDate) return 0;
  let cents = toCents(account.opening_balance);
  for (const t of txns) {
    if (t.account_id === account.id && t.date <= asOfDate) {
      cents += signedCents(t);
    }
  }
  return fromCents(cents);
}

/**
 * Excel-style running overall balance through ordered rows.
 * `startCents` is the overall balance *before* the first row.
 */
export function runningOverallBalances(
  startCents: number,
  txns: Pick<Transaction, "type" | "amount">[],
): number[] {
  let cents = startCents;
  return txns.map((t) => {
    cents += signedCents(t);
    return fromCents(cents);
  });
}

/** Opening overall for YYYY-MM (Excel summary cell next to income/expense). */
export function monthOpeningOverall(
  accounts: Pick<Account, "opening_balance" | "opening_date">[],
  txns: Pick<Transaction, "date" | "type" | "amount">[],
  ym: string,
): number {
  const monthStart = `${ym}-01`;
  let cents = 0;
  for (const a of accounts) {
    if (a.opening_date <= monthStart) cents += toCents(a.opening_balance);
  }
  for (const t of txns) {
    if (t.date < monthStart) cents += signedCents(t);
  }
  return fromCents(cents);
}

/**
 * Excel month figures:
 * Total balance (yellow) = sum(starting balances of all accounts) + income − expense
 *
 * Prefers values captured from the Google Sheet (Beginning Balance rows + footer).
 * Falls back to reconstructing from openings + prior transactions.
 */
export function excelMonthSummary(
  accounts: Pick<Account, "opening_balance" | "opening_date">[],
  txns: Pick<Transaction, "date" | "type" | "amount">[],
  ym: string,
  sheet?: { opening: number; income: number; expense: number; closing: number } | null,
): { opening: number; income: number; expense: number; closing: number; source: "excel" | "computed" } {
  const [y, m] = ym.split("-").map(Number);
  const computed = monthTotals(txns, y, m);

  if (sheet && (sheet.opening || sheet.income || sheet.expense)) {
    // Prefer live income/expense from DB when present; opening always from Excel begins.
    const income = computed.income || sheet.income;
    const expense = computed.expense || sheet.expense;
    const opening = sheet.opening;
    const closing = fromCents(toCents(opening) + toCents(income) - toCents(expense));
    return { opening, income, expense, closing, source: "excel" };
  }

  const opening = monthOpeningOverall(accounts, txns, ym);
  const closing = fromCents(
    toCents(opening) + toCents(computed.income) - toCents(computed.expense),
  );
  return {
    opening,
    income: computed.income,
    expense: computed.expense,
    closing,
    source: "computed",
  };
}

export type AccountOpeningMap = Record<string, number>;
export type MonthOverrideMap = Record<string, AccountOpeningMap>;

export interface ResolvedMonth {
  ym: string;
  opening: number;
  income: number;
  expense: number;
  closing: number;
  accountOpenings: AccountOpeningMap;
  accountClosings: AccountOpeningMap;
  isOverridden: boolean;
  autoAccountOpenings: AccountOpeningMap;
  autoOpening: number;
  source: "override" | "rollover" | "excel" | "computed";
}

/** Shift a YYYY-MM string by `delta` calendar months. */
export function shiftMonthYm(ym: string, delta: number): string {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** First day of the month following `ym` (exclusive upper bound for queries). */
export function nextMonthStart(ym: string): string {
  return `${shiftMonthYm(ym, 1)}-01`;
}

/** Index DB rows into `{ [month]: { [account_id]: balance } }`. */
export function toOverrideMap(
  rows: Pick<MonthOpeningBalance, "month" | "account_id" | "balance">[],
): MonthOverrideMap {
  const map: MonthOverrideMap = {};
  for (const r of rows) {
    if (!r.month || !r.account_id) continue;
    (map[r.month] ??= {})[r.account_id] = Number(r.balance) || 0;
  }
  return map;
}

function sheetMatchedAccountIds(
  accounts: Pick<Account, "id" | "name" | "opening_date">[],
  mEnd: string,
  sheet: MonthSummary | null | undefined,
): Set<string> {
  const matched = new Set<string>();
  if (!sheet?.accounts) return matched;
  for (const a of accounts) {
    if (a.opening_date > mEnd) continue;
    const key = accountKeyFromName(a.name);
    if (key && typeof sheet.accounts[key] === "number") {
      matched.add(a.id);
    }
  }
  return matched;
}

function hasFullOverride(
  accounts: Pick<Account, "id" | "opening_date">[],
  mEnd: string,
  override: AccountOpeningMap | undefined,
): boolean {
  if (!override) return false;
  const openAccounts = accounts.filter((a) => a.opening_date <= mEnd);
  if (openAccounts.length === 0) return Object.keys(override).length > 0;
  return openAccounts.every((a) => typeof override[a.id] === "number");
}

/**
 * Earliest YYYY-MM needed to compute `targetYm` accurately.
 * Anchors at the latest matching Excel sheet month `<= targetYm` (unless an earlier
 * sheet month was overridden without a subsequent full override), or the earliest
 * account opening / override month when no Excel sheet matches.
 */
export function resolveAnchorMonth(
  targetYm: string,
  accounts: Pick<Account, "id" | "name" | "opening_date">[],
  overrides: MonthOverrideMap = {},
  sheets: Record<string, MonthSummary> = {},
): string {
  const sheetMonths = Object.keys(sheets)
    .filter((m) => m <= targetYm && sheetMatchedAccountIds(accounts, lastDayOfMonth(m), sheets[m]).size > 0)
    .sort();

  const latestSheet = sheetMonths[sheetMonths.length - 1] ?? null;

  if (latestSheet) {
    if (hasFullOverride(accounts, lastDayOfMonth(latestSheet), overrides[latestSheet])) {
      return latestSheet;
    }
    const earlierOverride = Object.keys(overrides)
      .filter((m) => m < latestSheet && Object.keys(overrides[m] ?? {}).length > 0)
      .sort()[0];
    if (earlierOverride) {
      // Find the sheet month at or before earliest override, or earliest override itself
      const priorSheet = sheetMonths.filter((m) => m <= earlierOverride).pop();
      return priorSheet ?? earlierOverride;
    }
    return latestSheet;
  }

  let earliest = targetYm;
  for (const a of accounts) {
    const ym = a.opening_date.slice(0, 7);
    if (/^\d{4}-\d{2}$/.test(ym) && ym < earliest) earliest = ym;
  }
  for (const m of Object.keys(overrides)) {
    if (/^\d{4}-\d{2}$/.test(m) && Object.keys(overrides[m] ?? {}).length > 0 && m < earliest) {
      earliest = m;
    }
  }
  return earliest;
}

/**
 * Resolve every month from the anchor month through `targetYm` (inclusive).
 * Each month's default beginning balance rolls over from last month's closing balance
 * (per account and overall), while honoring any user-modified beginning balances.
 */
export function resolveMonthChain(
  targetYm: string,
  accounts: Pick<Account, "id" | "name" | "opening_balance" | "opening_date">[],
  txns: Pick<Transaction, "account_id" | "date" | "type" | "amount">[],
  overrides: MonthOverrideMap = {},
  sheets: Record<string, MonthSummary> = {},
): ResolvedMonth[] {
  const startYm = resolveAnchorMonth(targetYm, accounts, overrides, sheets);

  const txnsByMonth = new Map<string, Pick<Transaction, "account_id" | "date" | "type" | "amount">[]>();
  for (const t of txns) {
    const ym = t.date.slice(0, 7);
    if (ym < startYm || ym > targetYm) continue;
    let arr = txnsByMonth.get(ym);
    if (!arr) {
      arr = [];
      txnsByMonth.set(ym, arr);
    }
    arr.push(t);
  }

  const out: ResolvedMonth[] = [];
  let prevAccountClosings: AccountOpeningMap = {};
  let hasPriorMonth = false;
  let chainedFromOverride = false;

  for (let m = startYm; m <= targetYm; m = shiftMonthYm(m, 1)) {
    const [y, mon] = m.split("-").map(Number);
    const mStart = `${m}-01`;
    const mEnd = lastDayOfMonth(m);
    const mTxns = txnsByMonth.get(m) ?? [];
    const mSheet = sheets[m] ?? null;
    const mOverride = overrides[m];
    const isOverridden = Boolean(mOverride && Object.keys(mOverride).length > 0);

    const matchedIds = sheetMatchedAccountIds(accounts, mEnd, mSheet);
    const sheetApplies = Boolean(mSheet && !chainedFromOverride && matchedIds.size > 0);

    const autoAccountOpenings: AccountOpeningMap = {};
    for (const a of accounts) {
      if (sheetApplies) {
        if (a.opening_date > mEnd) {
          autoAccountOpenings[a.id] = 0;
        } else if (matchedIds.has(a.id)) {
          const key = accountKeyFromName(a.name);
          autoAccountOpenings[a.id] = mSheet!.accounts![key]!;
        } else if (a.opening_date >= mStart && a.opening_date <= mEnd) {
          autoAccountOpenings[a.id] = a.opening_balance;
        } else {
          autoAccountOpenings[a.id] = 0;
        }
      } else if (hasPriorMonth) {
        if (a.opening_date > mEnd) {
          autoAccountOpenings[a.id] = 0;
        } else if (a.opening_date >= mStart && a.opening_date <= mEnd) {
          autoAccountOpenings[a.id] = fromCents(
            toCents(prevAccountClosings[a.id] ?? 0) + toCents(a.opening_balance),
          );
        } else {
          autoAccountOpenings[a.id] = prevAccountClosings[a.id] ?? 0;
        }
      } else {
        autoAccountOpenings[a.id] = a.opening_date <= mEnd ? a.opening_balance : 0;
      }
    }

    const accountOpenings: AccountOpeningMap = {};
    let openingCents = 0;
    let autoOpeningCents = 0;
    for (const a of accounts) {
      const autoVal = autoAccountOpenings[a.id] ?? 0;
      const val = mOverride && typeof mOverride[a.id] === "number" ? mOverride[a.id] : autoVal;
      accountOpenings[a.id] = val;
      autoOpeningCents += toCents(autoVal);
      openingCents += toCents(val);
    }
    const opening = fromCents(openingCents);
    const autoOpening = fromCents(autoOpeningCents);

    const computed = monthTotals(mTxns, y, mon);
    const useSheetFlow =
      mTxns.length === 0 &&
      sheetApplies &&
      !isOverridden &&
      Boolean(mSheet!.income || mSheet!.expense);
    const income = useSheetFlow ? mSheet!.income : computed.income;
    const expense = useSheetFlow ? mSheet!.expense : computed.expense;
    const closingCents = openingCents + toCents(income) - toCents(expense);
    const closing = fromCents(closingCents);

    const acctNetCents = new Map<string, number>();
    for (const t of mTxns) {
      acctNetCents.set(t.account_id, (acctNetCents.get(t.account_id) ?? 0) + signedCents(t));
    }

    const accountClosings: AccountOpeningMap = {};
    let closingSumCents = 0;
    for (const a of accounts) {
      const c = toCents(accountOpenings[a.id]) + (acctNetCents.get(a.id) ?? 0);
      accountClosings[a.id] = fromCents(c);
      closingSumCents += c;
    }

    if (useSheetFlow && closingSumCents !== closingCents) {
      const firstMatched = accounts.find((a) => matchedIds.has(a.id));
      if (firstMatched) {
        accountClosings[firstMatched.id] = fromCents(
          toCents(accountClosings[firstMatched.id]) + (closingCents - closingSumCents),
        );
      }
    }

    const source: ResolvedMonth["source"] = isOverridden
      ? "override"
      : sheetApplies
        ? "excel"
        : hasPriorMonth
          ? "rollover"
          : "computed";

    out.push({
      ym: m,
      opening,
      income,
      expense,
      closing,
      accountOpenings,
      accountClosings,
      isOverridden,
      autoAccountOpenings,
      autoOpening,
      source,
    });

    prevAccountClosings = accountClosings;
    hasPriorMonth = true;
    chainedFromOverride = chainedFromOverride || isOverridden;
  }

  return out;
}

/** Resolve a single target month (with automatic rollover from prior months + user overrides). */
export function resolveMonthSummary(
  targetYm: string,
  accounts: Pick<Account, "id" | "name" | "opening_balance" | "opening_date">[],
  txns: Pick<Transaction, "account_id" | "date" | "type" | "amount">[],
  overrides: MonthOverrideMap = {},
  sheets: Record<string, MonthSummary> = {},
): ResolvedMonth {
  const chain = resolveMonthChain(targetYm, accounts, txns, overrides, sheets);
  return chain[chain.length - 1];
}
