import { getDebts, debtTotals, getDebtTxns } from "@/lib/debts";
import { getAccounts } from "@/lib/data";
import { formatBDT } from "@/lib/money";
import { ACCOUNT_TYPE_LABEL, DEBT_KIND_LABEL } from "@/lib/types";
import type { Account, AccountType, DebtTxn } from "@/lib/types";
import { Empty, SectionTitle, StatTile } from "@/components/ui";
import { createDebt, deleteDebt, payDebt, settleDebt } from "./actions";

const TYPE_ORDER: AccountType[] = ["cash", "bank", "mobile"];

function AccountSelect({
  accounts,
  name = "account_id",
  noneLabel,
}: {
  accounts: Account[];
  name?: string;
  noneLabel: string;
}) {
  const first = TYPE_ORDER.flatMap((t) => accounts.filter((a) => a.type === t))[0];
  return (
    <select name={name} className="input" defaultValue={first?.id ?? ""}>
      {TYPE_ORDER.map((t) => {
        const group = accounts.filter((a) => a.type === t);
        if (group.length === 0) return null;
        return (
          <optgroup key={t} label={ACCOUNT_TYPE_LABEL[t]}>
            {group.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </optgroup>
        );
      })}
      <option value="">{noneLabel}</option>
    </select>
  );
}

function History({ txns, accountName }: { txns: DebtTxn[]; accountName: Map<string, string> }) {
  if (txns.length === 0) return null;
  return (
    <details className="text-xs">
      <summary className="cursor-pointer font-semibold text-[var(--muted)]">
        History ({txns.length})
      </summary>
      <ul className="mt-2 space-y-1">
        {txns.map((t) => (
          <li key={t.id} className="flex justify-between gap-2">
            <span className="min-w-0 truncate">
              {t.date} · {accountName.get(t.account_id) ?? "Account"} · {t.description}
            </span>
            <span
              className="shrink-0 font-semibold tabular-nums"
              style={{ color: t.type === "expense" ? "var(--expense)" : "var(--income)" }}
            >
              {t.type === "expense" ? "−" : "+"}
              {formatBDT(Number(t.amount))}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}

export default async function DebtsPage() {
  const [debts, allAccounts] = await Promise.all([getDebts(true), getAccounts()]);
  const accounts = allAccounts.filter((a) => !a.archived);
  const accountName = new Map(allAccounts.map((a) => [a.id, a.name]));
  const open = debts.filter((d) => !d.settled);
  const settled = debts.filter((d) => d.settled);
  const totals = debtTotals(open);
  const txns = await getDebtTxns(debts.map((d) => d.id));
  const today = new Date().toISOString().slice(0, 10);

  return (
    <div>
      <div className="mb-5">
        <h1 className="font-display text-2xl font-extrabold tracking-tight">Loans &amp; debts</h1>
        <p className="text-sm text-[var(--muted)]">
          Loans are recorded as income or expense on the account you pick
        </p>
      </div>

      <div className="mb-6 grid grid-cols-3 gap-2.5">
        <StatTile label="I owe" value={totals.owe} tone="expense" />
        <StatTile label="Owed to me" value={totals.lent} tone="income" />
        <StatTile label="Net" value={totals.net} tone={totals.net < 0 ? "expense" : "income"} />
      </div>

      {open.length === 0 ? (
        <Empty>No open debts. Add one below.</Empty>
      ) : (
        <div className="mb-6 space-y-3">
          {open.map((d) => {
            const paid = Number(d.principal) - Number(d.remaining);
            const pct = Number(d.principal) > 0 ? (paid / Number(d.principal)) * 100 : 0;
            return (
              <div key={d.id} className="card space-y-3 p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold">{d.name}</p>
                    <p className="text-xs text-[var(--muted)]">
                      {DEBT_KIND_LABEL[d.kind]}
                      {d.counterparty ? ` · ${d.counterparty}` : ""}
                      {d.due_date ? ` · due ${d.due_date}` : ""}
                    </p>
                  </div>
                  <div className="text-right">
                    <p
                      className="text-lg font-extrabold tabular-nums"
                      style={{ color: d.kind === "owe" ? "var(--expense)" : "var(--income)" }}
                    >
                      {formatBDT(Number(d.remaining))}
                    </p>
                    <p className="text-[0.65rem] text-[var(--muted)]">
                      left of {formatBDT(Number(d.principal))}
                    </p>
                  </div>
                </div>

                {paid > 0 ? (
                  <div className="h-1.5 overflow-hidden rounded-full bg-[var(--border)]">
                    <div
                      className="h-full rounded-full"
                      style={{ width: `${Math.min(100, pct)}%`, background: "var(--income)" }}
                    />
                  </div>
                ) : null}

                <form action={payDebt} className="space-y-2">
                  <input type="hidden" name="id" value={d.id} />
                  <p className="text-xs font-semibold text-[var(--muted)]">
                    {d.kind === "owe" ? "Repay (expense)" : "Collect (income)"}
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    <input
                      name="amount"
                      inputMode="decimal"
                      placeholder="Amount"
                      className="input"
                    />
                    <input name="date" type="date" defaultValue={today} className="input" />
                  </div>
                  <AccountSelect accounts={accounts} noneLabel="Don't record a transaction" />
                  <div className="flex gap-2">
                    <button className="btn btn-ghost flex-1 text-sm">
                      {d.kind === "owe" ? "Pay part" : "Receive part"}
                    </button>
                    <button name="full" value="1" className="btn btn-primary flex-1 text-sm">
                      Settle {formatBDT(Number(d.remaining))}
                    </button>
                  </div>
                </form>

                <History txns={txns.get(d.id) ?? []} accountName={accountName} />

                <div className="flex justify-end gap-4">
                  <form action={settleDebt}>
                    <input type="hidden" name="id" value={d.id} />
                    <button className="text-xs font-semibold text-[var(--muted)]">
                      Close without payment
                    </button>
                  </form>
                  <form action={deleteDebt}>
                    <input type="hidden" name="id" value={d.id} />
                    <button className="text-xs font-semibold text-[var(--expense)]">Delete</button>
                  </form>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <SectionTitle>Add debt</SectionTitle>
      <form action={createDebt} className="card space-y-3 p-4 sm:max-w-lg">
        <div>
          <label className="label">Type</label>
          <select name="kind" className="input" defaultValue="owe">
            <option value="owe">I borrowed (I owe someone) — income</option>
            <option value="lent">I lent (someone owes me) — expense</option>
          </select>
        </div>
        <div>
          <label className="label">Title</label>
          <input name="name" className="input" placeholder="e.g. Personal loan" required />
        </div>
        <div>
          <label className="label">Person</label>
          <input name="counterparty" className="input" placeholder="Name" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Amount (৳)</label>
            <input name="principal" inputMode="decimal" className="input" required />
          </div>
          <div>
            <label className="label">Date</label>
            <input name="date" type="date" defaultValue={today} className="input" />
          </div>
        </div>
        <div>
          <label className="label">Account (cash / bank / wallet)</label>
          <AccountSelect accounts={accounts} noneLabel="Don't record (old loan)" />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label">Due date</label>
            <input name="due_date" type="date" className="input" />
          </div>
          <div>
            <label className="label">Note</label>
            <input name="note" className="input" />
          </div>
        </div>
        <button className="btn btn-primary w-full">Add</button>
      </form>

      {settled.length > 0 ? (
        <>
          <SectionTitle>Settled</SectionTitle>
          <div className="space-y-2 opacity-70">
            {settled.map((d) => (
              <div key={d.id} className="card space-y-2 p-3 text-sm">
                <div className="flex justify-between gap-2">
                  <span>
                    {d.name}
                    <span className="text-xs text-[var(--muted)]">
                      {" "}
                      · {DEBT_KIND_LABEL[d.kind]} · {formatBDT(Number(d.principal))}
                    </span>
                  </span>
                  <form action={deleteDebt}>
                    <input type="hidden" name="id" value={d.id} />
                    <button className="text-xs text-[var(--expense)]">Delete</button>
                  </form>
                </div>
                <History txns={txns.get(d.id) ?? []} accountName={accountName} />
              </div>
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}
