"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { formatBDT, formatBDTCompact } from "@/lib/money";
import { withRunningBalance, type ExpenseBreakdown } from "@/lib/expense-breakdown";

function signedBDT(amount: number): string {
  if (amount > 0) return `+${formatBDT(amount)}`;
  if (amount < 0) return `−${formatBDT(Math.abs(amount))}`;
  return formatBDT(0);
}

export default function ExpenseTypeBreakdown({
  data,
  month,
  monthLabel,
}: {
  data: ExpenseBreakdown;
  month: string;
  monthLabel: string;
}) {
  const [desktop, setDesktop] = useState(false);
  const [selectedAccountId, setSelectedAccountId] = useState<string | null>(null);

  useEffect(() => {
    const mq = window.matchMedia("(min-width: 1024px)");
    const apply = () => setDesktop(mq.matches);
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);

  const selectedAccount = useMemo(
    () => data.accounts.find((a) => a.id === selectedAccountId) ?? null,
    [data.accounts, selectedAccountId],
  );

  const openingByAccount = useMemo(
    () => Object.fromEntries(data.accounts.map((a) => [a.id, a.begin])),
    [data.accounts],
  );

  const visibleRows = useMemo(() => {
    if (!selectedAccount) {
      const rows = data.rows.map((r) => ({
        ...r,
        displayAmount: r.total,
        displayPct: r.pct,
      }));
      // Begin − each expense type, in display order (largest first).
      return withRunningBalance(
        rows,
        data.beginTotal,
        (r) => r.displayAmount,
        openingByAccount,
        (r) => r.byAccount,
      );
    }
    const acctTotal = selectedAccount.total;
    const rows = data.rows
      .filter((r) => (r.byAccount[selectedAccount.id] ?? 0) > 0)
      .map((r) => {
        const amt = r.byAccount[selectedAccount.id] ?? 0;
        const pct = acctTotal > 0 ? Math.round((amt / acctTotal) * 1000) / 10 : 0;
        return {
          ...r,
          displayAmount: amt,
          displayPct: pct,
        };
      })
      .sort((a, b) => b.displayAmount - a.displayAmount || a.category.localeCompare(b.category));
    return withRunningBalance(rows, selectedAccount.begin, (r) => r.displayAmount);
  }, [data.rows, data.beginTotal, openingByAccount, selectedAccount]);

  const showRunning = data.hasOpeningBalances;
  // Beginning balance = month opening ± transfers between accounts
  // (SCB → bKash adds to bKash's beginning balance and takes it from SCB's).
  const beginAmount = selectedAccount ? selectedAccount.begin : data.beginTotal;
  const openingAmount = selectedAccount ? selectedAccount.opening : data.openingTotal;
  const transferAmount = selectedAccount ? selectedAccount.transferNet : data.transferNetTotal;
  const hasTransfers = selectedAccount
    ? selectedAccount.transferNet !== 0
    : data.accounts.some((a) => a.transferNet !== 0);
  const expenseAmount = selectedAccount ? selectedAccount.total : data.total;
  const leftAfterExpenses = Math.round((beginAmount - expenseAmount) * 100) / 100;
  const balanceColor = (v: number) => (v < 0 ? "var(--expense)" : "var(--text)");

  const txHref = (category: string, filterable: boolean) => {
    const params = new URLSearchParams({ month });
    if (selectedAccount) params.set("account", selectedAccount.id);
    if (filterable) params.set("q", category);
    return `/transactions?${params.toString()}`;
  };

  const showIncomeRow = selectedAccount
    ? selectedAccount.income > 0
    : data.incomeTotal > 0;
  const showAdjustmentRow = selectedAccount
    ? selectedAccount.adjustmentNet !== 0
    : data.accounts.some((a) => a.adjustmentNet !== 0);

  return (
    <div className="space-y-3">
      {data.accounts.length > 0 ? (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {data.accounts.map((acct) => {
            const active = selectedAccountId === acct.id;
            return (
              <button
                key={acct.id}
                type="button"
                onClick={() =>
                  setSelectedAccountId((cur) => (cur === acct.id ? null : acct.id))
                }
                title={`${acct.name} — click to filter by this account`}
                aria-pressed={active}
                className="card card-hover min-w-0 cursor-pointer overflow-hidden p-3 text-left transition-colors"
                style={
                  active
                    ? {
                        background: "var(--expense-soft)",
                        borderColor: "color-mix(in srgb, var(--expense) 55%, transparent)",
                      }
                    : undefined
                }
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span
                    className="truncate text-xs font-bold"
                    style={{ color: active ? "var(--expense)" : "var(--text)" }}
                  >
                    {acct.shortName}
                  </span>
                  <span className="shrink-0 text-[0.65rem] font-semibold tabular-nums text-[var(--muted)]">
                    {acct.pct}% exp
                  </span>
                </div>

                {data.hasOpeningBalances ? (
                  <>
                    <div className="mt-1.5">
                      <span className="block text-[0.6rem] font-semibold uppercase tracking-wide text-[var(--faint)]">
                        Current
                      </span>
                      <p
                        className="truncate text-sm font-extrabold tabular-nums sm:text-base"
                        style={{
                          color: acct.current < 0 ? "var(--expense)" : "var(--text)",
                        }}
                      >
                        <span className="sm:hidden">{formatBDTCompact(acct.current)}</span>
                        <span className="hidden sm:inline">{formatBDT(acct.current)}</span>
                      </p>
                    </div>
                    <div className="mt-1.5 space-y-0.5 border-t border-[var(--border)] pt-1.5 text-[0.65rem] tabular-nums">
                      <div className="flex items-center justify-between gap-1 text-[var(--muted)]">
                        <span>Begin</span>
                        <span className="truncate font-semibold">
                          <span className="sm:hidden">{formatBDTCompact(acct.begin)}</span>
                          <span className="hidden sm:inline">{formatBDT(acct.begin)}</span>
                        </span>
                      </div>
                      {acct.transferNet !== 0 ? (
                        <div className="flex items-center justify-between gap-1 text-[0.6rem] text-[var(--faint)]">
                          <span>
                            {formatBDTCompact(acct.opening)} {acct.transferNet > 0 ? "+" : "−"} xfer
                          </span>
                          <span className="truncate">
                            {formatBDTCompact(Math.abs(acct.transferNet))}
                          </span>
                        </div>
                      ) : null}
                      {acct.income > 0 ? (
                        <div className="flex items-center justify-between gap-1" style={{ color: "var(--income)" }}>
                          <span>In</span>
                          <span className="truncate font-semibold">
                            +<span className="sm:hidden">{formatBDTCompact(acct.income)}</span>
                            <span className="hidden sm:inline">{formatBDT(acct.income)}</span>
                          </span>
                        </div>
                      ) : null}
                      <div className="flex items-center justify-between gap-1" style={{ color: acct.total > 0 ? "var(--expense)" : "var(--muted)" }}>
                        <span>Spent</span>
                        <span className="truncate font-semibold">
                          {acct.total > 0 ? "−" : ""}
                          <span className="sm:hidden">{formatBDTCompact(acct.total)}</span>
                          <span className="hidden sm:inline">{formatBDT(acct.total)}</span>
                        </span>
                      </div>
                      {acct.adjustmentNet !== 0 ? (
                        <div className="flex items-center justify-between gap-1 text-[var(--muted)]">
                          <span>Adj.</span>
                          <span className="truncate font-semibold">
                            {acct.adjustmentNet > 0 ? "+" : "−"}
                            <span className="sm:hidden">{formatBDTCompact(Math.abs(acct.adjustmentNet))}</span>
                            <span className="hidden sm:inline">{formatBDT(Math.abs(acct.adjustmentNet))}</span>
                          </span>
                        </div>
                      ) : null}
                    </div>
                  </>
                ) : (
                  <>
                    <p
                      className="mt-1.5 truncate text-sm font-extrabold tabular-nums sm:text-base"
                      style={{ color: acct.total > 0 ? "var(--expense)" : "var(--muted)" }}
                    >
                      <span className="sm:hidden">{formatBDTCompact(acct.total)}</span>
                      <span className="hidden sm:inline">{formatBDT(acct.total)}</span>
                    </p>
                    <p className="mt-0.5 truncate text-[0.65rem] text-[var(--faint)]">
                      {acct.count === 0
                        ? "No expenses"
                        : `${acct.count} ${acct.count === 1 ? "entry" : "entries"}`}
                    </p>
                  </>
                )}
              </button>
            );
          })}
        </div>
      ) : null}

      {selectedAccount ? (
        <div className="flex items-center justify-between gap-2 px-1 text-xs">
          <span className="text-[var(--muted)]">
            Showing expense types paid via{" "}
            <strong className="text-[var(--text)]">{selectedAccount.name}</strong>
          </span>
          <button
            type="button"
            onClick={() => setSelectedAccountId(null)}
            className="font-semibold text-[var(--primary)] hover:underline"
          >
            Show all accounts
          </button>
        </div>
      ) : null}

      {data.rows.length === 0 ? (
        <div className="card p-6 text-center text-sm text-[var(--muted)]">
          No expenses recorded in {monthLabel}.{" "}
          <Link href={`/add?m=${month}`} className="font-semibold text-[var(--primary)]">
            Add an expense
          </Link>
          .
        </div>
      ) : visibleRows.length === 0 ? (
        <div className="card p-6 text-center text-sm text-[var(--muted)]">
          No expenses paid via {selectedAccount?.name ?? "this account"} in {monthLabel}.
        </div>
      ) : !desktop ? (
        <div className="card divide-y divide-[var(--border)] overflow-hidden">
          {showRunning ? (
            <div className="flex items-center justify-between gap-2 bg-[var(--surface-2)] px-3.5 py-2.5 text-sm font-bold">
              <span>
                Beginning balance
                {hasTransfers ? (
                  <span className="block text-[0.68rem] font-normal text-[var(--muted)]">
                    Opening {formatBDT(openingAmount)} {signedBDT(transferAmount)} transfers
                  </span>
                ) : null}
              </span>
              <span className="tabular-nums">{formatBDT(beginAmount)}</span>
            </div>
          ) : null}
          {visibleRows.map((row) => (
            <div key={row.category} className="px-3.5 py-3">
              <div className="flex items-baseline justify-between gap-2">
                <div className="min-w-0">
                  <Link
                    href={txHref(row.category, row.filterableCategory)}
                    className="truncate text-sm font-bold hover:text-[var(--primary)]"
                  >
                    {row.category}
                  </Link>
                  <span className="ml-1.5 text-[0.68rem] text-[var(--faint)]">
                    {row.displayPct}%
                  </span>
                </div>
                <span
                  className="shrink-0 whitespace-nowrap text-sm font-extrabold tabular-nums"
                  style={{ color: "var(--expense)" }}
                >
                  {showRunning ? "−" : ""}
                  {formatBDT(row.displayAmount)}
                </span>
              </div>
              {showRunning ? (
                <div className="mt-0.5 flex items-center justify-end gap-1 text-[0.7rem] tabular-nums text-[var(--muted)]">
                  <span>Left</span>
                  <span className="font-semibold" style={{ color: balanceColor(row.balanceAfter) }}>
                    {formatBDT(row.balanceAfter)}
                  </span>
                </div>
              ) : null}

              <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-[var(--surface-2)]">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${Math.min(100, Math.max(2, row.displayPct))}%`,
                    background: "var(--expense)",
                  }}
                />
              </div>

              {!selectedAccount ? (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {data.accounts
                    .filter((a) => (row.byAccount[a.id] ?? 0) > 0)
                    .map((a) => (
                      <span key={a.id} className="dt-chip tabular-nums">
                        {a.shortName}: {formatBDT(row.byAccount[a.id])}
                      </span>
                    ))}
                </div>
              ) : null}
            </div>
          ))}

          <div className="space-y-1.5 bg-[var(--surface-2)] px-3.5 py-3 text-xs">
            <div className="flex items-center justify-between gap-2 text-sm font-extrabold">
              <span>Total expenses</span>
              <span className="tabular-nums" style={{ color: "var(--expense)" }}>
                {formatBDT(selectedAccount ? selectedAccount.total : data.total)}
              </span>
            </div>
            {data.hasOpeningBalances ? (
              <>
                <div className="flex items-center justify-between gap-2 text-[var(--muted)]">
                  <span>Begin − expenses</span>
                  <span
                    className="font-semibold tabular-nums"
                    style={{ color: leftAfterExpenses < 0 ? "var(--expense)" : undefined }}
                  >
                    {formatBDT(leftAfterExpenses)}
                  </span>
                </div>
                {showIncomeRow ? (
                  <div className="flex items-center justify-between gap-2" style={{ color: "var(--income)" }}>
                    <span>+ Month income</span>
                    <span className="font-semibold tabular-nums">
                      +{formatBDT(selectedAccount ? selectedAccount.income : data.incomeTotal)}
                    </span>
                  </div>
                ) : null}
                {showAdjustmentRow ? (
                  <div className="flex items-center justify-between gap-2 text-[var(--muted)]">
                    <span>Adjustments</span>
                    <span className="font-semibold tabular-nums">
                      {signedBDT(
                        selectedAccount ? selectedAccount.adjustmentNet : data.adjustmentNetTotal,
                      )}
                    </span>
                  </div>
                ) : null}
                <div className="flex items-center justify-between gap-2 border-t border-[var(--border)] pt-1.5 text-sm font-extrabold">
                  <span>Current amount</span>
                  <span
                    className="tabular-nums"
                    style={{
                      color:
                        (selectedAccount ? selectedAccount.current : data.currentTotal) < 0
                          ? "var(--expense)"
                          : "var(--text)",
                    }}
                  >
                    {formatBDT(selectedAccount ? selectedAccount.current : data.currentTotal)}
                  </span>
                </div>
              </>
            ) : null}
          </div>
        </div>
      ) : (
        <div className="card max-w-full overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[40rem] border-collapse text-sm">
              <thead>
                <tr className="border-b-[1.5px] border-[var(--border-strong)] bg-[var(--surface-2)] text-left text-[0.68rem] font-extrabold uppercase tracking-[0.06em] text-[var(--muted)]">
                  <th className="px-4 py-3">Expense type</th>
                  {!selectedAccount
                    ? data.accounts.map((acct) => (
                        <th
                          key={acct.id}
                          className="whitespace-nowrap px-3 py-3 text-right"
                          title={acct.name}
                        >
                          {acct.shortName}
                        </th>
                      ))
                    : null}
                  <th className="whitespace-nowrap px-4 py-3 text-right">
                    {selectedAccount ? selectedAccount.shortName : "Total"}
                  </th>
                  {showRunning ? (
                    <th className="whitespace-nowrap px-4 py-3 text-right" title="Beginning balance minus this and every expense type above">
                      Left
                    </th>
                  ) : null}
                  <th className="whitespace-nowrap px-4 py-3 text-right">Share</th>
                </tr>
              </thead>
              <tbody>
                {showRunning ? (
                  <tr className="border-b border-[var(--border)] bg-[var(--surface-2)] font-bold">
                    <td className="px-4 py-2.5">
                      Beginning balance{" "}
                      <span className="font-normal text-xs text-[var(--muted)]">
                        {hasTransfers ? "(opening ± transfers)" : "(start of month)"}
                      </span>
                    </td>
                    {!selectedAccount
                      ? data.accounts.map((acct) => (
                          <td key={acct.id} className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">
                            {formatBDT(acct.begin)}
                            {acct.transferNet !== 0 ? (
                              <span className="block text-[0.68rem] font-normal text-[var(--muted)]">
                                {formatBDT(acct.opening)} {signedBDT(acct.transferNet)}
                              </span>
                            ) : null}
                          </td>
                        ))
                      : null}
                    <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums">
                      {formatBDT(beginAmount)}
                      {hasTransfers && transferAmount !== 0 ? (
                        <span className="block text-[0.68rem] font-normal text-[var(--muted)]">
                          {formatBDT(openingAmount)} {signedBDT(transferAmount)}
                        </span>
                      ) : null}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums">
                      {formatBDT(beginAmount)}
                    </td>
                    <td />
                  </tr>
                ) : null}
                {visibleRows.map((row) => (
                  <tr
                    key={row.category}
                    className="border-b border-[var(--border)] transition-colors last:border-0 odd:bg-[color-mix(in_srgb,var(--surface-2)_40%,transparent)] hover:bg-[color-mix(in_srgb,var(--primary)_7%,var(--surface))]"
                  >
                    <td className="px-4 py-2.5">
                      <div className="flex items-center gap-2">
                        <Link
                          href={txHref(row.category, row.filterableCategory)}
                          className="font-semibold hover:text-[var(--primary)]"
                        >
                          {row.category}
                        </Link>
                        {!selectedAccount ? (
                          <span className="text-xs text-[var(--faint)]">({row.count})</span>
                        ) : null}
                      </div>
                      <div className="mt-1 h-1 w-28 overflow-hidden rounded-full bg-[var(--surface-2)]">
                        <div
                          className="h-full rounded-full"
                          style={{
                            width: `${Math.min(100, Math.max(2, row.displayPct))}%`,
                            background: "var(--expense)",
                          }}
                        />
                      </div>
                    </td>
                    {!selectedAccount
                      ? data.accounts.map((acct) => {
                          const amt = row.byAccount[acct.id] ?? 0;
                          return (
                            <td
                              key={acct.id}
                              className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums"
                              style={{ color: amt > 0 ? "var(--text)" : "var(--faint)" }}
                            >
                              {amt > 0 ? formatBDT(amt) : "—"}
                              {showRunning && amt > 0 ? (
                                <span
                                  className="block text-[0.68rem] font-normal text-[var(--faint)]"
                                  style={
                                    (row.balanceAfterByAccount[acct.id] ?? 0) < 0
                                      ? { color: "var(--expense)" }
                                      : undefined
                                  }
                                >
                                  left {formatBDT(row.balanceAfterByAccount[acct.id] ?? 0)}
                                </span>
                              ) : null}
                            </td>
                          );
                        })
                      : null}
                    <td
                      className="whitespace-nowrap px-4 py-2.5 text-right font-bold tabular-nums"
                      style={{ color: "var(--expense)" }}
                    >
                      {showRunning ? "−" : ""}
                      {formatBDT(row.displayAmount)}
                    </td>
                    {showRunning ? (
                      <td
                        className="whitespace-nowrap px-4 py-2.5 text-right font-semibold tabular-nums"
                        style={{ color: balanceColor(row.balanceAfter) }}
                      >
                        {formatBDT(row.balanceAfter)}
                      </td>
                    ) : null}
                    <td className="whitespace-nowrap px-4 py-2.5 text-right text-xs font-semibold tabular-nums text-[var(--muted)]">
                      {row.displayPct}%
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-[1.5px] border-[var(--border-strong)] bg-[var(--surface-2)] font-extrabold">
                  <td className="px-4 py-3">
                    Total expenses{" "}
                    <span className="font-normal text-xs text-[var(--muted)]">
                      ({selectedAccount ? selectedAccount.count : data.totalCount} entries)
                    </span>
                  </td>
                  {!selectedAccount
                    ? data.accounts.map((acct) => (
                        <td
                          key={acct.id}
                          className="whitespace-nowrap px-3 py-3 text-right tabular-nums"
                          style={{ color: acct.total > 0 ? "var(--expense)" : "var(--faint)" }}
                        >
                          {formatBDT(acct.total)}
                        </td>
                      ))
                    : null}
                  <td
                    className="whitespace-nowrap px-4 py-3 text-right tabular-nums"
                    style={{ color: "var(--expense)" }}
                  >
                    {showRunning ? "−" : ""}
                    {formatBDT(expenseAmount)}
                  </td>
                  {showRunning ? (
                    <td
                      className="whitespace-nowrap px-4 py-3 text-right tabular-nums"
                      style={{ color: balanceColor(leftAfterExpenses) }}
                      title="Beginning balance − total expenses"
                    >
                      {formatBDT(leftAfterExpenses)}
                    </td>
                  ) : null}
                  <td className="whitespace-nowrap px-4 py-3 text-right text-xs tabular-nums text-[var(--muted)]">
                    100%
                  </td>
                </tr>

                {data.hasOpeningBalances ? (
                  <>
                    {showIncomeRow ? (
                      <tr
                        className="border-t border-[var(--border)] bg-[var(--surface)] text-xs font-semibold"
                        style={{ color: "var(--income)" }}
                      >
                        <td className="px-4 py-2.5">+ Month income</td>
                        {!selectedAccount
                          ? data.accounts.map((acct) => (
                              <td
                                key={acct.id}
                                className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums"
                                style={{
                                  color: acct.income > 0 ? "var(--income)" : "var(--faint)",
                                }}
                              >
                                {acct.income > 0 ? `+${formatBDT(acct.income)}` : "—"}
                              </td>
                            ))
                          : null}
                        <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums">
                          +{formatBDT(selectedAccount ? selectedAccount.income : data.incomeTotal)}
                        </td>
                        <td />
                        <td />
                      </tr>
                    ) : null}

                    {showAdjustmentRow ? (
                      <tr className="border-t border-[var(--border)] bg-[var(--surface)] text-xs font-semibold text-[var(--muted)]">
                        <td className="px-4 py-2.5">Adjustments</td>
                        {!selectedAccount
                          ? data.accounts.map((acct) => (
                              <td
                                key={acct.id}
                                className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums"
                                style={{
                                  color: acct.adjustmentNet !== 0 ? "var(--text)" : "var(--faint)",
                                }}
                              >
                                {acct.adjustmentNet !== 0 ? signedBDT(acct.adjustmentNet) : "—"}
                              </td>
                            ))
                          : null}
                        <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums">
                          {signedBDT(
                            selectedAccount
                              ? selectedAccount.adjustmentNet
                              : data.adjustmentNetTotal,
                          )}
                        </td>
                        <td />
                        <td />
                      </tr>
                    ) : null}

                    <tr
                      className="border-t-[1.5px] border-[var(--border-strong)] font-extrabold"
                      style={{
                        background: "color-mix(in srgb, var(--gold) 14%, var(--surface))",
                      }}
                    >
                      <td className="px-4 py-3">
                        Current amount{" "}
                        <span className="font-normal text-xs text-[var(--muted)]">
                          (Begin − Expenses + In ± Adj.)
                        </span>
                      </td>
                      {!selectedAccount
                        ? data.accounts.map((acct) => (
                            <td
                              key={acct.id}
                              className="whitespace-nowrap px-3 py-3 text-right tabular-nums"
                              style={{
                                color: acct.current < 0 ? "var(--expense)" : "var(--text)",
                              }}
                            >
                              {formatBDT(acct.current)}
                            </td>
                          ))
                        : null}
                      <td
                        className="whitespace-nowrap px-4 py-3 text-right tabular-nums"
                        style={{
                          color:
                            (selectedAccount ? selectedAccount.current : data.currentTotal) < 0
                              ? "var(--expense)"
                              : "var(--text)",
                        }}
                      >
                        {formatBDT(selectedAccount ? selectedAccount.current : data.currentTotal)}
                      </td>
                      <td />
                      <td />
                    </tr>
                  </>
                ) : null}
              </tfoot>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
