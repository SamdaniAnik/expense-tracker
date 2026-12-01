"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";

export interface BeginningBalanceInput {
  accountId: string;
  balance: number;
}

function isMissingTableError(err: { code?: string; message?: string }) {
  const msg = err.message ?? "";
  return (
    err.code === "42P01" ||
    msg.includes("month_opening_balances") ||
    msg.includes("schema cache")
  );
}

export async function saveBeginningBalances(
  month: string,
  entries: BeginningBalanceInput[],
): Promise<{ ok?: true; error?: string }> {
  if (!/^\d{4}-\d{2}$/.test(month)) {
    return { error: "Invalid month format." };
  }
  if (!Array.isArray(entries) || entries.length === 0) {
    return { error: "No accounts to update." };
  }

  for (const e of entries) {
    if (!e.accountId || !Number.isFinite(e.balance)) {
      return { error: "Enter a valid number for every account." };
    }
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { error: "Please sign in again." };
  }

  const rows = entries.map((e) => ({
    user_id: user.id,
    month,
    account_id: e.accountId,
    balance: Math.round(e.balance * 100) / 100,
  }));

  const { error } = await supabase
    .from("month_opening_balances")
    .upsert(rows, { onConflict: "user_id,month,account_id" });

  if (error) {
    if (isMissingTableError(error)) {
      return {
        error:
          "Database table not created yet. Run supabase/month-opening-balances.sql in Supabase SQL Editor.",
      };
    }
    return { error: error.message };
  }

  revalidatePath("/");
  revalidatePath("/months");
  revalidatePath("/accounts");
  revalidatePath("/insights");
  return { ok: true };
}

export async function resetBeginningBalances(
  month: string,
): Promise<{ ok?: true; error?: string }> {
  if (!/^\d{4}-\d{2}$/.test(month)) {
    return { error: "Invalid month format." };
  }

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return { error: "Please sign in again." };
  }

  const { error } = await supabase
    .from("month_opening_balances")
    .delete()
    .eq("user_id", user.id)
    .eq("month", month);

  if (error && !isMissingTableError(error)) {
    return { error: error.message };
  }

  revalidatePath("/");
  revalidatePath("/months");
  revalidatePath("/accounts");
  revalidatePath("/insights");
  return { ok: true };
}

