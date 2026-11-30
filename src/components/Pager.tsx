"use client";

import { useRouter, useSearchParams, usePathname } from "next/navigation";

export default function Pager({
  page,
  pageCount,
  total,
}: {
  page: number;
  pageCount: number;
  total: number;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  function go(p: number) {
    const next = new URLSearchParams(params.toString());
    if (p <= 1) next.delete("page");
    else next.set("page", String(p));
    router.push(`${pathname}?${next.toString()}`);
  }

  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
      <p className="text-xs font-semibold text-[var(--muted)]">
        Page {page} of {pageCount} · {total.toLocaleString()} total
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          className="btn btn-ghost text-sm"
          disabled={page <= 1}
          onClick={() => go(page - 1)}
        >
          Prev
        </button>
        <button
          type="button"
          className="btn btn-ghost text-sm"
          disabled={page >= pageCount}
          onClick={() => go(page + 1)}
        >
          Next
        </button>
      </div>
    </div>
  );
}
