import Link from "next/link";
import {
  getAccounts,
  getMonthOpeningBalances,
  getTransactionsInRange,
} from "@/lib/data";
import {
  nextMonthStart,
  resolveAnchorMonth,
  resolveMonthChain,
  toOverrideMap,
} from "@/lib/balances";
import { toCents, fromCents, formatBDT } from "@/lib/money";
import { buildExpenseBreakdown, buildExpenseTypeEntries } from "@/lib/expense-breakdown";
import { Empty, SectionTitle, StatTile } from "@/components/ui";
import { BalanceLine, IncomeExpenseBars, CategoryBars } from "@/components/charts/Charts";
import { AccountFlowTable, NamedValueTable } from "@/components/SimpleDataTable";
import ExpenseTypeBalances from "@/components/ExpenseTypeBalances";
import type { Transaction } from "@/lib/types";
import {
  getAllExcelMonthSummaries,
  getExcelBalanceSeries,
  getExcelYears,
} from "@/lib/month-summaries";

function monthKey(date: string) {
  return date.slice(0, 7);
}
function shortMonth(ym: string) {
  return new Date(ym + "-01T00:00:00").toLocaleDateString("en-GB", {
    month: "short",
    year: "2-digit",
  });
}

function sumYear(txns: Transaction[]) {
  let incomeP = 0;
  let expenseP = 0;
  for (const t of txns) {
    const p = toCents(t.amount);
    if (t.type === "income") incomeP += p;
    else expenseP += p;
  }
  return { incomeP, expenseP };
}

export default async function InsightsPage({
  searchParams,
}: {
  searchParams: Promise<{ y?: string }>;
}) {
  const sp = await searchParams;
  const years = getExcelYears();
  const year =
    sp.y && /^\d{4}$/.test(sp.y) ? sp.y : String(years[0] ?? new Date().getFullYear());
  const prevYear = String(Number(year) - 1);

  const now = new Date();
  const nowYm = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const nowMonthLabel = new Date(nowYm + "-01T00:00:00").toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
  });
  const [accounts, yearTxns, prevTxns, overrideRows] = await Promise.all([
    getAccounts(),
    getTransactionsInRange(`${year}-01-01`, `${Number(year) + 1}-01-01`),
    getTransactionsInRange(`${prevYear}-01-01`, `${year}-01-01`),
    getMonthOpeningBalances(),
  ]);

  const activeAccounts = accounts.filter((a) => !a.archived);
  const sheets = getAllExcelMonthSummaries();
  const overrides = toOverrideMap(overrideRows);
  const anchorYm = resolveAnchorMonth(nowYm, activeAccounts, overrides, sheets);
  const chainTxns =
    anchorYm.slice(0, 4) === year && nowYm.slice(0, 4) === year
      ? yearTxns
      : anchorYm.slice(0, 4) === prevYear && nowYm.slice(0, 4) === year
        ? [...prevTxns, ...yearTxns]
        : await getTransactionsInRange(`${anchorYm}-01`, nextMonthStart(nowYm));
  const resolvedChain =
    activeAccounts.length > 0
      ? resolveMonthChain(nowYm, activeAccounts, chainTxns, overrides, sheets)
      : [];

  if (yearTxns.length === 0 && prevTxns.length === 0) {
    return (
      <div>
        <h1 className="mb-4 text-xl font-bold">Reports</h1>
        <Empty>Add some transactions to see reports.</Empty>
      </div>
    );
  }

  const byMonth = new Map<string, { income: number; expense: number }>();
  const catP = new Map<string, number>();
  const acctExp = new Map<string, number>();
  const acctInc = new Map<string, number>();
  const descExp = new Map<string, number>();

  let yearIncomeP = 0;
  let yearExpenseP = 0;

  for (const t of yearTxns) {
    if (t.is_transfer) continue;
    const k = monthKey(t.date);
    const p = toCents(t.amount);
    if (t.type === "income") {
      yearIncomeP += p;
      acctInc.set(t.account_id, (acctInc.get(t.account_id) ?? 0) + p);
    } else {
      yearExpenseP += p;
      acctExp.set(t.account_id, (acctExp.get(t.account_id) ?? 0) + p);
    }

    if (t.category === "Adjustment") continue;
    const cur = byMonth.get(k) ?? { income: 0, expense: 0 };
    if (t.type === "income") cur.income += p;
    else {
      cur.expense += p;
      const c = t.category || "Other";
      catP.set(c, (catP.get(c) ?? 0) + p);
      const d = (t.description || "Other").trim() || "Other";
      descExp.set(d, (descExp.get(d) ?? 0) + p);
    }
    byMonth.set(k, cur);
  }

  const { incomeP: prevIncomeP, expenseP: prevExpenseP } = sumYear(prevTxns);

  const monthsReal = [...byMonth.keys()].sort();
  const ie = monthsReal.map((m) => {
    const v = byMonth.get(m)!;
    return {
      month: shortMonth(m),
      income: fromCents(v.income),
      expense: fromCents(v.expense),
    };
  });

  const seriesMap = new Map<string, number>(
    getExcelBalanceSeries(24).map((r) => [r.ym, r.closing]),
  );
  for (const r of resolvedChain) {
    seriesMap.set(r.ym, r.closing);
  }
  const balance = [...seriesMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-24)
    .map(([ym, closing]) => ({
      month: shortMonth(ym),
      balance: closing,
    }));

  const cats = [...catP.entries()]
    .map(([name, p]) => ({ name, value: fromCents(p) }))
    .sort((a, b) => b.value - a.value);
  const topCats = cats.slice(0, 8);
  const rest = cats.slice(8).reduce((s, c) => s + c.value, 0);
  if (rest > 0) topCats.push({ name: "Other", value: rest });

  const topDesc = [...descExp.entries()]
    .map(([name, p]) => ({ name, value: fromCents(p) }))
    .sort((a, b) => b.value - a.value)
    .slice(0, 10);

  const byAccount = accounts
    .map((a) => ({
      name: a.name,
      income: fromCents(acctInc.get(a.id) ?? 0),
      expense: fromCents(acctExp.get(a.id) ?? 0),
    }))
    .filter((r) => r.income > 0 || r.expense > 0);

  const income = fromCents(yearIncomeP);
  const expense = fromCents(yearExpenseP);
  const net = fromCents(yearIncomeP - yearExpenseP);
  const savingsRate = income > 0 ? Math.round(((income - expense) / income) * 1000) / 10 : 0;
  const avgExpense =
    monthsReal.length > 0 ? fromCents(Math.round(yearExpenseP / monthsReal.length)) : 0;

  const prevNet = fromCents(prevIncomeP - prevExpenseP);
  const netDelta = net - prevNet;

  const nowMonthTxns = chainTxns.filter((t) => t.date.startsWith(nowYm));
  const nowSummary = resolvedChain[resolvedChain.length - 1];
  const nowExpenseBreakdown = buildExpenseBreakdown(
    accounts,
    nowMonthTxns,
    nowSummary?.accountOpenings,
    nowSummary?.accountClosings,
  );

  return (
    <div>
      <div className="mb-5 flex flex-col gap-3 rise sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--primary)]">Insights</p>
          <h1 className="mt-1 text-3xl font-extrabold tracking-tight">Reports</h1>
          <p className="mt-0.5 text-sm text-[var(--muted)]">
            {yearTxns.length.toLocaleString()} transactions in {year}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex flex-wrap gap-1">
            {years.slice(0, 8).map((y) => {
              const activeYear = String(y) === year;
              return (
                <Link
                  key={y}
                  href={`/insights?y=${y}`}
                  className="rounded-lg px-2.5 py-1.5 text-xs font-bold transition-colors"
                  style={{
                    background: activeYear ? "var(--grad-primary)" : "var(--surface)",
                    color: activeYear ? "#fff" : "var(--text)",
                    border: "1px solid var(--border)",
                    boxShadow: activeYear ? "var(--shadow-primary)" : "none",
                  }}
                >
                  {y}
                </Link>
              );
            })}
          </div>
          <a href={`/api/export?y=${year}`} className="btn btn-ghost text-sm">
            Export CSV
          </a>
        </div>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label={`${year} income`} value={income} tone="income" />
        <StatTile label={`${year} expense`} value={expense} tone="expense" />
        <StatTile label={`${year} net`} value={net} tone={net < 0 ? "expense" : "income"} />
        <div className="card card-hover relative overflow-hidden p-3.5 pl-4">
          <span
            className="absolute inset-y-0 left-0 w-1"
            style={{ background: savingsRate < 0 ? "var(--expense)" : "var(--income)" }}
            aria-hidden
          />
          <div className="text-xs font-semibold text-[var(--muted)]">Savings rate</div>
          <div
            className="mt-1 text-lg font-extrabold tabular-nums"
            style={{ color: savingsRate < 0 ? "var(--expense)" : "var(--income)" }}
          >
            {savingsRate}%
          </div>
          <div className="text-[0.65rem] text-[var(--faint)]">
            vs {prevYear} net {netDelta >= 0 ? "+" : ""}
            {formatBDT(netDelta)}
          </div>
        </div>
      </div>

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <div className="card card-hover p-4">
          <p className="text-xs font-medium text-[var(--muted)]">Avg monthly expense</p>
          <p className="mt-1 text-xl font-extrabold tabular-nums">{formatBDT(avgExpense)}</p>
        </div>
        <div className="card card-hover p-4">
          <p className="text-xs font-medium text-[var(--muted)]">Active months</p>
          <p className="mt-1 text-xl font-extrabold tabular-nums">{monthsReal.length}</p>
        </div>
        <div className="card card-hover p-4">
          <p className="text-xs font-medium text-[var(--muted)]">{prevYear} expense</p>
          <p className="mt-1 text-xl font-extrabold tabular-nums">{formatBDT(fromCents(prevExpenseP))}</p>
        </div>
      </div>

      <SectionTitle
        action={
          <Link href={`/transactions?month=${nowYm}`} className="text-xs font-semibold text-[var(--primary)]">
            View expenses
          </Link>
        }
      >
        Current month · {nowMonthLabel}
      </SectionTitle>
      <div className="mb-6">
        <ExpenseTypeBalances
          data={nowExpenseBreakdown}
          entriesByType={buildExpenseTypeEntries(
            nowMonthTxns,
            new Map(accounts.map((a) => [a.id, a.name])),
          )}
          monthLabel={nowMonthLabel}
          className=""
        />
      </div>

      <SectionTitle>Balance over time</SectionTitle>
      <div className="card p-2">
        {balance.length === 0 ? (
          <Empty>No balance history.</Empty>
        ) : (
          <BalanceLine data={balance} />
        )}
      </div>

      <SectionTitle>Income vs expense · {year}</SectionTitle>
      <div className="card p-2">
        {ie.length === 0 ? (
          <Empty>No activity in {year}.</Empty>
        ) : (
          <IncomeExpenseBars data={ie} />
        )}
      </div>

      <div className="mt-2 grid gap-6 lg:grid-cols-2">
        <div>
          <SectionTitle>Top categories · {year}</SectionTitle>
          <div className="card p-2">
            {topCats.length === 0 ? (
              <Empty>No categorized expenses.</Empty>
            ) : (
              <CategoryBars data={topCats} />
            )}
          </div>
        </div>
        <div>
          <SectionTitle>By account · {year}</SectionTitle>
          {byAccount.length === 0 ? (
            <Empty>No account activity.</Empty>
          ) : (
            <AccountFlowTable rows={byAccount} />
          )}
        </div>
      </div>

      <SectionTitle>Largest expenses · {year}</SectionTitle>
      {topDesc.length === 0 ? (
        <Empty>No expenses.</Empty>
      ) : (
        <NamedValueTable rows={topDesc} valueLabel="Total" tone="expense" />
      )}

      <p className="mt-4 text-xs text-[var(--muted)]">
        Year-scoped query ({yearTxns.length.toLocaleString()} rows).{" "}
        <Link href={`/months`} className="font-semibold text-[var(--primary)]">
          Open month ledger
        </Link>
      </p>
    </div>
  );
}
