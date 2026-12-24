import type { PagedRows } from "@/lib/firebase/paging";

/** "26–50 of 1,032" with Previous and Next. Hidden while one page is enough. */
export function TablePager({
  label,
  list,
}: {
  /** What the table lists, for screen readers. */
  label: string;
  list: Pick<
    PagedRows<unknown>,
    "rows" | "page" | "pageSize" | "total" | "hasNext" | "loading" | "goTo"
  >;
}) {
  if (list.page === 0 && !list.hasNext) return null;
  const first = list.page * list.pageSize + 1;
  const last = list.page * list.pageSize + list.rows.length;
  const buttonClass =
    "rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40";
  return (
    <nav
      aria-label={`${label} pages`}
      className="flex items-center justify-end gap-3 px-3 py-2.5"
    >
      <span className="text-xs text-slate-500" aria-live="polite">
        {first.toLocaleString("en-IN")}–{last.toLocaleString("en-IN")}
        {list.total != null ? ` of ${list.total.toLocaleString("en-IN")}` : ""}
      </span>
      <button
        type="button"
        disabled={list.loading || list.page === 0}
        onClick={() => list.goTo(list.page - 1)}
        className={buttonClass}
      >
        Previous
      </button>
      <button
        type="button"
        disabled={list.loading || !list.hasNext}
        onClick={() => list.goTo(list.page + 1)}
        className={buttonClass}
      >
        Next
      </button>
    </nav>
  );
}
