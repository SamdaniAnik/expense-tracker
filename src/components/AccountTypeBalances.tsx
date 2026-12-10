"use client";

import { useMemo, useState } from "react";
import { formatBDT } from "@/lib/money";
import {
  buildAccountTypeBalances,
  type AccountTypeEntry,
  type ExpenseBreakdown,
} from "@/lib/expense-breakdown";
import type { AccountType } from "@/lib/types";

/**
 * Account type (Bank, Mobile wallet, Cash) → balance up to date, starting from
 * the month's beginning balance: Begin + income − expenses ± adjustments = current.
 * Clicking a type expands that type's income and expense entries for the month.
 */
export default function AccountTypeBalances({
  data,
  entriesByType,
  monthLabel,
  className = "mb-4",
}: {
  data: ExpenseBreakdown;
  entriesByType: Partial<Record<AccountType, AccountTypeEntry[]>>;
  monthLabel: string;
  className?: string;
}) {
  const [open, setOpen] = useState<AccountType | null>(null);
  const rows = useMemo(() => buildAccountTypeBalances(data), [data]);
  const color = (v: number) => (v < 0 ? "var(--expense)" : "var(--text)");

  return (
    <div className={`card overflow-hidden ${className}`}>
      <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] px-3.5 py-3 text-sm font-bold sm:px-4">
        <span>Balance by account type · {monthLabel}</span>
        <span className="text-xs font-semibold text-[var(--muted)]">up to date</span>
      </div>

      {rows.length === 0 ? (
        <p className="px-4 py-6 text-center text-sm text-[var(--muted)]">No accounts.</p>
      ) : (
        <ul className="divide-y divide-[var(--border)]">
          <li className="hidden grid-cols-[1fr_repeat(4,7rem)] gap-3 bg-[var(--surface-2)] px-4 py-2 text-[0.7rem] font-semibold uppercase tracking-wide text-[var(--muted)] sm:grid">
            <span>Account type</span>
            <span className="text-right">Begin</span>
            <span className="text-right">Income</span>
            <span className="text-right">Expense</span>
            <span className="text-right">Current</span>
          </li>
          {rows.map((row) => {
            const isOpen = open === row.type;
            const entries = entriesByType[row.type] ?? [];
            return (
              <li key={row.type}>
                <button
                  type="button"
                  onClick={() => setOpen(isOpen ? null : row.type)}
                  aria-expanded={isOpen}
                  className="grid w-full grid-cols-[1fr_auto] items-center gap-x-3 gap-y-1 px-3.5 py-2.5 text-left text-sm transition-colors hover:bg-[color-mix(in_srgb,var(--primary)_7%,var(--surface))] sm:grid-cols-[1fr_repeat(4,7rem)] sm:px-4"
                >
                  <span className="min-w-0 truncate font-semibold">
                    <span
                      className="mr-1.5 inline-block text-[0.65rem] text-[var(--faint)] transition-transform"
                      style={{ transform: isOpen ? "rotate(90deg)" : undefined }}
                    >
                      ▶
                    </span>
                    {row.label}
                    <span className="ml-1.5 text-xs font-normal text-[var(--faint)]">
                      {row.accounts.join(", ")}
                    </span>
                  </span>
                  <span className="hidden text-right tabular-nums sm:block">{formatBDT(row.begin)}</span>
                  <span className="hidden text-right tabular-nums text-[var(--income)] sm:block">
                    +{formatBDT(row.income)}
                  </span>
                  <span className="hidden text-right tabular-nums text-[var(--expense)] sm:block">
                    −{formatBDT(row.expense)}
                  </span>
                  <span
                    className="whitespace-nowrap text-right font-bold tabular-nums"
                    style={{ color: color(row.current) }}
                  >
                    {formatBDT(row.current)}
                  </span>
                  {/* Compact breakdown on small screens */}
                  <span className="col-span-2 flex flex-wrap gap-x-3 pl-5 text-xs tabular-nums text-[var(--muted)] sm:hidden">
                    <span>Begin {formatBDT(row.begin)}</span>
                    <span className="text-[var(--income)]">+{formatBDT(row.income)}</span>
                    <span className="text-[var(--expense)]">−{formatBDT(row.expense)}</span>
                  </span>
                </button>

                {isOpen ? (
                  <div className="border-t border-[var(--border)] bg-[var(--surface-2)] text-xs">
                    {row.adjustmentNet !== 0 ? (
                      <p className="px-8 pt-2 text-[var(--muted)]">
                        Adjustments {row.adjustmentNet > 0 ? "+" : "−"}
                        {formatBDT(Math.abs(row.adjustmentNet))}
                      </p>
                    ) : null}
                    {entries.length === 0 ? (
                      <p className="py-3 pl-8 text-[var(--muted)]">
                        No income or expenses in {monthLabel}.
                      </p>
                    ) : (
                      <ul className="divide-y divide-[var(--border)]">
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
                              {e.description || e.category || "—"}
                              <span className="ml-1.5 text-[var(--faint)]">
                                {e.category && e.description ? `· ${e.category} ` : ""}· {e.account}
                              </span>
                            </span>
                            <span
                              className="whitespace-nowrap font-semibold tabular-nums"
                              style={{ color: e.type === "income" ? "var(--income)" : "var(--expense)" }}
                            >
                              {e.type === "income" ? "+" : "−"}
                              {formatBDT(e.amount)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}

      {rows.length > 0 ? (
        <div className="space-y-1 border-t-[1.5px] border-[var(--border-strong)] bg-[var(--surface-2)] px-3.5 py-3 text-xs sm:px-4">
          <div className="flex items-center justify-between gap-2 font-semibold text-[var(--muted)]">
            <span>Beginning balance</span>
            <span className="tabular-nums">{formatBDT(data.beginTotal)}</span>
          </div>
          <div className="flex items-center justify-between gap-2 font-semibold text-[var(--muted)]">
            <span>+ Income − Expense</span>
            <span className="tabular-nums">
              <span className="text-[var(--income)]">+{formatBDT(data.incomeTotal)}</span>{" "}
              <span className="text-[var(--expense)]">−{formatBDT(data.total)}</span>
            </span>
          </div>
          <div className="flex items-center justify-between gap-2 text-sm font-extrabold">
            <span>Current balance</span>
            <span className="tabular-nums" style={{ color: color(data.currentTotal) }}>
              {formatBDT(data.currentTotal)}
            </span>
          </div>
        </div>
      ) : null}
    </div>
  );
}
