import { useEffect, useMemo, useRef, useState } from "react";
import {
  EmptyState,
  PageHeader,
  Panel,
} from "@/components/dashboard-shell";
import { Icon } from "@/components/icon";
import { InfoHint } from "@/components/info-hint";
import { useAuth } from "@/features/auth/AuthProvider";
import {
  ATTENDANCE_STATUSES,
  attendanceCsv,
  attendanceId,
  attendanceLabels,
  attendanceProgress,
  attendanceRegisterHtml,
  dayOf,
  markedDays,
  todayIso,
  trainingDays,
  type AttendanceProgress,
  type AttendanceTraining,
} from "@/lib/attendance/attendance";
import { isOrgLearnerRole } from "@/lib/auth/roles";
import { BRAND } from "@/lib/brand";
import { triggerBlobDownload } from "@/lib/certificates/html-to-pdf";
import { firebaseClient } from "@/lib/firebase/client";
import type {
  AttendanceStatus,
  Organization,
  Profile,
  TrainingAttendance,
  TrainingRequest,
} from "@/lib/firebase/types";
import { formatDate } from "@/lib/format-date";

const progressBadges: Record<
  AttendanceProgress,
  { label: string; className: string }
> = {
  upcoming: { label: "Upcoming", className: "bg-slate-100 text-slate-600" },
  to_mark: { label: "To Mark", className: "bg-amber-50 text-amber-700" },
  incomplete: { label: "Incomplete", className: "bg-amber-50 text-amber-700" },
  marked: { label: "Marked", className: "bg-emerald-50 text-emerald-700" },
};

/** Attendance of the given trainings, 30 at a time (Firestore's `in` limit). */
async function loadAttendance(
  requestIds: string[],
): Promise<TrainingAttendance[]> {
  const chunks: string[][] = [];
  for (let i = 0; i < requestIds.length; i += 30) {
    chunks.push(requestIds.slice(i, i + 30));
  }
  const results = await Promise.all(
    chunks.map((ids) =>
      firebaseClient
        .from("training_attendance")
        .select("*")
        .in("training_request_id", ids),
    ),
  );
  return results.flatMap(({ data, error }) => {
    if (error) throw new Error(error.message);
    return (data ?? []) as TrainingAttendance[];
  });
}

async function loadTrainings(
  trainerId: string | null,
): Promise<AttendanceTraining[]> {
  let query = firebaseClient.from("training_requests").select("*");
  if (trainerId) query = query.eq("trainer_id", trainerId);
  const { data, error } = await query.in("status", [
    "scheduled",
    "in_progress",
    "completed",
  ]);
  if (error) throw new Error(error.message);
  const requests = ((data ?? []) as TrainingRequest[]).filter(
    (r) => (r.employee_ids ?? []).length > 0,
  );
  if (requests.length === 0) return [];

  const records = await loadAttendance(requests.map((r) => r.id));
  const recordsByRequest = new Map<string, TrainingAttendance[]>();
  for (const record of records) {
    const list = recordsByRequest.get(record.training_request_id) ?? [];
    list.push(record);
    recordsByRequest.set(record.training_request_id, list);
  }

  const profileIds = [
    ...new Set(
      [
        ...requests.flatMap((r) => [...r.employee_ids, r.trainer_id]),
        ...records.map((r) => r.user_id),
      ].filter((id): id is string => Boolean(id)),
    ),
  ];
  const programmeIds = [
    ...new Set(
      requests
        .map((r) => r.programme_id)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const [people, programmes] = await Promise.all([
    firebaseClient
      .from("profiles")
      .select("id, full_name, email, org_id, role")
      .in("id", profileIds),
    firebaseClient
      .from("training_programmes")
      .select("id, title")
      .in("id", programmeIds),
  ]);
  if (people.error) throw new Error(people.error.message);
  if (programmes.error) throw new Error(programmes.error.message);

  const personById = new Map(
    ((people.data ?? []) as Profile[]).map((p) => [p.id, p]),
  );
  const titleById = new Map(
    ((programmes.data ?? []) as Array<{ id: string; title: string }>).map(
      (p) => [p.id, p.title],
    ),
  );
  const orgIds = [
    ...new Set(
      [...personById.values()]
        .filter((p) => isOrgLearnerRole(p.role))
        .map((p) => p.org_id)
        .filter((id): id is string => Boolean(id)),
    ),
  ];
  const orgs = await firebaseClient
    .from("organizations")
    .select("id, name")
    .in("id", orgIds);
  if (orgs.error) throw new Error(orgs.error.message);
  const orgNameById = new Map(
    ((orgs.data ?? []) as Array<{ id: string; name: string }>).map((o) => [
      o.id,
      o.name,
    ]),
  );
  const nameOf = (id: string) => {
    const person = personById.get(id);
    return person?.full_name?.trim() || person?.email || null;
  };

  return requests
    .map((request) => {
      const marks = recordsByRequest.get(request.id) ?? [];
      const assigned = new Set(request.employee_ids);
      const learnerIds = new Set([
        ...request.employee_ids,
        ...marks.map((m) => m.user_id),
      ]);
      return {
        id: request.id,
        code: request.training_code,
        title:
          (request.programme_id && titleById.get(request.programme_id)) ||
          request.title.replace(/^(Request|Assigned):\s*/i, "") ||
          "Training",
        trainingDate: dayOf(request.training_date),
        trainerName: request.trainer_id ? nameOf(request.trainer_id) : null,
        learners: [...learnerIds]
          .map((id) => {
            const person = personById.get(id);
            return {
              id,
              name:
                nameOf(id) ??
                marks.find((m) => m.user_id === id)?.learner_name ??
                "Learner",
              email: person?.email ?? null,
              organization:
                (isOrgLearnerRole(person?.role) &&
                  person?.org_id &&
                  orgNameById.get(person.org_id)) ||
                null,
              removed: !assigned.has(id),
            };
          })
          .sort((a, b) => a.name.localeCompare(b.name)),
        records: marks,
      };
    })
    .sort((a, b) =>
      (b.trainingDate ?? "").localeCompare(a.trainingDate ?? ""),
    );
}

export function QiAttendancePage() {
  const { profile, isTrainerView } = useAuth();
  const trainerId = isTrainerView ? (profile?.id ?? null) : null;
  const [trainings, setTrainings] = useState<AttendanceTraining[] | null>(null);
  const [companyName, setCompanyName] = useState<string>(BRAND.shortName);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [markingId, setMarkingId] = useState<string | null>(null);
  const [registerId, setRegisterId] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setTrainings(null);
    setError(null);
    loadTrainings(trainerId).then(
      (list) => {
        if (!cancelled) setTrainings(list);
      },
      (err: Error) => {
        if (!cancelled) setError(err.message);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [trainerId]);

  useEffect(() => {
    void firebaseClient
      .from("organizations")
      .select("name")
      .eq("type", "platform")
      .limit(1)
      .maybeSingle()
      .then(({ data }) => {
        const name = (data as Pick<Organization, "name"> | null)?.name?.trim();
        if (name) setCompanyName(name);
      });
  }, []);

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return (trainings ?? []).filter((t) => {
      if (
        term &&
        ![
          t.code,
          t.title,
          t.trainerName ?? "",
          ...t.learners.flatMap((l) => [l.name, l.organization ?? ""]),
        ].some((text) => text.toLowerCase().includes(term))
      ) {
        return false;
      }
      if (!from && !to) return true;
      return trainingDays(t).some(
        (day) => (!from || day >= from) && (!to || day <= to),
      );
    });
  }, [trainings, search, from, to]);

  const hasMarks = visible.some((t) => t.records.length > 0);
  const marking = trainings?.find((t) => t.id === markingId);
  const register = trainings?.find((t) => t.id === registerId);

  async function refreshRecords(trainingId: string) {
    const records = await loadAttendance([trainingId]);
    setTrainings(
      (prev) =>
        prev?.map((t) => (t.id === trainingId ? { ...t, records } : t)) ?? null,
    );
  }

  function downloadCsv() {
    triggerBlobDownload(
      new Blob([attendanceCsv(visible)], { type: "text/csv;charset=utf-8" }),
      `attendance-${todayIso()}.csv`,
    );
  }

  return (
    <div>
      <PageHeader
        title="Attendance"
        description="Mark each learner for every training day. View Register opens a printable sheet for one training; Download for Excel gives every training in the list below."
        actions={
          <button
            type="button"
            onClick={downloadCsv}
            disabled={!hasMarks}
            className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-semibold text-slate-700 disabled:opacity-50"
          >
            Download for Excel
          </button>
        }
      />
      {error ? (
        <p role="alert" className="mb-3 text-sm text-red-600">
          {error}
        </p>
      ) : null}

      {trainings && trainings.length > 0 ? (
        <div className="mb-4 flex flex-wrap items-end gap-3">
          <label className="w-full text-xs font-medium text-ink-2 sm:w-72">
            Search
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Training, learner or trainer"
              className="mt-1 w-full border px-3 py-2 text-sm"
            />
          </label>
          <label className="flex-1 text-xs font-medium text-ink-2 sm:flex-none">
            From
            <input
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
              className="mt-1 block w-full border px-3 py-2 text-sm"
            />
          </label>
          <label className="flex-1 text-xs font-medium text-ink-2 sm:flex-none">
            To
            <input
              type="date"
              value={to}
              onChange={(e) => setTo(e.target.value)}
              className="mt-1 block w-full border px-3 py-2 text-sm"
            />
          </label>
        </div>
      ) : null}

      {trainings === null ? (
        error ? null : (
          <p className="text-sm text-ink-2">Loading attendance…</p>
        )
      ) : visible.length === 0 ? (
        <EmptyState
          message={
            trainings.length > 0
              ? "No trainings match this search."
              : isTrainerView
                ? "No scheduled trainings assigned to you yet."
                : "No scheduled trainings yet."
          }
        />
      ) : (
        <Panel className="!p-0 overflow-hidden">
          <ul className="divide-y divide-line">
            {visible.map((t) => {
              const badge = progressBadges[attendanceProgress(t)];
              const days = markedDays(t).length;
              return (
                <li
                  key={t.id}
                  className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3.5 sm:px-5"
                >
                  <div className="min-w-0 flex-1 basis-64">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-[15px] font-semibold text-ink">
                        {t.title}
                      </h2>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${badge.className}`}
                      >
                        {badge.label}
                      </span>
                    </div>
                    <p className="mt-0.5 text-xs text-ink-2">
                      {[
                        t.code,
                        formatDate(t.trainingDate, "Date to be decided"),
                        isTrainerView ? null : t.trainerName,
                        `${t.learners.length} learner${t.learners.length === 1 ? "" : "s"}`,
                        days > 0
                          ? `${days} day${days === 1 ? "" : "s"} marked`
                          : null,
                      ]
                        .filter(Boolean)
                        .join(" · ")}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    {days > 0 ? (
                      <button
                        type="button"
                        onClick={() => setRegisterId(t.id)}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
                      >
                        View Register
                      </button>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => setMarkingId(t.id)}
                      className="rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white hover:bg-accent-hover"
                    >
                      {days > 0 ? "Edit Attendance" : "Mark Attendance"}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        </Panel>
      )}

      {marking && profile ? (
        <MarkAttendanceDialog
          key={marking.id}
          training={marking}
          marker={profile}
          onChanged={() => refreshRecords(marking.id)}
          onClose={() => setMarkingId(null)}
        />
      ) : null}
      {register ? (
        <AttendanceRegisterViewer
          training={register}
          companyName={companyName}
          onClose={() => setRegisterId(null)}
        />
      ) : null}
    </div>
  );
}

type Mark = { status: AttendanceStatus; remark: string };

function MarkAttendanceDialog({
  training,
  marker,
  onChanged,
  onClose,
}: {
  training: AttendanceTraining;
  marker: Profile;
  onChanged: () => Promise<void>;
  onClose: () => void;
}) {
  const today = todayIso();
  const [addedDays, setAddedDays] = useState<string[]>([]);
  const days = [...new Set([...trainingDays(training), ...addedDays])].sort();
  const [day, setDay] = useState<string | null>(
    () => days.filter((d) => d <= today).at(-1) ?? days[0] ?? null,
  );
  const [newDay, setNewDay] = useState("");
  // Unsaved marks, keyed by record id so they survive switching days.
  const [draft, setDraft] = useState<Record<string, Mark>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const savedById = new Map(training.records.map((r) => [r.id, r]));
  const markOf = (id: string): Mark | null => {
    const saved = savedById.get(id);
    return (
      draft[id] ??
      (saved ? { status: saved.status, remark: saved.remark ?? "" } : null)
    );
  };
  const isChanged = (id: string) => {
    const mark = draft[id];
    const saved = savedById.get(id);
    return Boolean(
      mark &&
        (!saved ||
          mark.status !== saved.status ||
          mark.remark.trim() !== (saved.remark ?? "")),
    );
  };
  const changedIds = Object.keys(draft).filter(isChanged);
  const isFuture = day !== null && day > today;
  const learners = day
    ? training.learners.filter(
        (l) => !l.removed || savedById.has(attendanceId(training.id, day, l.id)),
      )
    : [];
  const marks = day
    ? learners.map((l) => markOf(attendanceId(training.id, day, l.id)))
    : [];
  const hasSavedMarks = training.records.some((r) => r.attendance_date === day);

  function setMark(id: string, mark: Mark) {
    setMessage(null);
    setDraft((prev) => ({ ...prev, [id]: mark }));
  }

  function markRestPresent() {
    if (!day) return;
    setMessage(null);
    setDraft((prev) => {
      const next = { ...prev };
      for (const l of learners) {
        const id = attendanceId(training.id, day, l.id);
        if (!markOf(id)) next[id] = { status: "present", remark: "" };
      }
      return next;
    });
  }

  function addDay() {
    if (!newDay) return;
    if (newDay > today) {
      setError("Attendance can be marked only for today or an earlier day.");
      return;
    }
    setError(null);
    setAddedDays((prev) => [...prev, newDay]);
    setDay(newDay);
    setNewDay("");
  }

  async function save() {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      // Read again first: someone else may have marked the same learners, and
      // a record keeps the time it was first created.
      const createdAt = new Map(
        (await loadAttendance([training.id])).map((r) => [r.id, r.created_at]),
      );
      const now = new Date().toISOString();
      const rows: TrainingAttendance[] = [];
      for (const d of days) {
        for (const learner of training.learners) {
          const id = attendanceId(training.id, d, learner.id);
          if (!isChanged(id)) continue;
          rows.push({
            id,
            training_request_id: training.id,
            user_id: learner.id,
            attendance_date: d,
            status: draft[id].status,
            remark: draft[id].remark.trim() || null,
            learner_name: learner.name,
            marked_by: marker.id,
            marked_by_name:
              marker.full_name?.trim() || marker.email || "QI Staff",
            marked_at: now,
            created_at: createdAt.get(id) ?? now,
            updated_at: now,
          });
        }
      }
      const { error: saveError } = await firebaseClient
        .from("training_attendance")
        .insert(rows);
      if (saveError) throw new Error(saveError.message);
      await onChanged();
      setDraft({});
      setMessage("Attendance saved.");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function removeDay() {
    if (
      !day ||
      !window.confirm(
        `Remove ${formatDate(day)} and its attendance for every learner? This cannot be undone.`,
      )
    ) {
      return;
    }
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const { error: removeError } = await firebaseClient
        .from("training_attendance")
        .delete()
        .eq("training_request_id", training.id)
        .eq("attendance_date", day);
      if (removeError) throw new Error(removeError.message);
      await onChanged();
      const prefix = attendanceId(training.id, day, "");
      setDraft((prev) =>
        Object.fromEntries(
          Object.entries(prev).filter(([id]) => !id.startsWith(prefix)),
        ),
      );
      setAddedDays((prev) => prev.filter((d) => d !== day));
      const left = days.filter((d) => d !== day);
      setDay(
        day === training.trainingDate ? day : (left.at(-1) ?? null),
      );
      setMessage("Day removed.");
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function close() {
    if (
      changedIds.length > 0 &&
      !window.confirm("Close without saving the attendance you marked?")
    ) {
      return;
    }
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="mark-attendance-title"
    >
      <div className="flex max-h-[92dvh] w-full max-w-3xl flex-col overflow-hidden rounded-xl bg-white shadow-xl">
        <div className="flex items-start justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h2
                id="mark-attendance-title"
                className="text-lg font-semibold text-ink"
              >
                Mark Attendance
              </h2>
              <InfoHint label="About marking attendance">
                Choose the day, then mark each learner. Use Partial for someone
                who came late or left early, and write the reason in the remark.
                For a training of several days, add each day.
              </InfoHint>
            </div>
            <p className="mt-0.5 truncate text-xs text-ink-2">
              {training.title} · {training.code}
            </p>
          </div>
          <button
            type="button"
            className="modal-close"
            onClick={close}
            title="Close"
            aria-label="Close"
          >
            <Icon name="close" />
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3 border-b border-line px-4 py-3 sm:px-5">
          {days.length > 0 ? (
            <div className="segmented" role="group" aria-label="Training day">
              {days.map((d) => (
                <button
                  key={d}
                  type="button"
                  aria-pressed={d === day}
                  onClick={() => setDay(d)}
                >
                  {formatDate(d)}
                </button>
              ))}
            </div>
          ) : null}
          <div className="flex items-center gap-2">
            <input
              type="date"
              aria-label="New training day"
              value={newDay}
              max={today}
              onChange={(e) => setNewDay(e.target.value)}
              className="border px-2.5 py-1.5 text-sm"
            />
            <button
              type="button"
              onClick={addDay}
              disabled={!newDay}
              className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 disabled:opacity-50"
            >
              Add Day
            </button>
          </div>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-4 sm:px-5">
          {day === null ? (
            <p className="py-8 text-center text-sm text-ink-2">
              Add the training day to start marking.
            </p>
          ) : isFuture ? (
            <p className="py-8 text-center text-sm text-ink-2">
              Attendance for this day opens on {formatDate(day)}.
            </p>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 py-3">
                <p className="text-xs font-medium text-ink-2">
                  {ATTENDANCE_STATUSES.map(
                    (s) =>
                      `${attendanceLabels[s]} ${marks.filter((m) => m?.status === s).length}`,
                  ).join(" · ")}
                  {` · Not Marked ${marks.filter((m) => !m).length}`}
                </p>
                <div className="flex gap-2">
                  {hasSavedMarks ? (
                    <button
                      type="button"
                      onClick={() => void removeDay()}
                      disabled={busy}
                      className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-semibold text-red-600 disabled:opacity-50"
                    >
                      Remove Day
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={markRestPresent}
                    disabled={busy || marks.every(Boolean)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 disabled:opacity-50"
                  >
                    Mark Rest Present
                  </button>
                </div>
              </div>
              <ul className="divide-y divide-line border-t border-line">
                {learners.map((l) => {
                  const id = attendanceId(training.id, day, l.id);
                  const mark = markOf(id);
                  return (
                    <li
                      key={l.id}
                      className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3"
                    >
                      <div className="min-w-0 flex-1 basis-40">
                        <p className="truncate text-sm font-medium text-ink">
                          {l.name}
                        </p>
                        <p className="truncate text-xs text-ink-2">
                          {l.organization ?? l.email ?? "—"}
                        </p>
                      </div>
                      <div
                        className="segmented"
                        role="group"
                        aria-label={`Attendance of ${l.name}`}
                      >
                        {ATTENDANCE_STATUSES.map((s) => (
                          <button
                            key={s}
                            type="button"
                            disabled={busy}
                            aria-pressed={mark?.status === s}
                            onClick={() =>
                              setMark(id, {
                                status: s,
                                remark: mark?.remark ?? "",
                              })
                            }
                          >
                            {attendanceLabels[s]}
                          </button>
                        ))}
                      </div>
                      {mark ? (
                        <input
                          type="text"
                          aria-label={`Remark for ${l.name}`}
                          placeholder="Remark"
                          maxLength={500}
                          disabled={busy}
                          value={mark.remark}
                          onChange={(e) =>
                            setMark(id, { ...mark, remark: e.target.value })
                          }
                          className="w-full border px-3 py-1.5 text-sm sm:w-44"
                        />
                      ) : (
                        <span className="hidden w-44 sm:block" />
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-line px-4 py-3 sm:px-5">
          {error ? (
            <p role="alert" className="mr-auto text-sm text-red-600">
              {error}
            </p>
          ) : message ? (
            <p role="status" className="mr-auto text-sm text-emerald-700">
              {message}
            </p>
          ) : null}
          <button
            type="button"
            onClick={() => void save()}
            disabled={busy || changedIds.length === 0}
            className="rounded-lg bg-accent px-4 py-2 text-sm font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
          >
            {busy ? "Saving…" : "Save Attendance"}
          </button>
        </div>
      </div>
    </div>
  );
}

function AttendanceRegisterViewer({
  training,
  companyName,
  onClose,
}: {
  training: AttendanceTraining;
  companyName: string;
  onClose: () => void;
}) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const html = useMemo(
    () => attendanceRegisterHtml(training, companyName),
    [training, companyName],
  );

  function print() {
    const win = frameRef.current?.contentWindow;
    if (!win) return;
    win.focus();
    win.print();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="attendance-register-title"
    >
      <div className="flex h-[92dvh] w-full max-w-6xl flex-col overflow-hidden rounded-xl bg-white shadow-xl">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3 sm:px-5">
          <h2
            id="attendance-register-title"
            className="text-base font-semibold text-ink"
          >
            Attendance Register
          </h2>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={print}
              className="rounded-lg bg-accent px-3 py-2 text-sm font-semibold text-white hover:bg-accent-hover"
            >
              Print / Save as PDF
            </button>
            <button
              type="button"
              className="modal-close"
              onClick={onClose}
              title="Close"
              aria-label="Close"
            >
              <Icon name="close" />
            </button>
          </div>
        </div>
        <iframe
          ref={frameRef}
          title={`Attendance Register ${training.code}`}
          srcDoc={html}
          sandbox="allow-same-origin allow-modals"
          className="min-h-0 flex-1 border-0 bg-slate-100"
        />
      </div>
    </div>
  );
}
