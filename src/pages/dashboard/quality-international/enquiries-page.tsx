import { useCallback, useEffect, useState } from "react";
import { EmptyState, PageHeader, Panel } from "@/components/dashboard-shell";
import { Icon } from "@/components/icon";
import { useAuth } from "@/features/auth/AuthProvider";
import { firebaseClient } from "@/lib/firebase/client";
import type { Enquiry, EnquiryStatus } from "@/lib/firebase/types";
import { formatDateTime } from "@/lib/format-date";

const STATUS_LABELS: Record<EnquiryStatus, string> = {
  new: "New",
  contacted: "Contacted",
  closed: "Closed",
};
const STATUSES = Object.keys(STATUS_LABELS) as EnquiryStatus[];

const STATUS_CLASS: Record<EnquiryStatus, string> = {
  new: "border-amber-300 bg-amber-50 text-amber-800",
  contacted: "border-emerald-300 bg-emerald-50 text-emerald-800",
  closed: "border-line bg-slate-50 text-ink-2",
};

/** WhatsApp chat link when the visitor typed a usable number, else null. */
function whatsAppUrl(phone: string): string | null {
  const digits = phone.replace(/\D/g, "").replace(/^0+/, "");
  if (digits.length < 10 || digits.length > 15) return null;
  // Ten digits is an Indian mobile number typed without its country code.
  return `https://wa.me/${digits.length === 10 ? `91${digits}` : digits}`;
}

export function QiEnquiriesPage() {
  const { profile } = useAuth();
  const canDelete = profile?.role === "super_admin";
  const [rows, setRows] = useState<Enquiry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"all" | EnquiryStatus>("all");
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Enquiry | null>(null);

  const load = useCallback(async () => {
    const { data, error: loadError } = await firebaseClient
      .from("enquiries")
      .select("*")
      .order("created_at", { ascending: false });
    if (loadError) setError(loadError.message);
    else setRows((data ?? []) as Enquiry[]);
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
    return firebaseClient.subscribeCollections(["enquiries"], () => void load());
  }, [load]);

  async function setStatus(row: Enquiry, status: EnquiryStatus) {
    setBusyId(row.id);
    setError(null);
    const { error: saveError } = await firebaseClient
      .from("enquiries")
      .update({
        status,
        handled_by: profile?.id ?? null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", row.id);
    if (saveError) setError(saveError.message);
    else {
      setRows((prev) =>
        prev.map((r) => (r.id === row.id ? { ...r, status } : r)),
      );
      window.dispatchEvent(new Event("qi-enquiries-updated"));
    }
    setBusyId(null);
  }

  async function confirmDelete() {
    if (!deleting) return;
    setBusyId(deleting.id);
    setError(null);
    const { error: deleteError } = await firebaseClient
      .from("enquiries")
      .delete()
      .eq("id", deleting.id);
    if (deleteError) setError(deleteError.message);
    else {
      setRows((prev) => prev.filter((r) => r.id !== deleting.id));
      window.dispatchEvent(new Event("qi-enquiries-updated"));
    }
    setDeleting(null);
    setBusyId(null);
  }

  const needle = search.trim().toLowerCase();
  const visible = rows.filter(
    (r) =>
      (filter === "all" || r.status === filter) &&
      (!needle ||
        [r.name, r.organization, r.phone, r.email, r.service, r.standard, r.message]
          .filter(Boolean)
          .some((v) => v!.toLowerCase().includes(needle))),
  );

  return (
    <div>
      <PageHeader
        title="Website Enquiries"
        description="Every enquiry sent from the Contact page of the website. Mark one Contacted once you have replied, and Closed when nothing more is needed."
        actions={
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, lab, phone…"
            aria-label="Search enquiries"
            className="w-full rounded-lg border border-line bg-white px-3 py-2 text-sm text-ink sm:w-64"
          />
        }
      />

      <div className="segmented mb-4" role="group" aria-label="Filter by status">
        {(["all", ...STATUSES] as const).map((id) => (
          <button
            key={id}
            type="button"
            aria-pressed={filter === id}
            onClick={() => setFilter(id)}
          >
            {id === "all" ? "All" : STATUS_LABELS[id]} (
            {id === "all"
              ? rows.length
              : rows.filter((r) => r.status === id).length}
            )
          </button>
        ))}
      </div>

      {error ? (
        <p role="alert" className="mb-4 text-sm text-red-600">
          {error}
        </p>
      ) : null}

      {loading ? (
        <p className="py-10 text-center text-sm text-ink-2">Loading enquiries…</p>
      ) : visible.length === 0 ? (
        error && rows.length === 0 ? null : (
          <EmptyState
            message={
              rows.length === 0
                ? "No enquiries yet."
                : "No enquiries match this filter."
            }
          />
        )
      ) : (
        <div className="space-y-3">
          {visible.map((row) => {
            const whatsApp = whatsAppUrl(row.phone);
            const needed = [row.service, row.standard, row.delivery_mode]
              .filter(Boolean)
              .join(" · ");
            return (
              <Panel key={row.id}>
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="break-words text-base font-semibold text-ink">
                      {row.name}
                    </h2>
                    {row.organization ? (
                      <p className="break-words text-sm text-ink-2">
                        {row.organization}
                      </p>
                    ) : null}
                    <p className="text-xs text-ink-2">
                      {formatDateTime(row.created_at)}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      value={row.status}
                      disabled={busyId === row.id}
                      aria-label={`Status of the enquiry from ${row.name}`}
                      onChange={(e) =>
                        void setStatus(row, e.target.value as EnquiryStatus)
                      }
                      className={`rounded-lg border px-2 py-1.5 text-xs font-semibold ${STATUS_CLASS[row.status]}`}
                    >
                      {STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {STATUS_LABELS[s]}
                        </option>
                      ))}
                    </select>
                    {canDelete ? (
                      <button
                        type="button"
                        className="icon-button"
                        disabled={busyId === row.id}
                        title="Delete"
                        aria-label={`Delete the enquiry from ${row.name}`}
                        onClick={() => setDeleting(row)}
                      >
                        <Icon name="trash" />
                      </button>
                    ) : null}
                  </div>
                </div>
                {needed ? (
                  <p className="mt-3 break-words text-sm font-medium text-ink">
                    {needed}
                  </p>
                ) : null}
                {row.message ? (
                  <p className="mt-1 whitespace-pre-wrap break-words text-sm text-ink-2">
                    {row.message}
                  </p>
                ) : null}
                <div className="mt-3 flex flex-wrap items-center gap-2 text-xs font-semibold">
                  <a
                    href={`tel:${row.phone.replace(/[^\d+]/g, "")}`}
                    className="rounded-full bg-accent px-3 py-1.5 text-white hover:bg-accent-hover"
                  >
                    Call {row.phone}
                  </a>
                  {whatsApp ? (
                    <a
                      href={whatsApp}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-full border border-line bg-white px-3 py-1.5 text-ink hover:bg-fill"
                    >
                      WhatsApp
                    </a>
                  ) : null}
                  <a
                    href={`mailto:${encodeURIComponent(row.email).replace("%40", "@")}`}
                    className="break-all rounded-full border border-line bg-white px-3 py-1.5 text-ink hover:bg-fill"
                  >
                    {row.email}
                  </a>
                </div>
              </Panel>
            );
          })}
        </div>
      )}

      {deleting ? (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-enquiry-title"
        >
          <div className="w-full max-w-md rounded-xl bg-white p-5 shadow-xl">
            <h2
              id="delete-enquiry-title"
              className="text-base font-semibold text-ink"
            >
              Delete Enquiry
            </h2>
            <p className="mt-2 text-sm text-ink-2">
              The enquiry from {deleting.name} will be deleted permanently.
            </p>
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                disabled={busyId === deleting.id}
                onClick={() => setDeleting(null)}
                className="rounded-lg border border-line bg-white px-4 py-2 text-sm font-semibold text-ink-2 hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busyId === deleting.id}
                onClick={() => void confirmDelete()}
                className="rounded-lg bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-50"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
