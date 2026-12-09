import Link from "next/link";
import { notFound } from "next/navigation";
import {
  getGiftEntries,
  giftCashTotal,
  giftExpenseTotal,
  giftItemCount,
  GIFT_LIST_LABEL,
  type GiftList,
} from "@/lib/gifts";
import { formatBDT } from "@/lib/money";
import { Empty } from "@/components/ui";
import GiftAddForm from "@/components/GiftAddForm";
import GiftTable from "@/components/GiftTable";

function isList(v: string): v is GiftList {
  return v === "biyer" || v === "babur";
}

export default async function GiftListPage({
  params,
}: {
  params: Promise<{ list: string }>;
}) {
  const { list: raw } = await params;
  if (!isList(raw)) notFound();
  const list = raw;

  const entries = await getGiftEntries(list);
  const gifts = entries.filter((e) => e.kind === "gift");
  const meta = entries.filter((e) => e.kind === "meta");
  const expenses = entries.filter((e) => e.kind === "expense");
  const cash = giftCashTotal(entries);
  const spent = giftExpenseTotal(entries);
  const remaining = Math.round((cash - spent) * 100) / 100;
  const items = giftItemCount(entries);
  const label = GIFT_LIST_LABEL[list];

  const metaCash = meta.find((m) => /total cash/i.test(m.name) && !/grand/i.test(m.name));
  const metaExpense = meta.find((m) => /total expense/i.test(m.name));
  const metaGrand = meta.find((m) => /grand total/i.test(m.name));

  return (
    <div>
      <div className="mb-5 flex flex-col gap-3 rise sm:flex-row sm:items-end sm:justify-between">
        <div>
          <Link href="/gifts" className="text-xs font-bold uppercase tracking-wide text-[var(--primary)]">
            ← All gift lists
          </Link>
          <h1 className="mt-1.5 text-3xl font-extrabold tracking-tight">{label}</h1>
          <p className="mt-0.5 text-sm text-[var(--muted)]">
            From the Google Sheet · separate from monthly expenses
          </p>
        </div>
        <a href="#gift-expenses" className="btn btn-ghost self-start sm:self-auto">
          Expenses from gift ↓
        </a>
      </div>

      <div className="mb-6 grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div
          className="card card-hover p-4"
          style={{
            background: "var(--income-soft)",
            borderColor: "color-mix(in srgb, var(--income) 30%, transparent)",
          }}
        >
          <p className="text-xs font-bold uppercase tracking-wide" style={{ color: "var(--income)" }}>
            Gift cash received
          </p>
          <p className="mt-1 text-xl font-extrabold tabular-nums" style={{ color: "var(--income)" }}>
            {formatBDT(cash)}
          </p>
        </div>
        <div
          className="card card-hover p-4"
          style={{
            background: "var(--expense-soft)",
            borderColor: "color-mix(in srgb, var(--expense) 30%, transparent)",
          }}
        >
          <p className="text-xs font-bold uppercase tracking-wide" style={{ color: "var(--expense)" }}>
            Expenses from gift
          </p>
          <p className="mt-1 text-xl font-extrabold tabular-nums" style={{ color: "var(--expense)" }}>
            −{formatBDT(spent)}
          </p>
          <p className="mt-0.5 text-xs text-[var(--muted)]">
            {expenses.length} {expenses.length === 1 ? "entry" : "entries"}
          </p>
        </div>
        <div
          className="card card-hover p-4"
          style={{
            background: "color-mix(in srgb, var(--gold) 14%, var(--surface))",
            borderColor: "color-mix(in srgb, var(--gold) 45%, transparent)",
          }}
        >
          <p className="text-xs font-bold uppercase tracking-wide" style={{ color: "var(--gold)" }}>
            Gift cash left
          </p>
          <p
            className="mt-1 text-xl font-extrabold tabular-nums"
            style={{ color: remaining < 0 ? "var(--expense)" : "var(--text)" }}
          >
            {formatBDT(remaining)}
          </p>
          <p className="mt-0.5 text-xs text-[var(--muted)]">Received − expenses</p>
        </div>
      </div>

      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="card card-hover p-4">
          <p className="text-xs font-medium text-[var(--muted)]">Entries</p>
          <p className="mt-1 text-xl font-extrabold tabular-nums">{gifts.length}</p>
        </div>
        <div
          className="card card-hover p-4"
          style={{
            background: "var(--income-soft)",
            borderColor: "color-mix(in srgb, var(--income) 30%, transparent)",
          }}
        >
          <p className="text-xs font-bold uppercase tracking-wide" style={{ color: "var(--income)" }}>
            Cash gifts
          </p>
          <p className="mt-1 text-xl font-extrabold tabular-nums" style={{ color: "var(--income)" }}>
            {formatBDT(cash)}
          </p>
        </div>
        <div className="card card-hover p-4">
          <p className="text-xs font-medium text-[var(--muted)]">Item gifts</p>
          <p className="mt-1 text-xl font-extrabold tabular-nums">{items}</p>
        </div>
        {metaGrand?.amount != null ? (
          <div
            className="card card-hover p-4"
            style={{
              background: "color-mix(in srgb, var(--gold) 14%, var(--surface))",
              borderColor: "color-mix(in srgb, var(--gold) 45%, transparent)",
            }}
          >
            <p className="text-xs font-bold uppercase tracking-wide" style={{ color: "var(--gold)" }}>
              {metaGrand.name}
            </p>
            <p className="mt-1 text-xl font-extrabold tabular-nums">{formatBDT(Number(metaGrand.amount))}</p>
          </div>
        ) : (
          <div className="card card-hover p-4">
            <p className="text-xs font-medium text-[var(--muted)]">Sheet cash total</p>
            <p className="mt-1 text-xl font-extrabold tabular-nums">
              {metaCash?.amount != null ? formatBDT(Number(metaCash.amount)) : "—"}
            </p>
          </div>
        )}
      </div>

      {metaExpense?.amount != null ? (
        <p className="mb-4 text-sm text-[var(--muted)]">
          Sheet total expense:{" "}
          <span className="font-semibold text-[var(--expense)]">
            {formatBDT(Number(metaExpense.amount))}
          </span>
          {metaCash?.amount != null ? (
            <>
              {" "}
              · listed cash in hand:{" "}
              <span className="font-semibold">{formatBDT(Number(metaCash.amount))}</span>
            </>
          ) : null}
        </p>
      ) : null}

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-4">
          <GiftAddForm list={list} />
        </div>

        <div className="lg:col-span-8">
          {gifts.length === 0 ? (
            <Empty>
              No gifts yet. Add one on the left, or run{" "}
              <code className="text-xs">npm run seed:google</code> after creating the table.
            </Empty>
          ) : (
            <GiftTable
              list={list}
              cashTotal={cash}
              rows={gifts.map((g) => ({
                id: g.id,
                name: g.name,
                amount: g.amount != null ? Number(g.amount) : null,
                item: g.item,
              }))}
            />
          )}
        </div>
      </div>

      <section id="gift-expenses" className="mt-8 scroll-mt-20">
        <div className="mb-3">
          <h2 className="text-xl font-extrabold tracking-tight">Expenses from gift</h2>
          <p className="text-sm text-[var(--muted)]">
            Money spent out of the {label} cash · {formatBDT(cash)} received − {formatBDT(spent)} spent ={" "}
            <span className="font-semibold" style={{ color: remaining < 0 ? "var(--expense)" : "var(--text)" }}>
              {formatBDT(remaining)} left
            </span>
          </p>
        </div>
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="lg:col-span-4">
            <GiftAddForm list={list} kind="expense" />
          </div>
          <div className="lg:col-span-8">
            {expenses.length === 0 ? (
              <Empty>No expenses from this gift money yet. Add one on the left.</Empty>
            ) : (
              <GiftTable
                list={list}
                kind="expense"
                cashTotal={spent}
                rows={expenses.map((e) => ({
                  id: e.id,
                  name: e.name,
                  amount: e.amount != null ? Number(e.amount) : null,
                  item: e.item,
                }))}
              />
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
