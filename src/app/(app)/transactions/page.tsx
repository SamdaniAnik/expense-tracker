import {
  getAccounts,
  getMonthOpeningBalances,
  getTransactionsInRange,
  getTransactionsPage,
  getTransactionsSum,
} from "@/lib/data";
import {
  nextMonthStart,
  resolveAnchorMonth,
  resolveMonthSummary,
  toOverrideMap,
} from "@/lib/balances";
import { getAllExcelMonthSummaries } from "@/lib/month-summaries";
import { buildExpenseBreakdown } from "@/lib/expense-breakdown";
import { formatBDT } from "@/lib/money";
import { Empty } from "@/components/ui";
import TxFilters from "@/components/TxFilters";
import ActivityTable from "@/components/ActivityTable";
import ExpenseTypeBreakdown from "@/components/ExpenseTypeBreakdown";
import Pager from "@/components/Pager";

const PAGE_SIZE = 25;

export default async function TransactionsPage({
  searchParams,
}: {
  searchParams: Promise<{
    month?: string;
    account?: string;
    q?: string;
    type?: string;
    page?: string;
  }>;
}) {
  const sp = await searchParams;
  const type: "income" | "expense" | undefined =
    sp.type === "all" ? undefined : sp.type === "income" ? "income" : "expense";
  const page = Math.max(1, Number(sp.page) || 1);
  const filter = { month: sp.month, accountId: sp.account, search: sp.q, type, lean: true };

  const now = new Date();
  const currentYm = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
  const breakdownYm = sp.month && /^\d{4}-\d{2}$/.test(sp.month) ? sp.month : currentYm;
  const breakdownLabel = new Date(breakdownYm + "-01T00:00:00").toLocaleDateString("en-GB", {
    month: "long",
    year: "numeric",
  });

  const [accounts, overrideRows, { rows: txns, total }, sum] = await Promise.all([
    getAccounts(),
    getMonthOpeningBalances(),
    getTransactionsPage(filter, page, PAGE_SIZE),
    getTransactionsSum(filter),
  ]);

  const activeAccounts = accounts.filter((a) => !a.archived);
  const overrides = toOverrideMap(overrideRows);
  const sheets = getAllExcelMonthSummaries();
  const anchorYm = resolveAnchorMonth(breakdownYm, activeAccounts, overrides, sheets);
  const queryStartYm = anchorYm < breakdownYm ? anchorYm : breakdownYm;
  const rangeTxns = await getTransactionsInRange(
    `${queryStartYm}-01`,
    nextMonthStart(breakdownYm),
  );
  const breakdownTxns = rangeTxns.filter((t) => t.date.startsWith(breakdownYm));
  const summary = resolveMonthSummary(breakdownYm, activeAccounts, rangeTxns, overrides, sheets);
  const expenseBreakdown = buildExpenseBreakdown(
    accounts,
    breakdownTxns,
    summary.accountOpenings,
    summary.accountClosings,
  );

  const accountName = new Map(accounts.map((a) => [a.id, a.name]));
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <div>
      <div className="mb-4 rise">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--primary)]">Ledger</p>
        <h1 className="mt-1 text-3xl font-extrabold tracking-tight">Expenses</h1>
        <p className="mt-0.5 text-sm text-[var(--muted)]">All entries, newest first — search, filter, and sort</p>
      </div>

      <TxFilters accounts={accounts} />

      <div className="mb-4 grid grid-cols-3 gap-2.5">
        <Sum label="In" value={sum.income} color="var(--income)" soft="var(--income-soft)" />
        <Sum label="Out" value={sum.expense} color="var(--expense)" soft="var(--expense-soft)" />
        <Sum
          label="Net"
          value={sum.net}
          color={sum.net < 0 ? "var(--expense)" : "var(--income)"}
          soft={sum.net < 0 ? "var(--expense-soft)" : "var(--income-soft)"}
        />
      </div>

      <details className="card mb-4 p-3.5 sm:p-4" open>
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-sm font-bold">
          <span>Expenses by type · {breakdownLabel}</span>
          <span className="tabular-nums text-xs font-semibold text-[var(--expense)]">
            {formatBDT(expenseBreakdown.total)} · {expenseBreakdown.rows.length} types
          </span>
        </summary>
        <div className="mt-3">
          <ExpenseTypeBreakdown
            data={expenseBreakdown}
            month={breakdownYm}
            monthLabel={breakdownLabel}
          />
        </div>
      </details>

      {txns.length === 0 ? (
        <Empty>No transactions match these filters.</Empty>
      ) : (
        <>
          <ActivityTable
            rows={txns.map((t) => ({
              id: t.id,
              date: t.date,
              description: t.description || "",
              category: t.category,
              note: t.note,
              tags: t.tags ?? [],
              account: accountName.get(t.account_id) ?? "—",
              type: t.type,
              amount: Number(t.amount),
            }))}
          />
          <Pager page={page} pageCount={pageCount} total={total} />
        </>
      )}
    </div>
  );
}

function Sum({
  label,
  value,
  color,
  soft,
}: {
  label: string;
  value: number;
  color: string;
  soft: string;
}) {
  return (
    <div
      className="card card-hover p-3"
      style={{ background: soft, borderColor: `color-mix(in srgb, ${color} 28%, transparent)` }}
    >
      <div className="text-xs font-bold uppercase tracking-wide" style={{ color }}>
        {label}
      </div>
      <div className="mt-1 text-sm font-extrabold tabular-nums sm:text-base" style={{ color }}>
        {formatBDT(value)}
      </div>
    </div>
  );
}
