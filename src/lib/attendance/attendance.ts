import type {
  AttendanceStatus,
  TrainingAttendance,
} from "@/lib/firebase/types";
import { formatDate, formatDateTime } from "@/lib/format-date";

export const ATTENDANCE_STATUSES: AttendanceStatus[] = [
  "present",
  "partial",
  "absent",
];

export const attendanceLabels: Record<AttendanceStatus, string> = {
  present: "Present",
  partial: "Partial",
  absent: "Absent",
};

export type AttendanceLearner = {
  id: string;
  name: string;
  email: string | null;
  organization: string | null;
  /** Has marks, but was later taken off the training. */
  removed: boolean;
};

export type AttendanceTraining = {
  id: string;
  code: string;
  title: string;
  /** YYYY-MM-DD, or null when no date is set yet. */
  trainingDate: string | null;
  trainerName: string | null;
  learners: AttendanceLearner[];
  records: TrainingAttendance[];
};

export function attendanceId(
  trainingRequestId: string,
  date: string,
  userId: string,
): string {
  return `${trainingRequestId}_${date}_${userId}`;
}

/** Today's calendar day on this device, YYYY-MM-DD. */
export function todayIso(now = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

/** The calendar day of a stored date, or null when it is not a date. */
export function dayOf(value: string | null | undefined): string | null {
  return value && /^\d{4}-\d{2}-\d{2}/.test(value) ? value.slice(0, 10) : null;
}

export function markedDays(training: AttendanceTraining): string[] {
  return [...new Set(training.records.map((r) => r.attendance_date))].sort();
}

/** The scheduled day plus every day that already has marks. */
export function trainingDays(training: AttendanceTraining): string[] {
  const days = new Set(markedDays(training));
  if (training.trainingDate) days.add(training.trainingDate);
  return [...days].sort();
}

export type AttendanceProgress = "upcoming" | "to_mark" | "incomplete" | "marked";

export function attendanceProgress(
  training: AttendanceTraining,
  today = todayIso(),
): AttendanceProgress {
  const days = markedDays(training);
  if (days.length === 0) {
    return training.trainingDate && training.trainingDate <= today
      ? "to_mark"
      : "upcoming";
  }
  const marks = new Set(training.records.map((r) => r.id));
  const complete = days.every((day) =>
    training.learners.every(
      (l) => l.removed || marks.has(attendanceId(training.id, day, l.id)),
    ),
  );
  return complete ? "marked" : "incomplete";
}

function csvCell(value: string): string {
  // A leading =, +, - or @ would run as a formula when opened in Excel.
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

/** One line per learner per marked day, for Excel. */
export function attendanceCsv(trainings: AttendanceTraining[]): string {
  const lines = [
    [
      "Training ID",
      "Programme",
      "Trainer",
      "Date",
      "Learner",
      "Email",
      "Organization",
      "Attendance",
      "Remark",
      "Marked By",
      "Marked At",
    ],
  ];
  for (const training of trainings) {
    const byId = new Map(training.records.map((r) => [r.id, r]));
    for (const day of markedDays(training)) {
      for (const learner of training.learners) {
        const record = byId.get(attendanceId(training.id, day, learner.id));
        if (!record && learner.removed) continue;
        lines.push([
          training.code,
          training.title,
          training.trainerName ?? "",
          day,
          learner.name,
          learner.email ?? "",
          learner.organization ?? "",
          record ? attendanceLabels[record.status] : "Not Marked",
          record?.remark ?? "",
          record?.marked_by_name ?? "",
          record ? formatDateTime(record.marked_at) : "",
        ]);
      }
    }
  }
  // The byte order mark makes Excel read Hindi and other names correctly.
  return `\uFEFF${lines.map((l) => l.map(csvCell).join(",")).join("\r\n")}\r\n`;
}

function esc(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Standalone, printable A4 attendance register of one training. */
export function attendanceRegisterHtml(
  training: AttendanceTraining,
  companyName: string,
): string {
  const days = markedDays(training);
  const byId = new Map(training.records.map((r) => [r.id, r]));
  const rows = training.learners
    .map((learner, i) => {
      const cells = days
        .map((day) => {
          const r = byId.get(attendanceId(training.id, day, learner.id));
          return `<td class="c ${r?.status ?? "none"}">${
            r ? attendanceLabels[r.status] : learner.removed ? "—" : "Not Marked"
          }${r?.remark ? `<div class="remark">${esc(r.remark)}</div>` : ""}</td>`;
        })
        .join("");
      return `<tr><td class="c">${i + 1}</td><td><strong>${esc(learner.name)}</strong></td><td>${esc(
        learner.organization ?? "—",
      )}</td>${cells}</tr>`;
    })
    .join("");
  const markedBy = days
    .map((day) => {
      const latest = training.records
        .filter((r) => r.attendance_date === day)
        .sort((a, b) => b.marked_at.localeCompare(a.marked_at))[0];
      return `<td class="c">${esc(latest.marked_by_name)}<div class="remark">${esc(
        formatDateTime(latest.marked_at),
      )}</div></td>`;
    })
    .join("");

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>${esc(`Attendance Register ${training.code}`)}</title>
<style>
  @page { size: A4 landscape; margin: 12mm; }
  * { box-sizing: border-box; }
  body { margin: 0; background: #f5f5f7; color: #1d1d1f; font: 12px/1.45 -apple-system, "Helvetica Neue", "Segoe UI", Roboto, Arial, sans-serif; }
  .sheet { width: 277mm; min-height: 186mm; margin: 16px auto; padding: 12mm; background: #fff; box-shadow: 0 1px 6px rgba(0,0,0,.12); }
  h1 { margin: 2px 0 14px; font-size: 22px; letter-spacing: -.01em; }
  .company { font-size: 13px; font-weight: 600; color: #6e6e73; }
  .meta { display: flex; flex-wrap: wrap; gap: 8px 32px; margin-bottom: 16px; }
  .label { font-size: 10px; color: #6e6e73; }
  table { width: 100%; border-collapse: collapse; }
  thead { display: table-header-group; }
  tr { break-inside: avoid; }
  th, td { border: 1px solid #d2d2d7; padding: 6px 8px; vertical-align: top; text-align: left; }
  th { background: #f5f5f7; font-size: 11px; }
  .c { text-align: center; }
  .remark { font-size: 10px; font-weight: 400; color: #6e6e73; }
  .present { color: #1a7f37; } .partial { color: #9a6700; } .absent { color: #c4281c; font-weight: 600; } .none { color: #6e6e73; }
  .foot { margin-top: 44px; display: flex; justify-content: space-between; gap: 32px; }
  .sign { width: 70mm; border-top: 1px solid #1d1d1f; padding-top: 4px; font-size: 11px; }
  @media print {
    body { background: #fff; -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    .sheet { width: auto; min-height: 0; margin: 0; padding: 0; box-shadow: none; }
  }
</style>
</head>
<body>
<div class="sheet">
  <div class="company">${esc(companyName)}</div>
  <h1>Attendance Register</h1>
  <div class="meta">
    <div><div class="label">Training ID</div><strong>${esc(training.code)}</strong></div>
    <div><div class="label">Programme</div><strong>${esc(training.title)}</strong></div>
    <div><div class="label">Trainer</div><strong>${esc(training.trainerName ?? "—")}</strong></div>
    <div><div class="label">Learners</div><strong>${training.learners.length}</strong></div>
  </div>
  <table>
    <thead><tr><th class="c" style="width:10mm">No.</th><th>Learner</th><th>Organization</th>${days
      .map((day) => `<th class="c">${esc(formatDate(day))}</th>`)
      .join("")}</tr></thead>
    <tbody>${rows}<tr><td></td><td colspan="2"><strong>Marked By</strong></td>${markedBy}</tr></tbody>
  </table>
  <div class="foot"><div class="sign">Trainer Signature</div><div class="sign">Authorised Signatory</div></div>
</div>
</body>
</html>`;
}
