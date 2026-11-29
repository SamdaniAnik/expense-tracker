import { cache } from "react";
import { createClient } from "@/lib/supabase/server";
import type { Debt, DebtTxn } from "@/lib/types";

export const getDebts = cache(async (includeSettled = false): Promise<Debt[]> => {
  try {
    const supabase = await createClient();
    let q = supabase.from("debts").select("*").order("due_date", { ascending: true });
    if (!includeSettled) q = q.eq("settled", false);
    const { data, error } = await q;
    if (error) return [];
    return (data ?? []) as Debt[];
  } catch {
    return [];
  }
});

export function debtTotals(debts: Debt[]) {
  let owe = 0;
  let lent = 0;
  for (const d of debts) {
    if (d.settled) continue;
    if (d.kind === "owe") owe += Number(d.remaining);
    else lent += Number(d.remaining);
  }
  return { owe, lent, net: lent - owe };
}

/** Loan-linked transactions grouped by debt id, oldest first.
 * Empty when supabase/loans.sql (debt_id column) has not been applied yet. */
export async function getDebtTxns(debtIds: string[]): Promise<Map<string, DebtTxn[]>> {
  const out = new Map<string, DebtTxn[]>();
  if (debtIds.length === 0) return out;
  try {
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("transactions")
      .select("id,debt_id,account_id,date,type,amount,description")
      .in("debt_id", debtIds)
      .order("date", { ascending: true })
      .order("created_at", { ascending: true });
    if (error) return out;
    for (const t of (data ?? []) as DebtTxn[]) {
      const list = out.get(t.debt_id) ?? [];
      list.push(t);
      out.set(t.debt_id, list);
    }
  } catch {
    // ignore — history is optional
  }
  return out;
}
