import Link from "next/link";
import {
  getAccounts,
  getMonthOpeningBalances,
  getTransactionsInRange,
} from "@/lib/data";
import { formatBDT, toCents, fromCents } from "@/lib/money";
import {
  lastDayOfMonth,
  nextMonthStart,
  resolveAnchorMonth,
  resolveMonthSummary,
  shiftMonthYm,
  toOverrideMap,
} from "@/lib/balances";
import { getAllExcelMonthSummaries } from "@/lib/month-summaries";
import { buildExpenseBreakdown } from "@/lib/expense-breakdown";
import { StatTile, Empty } from "@/components/ui";
import MonthJump from "@/components/MonthJump";
import MonthLedgerTable from "@/components/MonthLedgerTable";
import ExpenseTypeBreakdown from "@/components/ExpenseTypeBreakdown";
import {
  EditBeginningBalanceButton,
  type BeginningAccountItem,
} from "@/components/BeginningBalanceEditor";
import type { Transaction } from "@/lib/types";

function defaultAddDate(month: string) {
  const now = new Date();
  const current = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  if (month === current) return now.toISOString().slice(0, 10);
  return `${month}-01`;
}

export default async function MonthsPage({
  searchParams,
}: {
  searchParams: Promise<{ m?: string }>;
}) {
  const sp = await searchParams;
  const now = new Date();
  const fallback = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const month = sp.m && /^\d{4}-\d{2}$/.test(sp.m) ? sp.m : fallback;
  const monthStart = `${month}-01`;
  const monthEnd = lastDayOfMonth(month);

  const [accounts, overrideRows] = await Promise.all([
    getAccounts(),
    getMonthOpeningBalances(),
  ]);
  const active = accounts.filter((a) => !a.archived);
  const overrides = toOverrideMap(overrideRows);
  const sheets = getAllExcelMonthSummaries();
  const anchorYm = resolveAnchorMonth(month, active, overrides, sheets);

  const rangeTxns = await getTransactionsInRange(
    `${anchorYm}-01`,
    nextMonthStart(month),
  );
  const monthTxnsRaw = rangeTxns.filter((t) => t.date.startsWith(month));

  const txns = [...(monthTxnsRaw as Transaction[])].sort(
    (a, b) => a.date.localeCompare(b.date) || a.created_at.localeCompare(a.created_at),
  );

  const summary = resolveMonthSummary(month, active, rangeTxns, overrides, sheets);
  const expenseBreakdown = buildExpenseBreakdown(
    accounts,
    monthTxnsRaw,
    summary.accountOpenings,
    summary.accountClosings,
  );
  const startingOverall = summary.opening;
  const closingOverall = summary.closing;
  const incomeP = toCents(summary.income);
  const expenseP = toCents(summary.expense);

  const openAccounts = active.filter(
    (a) =>
      a.opening_date <= monthEnd ||
      typeof overrides[month]?.[a.id] === "number" ||
      (summary.accountOpenings[a.id] ?? 0) !== 0,
  );

  const beginItems: BeginningAccountItem[] = openAccounts.map((a) => ({
    accountId: a.id,
    accountName: a.name,
    accountType: a.type,
    currentBalance: summary.accountOpenings[a.id] ?? 0,
    autoBalance: summary.autoAccountOpenings[a.id] ?? 0,
  }));

  const beginRows = openAccounts.map((a) => {
    const beginDate =
      a.opening_date > monthStart && a.opening_date <= monthEnd
        ? a.opening_date
        : monthStart;
    return {
      account: a,
      beginDate,
      balance: summary.accountOpenings[a.id] ?? 0,
    };
  });

  const accountName = new Map(accounts.map((a) => [a.id, a.name]));
  const label = new Date(month + "-01T00:00:00").toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
  });
  const addHref = `/add?m=${month}&date=${defaultAddDate(month)}`;
  const openingCaption = summary.isOverridden
    ? "Custom beginning balance (edited)"
    : summary.source === "rollover"
      ? "Carried forward from last month's closing balance"
      : summary.source === "excel"
        ? "Same as Excel Overall Balance column"
        : "From account opening balances";

  return (
    <div>
      <div className="mb-4 flex items-center justify-between gap-2 rise">
        <Link href={`/months?m=${shiftMonthYm(month, -1)}`} className="btn btn-ghost px-3.5 text-lg" aria-label="Previous month">
          ‹
        </Link>
        <div className="text-center">
          <p className="text-[0.7rem] font-bold uppercase tracking-[0.16em] text-[var(--primary)]">Ledger</p>
          <h1 className="text-xl font-extrabold tracking-tight sm:text-2xl">{label}</h1>
          <p className="text-xs text-[var(--faint)]">Excel-style ledger · search &amp; sort</p>
        </div>
        <Link href={`/months?m=${shiftMonthYm(month, 1)}`} className="btn btn-ghost px-3.5 text-lg" aria-label="Next month">
          ›
        </Link>
      </div>

      <div className="mb-3 flex flex-wrap items-center gap-2">
        <MonthJump month={month} />
        <Link href={addHref} className="btn btn-primary ml-auto hidden text-sm sm:inline-flex">
          ＋ Add in {label.split(" ")[0]}
        </Link>
      </div>

      <div className="mb-3 grid gap-2.5 sm:grid-cols-2">
        <div className="card card-hover rise min-w-0 overflow-hidden p-3.5 sm:p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold text-[var(--muted)]">
              Overall balance (start of month)
            </p>
            {beginItems.length > 0 ? (
              <EditBeginningBalanceButton
                month={month}
                monthLabel={label}
                items={beginItems}
                isOverridden={summary.isOverridden}
              />
            ) : null}
          </div>
          <p className="mt-1 truncate text-xl font-extrabold tabular-nums sm:text-2xl">
            {formatBDT(startingOverall)}
          </p>
          <p className="mt-1 text-xs text-[var(--faint)]">{openingCaption}</p>
        </div>
        <div
          className="card card-hover rise rise-1 min-w-0 overflow-hidden p-3.5 sm:p-4"
          style={{
            background: "color-mix(in srgb, var(--gold) 14%, var(--surface))",
            borderColor: "color-mix(in srgb, var(--gold) 45%, transparent)",
          }}
        >
          <p className="text-xs font-semibold" style={{ color: "var(--gold)" }}>
            Closing balance
          </p>
          <p className="mt-1 truncate text-xl font-extrabold tabular-nums sm:text-2xl">
            {formatBDT(closingOverall)}
          </p>
          <p
            className="mt-1 hidden text-xs sm:block"
            style={{ color: "color-mix(in srgb, var(--gold) 80%, var(--muted))" }}
          >
            Start + Income − Expense
          </p>
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2 sm:gap-2.5">
        <StatTile label="Income" value={fromCents(incomeP)} tone="income" />
        <StatTile label="Expense" value={fromCents(expenseP)} tone="expense" />
        <StatTile
          label="Net"
          value={fromCents(incomeP - expenseP)}
          tone={incomeP - expenseP < 0 ? "expense" : "income"}
        />
      </div>

      <details className="card mt-4 p-3.5 sm:p-4">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-sm font-bold">
          <span>Expenses by type &amp; account</span>
          <span className="tabular-nums text-xs font-semibold text-[var(--expense)]">
            {formatBDT(expenseBreakdown.total)} · {expenseBreakdown.rows.length} types
          </span>
        </summary>
        <div className="mt-3">
          <ExpenseTypeBreakdown
            data={expenseBreakdown}
            month={month}
            monthLabel={label}
          />
        </div>
      </details>

      <h2 className="mb-2 mt-5 text-sm font-bold uppercase tracking-wide text-[var(--muted)]">
        Ledger
      </h2>

      {txns.length === 0 && beginRows.length === 0 ? (
        <Empty>
          No rows in {label}.{" "}
          <Link href={addHref} className="font-semibold text-[var(--primary)]">
            Add the first entry
          </Link>
          .
        </Empty>
      ) : (
        <MonthLedgerTable
          rows={txns.map((t) => ({
            id: t.id,
            date: t.date,
            description: t.description || "",
            category: t.category,
            account: accountName.get(t.account_id) ?? "—",
            type: t.type,
            amount: Number(t.amount),
          }))}
          beginRows={beginRows.map(({ account, beginDate, balance }) => ({
            id: `begin-${account.id}`,
            accountId: account.id,
            dateLabel: new Date(beginDate + "T00:00:00").toLocaleDateString("en-GB", {
              day: "numeric",
              month: "short",
            }),
            account: account.name,
            balance,
          }))}
          incomeTotal={fromCents(incomeP)}
          expenseTotal={fromCents(expenseP)}
          startingOverall={startingOverall}
          closingOverall={closingOverall}
          month={month}
          monthLabel={label}
          beginItems={beginItems}
          isOverridden={summary.isOverridden}
        />
      )}
    </div>
  );
}
