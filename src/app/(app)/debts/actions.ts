"use server";

import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { DebtKind, TxType } from "@/lib/types";

type Supabase = Awaited<ReturnType<typeof createClient>>;

const LOAN_CATEGORY = "Loan";

function num(v: FormDataEntryValue | null): number {
  return Number(String(v ?? "").replace(/[^0-9.-]/g, ""));
}

function today() {
  return new Date().toISOString().slice(0, 10);
}

function bust(userId: string) {
  updateTag(`txns-${userId}`);
  revalidatePath("/debts");
  revalidatePath("/");
  revalidatePath("/transactions");
  revalidatePath("/months");
  revalidatePath("/insights");
  revalidatePath("/accounts");
  revalidatePath("/budgets");
}

/**
 * Record a loan movement as a normal income/expense on the chosen account
 * (cash, bank or mobile wallet), linked back to the loan via debt_id.
 * Falls back to an unlinked transaction if supabase/loans.sql isn't applied.
 */
async function insertLoanTx(
  supabase: Supabase,
  userId: string,
  tx: {
    debt_id: string;
    account_id: string;
    date: string;
    type: TxType;
    amount: number;
    description: string;
    note: string | null;
  },
) {
  const { data: membership } = await supabase
    .from("household_members")
    .select("household_id")
    .eq("user_id", userId)
    .maybeSingle();

  const row = {
    user_id: userId,
    account_id: tx.account_id,
    date: tx.date,
    type: tx.type,
    amount: tx.amount,
    description: tx.description,
    category: LOAN_CATEGORY,
    note: tx.note,
    debt_id: tx.debt_id,
    household_id: membership?.household_id ?? null,
  };

  const { error } = await supabase.from("transactions").insert(row);
  if (!error) return null;

  // Schema not fully migrated — retry with base columns only.
  const legacy: Record<string, unknown> = { ...row };
  delete legacy.debt_id;
  delete legacy.household_id;
  const { error: e2 } = await supabase.from("transactions").insert(legacy);
  return e2;
}

/** Loan taken → money comes in; loan given → money goes out. */
function creationTx(kind: DebtKind, name: string, who: string) {
  const party = who ? ` (${who})` : "";
  return kind === "owe"
    ? { type: "income" as const, description: `Loan taken: ${name}${party}` }
    : { type: "expense" as const, description: `Loan given: ${name}${party}` };
}

/** Repaying what I owe → expense; collecting what I lent → income. */
function settlementTx(kind: DebtKind, name: string, who: string, full: boolean) {
  const party = who ? ` (${who})` : "";
  const tag = full ? " — final" : "";
  return kind === "owe"
    ? { type: "expense" as const, description: `Loan repayment: ${name}${party}${tag}` }
    : { type: "income" as const, description: `Loan collected: ${name}${party}${tag}` };
}

export async function createDebt(formData: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const kind = String(formData.get("kind") ?? "owe") as DebtKind;
  const name = String(formData.get("name") ?? "").trim();
  const counterparty = String(formData.get("counterparty") ?? "").trim();
  const principal = num(formData.get("principal"));
  const due_date = String(formData.get("due_date") ?? "").trim() || null;
  const note = String(formData.get("note") ?? "").trim() || null;
  const account_id = String(formData.get("account_id") ?? "").trim();
  const date = String(formData.get("date") ?? "").trim() || today();

  if ((kind !== "owe" && kind !== "lent") || !name || !Number.isFinite(principal) || principal <= 0) {
    redirect("/debts");
  }

  const { data: debt, error } = await supabase
    .from("debts")
    .insert({
      user_id: user.id,
      kind,
      name,
      counterparty,
      principal,
      remaining: principal,
      due_date,
      note,
    })
    .select("id")
    .single();

  if (!error && debt && account_id) {
    await insertLoanTx(supabase, user.id, {
      debt_id: debt.id as string,
      account_id,
      date,
      amount: principal,
      note,
      ...creationTx(kind, name, counterparty),
    });
  }

  bust(user.id);
  redirect("/debts");
}

/**
 * Record one settlement installment. A loan can be settled over many
 * payments, each from/to any account. `full` pays off whatever remains.
 */
export async function payDebt(formData: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const id = String(formData.get("id") ?? "");
  const full = String(formData.get("full") ?? "") === "1";
  const account_id = String(formData.get("account_id") ?? "").trim();
  const date = String(formData.get("date") ?? "").trim() || today();
  const note = String(formData.get("note") ?? "").trim() || null;
  if (!id) redirect("/debts");

  const { data: debt } = await supabase.from("debts").select("*").eq("id", id).maybeSingle();
  if (!debt) redirect("/debts");

  const remainingBefore = Number(debt.remaining);
  const asked = full ? remainingBefore : num(formData.get("amount"));
  if (!Number.isFinite(asked) || asked <= 0 || remainingBefore <= 0) redirect("/debts");

  const pay = Math.min(asked, remainingBefore);
  const remaining = Math.round((remainingBefore - pay) * 100) / 100;

  if (account_id) {
    const err = await insertLoanTx(supabase, user.id, {
      debt_id: id,
      account_id,
      date,
      amount: pay,
      note,
      ...settlementTx(debt.kind as DebtKind, debt.name as string, debt.counterparty as string, remaining <= 0),
    });
    if (err) redirect("/debts");
  }

  await supabase.from("debts").update({ remaining, settled: remaining <= 0 }).eq("id", id);

  bust(user.id);
  redirect("/debts");
}

/** Close a loan without recording money (e.g. forgiven / written off). */
export async function settleDebt(formData: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const id = String(formData.get("id") ?? "");
  if (id) await supabase.from("debts").update({ remaining: 0, settled: true }).eq("id", id);

  bust(user.id);
  redirect("/debts");
}

/** Delete a loan together with the income/expense entries it created. */
export async function deleteDebt(formData: FormData) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) redirect("/login");

  const id = String(formData.get("id") ?? "");
  if (id) {
    // Ignored if the debt_id column isn't migrated yet.
    await supabase.from("transactions").delete().eq("debt_id", id);
    await supabase.from("debts").delete().eq("id", id);
  }

  bust(user.id);
  redirect("/debts");
}
