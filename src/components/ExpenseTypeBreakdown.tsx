"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { formatBDT, formatBDTCompact } from "@/lib/money";
import type { ExpenseBreakdown } from "@/lib/expense-breakdown";

export default function ExpenseTypeBreakdown({
  data,
  month,
  monthLabel,
  accountBalances,
}: {
  data: ExpenseBreakdown;
  month: string;
  monthLabel: string;
  accountBalances?: Record<string, number>;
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

  const visibleRows = useMemo(() => {
    if (!selectedAccount) {
      return data.rows.map((r) => ({
        ...r,
        displayAmount: r.total,
        displayPct: r.pct,
      }));
    }
    const acctTotal = selectedAccount.total;
    return data.rows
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
  }, [data.rows, selectedAccount]);

  const txHref = (category: string, filterable: boolean) => {
    const params = new URLSearchParams({ month });
    if (selectedAccount) params.set("account", selectedAccount.id);
    if (filterable) params.set("q", category);
    return `/transactions?${params.toString()}`;
  };

  if (data.rows.length === 0) {
    return (
      <div className="card p-6 text-center text-sm text-[var(--muted)]">
        No expenses recorded in {monthLabel}.{" "}
        <Link href={`/add?m=${month}`} className="font-semibold text-[var(--primary)]">
          Add an expense
        </Link>
        .
      </div>
    );
  }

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
                    {acct.pct}%
                  </span>
                </div>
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
                {typeof accountBalances?.[acct.id] === "number" ? (
                  <p className="mt-1.5 border-t border-[var(--border)] pt-1 truncate text-[0.65rem] font-semibold tabular-nums text-[var(--muted)]">
                    Bal{" "}
                    <span
                      style={{
                        color:
                          accountBalances[acct.id] < 0
                            ? "var(--expense)"
                            : "var(--text)",
                      }}
                    >
                      <span className="sm:hidden">
                        {formatBDTCompact(accountBalances[acct.id])}
                      </span>
                      <span className="hidden sm:inline">
                        {formatBDT(accountBalances[acct.id])}
                      </span>
                    </span>
                  </p>
                ) : null}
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

      {visibleRows.length === 0 ? (
        <div className="card p-6 text-center text-sm text-[var(--muted)]">
          No expenses paid via {selectedAccount?.name ?? "this account"} in {monthLabel}.
        </div>
      ) : !desktop ? (
        <div className="card divide-y divide-[var(--border)] overflow-hidden">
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
                  {formatBDT(row.displayAmount)}
                </span>
              </div>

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

          <div className="flex items-center justify-between gap-2 bg-[var(--surface-2)] px-3.5 py-2.5 text-sm font-extrabold">
            <span>Total</span>
            <span className="tabular-nums" style={{ color: "var(--expense)" }}>
              {formatBDT(selectedAccount ? selectedAccount.total : data.total)}
            </span>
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
                  <th className="whitespace-nowrap px-4 py-3 text-right">Share</th>
                </tr>
              </thead>
              <tbody>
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
                            </td>
                          );
                        })
                      : null}
                    <td
                      className="whitespace-nowrap px-4 py-2.5 text-right font-bold tabular-nums"
                      style={{ color: "var(--expense)" }}
                    >
                      {formatBDT(row.displayAmount)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-2.5 text-right text-xs font-semibold tabular-nums text-[var(--muted)]">
                      {row.displayPct}%
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t-[1.5px] border-[var(--border-strong)] bg-[var(--surface-2)] font-extrabold">
                  <td className="px-4 py-3">
                    Total{" "}
                    <span className="font-normal text-xs text-[var(--muted)]">
                      ({selectedAccount ? selectedAccount.count : data.totalCount} entries)
                    </span>
                  </td>
                  {!selectedAccount
                    ? data.accounts.map((acct) => (
                        <td
                          key={acct.id}
                          className="whitespace-nowrap px-3 py-3 text-right tabular-nums"
                          style={{ color: acct.total > 0 ? "var(--text)" : "var(--faint)" }}
                        >
                          {formatBDT(acct.total)}
                        </td>
                      ))
                    : null}
                  <td
                    className="whitespace-nowrap px-4 py-3 text-right tabular-nums"
                    style={{ color: "var(--expense)" }}
                  >
                    {formatBDT(selectedAccount ? selectedAccount.total : data.total)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right text-xs tabular-nums text-[var(--muted)]">
                    100%
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
