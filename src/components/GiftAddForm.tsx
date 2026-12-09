"use client";

import { useRef, useState, useTransition } from "react";
import { addGift } from "@/app/(app)/gifts/actions";
import type { GiftList } from "@/lib/gifts";

export default function GiftAddForm({
  list,
  kind = "gift",
}: {
  list: GiftList;
  kind?: "gift" | "expense";
}) {
  const isExpense = kind === "expense";
  const formRef = useRef<HTMLFormElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  return (
    <form
      ref={formRef}
      className="card space-y-3 p-4"
      action={(fd) => {
        setError(null);
        start(async () => {
          const res = await addGift(fd);
          if (res?.error) setError(res.error);
          else formRef.current?.reset();
        });
      }}
    >
      <input type="hidden" name="list" value={list} />
      <input type="hidden" name="kind" value={kind} />
      <p className="text-sm font-bold">{isExpense ? "Add expense from gift" : "Add entry"}</p>
      <div>
        <label className="label" htmlFor={`${kind}-name`}>
          {isExpense ? "Spent on" : "Name"}
        </label>
        <input
          id={`${kind}-name`}
          name="name"
          className="input"
          placeholder={isExpense ? "e.g. Venue, Catering, Gold" : "Who gave the gift"}
          required
        />
      </div>
      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="label" htmlFor={`${kind}-amount`}>
            Amount (৳)
          </label>
          <input
            id={`${kind}-amount`}
            name="amount"
            className="input"
            inputMode="decimal"
            placeholder={isExpense ? "Amount spent" : "Optional if item"}
            required={isExpense}
          />
        </div>
        <div>
          <label className="label" htmlFor={`${kind}-item`}>
            {isExpense ? "Note" : "Item"}
          </label>
          <input
            id={`${kind}-item`}
            name="item"
            className="input"
            placeholder={isExpense ? "Optional" : "e.g. Shari, Dress"}
          />
        </div>
      </div>
      {error ? <p className="text-sm text-[var(--expense)]">{error}</p> : null}
      <button type="submit" className="btn btn-primary w-full" disabled={pending}>
        {pending ? "Saving…" : isExpense ? "Add expense" : "Add gift"}
      </button>
    </form>
  );
}
