import { useEffect, useRef, useState } from "react";
import { FirebaseError } from "firebase/app";
import { sendPasswordResetEmail } from "firebase/auth";
import { Icon } from "@/components/icon";
import { InfoHint } from "@/components/info-hint";
import { triggerBlobDownload } from "@/lib/certificates/html-to-pdf";
import {
  checkEmployeeSheets,
  employeeTemplate,
  readEmployeeFile,
  type EmployeeRow,
} from "@/lib/employees/employee-sheet";
import { createOrgEmployeeWithSecondaryAuth } from "@/lib/firebase/auth-provisioning";
import { firebaseAuth, siteUrl } from "@/lib/firebase/config";
import type { Profile } from "@/lib/firebase/types";

type Outcome = { added: boolean; note: string | null };

const badges = {
  ready: { label: "Ready", className: "bg-emerald-50 text-emerald-700" },
  skip: { label: "Skipped", className: "bg-slate-100 text-slate-600" },
  fix: { label: "Needs Fix", className: "bg-amber-50 text-amber-700" },
  added: { label: "Added", className: "bg-emerald-50 text-emerald-700" },
  failed: { label: "Not Added", className: "bg-red-50 text-red-700" },
};

/** Nobody sees this password: the employee sets their own through the emailed link. */
function randomPassword(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(24));
  return `Aa1!${Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("")}`;
}

/** After setting the password, the link takes the employee to the right login page. */
async function sendPasswordLink(email: string): Promise<void> {
  try {
    await sendPasswordResetEmail(firebaseAuth, email, {
      url: `${siteUrl}/login/organization`,
    });
  } catch (err) {
    // The site address must be on Firebase's authorized list; without it the
    // plain link still works.
    if (!(err instanceof FirebaseError) || err.code !== "auth/unauthorized-continue-uri") {
      throw err;
    }
    await sendPasswordResetEmail(firebaseAuth, email);
  }
}

/** Problems that would hit every following row too, so the import pauses. */
const PAUSE_REASONS: Record<string, string> = {
  "auth/too-many-requests":
    "Firebase limits how many accounts can be created in a short time. Wait about an hour, then add the remaining employees.",
  "auth/network-request-failed":
    "The internet connection was lost. Check it, then add the remaining employees.",
  unavailable:
    "The internet connection was lost. Check it, then add the remaining employees.",
  "permission-denied":
    "Your account is not allowed to add employees. Sign in again as the organization admin.",
};

export function ImportEmployeesDialog({
  orgId,
  employees,
  onAdded,
  onClose,
}: {
  orgId: string;
  employees: Profile[];
  /** Called after an import run that added at least one employee. */
  onAdded: () => Promise<void>;
  onClose: () => void;
}) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileName, setFileName] = useState<string | null>(null);
  const [rows, setRows] = useState<EmployeeRow[] | null>(null);
  const [outcomes, setOutcomes] = useState<Record<number, Outcome>>({});
  const [sendLinks, setSendLinks] = useState(true);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const busy = progress !== null;

  useEffect(() => {
    if (!busy) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [busy]);

  const pending = (rows ?? []).filter((r) => r.status === "ready" && !outcomes[r.rowNumber]);
  const addedCount = Object.values(outcomes).filter((o) => o.added).length;
  const failedCount = Object.values(outcomes).length - addedCount;
  const skipCount = (rows ?? []).filter((r) => r.status === "skip").length;
  const fixCount = (rows ?? []).filter((r) => r.status === "fix").length;

  async function downloadTemplate() {
    setError(null);
    try {
      triggerBlobDownload(await employeeTemplate(), "employee-list.xlsx");
    } catch {
      setError("Could not prepare the Excel template. Check your connection and try again.");
    }
  }

  async function chooseFile(file: File) {
    setError(null);
    setRows(null);
    setOutcomes({});
    setFileName(file.name);
    try {
      setRows(checkEmployeeSheets(await readEmployeeFile(file), employees));
    } catch (err) {
      setError(err instanceof Error ? err.message : "This file could not be read.");
    }
  }

  async function addAll() {
    setError(null);
    const queue = pending;
    let added = 0;
    setProgress({ done: 0, total: queue.length });
    try {
      for (const [index, row] of queue.entries()) {
        const record = (outcome: Outcome) =>
          setOutcomes((prev) => ({ ...prev, [row.rowNumber]: outcome }));
        try {
          await createOrgEmployeeWithSecondaryAuth({
            email: row.email,
            password: randomPassword(),
            orgId,
            fullName: row.fullName,
            designation: row.designation,
            mobile: row.mobile,
            employeeCode: row.employeeCode,
            department: row.department,
          });
        } catch (err) {
          const code = err instanceof FirebaseError ? err.code : "";
          if (PAUSE_REASONS[code]) {
            setError(PAUSE_REASONS[code]);
            break;
          }
          record({
            added: false,
            note:
              code === "auth/email-already-in-use"
                ? "This email already has an account on this portal."
                : code === "auth/invalid-email"
                  ? "Email is not valid."
                  : err instanceof Error
                    ? err.message
                    : "Could not create the account.",
          });
          setProgress({ done: index + 1, total: queue.length });
          continue;
        }
        added += 1;
        let note: string | null = null;
        if (sendLinks) {
          try {
            await sendPasswordLink(row.email);
            note = "Password link emailed.";
          } catch {
            note = "Password link not sent. The employee can use Forgot Password on the Organization login page.";
          }
        }
        record({ added: true, note });
        setProgress({ done: index + 1, total: queue.length });
      }
      if (added > 0) await onAdded();
    } finally {
      setProgress(null);
    }
  }

  // Rows that need attention come first.
  const order = { fix: 0, ready: 1, skip: 2 };
  const shown = [...(rows ?? [])].sort(
    (a, b) =>
      Number(outcomes[b.rowNumber]?.added === false) -
        Number(outcomes[a.rowNumber]?.added === false) ||
      order[a.status] - order[b.status] ||
      a.rowNumber - b.rowNumber,
  );
  const summary = [
    addedCount > 0 ? `${addedCount} added` : null,
    failedCount > 0 ? `${failedCount} not added` : null,
    pending.length > 0 ? `${pending.length} ready` : null,
    fixCount > 0 ? `${fixCount} to fix` : null,
    skipCount > 0 ? `${skipCount} skipped` : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="import-employees-title"
    >
      <div className="flex max-h-[92dvh] w-full max-w-2xl flex-col overflow-hidden rounded-xl bg-white shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2">
            <h2 id="import-employees-title" className="text-lg font-semibold text-ink">
              Add Employees from Excel
            </h2>
            <InfoHint label="About adding employees from Excel">
              Fill the template with one employee per row, then choose the file.
              Every row is checked first and nothing is saved until you press
              Add. Name and email are required. To correct a row, change it in
              Excel and choose the file again; people already added are skipped.
            </InfoHint>
          </div>
          <button
            type="button"
            className="modal-close"
            onClick={onClose}
            disabled={busy}
            title="Close"
            aria-label="Close"
          >
            <Icon name="close" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3 sm:px-5">
          <button
            type="button"
            onClick={() => void downloadTemplate()}
            disabled={busy}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50"
          >
            Download Template
          </button>
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={busy}
            className={
              rows
                ? "rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50"
                : "rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
            }
          >
            {rows ? "Choose Another File" : "Choose File"}
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".xlsx,.csv"
            aria-label="Employee Excel file"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              // Cleared so that the same file can be chosen again after a correction.
              e.target.value = "";
              if (file) void chooseFile(file);
            }}
          />
          {fileName ? (
            <span className="min-w-0 truncate text-xs text-ink-2">{fileName}</span>
          ) : null}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 sm:px-5">
          {rows ? (
            <>
              <p role="status" className="py-3 text-xs font-medium text-ink-2">
                {summary}
              </p>
              <ul className="divide-y divide-line border-t border-line">
                {shown.map((row) => {
                  const outcome = outcomes[row.rowNumber];
                  const badge = badges[outcome ? (outcome.added ? "added" : "failed") : row.status];
                  const notes = outcome ? (outcome.note ? [outcome.note] : []) : row.notes;
                  return (
                    <li key={row.rowNumber} className="flex items-start gap-3 py-3">
                      <div className="min-w-0 flex-1">
                        <p className="break-words text-sm font-medium text-ink">
                          {row.fullName || "—"}
                        </p>
                        <p className="break-words text-xs text-ink-2">
                          {[
                            `Row ${row.rowNumber}`,
                            row.employeeCode,
                            row.email,
                            row.mobile,
                            row.designation,
                            row.department,
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                        </p>
                        {notes.length > 0 ? (
                          <p
                            className={`mt-0.5 text-xs ${
                              outcome?.added === false
                                ? "text-red-600"
                                : !outcome && row.status === "fix"
                                  ? "text-amber-700"
                                  : "text-ink-2"
                            }`}
                          >
                            {notes.join(" ")}
                          </p>
                        ) : null}
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : (
            <p className="py-8 text-center text-sm text-ink-2">No file chosen yet.</p>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-line px-4 py-3 sm:px-5">
          {error ? (
            <p role="alert" className="w-full text-sm text-red-600">
              {error}
            </p>
          ) : null}
          {pending.length > 0 ? (
            <div className="mr-auto flex items-center gap-2">
              <label className="flex items-center gap-2 text-sm text-ink">
                <input
                  type="checkbox"
                  checked={sendLinks}
                  disabled={busy}
                  onChange={(e) => setSendLinks(e.target.checked)}
                  className="h-4 w-4"
                />
                Email Password Links
              </label>
              <InfoHint label="About password links">
                Each new employee gets an email with a link to set their own
                password. Without it, they can use Forgot Password on the
                Organization login page whenever they first sign in.
              </InfoHint>
            </div>
          ) : null}
          {pending.length > 0 || busy ? (
            <button
              type="button"
              onClick={() => void addAll()}
              disabled={busy}
              className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
            >
              {progress
                ? `Adding ${Math.min(progress.done + 1, progress.total)} of ${progress.total}…`
                : `Add ${pending.length} ${pending.length === 1 ? "Employee" : "Employees"}`}
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700"
            >
              Close
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
