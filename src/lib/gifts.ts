import { cache } from "react";
import { createClient } from "@/lib/supabase/server";

export const GIFT_LISTS = ["biyer", "babur", "sumaiya"] as const;
export type GiftList = (typeof GIFT_LISTS)[number];

export function isGiftList(v: string): v is GiftList {
  return (GIFT_LISTS as readonly string[]).includes(v);
}
export type GiftKind = "gift" | "meta" | "expense";

export interface GiftEntry {
  id: string;
  user_id: string;
  list: GiftList;
  name: string;
  amount: number | null;
  item: string | null;
  kind: GiftKind;
  sort_order: number;
  created_at: string;
}

export const GIFT_LIST_LABEL: Record<GiftList, string> = {
  biyer: "Biyer Gift",
  babur: "Babur Gift",
  sumaiya: "Sumaiya Gift",
};

export const GIFT_LIST_BLURB: Record<GiftList, string> = {
  biyer: "Wedding gift register from the spreadsheet",
  babur: "Baby gift register from the spreadsheet",
  sumaiya: "Gifts for Sumaiya",
};

export const getGiftEntries = cache(async (list: GiftList): Promise<GiftEntry[]> => {
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("gift_entries")
    .select("*")
    .eq("list", list)
    .order("sort_order", { ascending: true })
    .order("created_at", { ascending: true });
  if (error) {
    // Table may not exist yet before gifts.sql is run
    if (error.message.includes("gift_entries") || error.code === "42P01") {
      return [];
    }
    throw error;
  }
  return (data ?? []) as GiftEntry[];
});

export function giftCashTotal(entries: GiftEntry[]): number {
  return entries
    .filter((e) => e.kind === "gift" && e.amount != null)
    .reduce((s, e) => s + Number(e.amount), 0);
}

export function giftItemCount(entries: GiftEntry[]): number {
  return entries.filter((e) => e.kind === "gift" && (e.item || e.amount == null)).length;
}

/** Money spent out of the gift cash (entries with kind "expense"). */
export function giftExpenseTotal(entries: GiftEntry[]): number {
  return entries
    .filter((e) => e.kind === "expense" && e.amount != null)
    .reduce((s, e) => s + Number(e.amount), 0);
}

/** Cash gifts received minus expenses paid from them. */
export function giftCashRemaining(entries: GiftEntry[]): number {
  return Math.round((giftCashTotal(entries) - giftExpenseTotal(entries)) * 100) / 100;
}
