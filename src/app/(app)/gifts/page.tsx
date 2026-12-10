import Link from "next/link";
import {
  getGiftEntries,
  giftCashTotal,
  giftExpenseTotal,
  GIFT_LISTS,
  GIFT_LIST_BLURB,
  GIFT_LIST_LABEL,
} from "@/lib/gifts";
import { formatBDT } from "@/lib/money";

export default async function GiftsIndexPage() {
  const lists = await Promise.all(GIFT_LISTS.map((list) => getGiftEntries(list)));

  const cards = GIFT_LISTS.map((list, i) => {
    const entries = lists[i];
    return {
      list,
      href: `/gifts/${list}`,
      blurb: GIFT_LIST_BLURB[list],
      gifts: entries.filter((e) => e.kind === "gift"),
      cash: giftCashTotal(entries),
      spent: giftExpenseTotal(entries),
    };
  });

  return (
    <div>
      <div className="mb-6 rise">
        <p className="text-xs font-bold uppercase tracking-[0.18em] text-[var(--primary)]">Registers</p>
        <h1 className="mt-1 text-3xl font-extrabold tracking-tight">Gift lists</h1>
        <p className="mt-0.5 text-sm text-[var(--muted)]">
          Separate from the monthly ledger — Biyer, Babur and Sumaiya gift registers.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {cards.map((c, i) => (
          <Link
            key={c.list}
            href={c.href}
            className={`card card-hover rise group block p-5 ${i % 2 === 1 ? "rise-1" : ""}`}
          >
            <div className="flex items-center gap-3">
              <span
                className="flex h-11 w-11 items-center justify-center rounded-2xl text-xl"
                style={{
                  background: "color-mix(in srgb, var(--primary) 12%, var(--surface))",
                  boxShadow: "inset 0 0 0 1px color-mix(in srgb, var(--primary) 25%, transparent)",
                }}
              >
                🎁
              </span>
              <div>
                <p className="text-lg font-bold">{GIFT_LIST_LABEL[c.list]}</p>
                <p className="text-sm text-[var(--muted)]">{c.blurb}</p>
              </div>
            </div>
            <div className="mt-4 flex items-center justify-between border-t border-[var(--border)] pt-4 text-sm">
              <span className="pill">{c.gifts.length} entries</span>
              <span className="font-extrabold tabular-nums text-[var(--primary)]">
                {formatBDT(c.cash)} <span className="text-xs font-semibold text-[var(--muted)]">cash</span>
              </span>
            </div>
            <div className="mt-2 flex items-center justify-between text-sm">
              <span className="text-[var(--muted)]">
                Expenses from gift{" "}
                <span className="font-semibold tabular-nums" style={{ color: "var(--expense)" }}>
                  −{formatBDT(c.spent)}
                </span>
              </span>
              <span
                className="font-extrabold tabular-nums"
                style={{ color: c.cash - c.spent < 0 ? "var(--expense)" : "var(--text)" }}
              >
                {formatBDT(Math.round((c.cash - c.spent) * 100) / 100)}{" "}
                <span className="text-xs font-semibold text-[var(--muted)]">left</span>
              </span>
            </div>
          </Link>
        ))}
      </div>

      {lists.every((l) => l.length === 0) ? (
        <p className="mt-6 text-sm text-[var(--muted)]">
          No gift rows yet. Run{" "}
          <code className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 text-xs">supabase/gifts.sql</code>{" "}
          in Supabase, then{" "}
          <code className="rounded bg-[var(--surface-2)] px-1.5 py-0.5 text-xs">npm run seed:google</code>.
        </p>
      ) : null}
    </div>
  );
}
