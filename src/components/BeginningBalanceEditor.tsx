"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { formatBDT, fromCents, toCents } from "@/lib/money";
import type { AccountType } from "@/lib/types";
import {
  resetBeginningBalances,
  saveBeginningBalances,
} from "@/app/(app)/months/actions";

export interface BeginningAccountItem {
  accountId: string;
  accountName: string;
  accountType: AccountType;
  currentBalance: number;
  autoBalance: number;
}

const typeEmoji: Record<AccountType, string> = {
  bank: "🏦",
  mobile: "📱",
  cash: "💵",
};

function parseAmount(raw: string): number {
  const cleaned = raw.replace(/[^0-9.-]/g, "");
  if (!cleaned || cleaned === "-" || cleaned === ".") return NaN;
  return Number(cleaned);
}

function initialValues(items: BeginningAccountItem[]): Record<string, string> {
  const init: Record<string, string> = {};
  for (const item of items) {
    init[item.accountId] = String(item.currentBalance);
  }
  return init;
}

function BeginningBalanceModalInner({
  onClose,
  month,
  monthLabel,
  items,
  isOverridden,
  focusAccountId,
}: {
  onClose: () => void;
  month: string;
  monthLabel: string;
  items: BeginningAccountItem[];
  isOverridden: boolean;
  focusAccountId?: string | null;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [values, setValues] = useState<Record<string, string>>(() =>
    initialValues(items),
  );
  const [error, setError] = useState<string | null>(null);

  let liveTotalCents = 0;
  let autoTotalCents = 0;
  let allValid = items.length > 0;
  for (const item of items) {
    autoTotalCents += toCents(item.autoBalance);
    const parsed = parseAmount(values[item.accountId] ?? "");
    if (!Number.isFinite(parsed)) {
      allValid = false;
    } else {
      liveTotalCents += toCents(parsed);
    }
  }
  const liveTotal = fromCents(liveTotalCents);
  const autoTotal = fromCents(autoTotalCents);

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!allValid) {
      setError("Enter a valid number for each account.");
      return;
    }
    setError(null);
    const entries = items.map((item) => ({
      accountId: item.accountId,
      balance: parseAmount(values[item.accountId] ?? "0"),
    }));
    startTransition(async () => {
      const res = await saveBeginningBalances(month, entries);
      if (res.error) {
        setError(res.error);
        return;
      }
      onClose();
      router.refresh();
    });
  }

  function handleReset() {
    setError(null);
    if (!isOverridden) {
      const resetVals: Record<string, string> = {};
      for (const item of items) {
        resetVals[item.accountId] = String(item.autoBalance);
      }
      setValues(resetVals);
      return;
    }
    startTransition(async () => {
      const res = await resetBeginningBalances(month);
      if (res.error) {
        setError(res.error);
        return;
      }
      onClose();
      router.refresh();
    });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-begin-title"
    >
      <div
        className="card w-full max-w-md rounded-b-none p-5 sm:rounded-[var(--radius)]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[0.65rem] font-bold uppercase tracking-[0.16em] text-[var(--primary)]">
              Beginning Balance
            </p>
            <h2 id="edit-begin-title" className="mt-0.5 text-lg font-extrabold tracking-tight">
              {monthLabel}
            </h2>
            <p className="mt-0.5 text-xs text-[var(--muted)]">
              {isOverridden
                ? "Custom opening saved for this month."
                : "Carried forward from last month's closing balance."}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-2 py-1 text-lg leading-none text-[var(--muted)] hover:bg-[var(--surface-2)] hover:text-[var(--text)]"
            aria-label="Close"
          >
            ×
          </button>
        </div>

        <form onSubmit={handleSave} className="mt-4 space-y-3">
          {items.length === 0 ? (
            <p className="text-sm text-[var(--muted)]">
              No active accounts yet. Add an account first.
            </p>
          ) : (
            <div className="max-h-[50dvh] space-y-2.5 overflow-y-auto pr-0.5">
              {items.map((item, idx) => (
                <div
                  key={item.accountId}
                  className="rounded-xl border border-[var(--border)] bg-[var(--surface-2)] p-3"
                >
                  <div className="mb-1.5 flex items-center justify-between gap-2">
                    <label
                      htmlFor={`begin-acc-${item.accountId}`}
                      className="flex min-w-0 items-center gap-2 text-sm font-semibold"
                    >
                      <span aria-hidden>{typeEmoji[item.accountType]}</span>
                      <span className="truncate">{item.accountName}</span>
                    </label>
                    <span className="shrink-0 text-[0.7rem] tabular-nums text-[var(--muted)]">
                      Auto: {formatBDT(item.autoBalance)}
                    </span>
                  </div>
                  <input
                    id={`begin-acc-${item.accountId}`}
                    type="number"
                    step="0.01"
                    inputMode="decimal"
                    className="input bg-[var(--surface)] tabular-nums"
                    value={values[item.accountId] ?? ""}
                    onChange={(e) =>
                      setValues((prev) => ({
                        ...prev,
                        [item.accountId]: e.target.value,
                      }))
                    }
                    autoFocus={
                      focusAccountId
                        ? focusAccountId === item.accountId
                        : idx === 0
                    }
                    disabled={isPending}
                    required
                  />
                </div>
              ))}
            </div>
          )}

          <div className="flex items-center justify-between rounded-xl border border-[var(--border)] px-3.5 py-2.5">
            <span className="text-xs font-semibold text-[var(--muted)]">
              Total beginning balance
            </span>
            <span className="text-base font-extrabold tabular-nums">
              {allValid ? formatBDT(liveTotal) : "—"}
            </span>
          </div>

          {error ? (
            <p
              className="rounded-lg px-3 py-2 text-xs font-medium"
              style={{
                background: "var(--expense-soft)",
                color: "var(--expense)",
              }}
            >
              {error}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={handleReset}
              disabled={isPending || items.length === 0}
              className="text-xs font-semibold text-[var(--muted)] hover:text-[var(--primary)] disabled:opacity-50"
            >
              Use last month ({formatBDT(autoTotal)})
            </button>
            <div className="ml-auto flex gap-2">
              <button
                type="button"
                onClick={onClose}
                disabled={isPending}
                className="btn btn-ghost text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isPending || !allValid}
                className="btn btn-primary text-sm"
              >
                {isPending ? "Saving…" : "Save"}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}

export function BeginningBalanceModal({
  open,
  onClose,
  month,
  monthLabel,
  items,
  isOverridden,
  focusAccountId,
}: {
  open: boolean;
  onClose: () => void;
  month: string;
  monthLabel: string;
  items: BeginningAccountItem[];
  isOverridden: boolean;
  focusAccountId?: string | null;
}) {
  if (!open) return null;
  return (
    <BeginningBalanceModalInner
      key={`${month}:${focusAccountId ?? ""}`}
      onClose={onClose}
      month={month}
      monthLabel={monthLabel}
      items={items}
      isOverridden={isOverridden}
      focusAccountId={focusAccountId}
    />
  );
}

export function EditBeginningBalanceButton({
  month,
  monthLabel,
  items,
  isOverridden,
  label = "Edit",
  className = "text-xs font-semibold text-[var(--primary)] hover:underline",
}: {
  month: string;
  monthLabel: string;
  items: BeginningAccountItem[];
  isOverridden: boolean;
  label?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={className}
      >
        {label}
      </button>
      <BeginningBalanceModal
        open={open}
        onClose={() => setOpen(false)}
        month={month}
        monthLabel={monthLabel}
        items={items}
        isOverridden={isOverridden}
      />
    </>
  );
}
