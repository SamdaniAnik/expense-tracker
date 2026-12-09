"use client";

import { useMemo, useState } from "react";
import { formatBDT } from "@/lib/money";
import {
  withRunningBalance,
  type ExpenseBreakdown,
  type ExpenseTypeEntry,
} from "@/lib/expense-breakdown";


/**
 * Expense type → current balance, walking down from the month's beginning
 * balance (Begin − type1 = balance, balance − type2 = balance, …).
 * Clicking a type expands the list of that type's entries.
 */
export default function ExpenseTypeBalances({
  data,
  entriesByType,
  monthLabel,
  className = "mb-4",
}: {
  data: ExpenseBreakdown;
  /** Entries keyed by lower-cased expense type (blank category → "other"). */
  entriesByType: Record<string, ExpenseTypeEntry[]>;
  monthLabel: string;
  className?: string;
}) {
  const [open, setOpen] = useState<string | null>(null);

  const rows = useMemo(
    () => withRunningBalance(data.rows, data.beginTotal, (r) => r.total),
    [data.rows, data.beginTotal],
  );

  const leftAfterExpenses = Math.round((data.beginTotal - data.total) * 100) / 100;
  const color = (v: number) => (v < 0 ? "var(--expense)" : "var(--text)");

  return (
    <div className={`card overflow-hidden ${className}`}>
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] px-3.5 py-3 text-sm font-bold sm:px-4">
        <span>Balance by expense type · {monthLabel}</span>
        <span className="tabular-nums text-xs font-semibold text-[var(--expense)]">
          {formatBDT(data.total)} · {data.rows.length} types
        </span>
      </div>

      {data.hasOpeningBalances ? (
        <div className="flex items-center justify-between gap-2 bg-[var(--surface-2)] px-3.5 py-2.5 text-sm font-bold sm:px-4">
          <span>Beginning balance</span>
          <span className="tabular-nums">{formatBDT(data.beginTotal)}</span>
        </div>
      ) : null}

      {rows.length === 0 ? (
        <p className="px-4 py-6 text-center text-sm text-[var(--muted)]">
          No expenses recorded in {monthLabel}.
        </p>
      ) : (
        <ul className="divide-y divide-[var(--border)]">
          {rows.map((row) => {
            const key = row.category.toLowerCase();
            const isOpen = open === key;
            const entries = entriesByType[key] ?? [];
            return (
              <li key={key}>
                <button
                  type="button"
                  onClick={() => setOpen(isOpen ? null : key)}
                  aria-expanded={isOpen}
                  className="grid w-full grid-cols-[1fr_auto_auto] items-center gap-3 px-3.5 py-2.5 text-left text-sm transition-colors hover:bg-[color-mix(in_srgb,var(--primary)_7%,var(--surface))] sm:px-4"
                >
                  <span className="min-w-0 truncate font-semibold">
                    <span
                      className="mr-1.5 inline-block text-[0.65rem] text-[var(--faint)] transition-transform"
                      style={{ transform: isOpen ? "rotate(90deg)" : undefined }}
                    >
                      ▶
                    </span>
                    {row.category}
                    <span className="ml-1.5 text-xs font-normal text-[var(--faint)]">
                      ({row.count})
                    </span>
                  </span>
                  <span
                    className="whitespace-nowrap text-right font-bold tabular-nums"
                    style={{ color: "var(--expense)" }}
                  >
                    −{formatBDT(row.total)}
                  </span>
                  {data.hasOpeningBalances ? (
                    <span
                      className="w-28 whitespace-nowrap text-right font-semibold tabular-nums sm:w-36"
                      style={{ color: color(row.balanceAfter) }}
                      title="Beginning balance minus this and every expense type above"
                    >
                      {formatBDT(row.balanceAfter)}
                    </span>
                  ) : (
                    <span className="text-right text-xs text-[var(--muted)]">{row.pct}%</span>
                  )}
                </button>

                {isOpen ? (
                  <ul className="divide-y divide-[var(--border)] border-t border-[var(--border)] bg-[var(--surface-2)] text-xs">
                    {entries.map((e) => (
                      <li
                        key={e.id}
                        className="grid grid-cols-[auto_1fr_auto] items-center gap-3 py-2 pl-8 pr-3.5 sm:pr-4"
                      >
                        <span className="tabular-nums text-[var(--muted)]">
                          {new Date(e.date + "T00:00:00").toLocaleDateString("en-GB", {
                            day: "2-digit",
                            month: "short",
                          })}
                        </span>
                        <span className="min-w-0 truncate">
                          {e.description || "—"}
                          <span className="ml-1.5 text-[var(--faint)]">· {e.account}</span>
                        </span>
                        <span className="whitespace-nowrap font-semibold tabular-nums">
                          {formatBDT(e.amount)}
                        </span>
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {data.hasOpeningBalances && rows.length > 0 ? (
        <div className="space-y-1 border-t-[1.5px] border-[var(--border-strong)] bg-[var(--surface-2)] px-3.5 py-3 text-xs sm:px-4">
          <div className="flex items-center justify-between gap-2 font-semibold text-[var(--muted)]">
            <span>Begin − expenses</span>
            <span className="tabular-nums" style={{ color: color(leftAfterExpenses) }}>
              {formatBDT(leftAfterExpenses)}
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 text-sm font-extrabold">
            <span>
              Current balance{" "}
              <span className="text-xs font-normal text-[var(--muted)]">(incl. income &amp; adj.)</span>
            </span>
            <span className="tabular-nums" style={{ color: color(data.currentTotal) }}>
              {formatBDT(data.currentTotal)}
            </span>
          </div>
        </div>
      ) : null}
    </div>
  );
}
