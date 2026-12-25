import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  EmptyState,
  PageHeader,
  Panel,
} from "@/components/dashboard-shell";
import { useAuth } from "@/features/auth/AuthProvider";
import {
  useWorkspaceReadOnly,
  useWorkspaceScopedProfile,
} from "@/features/workspace/WorkspacePreview";
import { ActionNotice } from "@/components/action-notice";
import { AiMarksBar, AiMarksNote } from "@/features/evaluations/AiMarksBar";
import { overallAttendance } from "@/features/evaluations/training-records";
import { useAiMarks } from "@/features/evaluations/use-ai-marks";
import { isOrgLearnerRole } from "@/lib/auth/roles";
import { BRAND } from "@/lib/brand";
import {
  flattenQuestionsFromAsset,
  sameQuestions,
  usesGeneralQuestions,
} from "@/lib/evaluations/question-paper";
import {
  printCertificateHtml,
  withCertificatePrintStyles,
} from "@/lib/certificates/html-to-pdf";
import { certificateOfTraining } from "@/lib/certificates/match";
import {
  certificatePaymentState,
  type CertificatePaymentState,
} from "@/lib/certificates/payment-gate";
import {
  certificateVerifyUrl,
  loadCertificateVerification,
  qrCodeSvg,
  saveCertificateVerification,
} from "@/lib/certificates/verification";
import {
  collection,
  doc,
  getDocs,
  query,
  setDoc,
  updateDoc,
  where,
} from "firebase/firestore";
import {
  createAutosaver,
  dropDraft,
  keepDraft,
  newerDraft,
  type SaveState,
} from "@/lib/evaluations/autosave";
import { firebaseClient, firestore, inChunks } from "@/lib/firebase/client";
import { usePagedRows, type PagedSource } from "@/lib/firebase/paging";
import type {
  AttendanceStatus,
  Certificate,
  CompanySettings,
  Organization,
  Profile,
  ProgrammeTrainingAsset,
  TraineeEvaluation,
  TraineeEvaluationAnswer,
  TraineeEvaluationQuestion,
  TraineeQuestionEvaluation,
  TrainingAttendance,
  TrainingParticipantPayment,
  TrainingRequest,
} from "@/lib/firebase/types";
import { Icon } from "@/components/icon";
import { InfoHint } from "@/components/info-hint";
import { TablePager } from "@/components/table-pager";
import { formatDate, formatDateTime } from "@/lib/format-date";
import { plainTrainingTitle } from "@/lib/trainings/title";

type CertificateLetterhead = {
  companyName: string;
  tagline: string;
  header: string;
  footer: string;
  logoUrl: string | null;
  showGst: boolean;
  gstNumber: string | null;
  addressLine1: string;
  addressLine2: string;
  email: string;
  mobile: string;
  website: string;
  primaryColor: string;
  accentColor: string;
  signatoryName: string;
  signatoryDesignation: string;
};

type EvalRow = TraineeEvaluation & {
  programme_title: string;
  training_code: string;
  training_date: string | null;
  trainee_name: string;
  trainee_email: string | null;
  trainee_mobile: string | null;
  trainee_org_name: string | null;
  /** Over all training days; null when nothing was marked. */
  attendance: AttendanceStatus | null;
};

function AttendanceNote({ status }: { status: AttendanceStatus | null }) {
  if (status !== "absent" && status !== "partial") return null;
  return (
    <span
      className={`mt-1 inline-block rounded-full px-2 py-0.5 text-[10px] font-bold ${
        status === "absent" ? "bg-red-50 text-red-700" : "bg-amber-50 text-amber-700"
      }`}
    >
      {status === "absent" ? "Absent" : "Partly Present"}
    </span>
  );
}

function resolveTrainingCode(req?: TrainingRequest | null): string {
  if (req?.training_code?.trim()) return req.training_code.trim();
  if (req?.id) {
    return `TRN-${req.id.replace(/-/g, "").slice(0, 8).toUpperCase()}`;
  }
  return "—";
}

/**
 * Correct MCQ options live in a staff-only document, never on the evaluation
 * the trainee reads. `trainee_evaluation_keys/{evaluationId}.answer_keys` maps a
 * question id to its correct option index.
 */
const ANSWER_KEYS_COLLECTION = "trainee_evaluation_keys";

/**
 * A certificate is generated once the trainee is evaluated, but it is held in
 * this staff-only collection until the trainee's payment is received. "Send
 * Certificate" moves it into `certificates`, which the trainee and their
 * organization can read.
 */
const CERTIFICATE_HOLDS_COLLECTION = "certificate_holds";

type StaffCertificate = Certificate & { held: boolean };

function splitAnswerKeys(questions: TraineeEvaluationQuestion[]): {
  publicQuestions: TraineeEvaluationQuestion[];
  keys: Record<string, number>;
} {
  const keys: Record<string, number> = {};
  const publicQuestions = questions.map((q) => {
    const { correctOptionIndex, ...rest } = q;
    if (typeof correctOptionIndex === "number") keys[q.id] = correctOptionIndex;
    return rest;
  });
  return { publicQuestions, keys };
}

async function saveAnswerKeys(
  evaluationId: string,
  trainingRequestId: string,
  keys: Record<string, number>,
): Promise<void> {
  const now = new Date().toISOString();
  await setDoc(doc(firestore, ANSWER_KEYS_COLLECTION, evaluationId), {
    id: evaluationId,
    training_request_id: trainingRequestId,
    answer_keys: keys,
    created_at: now,
    updated_at: now,
  });
}

/** Staff only: put the correct options back onto one training's questions. */
async function withAnswerKeys(
  trainingRequestId: string,
  evaluations: TraineeEvaluation[],
): Promise<TraineeEvaluation[]> {
  if (!evaluations.some((e) => e.questions?.length)) return evaluations;
  const snap = await getDocs(
    query(
      collection(firestore, ANSWER_KEYS_COLLECTION),
      where("training_request_id", "==", trainingRequestId),
    ),
  );
  const storedKeys = new Map(
    snap.docs.map((d) => [
      d.id,
      (d.data().answer_keys ?? {}) as Record<string, number>,
    ]),
  );
  return Promise.all(
    evaluations.map(async (evaluation) => {
      if (!evaluation.questions?.length) return evaluation;
      // Evaluations made before keys were split out still carry the correct
      // options where the trainee can read them: move them to the key doc.
      const embedded = splitAnswerKeys(evaluation.questions);
      const keys = { ...embedded.keys, ...storedKeys.get(evaluation.id) };
      if (Object.keys(embedded.keys).length) {
        try {
          await saveAnswerKeys(evaluation.id, trainingRequestId, keys);
          await updateDoc(doc(firestore, "trainee_evaluations", evaluation.id), {
            questions: embedded.publicQuestions,
            updated_at: new Date().toISOString(),
          });
        } catch {
          // Tried again the next time this training is opened.
        }
      }
      return {
        ...evaluation,
        questions: evaluation.questions.map((q) =>
          typeof keys[q.id] === "number"
            ? { ...q, correctOptionIndex: keys[q.id] }
            : q,
        ),
      };
    }),
  );
}

function statusLabel(status: TraineeEvaluation["status"]) {
  switch (status) {
    case "pending_send":
      return "Pending Send";
    case "link_sent":
      return "Link Sent";
    case "in_progress":
      return "In Progress";
    case "submitted":
      return "Answer Received";
    case "evaluated":
      return "Evaluated";
    default:
      return status;
  }
}

type GroupStatus = {
  label: string;
  tone: "slate" | "amber" | "sky" | "emerald";
};

function groupEvalStatus(trainees: EvalRow[]): GroupStatus {
  if (!trainees.length) return { label: "Pending", tone: "slate" };
  const allEvaluated = trainees.every((t) => t.status === "evaluated");
  if (allEvaluated) return { label: "Completed", tone: "emerald" };
  const anySubmitted = trainees.some(
    (t) => t.status === "submitted" || t.status === "evaluated",
  );
  if (anySubmitted) return { label: "Pending Evaluation", tone: "amber" };
  const anySent = trainees.some((t) => t.status !== "pending_send");
  if (anySent) return { label: "In Progress", tone: "sky" };
  return { label: "Pending", tone: "slate" };
}

/**
 * The same status from counts, so the list needs no answer sheets. Null when it
 * could not be read.
 */
async function countGroupEvalStatus(
  group: ProgrammeEvalGroup,
): Promise<GroupStatus | null> {
  const count = async (status: TraineeEvaluation["status"]) => {
    const { count: found, error } = await firebaseClient
      .from("trainee_evaluations")
      .select("id", { count: "exact", head: true })
      .eq("training_request_id", group.training_request_id)
      .eq("status", status);
    if (error) throw new Error(error.message);
    return found ?? 0;
  };
  try {
    const [evaluated, submitted] = await Promise.all([
      count("evaluated"),
      count("submitted"),
    ]);
    if (group.trainee_count > 0 && evaluated >= group.trainee_count) {
      return { label: "Completed", tone: "emerald" };
    }
    if (evaluated + submitted > 0) {
      return { label: "Pending Evaluation", tone: "amber" };
    }
    const [sent, started] = await Promise.all([
      count("link_sent"),
      count("in_progress"),
    ]);
    if (sent + started > 0) return { label: "In Progress", tone: "sky" };
    return { label: "Pending", tone: "slate" };
  } catch {
    return null;
  }
}

function effectivenessLabel(
  rating: TraineeEvaluation["effectiveness_rating"],
) {
  switch (rating) {
    case "effective":
      return "Effective";
    case "partial":
      return "Partial";
    case "not_effective":
      return "Not Effective";
    default:
      return "Pending";
  }
}

type EffectivenessRating = "effective" | "partial" | "not_effective";
type EffectivenessDraft = { rating: EffectivenessRating | ""; notes: string };

function savedEffectiveness(row: EvalRow): EffectivenessDraft {
  return {
    rating: row.effectiveness_rating ?? "",
    notes: row.effectiveness_notes ?? "",
  };
}

function EffectivenessRow({
  row,
  busy,
  draft,
  onChange,
  onSave,
}: {
  row: EvalRow;
  busy: boolean;
  draft: EffectivenessDraft;
  onChange: (draft: EffectivenessDraft) => void;
  onSave: () => void;
}) {
  const { rating, notes } = draft;

  return (
    <tr className="hover:bg-slate-50/80">
      <td className="border border-slate-200 px-3 py-2.5 !text-left">
        <div className="font-medium text-slate-900">{row.trainee_name}</div>
        <div className="text-xs text-slate-500">
          {row.trainee_email || "—"}
        </div>
        {row.score != null ? (
          <div className="mt-1 text-[10px] font-semibold text-slate-500">
            Eval Score: {row.score}
            {row.max_score != null ? ` / ${row.max_score}` : ""}
            {row.passed == null ? "" : row.passed ? " · Pass" : " · Fail"}
          </div>
        ) : null}
      </td>
      <td className="border border-slate-200 px-3 py-2.5 text-center">
        <span className="text-xs font-semibold text-slate-700">
          {effectivenessLabel(row.effectiveness_rating)}
        </span>
        {row.effectiveness_rated_at ? (
          <div className="mt-1 text-[10px] text-slate-500">
            {formatDate(row.effectiveness_rated_at)}
          </div>
        ) : null}
      </td>
      <td className="border border-slate-200 px-3 py-2.5 text-center">
        <div className="flex flex-col items-center gap-2">
          <select
            className="w-full max-w-[180px] rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
            value={rating}
            disabled={busy}
            onChange={(e) =>
              onChange({
                rating: e.target.value as EffectivenessRating | "",
                notes,
              })
            }
          >
            <option value="">Select rating</option>
            <option value="effective">Effective</option>
            <option value="partial">Partial</option>
            <option value="not_effective">Not effective</option>
          </select>
          <button
            type="button"
            disabled={busy || !rating}
            onClick={onSave}
            className="rounded-lg bg-violet-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
          >
            {busy ? "Saving…" : "Save"}
          </button>
        </div>
      </td>
      <td className="border border-slate-200 px-3 py-2.5 !text-left">
        <textarea
          rows={2}
          className="w-full rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
          placeholder="Optional notes"
          value={notes}
          disabled={busy}
          onChange={(e) => onChange({ rating, notes: e.target.value })}
        />
      </td>
    </tr>
  );
}

/**
 * Laurel half-wreath drawn as inline SVG. Colours are inlined as presentation
 * attributes because html2canvas serialises the SVG on its own and never sees
 * the document stylesheet, so CSS-driven fills would be lost in the PDF.
 */
function laurelBranchSvg(leaf: string, stem: string): string {
  const p0 = { x: 98, y: 152 };
  const p1 = { x: -4, y: 112 };
  const p2 = { x: 18, y: 12 };
  const at = (t: number) => ({
    x: (1 - t) ** 2 * p0.x + 2 * (1 - t) * t * p1.x + t ** 2 * p2.x,
    y: (1 - t) ** 2 * p0.y + 2 * (1 - t) * t * p1.y + t ** 2 * p2.y,
  });
  const slope = (t: number) => {
    const dx = 2 * (1 - t) * (p1.x - p0.x) + 2 * t * (p2.x - p1.x);
    const dy = 2 * (1 - t) * (p1.y - p0.y) + 2 * t * (p2.y - p1.y);
    return (Math.atan2(dy, dx) * 180) / Math.PI;
  };
  const round = (n: number) => Math.round(n * 100) / 100;
  const leaves: string[] = [];
  const count = 8;
  for (let i = 0; i < count; i += 1) {
    const t = 0.1 + (i * 0.82) / (count - 1);
    const { x, y } = at(t);
    const angle = slope(t);
    const size = 1 - i * 0.06;
    for (const [tilt, opacity] of [
      [46, 1],
      [-42, 0.82],
    ] as const) {
      leaves.push(
        `<ellipse rx="${round(12.5 * size)}" ry="${round(5.2 * size)}" fill="${leaf}" opacity="${opacity}" transform="translate(${round(x)} ${round(y)}) rotate(${round(angle + tilt)}) translate(${round(12 * size)} 0)" />`,
      );
    }
  }
  return `<path d="M${p0.x} ${p0.y} Q${p1.x} ${p1.y} ${p2.x} ${p2.y}" fill="none" stroke="${stem}" stroke-width="2.4" stroke-linecap="round" />${leaves.join("")}`;
}

/** A completed training in the list; its trainees are read when it is opened. */
type ProgrammeEvalGroup = {
  request: TrainingRequest;
  training_request_id: string;
  training_code: string;
  training_date: string | null;
  programme_title: string;
  programme_id: string | null;
  trainee_count: number;
};

/**
 * One training's trainees with their evaluations. Adds the evaluation of a
 * trainee who has none yet. Throws when something cannot be read.
 */
async function loadTrainees(group: ProgrammeEvalGroup): Promise<EvalRow[]> {
  const req = group.request;
  // The same trainee may appear more than once in employee_ids.
  const userIds = [...new Set((req.employee_ids ?? []).filter(Boolean))];

  async function readEvaluations(): Promise<TraineeEvaluation[]> {
    const { data, error } = await firebaseClient
      .from("trainee_evaluations")
      .select("*")
      .eq("training_request_id", req.id)
      .order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return (data ?? []) as TraineeEvaluation[];
  }

  let evaluations = await readEvaluations();
  const withEvaluation = new Set(evaluations.map((e) => e.user_id));
  const missing = userIds.filter((id) => !withEvaluation.has(id));
  if (missing.length) {
    const { error } = await firebaseClient.from("trainee_evaluations").upsert(
      missing.map((userId) => ({
        // Deterministic id: two people opening the training at once write the
        // same document instead of a duplicate.
        id: `${req.id}_${userId}`,
        training_request_id: req.id,
        session_id: req.session_id,
        programme_id: req.programme_id,
        user_id: userId,
        status: "pending_send",
      })),
      { onConflict: "id", ignoreDuplicates: true },
    );
    if (error) throw new Error(error.message);
    evaluations = await readEvaluations();
  }

  // Older syncs could create two rows for one trainee; show one per trainee,
  // preferring the row that has progressed furthest.
  const progress: Record<string, number> = {
    pending_send: 0,
    link_sent: 1,
    in_progress: 2,
    submitted: 3,
    evaluated: 4,
  };
  const onePerTrainee = new Map<string, TraineeEvaluation>();
  for (const e of evaluations) {
    const kept = onePerTrainee.get(e.user_id);
    if (!kept || (progress[e.status] ?? 0) > (progress[kept.status] ?? 0)) {
      onePerTrainee.set(e.user_id, e);
    }
  }

  const [rows, { data: people, error: peopleErr }, { data: marks }] = await Promise.all([
    withAnswerKeys(req.id, [...onePerTrainee.values()]),
    firebaseClient
      .from("profiles")
      .select("id, full_name, email, mobile, org_id, role")
      .in("id", [...onePerTrainee.keys()]),
    firebaseClient
      .from("training_attendance")
      .select("*")
      .eq("training_request_id", req.id),
  ]);
  const attendanceById = overallAttendance((marks ?? []) as TrainingAttendance[]);
  if (peopleErr) throw new Error(peopleErr.message);
  const personById = new Map(((people ?? []) as Profile[]).map((p) => [p.id, p]));

  // Resolve employer names for org learners; ignore platform / independent orgs.
  const orgIds = [
    ...new Set(
      [
        ...((people ?? []) as Profile[])
          .filter((p) => isOrgLearnerRole(p.role))
          .map((p) => p.org_id),
        req.org_id,
      ].filter((id): id is string => Boolean(id)),
    ),
  ];
  const { data: orgs } = await firebaseClient
    .from("organizations")
    .select("id, name, type")
    .in("id", orgIds);
  const orgNameById = new Map(
    ((orgs ?? []) as Array<{ id: string; name: string; type: string }>)
      .filter((o) => o.type === "tenant")
      .map((o) => [o.id, o.name.trim()]),
  );

  const named = rows.map((e): EvalRow => {
    const person = personById.get(e.user_id);
    return {
      ...e,
      programme_title: group.programme_title,
      training_code: group.training_code,
      training_date: group.training_date,
      trainee_name: person?.full_name?.trim() || person?.email || "Trainee",
      attendance: attendanceById.get(e.user_id) ?? null,
      trainee_email: person?.email ?? null,
      trainee_mobile: person?.mobile ?? null,
      trainee_org_name: isOrgLearnerRole(person?.role)
        ? (person?.org_id && orgNameById.get(person.org_id)) ||
          (req.org_id && orgNameById.get(req.org_id)) ||
          null
        : null,
    };
  });
  return named.sort((a, b) => a.trainee_name.localeCompare(b.trainee_name));
}

/** Per trainee: may a held certificate be released? Throws when unreadable. */
async function loadPaymentStates(
  trainingRequestId: string,
  trainees: EvalRow[],
): Promise<Record<string, CertificatePaymentState>> {
  const ofTraining = firebaseClient
    .from("training_participant_payments")
    .select("*")
    .eq("training_request_id", trainingRequestId);
  const { data, error } = await (trainees.length === 1
    ? ofTraining.eq("user_id", trainees[0].user_id)
    : ofTraining);
  if (error) throw new Error(error.message);
  const payments = (data ?? []) as TrainingParticipantPayment[];
  return Object.fromEntries(
    trainees.map((t) => [
      t.user_id,
      certificatePaymentState(payments.filter((p) => p.user_id === t.user_id)),
    ]),
  );
}

/** Stands in for the trainees while they are read, or when there are none. */
function TraineesPlaceholder({
  colSpan,
  loading,
  error,
}: {
  colSpan: number;
  loading: boolean;
  error: string | null;
}) {
  return (
    <tr>
      <td
        colSpan={colSpan}
        className={`border border-slate-200 px-3 py-6 text-center text-sm ${
          error ? "text-red-600" : "text-slate-500"
        }`}
        role={error ? "alert" : "status"}
      >
        {error
          ? `The trainees could not be loaded: ${error}`
          : loading
            ? "Loading trainees…"
            : "No trainees in this training."}
      </td>
    </tr>
  );
}

export function QiEvaluationPage() {
  const { profile, isTrainerView } = useAuth();
  const [search, setSearch] = useState("");
  const [codePrefix, setCodePrefix] = useState("");
  const [programmeTitles, setProgrammeTitles] = useState<
    Record<string, string>
  >({});
  /** Missing: still counting. Null: could not be counted. */
  const [statusById, setStatusById] = useState<
    Record<string, GroupStatus | null>
  >({});
  // The opened training, its trainees, and the window that shows them.
  const [openGroup, setOpenGroup] = useState<ProgrammeEvalGroup | null>(null);
  const [openView, setOpenView] = useState<
    "trainees" | "effectiveness" | "certificates" | null
  >(null);
  const [rows, setRows] = useState<EvalRow[]>([]);
  const [rowsLoading, setRowsLoading] = useState(false);
  const [rowsError, setRowsError] = useState<string | null>(null);
  const openTicket = useRef(0);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [evaluateRow, setEvaluateRow] = useState<EvalRow | null>(null);
  const [viewRow, setViewRow] = useState<EvalRow | null>(null);
  const traineesGroup = openView === "trainees" ? openGroup : null;
  const effectivenessGroup = openView === "effectiveness" ? openGroup : null;
  const certificatesGroup = openView === "certificates" ? openGroup : null;
  const aiMarks = useAiMarks(traineesGroup?.training_request_id ?? null);
  const [effectivenessBusyId, setEffectivenessBusyId] = useState<string | null>(
    null,
  );
  const [effectivenessAiBusy, setEffectivenessAiBusy] = useState(false);
  /** Ratings changed by hand or suggested by AI, until they are saved. */
  const [effectivenessDrafts, setEffectivenessDrafts] = useState<
    Record<string, EffectivenessDraft>
  >({});
  const [certificatesByUser, setCertificatesByUser] = useState<
    Record<string, StaffCertificate>
  >({});
  // Until then "Generate" could make a second certificate for someone.
  const [certificatesLoaded, setCertificatesLoaded] = useState(false);
  /** Null while unknown, or when this login may not read the charges. */
  const [paymentStates, setPaymentStates] = useState<Record<
    string,
    CertificatePaymentState
  > | null>(null);
  const [certBusyId, setCertBusyId] = useState<string | null>(null);
  /** Text of the running "for all" button, e.g. "Sending 3 of 12…". */
  const [certProgress, setCertProgress] = useState<string | null>(null);
  const [viewCert, setViewCert] = useState<{
    title: string;
    html: string;
    openUrl: string | null;
  } | null>(null);
  const viewFrameRef = useRef<HTMLIFrameElement | null>(null);
  const [viewFrameLoadCount, setViewFrameLoadCount] = useState(0);
  const [letterhead, setLetterhead] = useState<CertificateLetterhead>({
    companyName: BRAND.shortName,
    tagline: "",
    header: "",
    footer: "",
    logoUrl: null,
    showGst: true,
    gstNumber: null,
    addressLine1: "",
    addressLine2: "",
    email: "",
    mobile: "",
    website: BRAND.websiteLabel,
    primaryColor: "#0b3d4a",
    accentColor: "#d4a017",
    signatoryName: "",
    signatoryDesignation: "",
  });
  const [sendLinkRows, setSendLinkRows] = useState<EvalRow[]>([]);
  /** Links sent so far; null when nothing is being sent. */
  const [linksSent, setLinksSent] = useState<number | null>(null);
  const [sendPapers, setSendPapers] = useState<ProgrammeTrainingAsset[]>([]);
  const [sendPaperId, setSendPaperId] = useState("");
  const [sendInstructions, setSendInstructions] = useState("");
  const [loadingSendPapers, setLoadingSendPapers] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  const [evalForm, setEvalForm] = useState({
    passed: "true",
    notes: "",
  });
  const [questionMarks, setQuestionMarks] = useState<
    Record<string, { awardedMarks: string; feedback: string }>
  >({});
  const [aiEvaluating, setAiEvaluating] = useState(false);

  const selectedSendPaper = sendPapers.find((p) => p.id === sendPaperId);
  const sendPaperUnreadable =
    selectedSendPaper != null &&
    flattenQuestionsFromAsset(selectedSendPaper.content_json).length === 0;
  const anySendPaperUsable = sendPapers.some(
    (p) => flattenQuestionsFromAsset(p.content_json).length > 0,
  );

  // Trainer login: only completed trainings assigned to this trainer.
  const source: PagedSource | null = profile?.id
    ? {
        table: "training_requests",
        where: {
          status: "completed",
          ...(isTrainerView ? { trainer_id: profile.id } : {}),
        },
        ...(codePrefix
          ? { orderBy: "training_code", ascending: true, prefix: codePrefix }
          : { orderBy: "updated_at" }),
      }
    : null;
  const trainings = usePagedRows<TrainingRequest>(source);

  useEffect(() => {
    const timer = setTimeout(
      () => setCodePrefix(search.trim().toUpperCase()),
      300,
    );
    return () => clearTimeout(timer);
  }, [search]);

  const groups = useMemo(
    () =>
      trainings.rows.map(
        (req): ProgrammeEvalGroup => ({
          request: req,
          training_request_id: req.id,
          training_code: resolveTrainingCode(req),
          training_date: req.training_date ?? null,
          programme_title:
            (req.programme_id && programmeTitles[req.programme_id]) ||
            plainTrainingTitle(req.title) ||
            "Programme",
          programme_id: req.programme_id,
          trainee_count: new Set((req.employee_ids ?? []).filter(Boolean)).size,
        }),
      ),
    [trainings.rows, programmeTitles],
  );

  useEffect(() => {
    if (!trainings.rows.length) return;
    let cancelled = false;
    setSelectedIds((prev) =>
      prev.filter((id) => trainings.rows.some((r) => r.id === id)),
    );
    void (async () => {
      const programmeIds = [
        ...new Set(
          trainings.rows
            .map((r) => r.programme_id)
            .filter((id): id is string => Boolean(id)),
        ),
      ];
      const { data } = await firebaseClient
        .from("training_programmes")
        .select("id, title")
        .in("id", programmeIds);
      if (cancelled) return;
      setProgrammeTitles((prev) => ({
        ...prev,
        ...Object.fromEntries(
          ((data ?? []) as Array<{ id: string; title: string }>).map((p) => [
            p.id,
            p.title,
          ]),
        ),
      }));
    })();
    for (const group of groups) {
      void countGroupEvalStatus(group).then((status) => {
        if (cancelled) return;
        setStatusById((prev) => ({
          ...prev,
          [group.training_request_id]: status,
        }));
      });
    }
    return () => {
      cancelled = true;
    };
    // `groups` changes again when the programme titles arrive.
  }, [trainings.rows]);

  /** Reads the trainees of one training; returns null when that failed. */
  async function loadGroup(
    group: ProgrammeEvalGroup,
  ): Promise<EvalRow[] | null> {
    const ticket = ++openTicket.current;
    setRowsLoading(true);
    setRowsError(null);
    try {
      const loaded = await loadTrainees(group);
      setStatusById((prev) => ({
        ...prev,
        [group.training_request_id]: groupEvalStatus(loaded),
      }));
      // Another training was opened meanwhile.
      if (ticket !== openTicket.current) return null;
      setRows(loaded);
      return loaded;
    } catch (err) {
      if (ticket === openTicket.current) {
        setRowsError(err instanceof Error ? err.message : "Please try again.");
      }
      return null;
    } finally {
      if (ticket === openTicket.current) setRowsLoading(false);
    }
  }

  async function openTraining(
    group: ProgrammeEvalGroup,
    view: "trainees" | "effectiveness",
  ) {
    setError(null);
    setMessage(null);
    setRows([]);
    setOpenGroup(group);
    setOpenView(view);
    await loadGroup(group);
  }

  /** After a change: the opened training only. */
  async function reloadTrainees() {
    if (openGroup) await loadGroup(openGroup);
  }

  useEffect(() => {
    void (async () => {
      const { data: orgData } = await firebaseClient
        .from("organizations")
        .select(
          "id, name, gst_number, logo_url, address, city, state, pin_code, country, contact_email, contact_phone",
        )
        .eq("type", "platform")
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();
      const platform = orgData as Pick<
        Organization,
        | "id"
        | "name"
        | "gst_number"
        | "logo_url"
        | "address"
        | "city"
        | "state"
        | "pin_code"
        | "country"
        | "contact_email"
        | "contact_phone"
      > | null;
      if (!platform) return;

      const { data: settingsData } = await firebaseClient
        .from("company_settings")
        .select(
          "letterhead_company_name, letterhead_tagline, letterhead_header, letterhead_footer, letterhead_logo_url, letterhead_show_gst, letterhead_primary_color, letterhead_accent_color, letterhead_signatory_name, letterhead_signatory_designation",
        )
        .eq("org_id", platform.id)
        .maybeSingle();
      const s = settingsData as Partial<CompanySettings> | null;
      const line1 = platform.address?.trim() || "";
      const line2 = [
        [platform.city, platform.state, platform.pin_code]
          .map((x) => x?.trim())
          .filter(Boolean)
          .join(", "),
        platform.country?.trim(),
      ]
        .filter(Boolean)
        .join(", ");
      setLetterhead({
        companyName:
          s?.letterhead_company_name?.trim() ||
          platform.name?.trim() ||
          BRAND.shortName,
        tagline: s?.letterhead_tagline?.trim() || "",
        header: s?.letterhead_header?.trim() || "",
        footer: s?.letterhead_footer?.trim() || "",
        logoUrl: s?.letterhead_logo_url?.trim() || platform.logo_url || null,
        showGst: s?.letterhead_show_gst ?? true,
        gstNumber: platform.gst_number?.trim() || null,
        addressLine1: line1,
        addressLine2: line2,
        email: platform.contact_email?.trim() || "",
        mobile: platform.contact_phone?.trim() || "",
        website: BRAND.websiteLabel,
        // Letterhead keeps its own palette so the dashboard theme colour never
        // bleeds into printed documents.
        primaryColor: s?.letterhead_primary_color?.trim() || "#0a3d4c",
        accentColor: s?.letterhead_accent_color?.trim() || "#c9a227",
        signatoryName: s?.letterhead_signatory_name?.trim() || "",
        signatoryDesignation: s?.letterhead_signatory_designation?.trim() || "",
      });
    })();
  }, []);

  function toggleSelect(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  function toggleSelectAll() {
    if (groups.length > 0 && selectedIds.length === groups.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(groups.map((g) => g.training_request_id));
    }
  }

  /** Reads the paper afresh; throws when it cannot be loaded. */
  async function loadQuestionsFromPaper(
    programmeId: string,
    paperAssetId: string,
  ) {
    const { data: asset, error: loadErr } = await firebaseClient
      .from("programme_training_assets")
      .select("content_json, file_name")
      .eq("id", paperAssetId)
      .eq("programme_id", programmeId)
      .eq("category", "question_paper")
      .maybeSingle();
    if (loadErr) throw new Error(loadErr.message);
    return flattenQuestionsFromAsset(
      (asset as { content_json?: unknown } | null)?.content_json,
    );
  }

  /** Closes the opened training; its messages belong to it. */
  function closeView() {
    setOpenView(null);
    setError(null);
    setMessage(null);
    setEffectivenessDrafts({});
    setCertificatesByUser({});
  }

  function closeSendLink() {
    setSendLinkRows([]);
    setSendPapers([]);
    setSendPaperId("");
    setSendInstructions("");
    setSendError(null);
  }

  /** All trainees belong to the opened training, so they share its papers. */
  async function openSendLinkModal(targets: EvalRow[]) {
    const programmeId = targets[0]?.programme_id;
    setError(null);
    setMessage(null);
    if (!programmeId) {
      setError("Programme is missing on this evaluation row.");
      return;
    }
    closeSendLink();
    setSendLinkRows(targets);
    setLoadingSendPapers(true);
    try {
      const { data, error: loadErr } = await firebaseClient
        .from("programme_training_assets")
        .select("*")
        .eq("programme_id", programmeId)
        .eq("category", "question_paper")
        .order("created_at", { ascending: false });
      if (loadErr) {
        setError(loadErr.message);
        closeSendLink();
        return;
      }
      const papers = (data ?? []) as ProgrammeTrainingAsset[];
      setSendPapers(papers);
      const firstUsable = papers.find(
        (p) => flattenQuestionsFromAsset(p.content_json).length > 0,
      );
      setSendPaperId((firstUsable ?? papers[0])?.id ?? "");
    } finally {
      setLoadingSendPapers(false);
    }
  }

  /** Puts the paper on one trainee's evaluation; throws when that fails. */
  async function sendQuestionLink(
    row: EvalRow,
    questions: TraineeEvaluationQuestion[],
    paper: { id: string; label: string; instructions: string },
  ) {
    const maxScore = questions.reduce((s, q) => s + (q.marks || 0), 0);
    // Keys first: if this fails the trainee never receives a paper that
    // cannot be marked, and the paper itself never carries the answers.
    const { publicQuestions, keys } = splitAnswerKeys(questions);
    await saveAnswerKeys(row.id, row.training_request_id, keys);
    const { error: updErr } = await firebaseClient
      .from("trainee_evaluations")
      .update({
        questions: publicQuestions,
        max_score: maxScore,
        // Answers are matched by question number, so answers to a different
        // paper must not carry over to this one.
        ...(sameQuestions(row.questions, publicQuestions)
          ? {}
          : { answers: null, submitted_at: null }),
        status: "link_sent",
        link_sent_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", row.id);
    if (updErr) throw new Error(updErr.message);

    const { data: trainee } = await firebaseClient
      .from("profiles")
      .select("role")
      .eq("id", row.user_id)
      .maybeSingle();
    const evalPath =
      (trainee as Profile | null)?.role === "org_admin"
        ? "/dashboard/organization/evaluations"
        : "/dashboard/individual/evaluations";

    const bodyParts = [
      `Please open My Evaluations and submit your online answers for "${row.programme_title}".`,
      `Paper: ${paper.label}.`,
      paper.instructions ? `Instructions: ${paper.instructions}` : "",
    ].filter(Boolean);

    await firebaseClient.from("app_notifications").insert({
      user_id: row.user_id,
      title: `Question paper: ${row.programme_title}`,
      body: bodyParts.join(" "),
      link: evalPath,
      kind: "evaluation_invite",
      metadata: {
        evaluation_id: row.id,
        question_paper_asset_id: paper.id,
        instructions: paper.instructions || null,
      },
    });
  }

  async function confirmSendQuestionLink() {
    const targets = sendLinkRows;
    const programmeId = targets[0]?.programme_id;
    if (!programmeId) return;
    if (!sendPaperId) {
      setSendError("Select a question paper for this training programme.");
      return;
    }
    setSendError(null);
    setMessage(null);
    setLinksSent(0);
    try {
      let questions: TraineeEvaluationQuestion[];
      try {
        questions = await loadQuestionsFromPaper(programmeId, sendPaperId);
      } catch {
        setSendError(
          "The question paper could not be loaded, so nothing was sent. Check your connection and try again.",
        );
        return;
      }
      // Never send a test without the paper's own questions: the trainee could
      // pass and earn a certificate on something unrelated to the training.
      if (!questions.length) {
        setSendError(
          "No questions could be read from this paper, so nothing was sent.",
        );
        return;
      }
      const paper = {
        id: sendPaperId,
        label: selectedSendPaper?.file_name || "Question paper",
        instructions: sendInstructions.trim(),
      };
      const failed: EvalRow[] = [];
      let reason = "";
      for (let i = 0; i < targets.length; i += 5) {
        await Promise.all(
          targets.slice(i, i + 5).map(async (row) => {
            try {
              await sendQuestionLink(row, questions, paper);
              setLinksSent((n) => (n ?? 0) + 1);
            } catch (err) {
              failed.push(row);
              reason = err instanceof Error ? err.message : "Please try again.";
            }
          }),
        );
      }
      const sent = targets.length - failed.length;
      if (sent > 0) {
        setMessage(
          `Question paper link sent to ${
            sent === 1
              ? targets.find((t) => !failed.includes(t))?.trainee_name
              : `${sent} trainees`
          }.`,
        );
        await reloadTrainees();
      }
      if (failed.length) {
        // Only these are left, so pressing Send Link again tries them once more.
        setSendLinkRows(failed);
        setSendError(
          `Not sent to ${failed.map((f) => f.trainee_name).join(", ")}: ${reason}`,
        );
        return;
      }
      closeSendLink();
    } finally {
      setLinksSent(null);
    }
  }

  const effectivenessDraft = (row: EvalRow) =>
    effectivenessDrafts[row.id] ?? savedEffectiveness(row);

  const unsavedEffectiveness = rows.filter((row) => {
    const draft = effectivenessDraft(row);
    const saved = savedEffectiveness(row);
    return (
      draft.rating !== "" &&
      (draft.rating !== saved.rating || draft.notes !== saved.notes)
    );
  });

  async function saveEffectiveness(targets: EvalRow[]) {
    setError(null);
    setMessage(null);
    const saved: EvalRow[] = [];
    try {
      for (const row of targets) {
        const draft = effectivenessDraft(row);
        if (!draft.rating) continue;
        setEffectivenessBusyId(row.id);
        const { error: updErr } = await firebaseClient
          .from("trainee_evaluations")
          .update({
            effectiveness_rating: draft.rating,
            effectiveness_notes: draft.notes.trim() || null,
            effectiveness_rated_at: new Date().toISOString(),
            updated_at: new Date().toISOString(),
          })
          .eq("id", row.id);
        if (updErr) {
          setError(
            `The rating of ${row.trainee_name} could not be saved: ${updErr.message}`,
          );
          break;
        }
        saved.push(row);
      }
      if (!saved.length) return;
      setMessage(
        `Training effectiveness saved for ${
          saved.length === 1
            ? saved[0].trainee_name
            : `${saved.length} trainees`
        }.`,
      );
      await reloadTrainees();
      setEffectivenessDrafts((prev) => {
        const next = { ...prev };
        for (const row of saved) delete next[row.id];
        return next;
      });
    } finally {
      setEffectivenessBusyId(null);
    }
  }

  async function runAiEffectiveness() {
    if (!effectivenessGroup) return;
    setError(null);
    setMessage(null);
    // Without a marked test AI knows nothing about what a trainee learned.
    const tested = rows.filter((row) => row.status === "evaluated");
    const untested = rows.length - tested.length;
    if (!tested.length) {
      setError(
        "AI rates trainees from their marked tests. Evaluate at least one trainee first.",
      );
      return;
    }

    setEffectivenessAiBusy(true);
    try {
      const { data, error: fnError } = await firebaseClient.functions.invoke<{
        ok?: boolean;
        error?: string;
        ratings?: Array<{
          evaluationId: string;
          rating: "effective" | "partial" | "not_effective";
          notes: string;
        }>;
      }>("rate-training-effectiveness", {
        body: {
          programmeTitle: effectivenessGroup.programme_title,
          trainees: tested.map((t) => ({
            evaluationId: t.id,
            traineeName: t.trainee_name,
            status: t.status,
            score: t.score,
            maxScore: t.max_score,
            passed: t.passed,
            evaluatorNotes: t.evaluator_notes,
            questionFeedback: (t.question_evaluations ?? [])
              .map((q) => q.feedback)
              .filter((x): x is string => Boolean(x)),
          })),
        },
      });
      if (fnError) {
        setError(
          data?.error || fnError.message || "AI effectiveness rating failed.",
        );
        return;
      }
      if (data?.error || !data?.ratings?.length) {
        setError(data?.error || "AI effectiveness rating failed.");
        return;
      }

      const suggested = Object.fromEntries(
        data.ratings.map((item) => [
          item.evaluationId,
          { rating: item.rating, notes: item.notes },
        ]),
      );
      setEffectivenessDrafts((prev) => ({ ...prev, ...suggested }));
      setMessage(
        `AI suggested ${data.ratings.length} rating${
          data.ratings.length === 1 ? "" : "s"
        }. Check them, then press Save All.${
          untested
            ? ` ${untested} trainee${untested === 1 ? " has" : "s have"} no marked test and ${
                untested === 1 ? "was" : "were"
              } left out.`
            : ""
        }`,
      );
    } finally {
      setEffectivenessAiBusy(false);
    }
  }

  async function openCertificatesModal(group: ProgrammeEvalGroup) {
    setCertificatesByUser({});
    setCertificatesLoaded(false);
    setPaymentStates(null);
    setError(null);
    setMessage(null);
    setRows([]);
    setOpenGroup(group);
    setOpenView("certificates");
    const trainees = await loadGroup(group);
    if (!trainees) return;
    if (!trainees.length) {
      setCertificatesLoaded(true);
      return;
    }
    const ticket = openTicket.current;
    const programmeId = trainees[0].programme_id ?? group.programme_id;

    const loadFrom = async (table: string): Promise<Certificate[]> => {
      const pages = await Promise.all(
        inChunks(trainees.map((t) => t.user_id)).map((userIds) => {
          const certificates = firebaseClient
            .from(table)
            .select("*")
            .in("user_id", userIds)
            .order("issued_at", { ascending: false });
          return programmeId
            ? certificates.eq("programme_id", programmeId)
            : certificates.ilike("title", `%${group.programme_title}%`);
        }),
      );
      return pages.flatMap(({ data, error: loadErr }) => {
        if (loadErr) throw new Error(loadErr.message);
        return (data ?? []) as Certificate[];
      });
    };
    try {
      const [released, held, payments] = await Promise.all([
        loadFrom("certificates"),
        loadFrom(CERTIFICATE_HOLDS_COLLECTION),
        // Only for the labels: sending a certificate checks the payment again.
        loadPaymentStates(group.training_request_id, trainees).catch(
          () => null,
        ),
      ]);
      if (ticket !== openTicket.current) return;
      const map: Record<string, StaffCertificate> = {};
      for (const row of trainees) {
        const training = {
          id: group.training_request_id,
          session_id: row.session_id,
          programme_id: programmeId,
          training_date: group.training_date,
        };
        const ofTrainee = (list: Certificate[]) =>
          certificateOfTraining(
            list.filter((c) => c.user_id === row.user_id),
            training,
          );
        // A released certificate wins over a held one for the same trainee.
        const releasedOne = ofTrainee(released);
        const heldOne = releasedOne ? undefined : ofTrainee(held);
        if (releasedOne) map[row.user_id] = { ...releasedOne, held: false };
        else if (heldOne) map[row.user_id] = { ...heldOne, held: true };
      }
      setCertificatesByUser(map);
      setPaymentStates(payments);
      setCertificatesLoaded(true);
    } catch (err) {
      if (ticket !== openTicket.current) return;
      setRowsError(err instanceof Error ? err.message : "Please try again.");
    }
  }

  function buildCertificateHtml(args: {
    traineeName: string;
    organizationName?: string | null;
    programmeTitle: string;
    score: number | null;
    maxScore: number | null;
    passed: boolean | null;
    issuedAt: string;
    trainingCode?: string | null;
    trainingDate?: string | null;
    /** Left out when the public check page has no record to show. */
    verifyUrl?: string | null;
  }) {
    const brand = letterhead;
    const primary = brand.primaryColor || "#0a3d4c";
    const accent = brand.accentColor || "#c9a227";
    const scoreLine =
      args.score != null
        ? `Score: ${args.score}${args.maxScore != null ? ` / ${args.maxScore}` : ""}${
            args.passed == null
              ? ""
              : args.passed
                ? " · Passed"
                : " · Failed"
          }`
        : "";
    const percent =
      args.score != null && args.maxScore != null && args.maxScore > 0
        ? Math.round((args.score / args.maxScore) * 100)
        : null;
    const scoreText = percent != null ? `${percent}%` : null;
    let performanceSummary = "";
    if (args.passed === true) {
      const level =
        percent == null
          ? "satisfactory"
          : percent >= 90
            ? "outstanding"
            : percent >= 75
              ? "strong"
              : "satisfactory";
      performanceSummary =
        `Overall performance is ${level}${scoreText ? ` (${scoreText})` : ""}. ` +
        `The participant has met all assessment criteria for this programme and is recognised as competent. ` +
        `No immediate repeat training is required. Continue applying the learning on the job and attend ` +
        `refresher sessions when scheduled so that skills remain current, effective, and aligned with quality expectations.`;
    } else if (args.passed === false) {
      performanceSummary =
        `Overall performance is below the required standard${scoreText ? ` (${scoreText})` : ""}. ` +
        `The participant has not cleared this assessment. Further guided training and re-assessment are required ` +
        `before competency can be confirmed. With focused preparation, the participant can close the gaps and ` +
        `meet the required standard at the next attempt.`;
    } else if (args.score != null) {
      performanceSummary =
        `The assessment score has been recorded${scoreText ? ` (${scoreText})` : ""}. ` +
        `Final pass or fail status is pending formal review. The competency outcome and any next training ` +
        `recommendation will be confirmed after evaluation closure. Continue reinforcing the concepts covered ` +
        `during the programme meanwhile.`;
    } else {
      performanceSummary =
        `Assessment outcome is pending. Performance level and competency status will be confirmed after ` +
        `evaluation is completed. Any recommendation for further training or refresher sessions will then be ` +
        `updated and formally issued for the participant's records.`;
    }
    const issued = new Date(args.issuedAt).toLocaleDateString("en-IN", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });
    const trainingDateLabel = args.trainingDate
      ? new Date(args.trainingDate).toLocaleDateString("en-IN", {
          day: "numeric",
          month: "long",
          year: "numeric",
        })
      : null;
    const logoBlock = brand.logoUrl
      ? `<img class="logo" src="${escapeHtml(brand.logoUrl)}" alt="${escapeHtml(brand.companyName)} logo" />`
      : `<div class="logo-fallback">${escapeHtml(
          // Initials of the first two words: "Quality International" -> "QI".
          brand.companyName
            .split(/\s+/)
            .filter(Boolean)
            .slice(0, 2)
            .map((w) => w.charAt(0))
            .join("")
            .toUpperCase() || "QI",
        )}</div>`;
    const tagline = brand.tagline
      ? `<div class="tagline-band"><p class="tagline">${escapeHtml(brand.tagline)}</p></div>
         <div class="tagline-rule"></div>`
      : "";
    const footerAddressText = [brand.addressLine1, brand.addressLine2]
      .filter(Boolean)
      .join(", ");
    // Settings may store several numbers; the certificate shows only the primary one.
    const primaryMobile = brand.mobile ? brand.mobile.split(/[,/]/)[0].trim() : "";
    const footerContactItems = [brand.email, primaryMobile, brand.website]
      .filter(Boolean)
      .map((value) => `<span class="footer-contact-item">${escapeHtml(value)}</span>`);
    const footerContactRow = footerContactItems.length
      ? `<div class="footer-contact">${footerContactItems.join("")}</div>`
      : "";
    // Company identity + contact live in the footer; the header keeps logo/tagline only.
    const footerAddressBar =
      brand.companyName || footerAddressText || footerContactRow
        ? `<div class="footer-address-bar">
            ${brand.companyName ? `<p class="footer-company">${escapeHtml(brand.companyName)}</p>` : ""}
            ${footerAddressText ? `<p class="addr">${escapeHtml(footerAddressText)}</p>` : ""}
            ${footerContactRow}
          </div>`
        : "";

    return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>Certificate — ${escapeHtml(args.programmeTitle)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,500;0,700;1,500;1,700&family=Source+Sans+3:wght@400;600;700&display=swap" rel="stylesheet" />
  <style>
    :root {
      --primary: ${escapeHtml(primary)};
      --accent: ${escapeHtml(accent)};
      --ink: #0f172a;
      --muted: #475569;
      --paper: #fffdf8;
      --wash: #eef6f7;
    }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      background:
        radial-gradient(ellipse at top, color-mix(in srgb, var(--primary) 18%, white), transparent 55%),
        linear-gradient(160deg, #f4f7fb 0%, var(--wash) 45%, #f8fafc 100%);
      color: var(--ink);
      font-family: "Source Sans 3", "Segoe UI", sans-serif;
    }
    .page {
      max-width: 980px;
      margin: 28px auto;
      padding: 18px;
    }
    .sheet {
      position: relative;
      overflow: hidden;
      background: var(--paper);
      border-radius: 18px;
      box-shadow:
        0 24px 60px rgba(15, 23, 42, 0.14),
        0 2px 0 rgba(255,255,255,0.8) inset;
      border: 1px solid color-mix(in srgb, var(--primary) 22%, #cbd5e1);
    }
    .sheet::before {
      content: "";
      position: absolute;
      inset: 18px;
      border: 2px solid color-mix(in srgb, var(--accent) 70%, #d4af37);
      border-radius: 12px;
      pointer-events: none;
      opacity: 0.85;
    }
    .sheet::after {
      content: "";
      position: absolute;
      inset: 26px;
      border: 1px solid color-mix(in srgb, var(--primary) 35%, transparent);
      border-radius: 8px;
      pointer-events: none;
    }
    .inner {
      position: relative;
      z-index: 1;
      padding: 42px 42px 34px;
    }
    /* Logo and tagline sit directly on the certificate paper — no band. */
    .brand-head {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
      margin: 0 0 22px;
    }
    /* Width is free so a wide letterhead lockup is not squashed into a square. */
    .logo {
      display: block;
      height: 96px;
      width: auto;
      max-width: 380px;
      object-fit: contain;
    }
    .logo-fallback {
      width: 96px;
      height: 96px;
      display: grid;
      place-items: center;
      border-radius: 14px;
      border: 2px solid color-mix(in srgb, var(--accent) 60%, #d4af37);
      font-family: "Cormorant Garamond", Georgia, serif;
      font-weight: 700;
      font-size: 30px;
      color: var(--primary);
    }
    /* Negative margin pulls the band out of .inner padding so it runs edge to
       edge, stopping just inside the decorative frame. */
    .tagline-band {
      align-self: stretch;
      margin: 2px -15px 0;
      padding: 14px 24px 15px;
      background: linear-gradient(
        90deg,
        color-mix(in srgb, var(--primary) 3%, #fff) 0%,
        color-mix(in srgb, var(--primary) 12%, #fff) 25%,
        color-mix(in srgb, var(--accent) 16%, #fff) 50%,
        color-mix(in srgb, var(--primary) 12%, #fff) 75%,
        color-mix(in srgb, var(--primary) 3%, #fff) 100%
      );
      border-bottom: 2px solid var(--accent);
    }
    /* Real element rather than a shadow so html2canvas keeps it in the PDF. */
    .tagline-rule {
      align-self: stretch;
      height: 1px;
      /* Cancels most of .brand-head's flex gap so the rule hugs the band. */
      margin: -6px -15px 0;
      background: color-mix(in srgb, var(--primary) 45%, transparent);
    }
    .tagline {
      margin: 0;
      font-family: "Cormorant Garamond", Georgia, serif;
      font-size: 32px;
      line-height: 1.22;
      letter-spacing: 0.015em;
      color: var(--primary);
      font-weight: 700;
      font-style: italic;
      text-align: center;
      text-shadow: 0 1px 0 rgba(255, 255, 255, 0.85);
    }
    .ribbon {
      display: flex;
      align-items: center;
      justify-content: center;
      gap: 12px;
      margin: 8px 0 10px;
      color: var(--primary);
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.22em;
      text-transform: uppercase;
    }
    .ribbon::before, .ribbon::after {
      content: "";
      height: 1px;
      width: 72px;
      background: linear-gradient(90deg, transparent, var(--accent), transparent);
    }
    h1 {
      margin: 0;
      text-align: center;
      font-family: "Cormorant Garamond", Georgia, serif;
      font-size: clamp(34px, 5vw, 48px);
      font-weight: 700;
      color: var(--primary);
      letter-spacing: 0.01em;
    }
    .sub {
      text-align: center;
      color: var(--muted);
      margin: 10px 0 0;
      font-size: 15px;
    }
    .name {
      text-align: center;
      margin: 18px 0 0;
      font-family: "Cormorant Garamond", Georgia, serif;
      font-size: clamp(32px, 4.5vw, 44px);
      font-weight: 700;
      font-style: italic;
      color: color-mix(in srgb, var(--primary) 70%, #0f172a);
      background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--accent) 25%, transparent), transparent);
      padding: 8px 16px 4px;
    }
    .org-of {
      text-align: center;
      margin: 0 0 8px;
      padding: 0 16px 8px;
      font-size: 15px;
      font-weight: 600;
      color: var(--muted);
      line-height: 1.4;
      background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--accent) 25%, transparent), transparent);
    }
    .org-of strong {
      color: color-mix(in srgb, var(--primary) 75%, #0f172a);
      font-weight: 700;
    }
    .prog {
      text-align: center;
      margin: 14px auto 22px;
      max-width: 720px;
      font-size: 21px;
      font-weight: 700;
      color: var(--ink);
      line-height: 1.35;
    }
    .meta {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 12px;
      max-width: 860px;
      margin: 0 auto 18px;
      align-items: stretch;
    }
    .meta-card {
      text-align: center;
      padding: 12px 10px;
      border-radius: 12px;
      background: color-mix(in srgb, var(--primary) 6%, white);
      border: 1px solid color-mix(in srgb, var(--primary) 14%, #e2e8f0);
      min-width: 0;
    }
    .meta-card .label {
      display: block;
      font-size: 10px;
      letter-spacing: 0.16em;
      text-transform: uppercase;
      color: var(--muted);
      font-weight: 700;
      margin-bottom: 4px;
    }
    .meta-card .value {
      font-size: 13px;
      font-weight: 700;
      color: var(--ink);
      word-break: break-word;
      line-height: 1.35;
    }
    .meta-rule {
      max-width: 860px;
      margin: 0 auto 26px;
      display: grid;
      gap: 6px;
    }
    .meta-rule span {
      display: block;
      height: 1px;
      width: 100%;
      background: linear-gradient(
        90deg,
        transparent 0%,
        color-mix(in srgb, var(--accent) 75%, #d4af37) 18%,
        color-mix(in srgb, var(--primary) 55%, #64748b) 50%,
        color-mix(in srgb, var(--accent) 75%, #d4af37) 82%,
        transparent 100%
      );
    }
    .meta-rule span:nth-child(2) {
      height: 2px;
      opacity: 0.85;
    }
    .meta-rule span:nth-child(3) {
      opacity: 0.45;
      width: 72%;
      margin: 0 auto;
    }
    .result-note {
      max-width: 860px;
      margin: 0 auto 26px;
      padding: 14px 16px;
      border-radius: 12px;
      border: 1px solid color-mix(in srgb, var(--primary) 16%, #e2e8f0);
      background: color-mix(in srgb, var(--primary) 5%, white);
      text-align: center;
    }
    .result-note.pass {
      border-color: color-mix(in srgb, #059669 30%, #e2e8f0);
      background: color-mix(in srgb, #059669 7%, white);
    }
    .result-note.fail {
      border-color: color-mix(in srgb, #dc2626 28%, #e2e8f0);
      background: color-mix(in srgb, #dc2626 6%, white);
    }
    .result-note .title {
      margin: 0 0 6px;
      font-size: 11px;
      font-weight: 700;
      letter-spacing: 0.16em;
      text-transform: uppercase;
      color: var(--primary);
    }
    .result-note.pass .title { color: #047857; }
    .result-note.fail .title { color: #b91c1c; }
    .result-note p {
      margin: 0;
      font-size: 13.5px;
      line-height: 1.55;
      color: #334155;
      font-weight: 600;
      text-align: justify;
      text-justify: inter-word;
      hyphens: auto;
    }
    @media (max-width: 820px) {
      .meta {
        grid-template-columns: repeat(2, minmax(0, 1fr));
      }
    }
    .seal-wrap {
      display: flex;
      justify-content: center;
      margin: 10px 0 24px;
    }
    /* Open laurel crest on the paper — lighter than a solid disc and it keeps
       the certificate's gold/ink palette. */
    .crest {
      position: relative;
      width: 208px;
      height: 170px;
      display: grid;
      place-items: center;
    }
    .crest-wreath {
      position: absolute;
      inset: 0;
      width: 100%;
      height: 100%;
    }
    .crest-core {
      position: relative;
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 4px;
      text-align: center;
      padding-bottom: 12px;
    }
    .crest-star {
      width: 30px;
      height: 30px;
    }
    .crest-title {
      font-family: "Cormorant Garamond", Georgia, serif;
      font-size: 19px;
      font-weight: 700;
      letter-spacing: 0.1em;
      text-transform: uppercase;
      line-height: 1;
      color: var(--primary);
    }
    .crest-line {
      display: block;
      width: 46px;
      height: 1px;
      background: color-mix(in srgb, var(--accent) 75%, #d4af37);
    }
    .crest-sub {
      font-family: "Source Sans 3", system-ui, sans-serif;
      font-size: 9px;
      font-weight: 700;
      letter-spacing: 0.24em;
      text-transform: uppercase;
      line-height: 1;
      color: color-mix(in srgb, var(--primary) 65%, #64748b);
    }
    .footer-block {
      margin-top: 8px;
      padding-top: 18px;
      border-top: 1px solid color-mix(in srgb, var(--primary) 18%, #e2e8f0);
    }
    .signs {
      display: flex;
      justify-content: flex-end;
      align-items: flex-end;
      margin-bottom: 18px;
    }
    .verify {
      display: flex;
      align-items: center;
      gap: 10px;
      margin-right: auto;
      font-size: 12px;
      line-height: 1.4;
      color: var(--muted);
    }
    .verify svg { display: block; flex: none; }
    .verify strong { display: block; color: var(--primary); font-size: 13px; }
    .sign {
      min-width: 220px;
      max-width: 360px;
      text-align: center;
      font-size: 13px;
      color: var(--muted);
    }
    .sign .line {
      border-top: 1.5px solid color-mix(in srgb, var(--primary) 35%, #94a3b8);
      margin: 36px 12px 8px;
    }
    .sign .sign-name {
      display: block;
      margin: 0 0 2px;
      font-family: "Cormorant Garamond", Georgia, serif;
      font-size: 16px;
      font-weight: 700;
      color: var(--ink);
      line-height: 1.2;
    }
    .sign .sign-role {
      display: block;
      margin: 0 0 6px;
      font-size: 12px;
      font-weight: 600;
      color: var(--primary);
      letter-spacing: 0.02em;
      line-height: 1.25;
    }
    .sign strong { display: block; color: var(--ink); font-size: 13px; }
    .sign .sign-company {
      display: block;
      margin-top: 3px;
      font-size: 12px;
      line-height: 1.35;
    }
    /* Matches the tagline band: negative margin pulls it out of .inner padding
       so the bar spans the full sheet width, just inside the gold frame. */
    .footer-address-bar {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 6px;
      text-align: center;
      margin: 0 -15px -6px;
      padding: 16px 22px 17px;
      border-radius: 0 0 8px 8px;
      background: linear-gradient(
        160deg,
        #ffffff 0%,
        color-mix(in srgb, var(--accent) 10%, #fff) 22%,
        color-mix(in srgb, var(--primary) 7%, #fff) 55%,
        color-mix(in srgb, var(--primary) 12%, #fff) 100%
      );
      border-top: 2.5px solid var(--accent);
    }
    .footer-address-bar .footer-company {
      margin: 0;
      font-family: "Cormorant Garamond", Georgia, serif;
      font-size: 25px;
      font-weight: 700;
      letter-spacing: 0.012em;
      line-height: 1.18;
      color: var(--primary);
      text-shadow: 0 1px 0 rgba(255, 255, 255, 0.9);
    }
    .footer-address-bar .addr {
      margin: 0;
      font-size: 13.5px;
      font-weight: 600;
      color: var(--muted);
      line-height: 1.45;
      max-width: 94%;
    }
    .footer-contact {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      justify-content: center;
      gap: 4px 16px;
      margin-top: 4px;
    }
    .footer-contact-item {
      display: inline-flex;
      align-items: center;
      font-size: 14px;
      font-weight: 700;
      color: var(--primary);
      letter-spacing: 0.012em;
      word-break: break-word;
      text-shadow: 0 1px 0 rgba(255, 255, 255, 0.85);
    }
    .footer-contact-item + .footer-contact-item::before {
      content: "";
      display: inline-block;
      width: 5px;
      height: 5px;
      margin-right: 16px;
      border-radius: 50%;
      background: var(--accent);
    }
    @media print {
      body { background: white; }
      .page { margin: 0; max-width: none; padding: 0; }
      .sheet { box-shadow: none; border-radius: 0; }
    }
  </style>
</head>
<body>
  <div class="page">
    <div class="sheet">
      <div class="inner">
        <header class="brand-head">
          ${logoBlock}
          ${tagline}
        </header>

        <div class="ribbon">Official Training Certificate</div>
        <h1>Certificate of Completion</h1>
        <p class="sub">This is to certify that</p>
        <div class="name">${escapeHtml(args.traineeName)}</div>
        ${
          args.organizationName
            ? `<p class="org-of">of <strong>${escapeHtml(args.organizationName)}</strong></p>`
            : ""
        }
        <p class="sub">has successfully completed the training programme</p>
        <div class="prog">${escapeHtml(args.programmeTitle)}</div>

        <div class="seal-wrap">
          <div class="crest" aria-label="Verified and awarded">
            <svg class="crest-wreath" viewBox="0 0 200 164" aria-hidden="true">
              <g>${laurelBranchSvg(escapeHtml(accent), escapeHtml(primary))}</g>
              <g transform="translate(200 0) scale(-1 1)">${laurelBranchSvg(escapeHtml(accent), escapeHtml(primary))}</g>
              <path d="M92 153 q8 7 16 0" fill="none" stroke="${escapeHtml(accent)}" stroke-width="2.6" stroke-linecap="round" />
            </svg>
            <div class="crest-core">
              <svg class="crest-star" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 1.8l3 6.3 6.8 1-4.9 4.8 1.2 6.9-6.1-3.3-6.1 3.3 1.2-6.9L2.2 9.1l6.8-1z" fill="${escapeHtml(accent)}" stroke="${escapeHtml(primary)}" stroke-width="0.9" stroke-linejoin="round" />
              </svg>
              <span class="crest-title">Verified</span>
              <span class="crest-line"></span>
              <span class="crest-sub">&amp; Awarded</span>
            </div>
          </div>
        </div>

        <div class="meta">
          ${
            scoreLine
              ? `<div class="meta-card"><span class="label">Assessment</span><span class="value">${escapeHtml(scoreLine)}</span></div>`
              : `<div class="meta-card"><span class="label">Assessment</span><span class="value">—</span></div>`
          }
          <div class="meta-card"><span class="label">Issued on</span><span class="value">${escapeHtml(issued)}</span></div>
          <div class="meta-card"><span class="label">Training date</span><span class="value">${escapeHtml(trainingDateLabel || "—")}</span></div>
          <div class="meta-card"><span class="label">Training code</span><span class="value">${escapeHtml(args.trainingCode || "—")}</span></div>
        </div>
        <div class="meta-rule" aria-hidden="true">
          <span></span>
          <span></span>
          <span></span>
        </div>
        <div class="result-note ${
          args.passed === true ? "pass" : args.passed === false ? "fail" : ""
        }">
          <div class="title">Performance &amp; Next Training</div>
          <p>${escapeHtml(performanceSummary)}</p>
        </div>

        <div class="footer-block">
          <div class="signs">
            ${
              args.verifyUrl
                ? `<div class="verify">${qrCodeSvg(args.verifyUrl)}<div><strong>Scan to Verify</strong>${escapeHtml(BRAND.websiteLabel)}</div></div>`
                : ""
            }
            <div class="sign">
              <div class="line"></div>
              ${
                brand.signatoryName
                  ? `<span class="sign-name">${escapeHtml(brand.signatoryName)}</span>`
                  : ""
              }
              ${
                brand.signatoryDesignation
                  ? `<span class="sign-role">${escapeHtml(brand.signatoryDesignation)}</span>`
                  : ""
              }
              <strong>Authorized Signatory</strong>
              <span class="sign-company">${escapeHtml(brand.companyName)}</span>
            </div>
          </div>
          ${footerAddressBar}
        </div>
      </div>
    </div>
  </div>
</body>
</html>`;
  }

  function escapeHtml(value: string) {
    return value
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }

  function notPassedMessage(row: EvalRow) {
    return `${row.trainee_name} did not pass the assessment, so no certificate can be issued.`;
  }

  /** Creates or renews one certificate; throws when that fails. */
  async function issueCertificate(row: EvalRow, group: ProgrammeEvalGroup) {
    if (row.status !== "evaluated") {
      throw new Error(
        `Evaluate ${row.trainee_name} first. A certificate is issued only after evaluation.`,
      );
    }
    if (row.passed === false) throw new Error(notPassedMessage(row));
    const issuedAt = new Date().toISOString();
    const existing = certificatesByUser[row.user_id];
    const certId = existing?.id ?? crypto.randomUUID();
    const title = `Certificate — ${group.programme_title}`;
    const html = buildCertificateHtml({
      traineeName: row.trainee_name,
      organizationName: row.trainee_org_name,
      programmeTitle: group.programme_title,
      score: row.score,
      maxScore: row.max_score,
      passed: row.passed,
      issuedAt,
      trainingCode: group.training_code,
      trainingDate: group.training_date,
      verifyUrl: certificateVerifyUrl(certId),
    });

    // New certificates start on hold; an already released one stays released.
    const held = existing ? existing.held : true;
    const certTable = held ? CERTIFICATE_HOLDS_COLLECTION : "certificates";
    const previousPath = existing?.storage_path ?? null;
    // Each re-issue gets a fresh path: overwriting one path leaves the CDN and
    // the browser serving the previously cached file to the trainee.
    const storagePath = `${row.user_id}/${certId}-${Date.now()}.html`;
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });

    const { error: uploadErr } = await firebaseClient.storage
      .from("certificates")
      .upload(storagePath, blob, {
        contentType: "text/html;charset=utf-8",
        cacheControl: "0",
        upsert: true,
      });
    if (uploadErr) throw new Error(uploadErr.message);

    // Saved before the certificate row, so a printed QR code never points at
    // a missing record. It stays unreadable until the certificate is released.
    await saveCertificateVerification(
      verificationRecord(row, group, {
        id: certId,
        created_at: existing?.created_at ?? issuedAt,
        issued_at: issuedAt,
      }),
    );

    if (existing) {
      const { data, error: updErr } = await firebaseClient
        .from(certTable)
        .update({
          title,
          training_request_id: row.training_request_id,
          programme_id: row.programme_id,
          session_id: row.session_id,
          storage_path: storagePath,
          issued_at: issuedAt,
        })
        .eq("id", existing.id)
        .select("*")
        .single();
      if (updErr) throw new Error(updErr.message);
      setCertificatesByUser((prev) => ({
        ...prev,
        [row.user_id]: { ...(data as Certificate), held },
      }));
      if (previousPath && previousPath !== storagePath) {
        await firebaseClient.storage.from("certificates").remove([previousPath]);
      }
    } else {
      const { data, error: insErr } = await firebaseClient
        .from(certTable)
        .insert({
          id: certId,
          user_id: row.user_id,
          training_request_id: row.training_request_id,
          programme_id: row.programme_id,
          session_id: row.session_id,
          title,
          issued_at: issuedAt,
          storage_path: storagePath,
        })
        .select("*")
        .single();
      if (insErr) throw new Error(insErr.message);
      setCertificatesByUser((prev) => ({
        ...prev,
        [row.user_id]: { ...(data as Certificate), held },
      }));
    }
  }

  async function generateCertificate(row: EvalRow) {
    if (!certificatesGroup) return;
    setError(null);
    setMessage(null);
    setCertBusyId(row.id);
    const existing = certificatesByUser[row.user_id];
    const waits = !existing || existing.held;
    try {
      await issueCertificate(row, certificatesGroup);
      setMessage(
        !waits
          ? `Certificate regenerated for ${row.trainee_name}.`
          : paymentStates?.[row.user_id] === "clear"
            ? `Certificate generated for ${row.trainee_name}. Press Send Certificate to give it to them.`
            : `Certificate generated for ${row.trainee_name}. It is on hold until payment is received.`,
      );
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not generate the certificate.",
      );
    } finally {
      setCertBusyId(null);
    }
  }

  /** One after the other: "for all" keeps going when one trainee fails. */
  async function forAll(
    targets: EvalRow[],
    verb: { doing: string; done: string },
    action: (row: EvalRow) => Promise<void>,
  ) {
    setError(null);
    setMessage(null);
    const problems: string[] = [];
    let done = 0;
    for (const [i, row] of targets.entries()) {
      setCertProgress(`${verb.doing} ${i + 1} of ${targets.length}…`);
      try {
        await action(row);
        done += 1;
      } catch (e) {
        problems.push(
          `${row.trainee_name}: ${e instanceof Error ? e.message : "Please try again."}`,
        );
      }
    }
    setCertProgress(null);
    if (done) {
      setMessage(`${done} certificate${done === 1 ? "" : "s"} ${verb.done}.`);
    }
    if (problems.length) setError(problems.join(" "));
  }

  function verificationRecord(
    row: EvalRow,
    group: ProgrammeEvalGroup,
    cert: Pick<Certificate, "id" | "created_at" | "issued_at">,
  ) {
    return {
      id: cert.id,
      trainee_name: row.trainee_name,
      organization_name: row.trainee_org_name,
      programme_title: group.programme_title,
      training_code: group.training_code,
      training_date: group.training_date,
      passed: row.passed,
      first_issued_at: cert.created_at,
      issued_at: cert.issued_at,
    };
  }

  async function viewCertificate(row: EvalRow) {
    const cert = certificatesByUser[row.user_id];
    if (!cert) {
      setError("Generate the certificate first.");
      return;
    }
    setError(null);
    // Certificates released before QR codes existed have no public record, so
    // a QR code on their preview would wrongly report "no match". One on hold
    // gets its record when it is released at the latest.
    const canVerify =
      cert.held ||
      (await loadCertificateVerification(cert.id).catch(() => null)) != null;
    const html = buildCertificateHtml({
      traineeName: row.trainee_name,
      organizationName: row.trainee_org_name,
      programmeTitle: certificatesGroup?.programme_title ?? cert.title,
      score: row.score,
      maxScore: row.max_score,
      passed: row.passed,
      issuedAt: cert.issued_at,
      trainingCode: certificatesGroup?.training_code,
      trainingDate: certificatesGroup?.training_date,
      verifyUrl: canVerify ? certificateVerifyUrl(cert.id) : null,
    });
    let openUrl: string | null = null;
    if (cert.storage_path) {
      const { data } = await firebaseClient.storage
        .from("certificates")
        .createSignedUrl(cert.storage_path, 60 * 30);
      openUrl = data?.signedUrl ?? null;
    }
    setViewCert({
      title: cert.title,
      html: withCertificatePrintStyles(html),
      openUrl,
    });
  }

  /** Printing the host page would output the dashboard, so print the certificate. */
  function printViewCert() {
    if (!viewCert) return;
    void printCertificateHtml(viewCert.html).catch((e) =>
      setError(
        e instanceof Error ? e.message : "Could not print the certificate.",
      ),
    );
  }

  useEffect(() => {
    if (!viewCert) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return;
      if (event.key.toLowerCase() !== "p") return;
      event.preventDefault();
      printViewCert();
    };

    // The shortcut is captured in both documents because focus may sit inside
    // the preview frame, which never bubbles keys to the host document.
    const frameDoc = viewFrameRef.current?.contentDocument ?? null;
    document.addEventListener("keydown", onKeyDown);
    frameDoc?.addEventListener("keydown", onKeyDown);

    return () => {
      document.removeEventListener("keydown", onKeyDown);
      frameDoc?.removeEventListener("keydown", onKeyDown);
    };
  }, [viewCert, viewFrameLoadCount]);

  /**
   * Gives one certificate to its trainee; throws when that is not allowed or
   * fails. A held one is released only once every charge raised for this
   * trainee on this training is paid or waived.
   */
  async function releaseCertificate(row: EvalRow, group: ProgrammeEvalGroup) {
    const cert = certificatesByUser[row.user_id];
    if (!cert) throw new Error("Generate the certificate first.");
    // The result may have changed to Fail after the certificate was generated.
    if (row.passed === false) throw new Error(notPassedMessage(row));

    if (cert.held) {
      const state = (
        await loadPaymentStates(row.training_request_id, [row])
      )[row.user_id];
      setPaymentStates((prev) => ({ ...prev, [row.user_id]: state }));
      if (state === "not_charged") {
        throw new Error(
          `No training charges have been saved for ${row.trainee_name} yet. Save them, or set the payment status to Waived, in Assign Programmes under Participants. Then send the certificate.`,
        );
      }
      if (state === "due") {
        throw new Error(
          `Payment from ${row.trainee_name} has not been received yet. The certificate stays on hold until it is marked paid.`,
        );
      }
      const { held: _held, ...certificate } = cert;
      const { error: releaseErr } = await firebaseClient
        .from("certificates")
        .insert(certificate);
      if (releaseErr) throw new Error(releaseErr.message);
      await firebaseClient
        .from(CERTIFICATE_HOLDS_COLLECTION)
        .delete()
        .eq("id", cert.id);
      setCertificatesByUser((prev) => ({
        ...prev,
        [row.user_id]: { ...cert, held: false },
      }));
    }
    // Certificates generated before QR codes existed have no public record.
    if (!(await loadCertificateVerification(cert.id))) {
      await saveCertificateVerification(verificationRecord(row, group, cert));
    }
    const { data: trainee } = await firebaseClient
      .from("profiles")
      .select("role")
      .eq("id", row.user_id)
      .maybeSingle();
    const certPath =
      (trainee as Profile | null)?.role === "org_admin"
        ? "/dashboard/organization/certificates"
        : "/dashboard/individual/certificates";
    const { error: notifyErr } = await firebaseClient
      .from("app_notifications")
      .insert({
        user_id: row.user_id,
        title: `Certificate ready: ${group.programme_title}`,
        body: `Your training certificate for "${group.programme_title}" is ready. Open Certificates to view it.`,
        link: certPath,
        kind: "certificate_issued",
        metadata: {
          certificate_id: cert.id,
          programme_id: row.programme_id,
          evaluation_id: row.id,
        },
      });
    if (notifyErr) throw new Error(notifyErr.message);
  }

  async function sendCertificate(row: EvalRow) {
    if (!certificatesGroup) return;
    setError(null);
    setMessage(null);
    setCertBusyId(row.id);
    try {
      await releaseCertificate(row, certificatesGroup);
      setMessage(`Certificate sent to ${row.trainee_name}.`);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : "Could not send the certificate.",
      );
    } finally {
      setCertBusyId(null);
    }
  }

  /** For a free training: one press instead of one per participant. */
  async function waiveMissingCharges(targets: EvalRow[]) {
    if (!certificatesGroup) return;
    if (
      !window.confirm(
        `Mark this training as free for ${targets.length} trainee${
          targets.length === 1 ? "" : "s"
        } without saved charges? Their certificates can then be sent without payment.`,
      )
    ) {
      return;
    }
    setError(null);
    setMessage(null);
    setCertProgress("Waiving charges…");
    try {
      // Charges may have been saved in another window meanwhile.
      const states = await loadPaymentStates(
        certificatesGroup.training_request_id,
        rows,
      );
      const free = targets.filter((r) => states[r.user_id] === "not_charged");
      if (free.length) {
        const { error: waiveErr } = await firebaseClient
          .from("training_participant_payments")
          .insert(
            free.map((r) => ({
              training_request_id: r.training_request_id,
              user_id: r.user_id,
              amount_cents: 0,
              currency: "INR",
              payment_status: "waived",
            })),
          );
        if (waiveErr) throw new Error(waiveErr.message);
      }
      setPaymentStates({
        ...states,
        ...Object.fromEntries(free.map((r) => [r.user_id, "clear" as const])),
      });
      setMessage(
        `Charges waived for ${free.length} trainee${free.length === 1 ? "" : "s"}.`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not waive the charges.");
    } finally {
      setCertProgress(null);
    }
  }

  function openEvaluate(row: EvalRow) {
    setError(null);
    setMessage(null);
    setEvaluateRow(row);
    // Marks AI has ready are filled in, to be checked and saved.
    const marks = aiMarks.marksFor(row);
    const ai = marks?.state === "ready" ? marks.result : null;
    const existing = new Map(
      (ai?.question_evaluations ?? row.question_evaluations ?? []).map((q) => [
        q.questionId,
        q,
      ]),
    );
    const answerById = new Map(
      (row.answers ?? []).map((a) => [a.questionId, a]),
    );
    const next: Record<string, { awardedMarks: string; feedback: string }> =
      {};
    for (const q of row.questions ?? []) {
      const prior = existing.get(q.id);
      if (prior) {
        next[q.id] = {
          awardedMarks: String(prior.awardedMarks),
          feedback: prior.feedback ?? "",
        };
        continue;
      }
      // Sensible default for MCQ when answer key exists
      const ans = answerById.get(q.id);
      if (
        q.type === "mcq" &&
        q.correctOptionIndex != null &&
        ans?.selectedOption != null
      ) {
        const correct = ans.selectedOption === q.correctOptionIndex;
        next[q.id] = {
          awardedMarks: String(correct ? q.marks : 0),
          feedback: correct ? "Correct." : "Incorrect.",
        };
      } else {
        next[q.id] = { awardedMarks: "", feedback: "" };
      }
    }
    setQuestionMarks(next);
    const seededTotal = Object.values(next).reduce((sum, item) => {
      const n = Number(item.awardedMarks);
      return sum + (Number.isNaN(n) ? 0 : n);
    }, 0);
    const max =
      row.max_score ??
      (row.questions ?? []).reduce((s, q) => s + (q.marks || 0), 0);
    const knownPassed = ai?.passed ?? row.passed;
    const defaultPassed =
      knownPassed != null
        ? knownPassed
        : max > 0
          ? seededTotal / max >= 0.6
          : true;
    setEvalForm({
      passed: defaultPassed ? "true" : "false",
      notes: ai?.notes ?? row.evaluator_notes ?? "",
    });
  }

  function evaluationTotals() {
    const questions = evaluateRow?.questions ?? [];
    const max = questions.reduce((s, q) => s + (Number(q.marks) || 0), 0);
    let total = 0;
    for (const q of questions) {
      const n = Number(questionMarks[q.id]?.awardedMarks);
      if (!Number.isNaN(n)) total += Math.max(0, Math.min(q.marks || 0, n));
    }
    return { total, max };
  }

  async function runAiEvaluation() {
    if (!evaluateRow) return;
    setError(null);
    setMessage(null);
    setAiEvaluating(true);
    try {
      const { data, error: fnError } = await firebaseClient.functions.invoke<{
        ok?: boolean;
        error?: string;
        questionEvaluations?: TraineeQuestionEvaluation[];
        totalScore?: number;
        passed?: boolean;
        summaryNotes?: string;
      }>("evaluate-trainee-answers", {
        body: {
          programmeTitle: evaluateRow.programme_title,
          questions: evaluateRow.questions ?? [],
          answers: evaluateRow.answers ?? [],
          passPercent: 60,
        },
      });
      if (fnError) {
        setError(data?.error || fnError.message || "AI evaluation failed.");
        return;
      }
      if (data?.error || !data?.questionEvaluations) {
        setError(data?.error || "AI evaluation failed.");
        return;
      }
      const next: Record<string, { awardedMarks: string; feedback: string }> =
        {};
      for (const item of data.questionEvaluations) {
        next[item.questionId] = {
          awardedMarks: String(item.awardedMarks ?? 0),
          feedback: item.feedback ?? "",
        };
      }
      setQuestionMarks(next);
      setEvalForm((f) => ({
        passed: data.passed === false ? "false" : "true",
        notes: data.summaryNotes?.trim() || f.notes,
      }));
      setMessage("AI evaluation applied — review and save.");
    } finally {
      setAiEvaluating(false);
    }
  }

  async function saveEvaluation() {
    if (!evaluateRow || !profile) return;
    setError(null);
    setMessage(null);
    const questions = evaluateRow.questions ?? [];
    const question_evaluations: TraineeQuestionEvaluation[] = [];
    for (const q of questions) {
      const raw = questionMarks[q.id]?.awardedMarks;
      const awarded = Number(raw);
      if (raw === "" || Number.isNaN(awarded) || awarded < 0) {
        setError(`Enter marks for question: ${q.text.slice(0, 80)}`);
        return;
      }
      if (awarded > (q.marks || 0)) {
        setError(
          `Marks for a question cannot exceed ${q.marks}. Check: ${q.text.slice(0, 80)}`,
        );
        return;
      }
      question_evaluations.push({
        questionId: q.id,
        awardedMarks: awarded,
        feedback: questionMarks[q.id]?.feedback?.trim() || undefined,
        isCorrect:
          q.type === "mcq" && q.correctOptionIndex != null
            ? (evaluateRow.answers ?? []).find((a) => a.questionId === q.id)
                ?.selectedOption === q.correctOptionIndex
            : null,
      });
    }
    const score = question_evaluations.reduce(
      (s, item) => s + item.awardedMarks,
      0,
    );
    const max_score = questions.reduce((s, q) => s + (q.marks || 0), 0);
    setBusyId(evaluateRow.id);
    const { error: updErr } = await firebaseClient
      .from("trainee_evaluations")
      .update({
        question_evaluations,
        score,
        max_score,
        passed: evalForm.passed === "true",
        evaluator_notes: evalForm.notes.trim() || null,
        status: "evaluated",
        evaluated_by: profile.id,
        evaluated_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", evaluateRow.id);
    setBusyId(null);
    if (updErr) {
      setError(updErr.message);
      return;
    }
    setMessage(`Evaluation saved for ${evaluateRow.trainee_name}.`);
    setEvaluateRow(null);
    await reloadTrainees();
  }

  const toSendLink = rows.filter(
    (row) => row.status === "pending_send" && row.attendance !== "absent",
  );
  const certBusy = certBusyId !== null || certProgress !== null;
  const certificateRows = certificatesGroup && certificatesLoaded ? rows : [];
  const toGenerate = certificateRows.filter(
    (row) =>
      row.status === "evaluated" &&
      row.passed !== false &&
      row.attendance !== "absent" &&
      !certificatesByUser[row.user_id],
  );
  const toSend = certificateRows.filter(
    (row) =>
      row.passed !== false &&
      certificatesByUser[row.user_id]?.held &&
      paymentStates?.[row.user_id] === "clear",
  );
  const notCharged = certificateRows.filter(
    (row) => paymentStates?.[row.user_id] === "not_charged",
  );

  return (
    <div>
      <PageHeader
        title="Evaluation of Trainee"
        actions={
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search Training ID…"
            aria-label="Search by Training ID"
            className="w-full min-w-[220px] rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 sm:w-72"
          />
        }
      />
      {openView ? null : <ActionNotice error={error} message={message} />}

      {trainings.error ? (
        <EmptyState
          message={`The trainings could not be loaded: ${trainings.error}`}
        />
      ) : groups.length === 0 ? (
        <EmptyState
          message={
            trainings.loading
              ? "Loading trainings…"
              : codePrefix
                ? `No completed training has an ID starting with ${codePrefix}.`
                : isTrainerView
                  ? "No completed trainings assigned to you yet. Once a training assigned to you is marked Completed, it will appear here."
              : "No completed trainings yet. Mark a training Completed in Assign Programmes to start evaluation."
          }
        />
      ) : (
        <Panel className="!p-0 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500">
                <tr>
                  <th className="w-12 border border-slate-200 px-3 py-2.5 text-center">
                    <input
                      type="checkbox"
                      checked={
                        groups.length > 0 &&
                        selectedIds.length === groups.length
                      }
                      onChange={toggleSelectAll}
                      aria-label="Select all programmes"
                      className="h-4 w-4"
                    />
                  </th>
                  <th className="border border-slate-200 px-3 py-2.5 text-left">
                    Training ID
                  </th>
                  <th className="border border-slate-200 px-3 py-2.5 text-left">
                    Programme
                  </th>
                  <th className="border border-slate-200 px-3 py-2.5 text-center">
                    Trainee
                  </th>
                  <th className="border border-slate-200 px-3 py-2.5 text-center">
                    Training Effectiveness
                  </th>
                  <th className="border border-slate-200 px-3 py-2.5 text-center">
                    Status
                  </th>
                  <th className="border border-slate-200 px-3 py-2.5 text-center">
                    Action
                  </th>
                </tr>
              </thead>
              <tbody>
                {groups.map((group) => {
                  const status = statusById[group.training_request_id];
                  const statusClass =
                    status?.tone === "emerald"
                      ? "bg-emerald-50 text-emerald-700"
                      : status?.tone === "amber"
                        ? "bg-amber-50 text-amber-700"
                        : status?.tone === "sky"
                          ? "bg-sky-50 text-sky-700"
                          : "bg-slate-100 text-slate-600";
                  return (
                    <tr
                      key={group.training_request_id}
                      className="hover:bg-slate-50/80"
                    >
                      <td className="border border-slate-200 px-3 py-2.5 text-center">
                        <input
                          type="checkbox"
                          checked={selectedIds.includes(
                            group.training_request_id,
                          )}
                          onChange={() =>
                            toggleSelect(group.training_request_id)
                          }
                          aria-label={`Select ${group.training_code}`}
                          className="h-4 w-4"
                        />
                      </td>
                      <td className="border border-slate-200 px-3 py-2.5 text-left">
                        <span className="font-mono text-xs font-semibold tracking-wide text-indigo-700">
                          {group.training_code}
                        </span>
                        {group.training_date ? (
                          <div className="mt-0.5 text-[10px] text-slate-500">
                            {formatDate(group.training_date)}
                          </div>
                        ) : null}
                      </td>
                      <td className="border border-slate-200 px-3 py-2.5 !text-left font-medium text-slate-900">
                        {group.programme_title}
                        <div className="mt-0.5 text-xs font-normal text-slate-500">
                          {group.trainee_count} trainee
                          {group.trainee_count === 1 ? "" : "s"}
                        </div>
                      </td>
                      <td className="border border-slate-200 px-3 py-2.5 text-center">
                        <button
                          type="button"
                          onClick={() => void openTraining(group, "trainees")}
                          className="rounded-lg border border-indigo-300 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                        >
                          View
                        </button>
                      </td>
                      <td className="border border-slate-200 px-3 py-2.5 text-center">
                        <button
                          type="button"
                          onClick={() =>
                            void openTraining(group, "effectiveness")
                          }
                          className="rounded-lg border border-violet-300 bg-violet-50 px-3 py-1.5 text-xs font-semibold text-violet-700 hover:bg-violet-100"
                        >
                          View
                        </button>
                      </td>
                      <td className="border border-slate-200 px-3 py-2.5 text-center">
                        <span
                          className={`inline-flex rounded-full px-2 py-0.5 text-[10px] font-bold ${statusClass}`}
                        >
                          {status === undefined ? "…" : (status?.label ?? "—")}
                        </span>
                      </td>
                      <td className="border border-slate-200 px-3 py-2.5 text-center">
                        <button
                          type="button"
                          onClick={() => void openCertificatesModal(group)}
                          className="rounded-lg border border-emerald-300 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800 hover:bg-emerald-100"
                          title="Generate and send certificates"
                        >
                          Certificate
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <TablePager label="Trainings" list={trainings} />
        </Panel>
      )}

      {certificatesGroup ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="certificates-title"
        >
          <div className="max-h-[90vh] w-full max-w-5xl overflow-y-auto rounded-xl bg-white p-5 shadow-xl">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2
                  id="certificates-title"
                  className="text-lg font-semibold text-slate-900"
                >
                  Certificates
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  <span className="font-mono text-xs font-semibold text-indigo-700">
                    {certificatesGroup.training_code}
                  </span>
                  <span className="mx-1.5 text-slate-300">·</span>
                  {certificatesGroup.programme_title}
                </p>
              </div>
              <button
                type="button"
                className="modal-close"
                onClick={closeView}
                title="Close"
                aria-label="Close"
              >
                <Icon name="close" />
              </button>
            </div>
            <ActionNotice error={error} message={message} />
            {toGenerate.length || toSend.length || notCharged.length ? (
              <div className="mb-4 flex flex-wrap items-center gap-2">
                {toGenerate.length ? (
                  <button
                    type="button"
                    disabled={certBusy}
                    onClick={() =>
                      void forAll(
                        toGenerate,
                        { doing: "Generating", done: "generated" },
                        (row) => issueCertificate(row, certificatesGroup),
                      )
                    }
                    className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    Generate All ({toGenerate.length})
                  </button>
                ) : null}
                {toSend.length ? (
                  <button
                    type="button"
                    disabled={certBusy}
                    onClick={() =>
                      void forAll(
                        toSend,
                        { doing: "Sending", done: "sent" },
                        (row) => releaseCertificate(row, certificatesGroup),
                      )
                    }
                    className="rounded-lg border border-indigo-300 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
                  >
                    Send All ({toSend.length})
                  </button>
                ) : null}
                {notCharged.length && !isTrainerView ? (
                  <button
                    type="button"
                    disabled={certBusy}
                    onClick={() => void waiveMissingCharges(notCharged)}
                    className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                  >
                    Waive Charges ({notCharged.length})
                  </button>
                ) : null}
                <InfoHint label="About certificates for all trainees">
                  Generate All makes certificates for everyone who passed and was
                  not absent. Send All releases those whose payment is received or waived.
                  {notCharged.length && !isTrainerView
                    ? " Some trainees have no charges saved: press Waive Charges for a free training, or save the charges in Assign Programmes."
                    : ""}
                </InfoHint>
                {certProgress ? (
                  <span
                    role="status"
                    className="text-xs font-medium text-slate-600"
                  >
                    {certProgress}
                  </span>
                ) : null}
              </div>
            ) : null}
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500">
                  <tr>
                    <th className="border border-slate-200 px-3 py-2.5 text-left">
                      Employee
                    </th>
                    <th className="border border-slate-200 px-3 py-2.5 text-center">
                      Evaluation
                    </th>
                    <th className="border border-slate-200 px-3 py-2.5 text-center">
                      Certificate Status
                    </th>
                    <th className="border border-slate-200 px-3 py-2.5 text-center">
                      Generate Certificate
                    </th>
                    <th className="border border-slate-200 px-3 py-2.5 text-center">
                      View Certificate
                    </th>
                    <th className="border border-slate-200 px-3 py-2.5 text-center">
                      Send Certificate
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {certificatesLoaded && rows.length ? null : (
                    <TraineesPlaceholder
                      colSpan={6}
                      loading={!certificatesLoaded}
                      error={rowsError}
                    />
                  )}
                  {(certificatesLoaded ? rows : []).map((row) => {
                    const cert = certificatesByUser[row.user_id];
                    const busy = certBusyId === row.id || certProgress !== null;
                    const payment = paymentStates?.[row.user_id];
                    const failed =
                      row.status === "evaluated" && row.passed === false;
                    return (
                      <tr key={row.id} className="hover:bg-slate-50/80">
                        <td className="border border-slate-200 px-3 py-2.5 !text-left">
                          <div className="font-medium text-slate-900">
                            {row.trainee_name}
                          </div>
                          <div className="text-xs text-slate-500">
                            {row.trainee_email || "—"}
                          </div>
                          <AttendanceNote status={row.attendance} />
                        </td>
                        <td className="border border-slate-200 px-3 py-2.5 text-center text-slate-700">
                          {row.score != null
                            ? `${row.score}${
                                row.max_score != null
                                  ? ` / ${row.max_score}`
                                  : ""
                              }`
                            : "—"}
                          <div className="mt-0.5 text-[10px] font-semibold text-slate-400">
                            {statusLabel(row.status)}
                          </div>
                        </td>
                        <td className="border border-slate-200 px-3 py-2.5 text-center">
                          {cert && !(failed && cert.held) ? (
                            <div>
                              {cert.held && payment === "clear" ? (
                                <span className="rounded-full bg-sky-50 px-2 py-0.5 text-[10px] font-bold text-sky-700">
                                  Ready to Send
                                </span>
                              ) : cert.held ? (
                                <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-700">
                                  {payment === "not_charged"
                                    ? "On Hold · No Charges Saved"
                                    : "On Hold · Awaiting Payment"}
                                </span>
                              ) : (
                                <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                                  Released
                                </span>
                              )}
                              <div className="mt-1 text-[10px] text-slate-500">
                                {formatDate(cert.issued_at)}
                              </div>
                            </div>
                          ) : failed ? (
                            <span className="rounded-full bg-red-50 px-2 py-0.5 text-[10px] font-bold text-red-700">
                              Not Passed
                            </span>
                          ) : (
                            <span className="text-xs text-slate-400">
                              Not generated
                            </span>
                          )}
                        </td>
                        <td className="border border-slate-200 px-3 py-2.5 text-center">
                          <button
                            type="button"
                            disabled={busy || failed}
                            title={failed ? notPassedMessage(row) : undefined}
                            onClick={() => void generateCertificate(row)}
                            className="rounded-lg bg-emerald-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                          >
                            {certBusyId === row.id
                              ? "Working…"
                              : cert
                                ? "Regenerate"
                                : "Generate Certificate"}
                          </button>
                        </td>
                        <td className="border border-slate-200 px-3 py-2.5 text-center">
                          <button
                            type="button"
                            disabled={busy || !cert}
                            onClick={() => void viewCertificate(row)}
                            className="rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                          >
                            View Certificate
                          </button>
                        </td>
                        <td className="border border-slate-200 px-3 py-2.5 text-center">
                          <button
                            type="button"
                            disabled={busy || !cert || failed}
                            title={failed ? notPassedMessage(row) : undefined}
                            onClick={() => void sendCertificate(row)}
                            className="rounded-lg border border-indigo-300 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
                          >
                            Send Certificate
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}

      {viewCert ? (
        <div
          className="fixed inset-0 z-[70] flex flex-col bg-slate-100"
          role="dialog"
          aria-modal="true"
        >
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-line bg-white px-4 py-3">
            <div className="min-w-0">
              <p className="text-[10px] font-semibold text-ink-2">
                Official Certificate Preview
              </p>
              <h2 className="truncate text-base font-semibold text-ink">
                {viewCert.title}
              </h2>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              <button
                type="button"
                onClick={printViewCert}
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
              >
                Print
              </button>
              {viewCert.openUrl ? (
                <a
                  href={viewCert.openUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700"
                >
                  Open in New Tab
                </a>
              ) : null}
              <button
                type="button"
                className="modal-close"
                onClick={() => setViewCert(null)}
                title="Close"
                aria-label="Close"
              >
                <Icon name="close" />
              </button>
            </div>
          </div>
          <iframe
            ref={viewFrameRef}
            title={viewCert.title}
            srcDoc={viewCert.html}
            sandbox="allow-same-origin allow-modals"
            onLoad={() => setViewFrameLoadCount((count) => count + 1)}
            className="min-h-0 w-full flex-1 bg-slate-100"
          />
        </div>
      ) : null}

      {effectivenessGroup ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="effectiveness-title"
        >
          <div className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-xl bg-white p-5 shadow-xl">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2
                  id="effectiveness-title"
                  className="text-lg font-semibold text-slate-900"
                >
                  Training Effectiveness
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  <span className="font-mono text-xs font-semibold text-indigo-700">
                    {effectivenessGroup.training_code}
                  </span>
                  <span className="mx-1.5 text-slate-300">·</span>
                  {effectivenessGroup.programme_title}
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={
                    !rows.length ||
                    effectivenessAiBusy ||
                    Boolean(effectivenessBusyId)
                  }
                  onClick={() => void runAiEffectiveness()}
                  className="rounded-lg border border-violet-300 bg-violet-50 px-3 py-1.5 text-xs font-semibold text-violet-800 hover:bg-violet-100 disabled:opacity-50"
                >
                  {effectivenessAiBusy
                    ? "AI Rating…"
                    : "AI Rate Effectiveness"}
                </button>
                {unsavedEffectiveness.length ? (
                  <button
                    type="button"
                    disabled={
                      effectivenessAiBusy || Boolean(effectivenessBusyId)
                    }
                    onClick={() => void saveEffectiveness(unsavedEffectiveness)}
                    className="rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-violet-700 disabled:opacity-50"
                  >
                    Save All ({unsavedEffectiveness.length})
                  </button>
                ) : null}
                <button
                  type="button"
                  className="modal-close"
                  onClick={closeView}
                  title="Close"
                  aria-label="Close"
                >
                  <Icon name="close" />
                </button>
              </div>
            </div>
            <ActionNotice error={error} message={message} />
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500">
                  <tr>
                    <th className="border border-slate-200 px-3 py-2.5 text-left">
                      Trainee
                    </th>
                    <th className="border border-slate-200 px-3 py-2.5 text-center">
                      Current
                    </th>
                    <th className="border border-slate-200 px-3 py-2.5 text-center">
                      Rate Effectiveness
                    </th>
                    <th className="border border-slate-200 px-3 py-2.5 text-left">
                      Notes
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.length ? null : (
                    <TraineesPlaceholder
                      colSpan={4}
                      loading={rowsLoading}
                      error={rowsError}
                    />
                  )}
                  {rows.map((row) => (
                    <EffectivenessRow
                      key={row.id}
                      row={row}
                      busy={
                        effectivenessBusyId === row.id || effectivenessAiBusy
                      }
                      draft={effectivenessDraft(row)}
                      onChange={(draft) =>
                        setEffectivenessDrafts((prev) => ({
                          ...prev,
                          [row.id]: draft,
                        }))
                      }
                      onSave={() => void saveEffectiveness([row])}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}

      {traineesGroup ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="trainees-eval-title"
        >
          <div className="max-h-[90vh] w-full max-w-5xl overflow-y-auto rounded-xl bg-white p-5 shadow-xl">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2
                  id="trainees-eval-title"
                  className="text-lg font-semibold text-slate-900"
                >
                  Trainees
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  <span className="font-mono text-xs font-semibold text-indigo-700">
                    {traineesGroup.training_code}
                  </span>
                  <span className="mx-1.5 text-slate-300">·</span>
                  {traineesGroup.programme_title}
                </p>
              </div>
              <button
                type="button"
                className="modal-close"
                onClick={closeView}
                title="Close"
                aria-label="Close"
              >
                <Icon name="close" />
              </button>
            </div>
            <ActionNotice error={error} message={message} />
            {toSendLink.length > 1 ? (
              <div className="mb-4 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void openSendLinkModal(toSendLink)}
                  className="rounded-lg border border-indigo-300 bg-indigo-50 px-3 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
                >
                  Send Link to All ({toSendLink.length})
                </button>
                <InfoHint label="Who gets the link">
                  Everyone who has no question paper yet. Trainees marked absent
                  are left out; use Send Link on their row if they should still
                  take the test.
                </InfoHint>
              </div>
            ) : null}
            {profile ? (
              <AiMarksBar
                key={traineesGroup.training_request_id}
                rows={rows}
                ai={aiMarks}
                staffId={profile.id}
                onSaved={async (saved) => {
                  setMessage(saved || null);
                  await reloadTrainees();
                }}
              />
            ) : null}
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500">
                  <tr>
                    <th className="border border-slate-200 px-3 py-2.5 text-left">
                      Trainee
                    </th>
                    <th className="border border-slate-200 px-3 py-2.5 text-center">
                      Send Question Paper Link
                    </th>
                    <th className="border border-slate-200 px-3 py-2.5 text-center">
                      Answer Sheet Received
                    </th>
                    <th className="border border-slate-200 px-3 py-2.5 text-center">
                      Evaluation
                    </th>
                    <th className="border border-slate-200 px-3 py-2.5 text-center">
                      Score
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.length ? null : (
                    <TraineesPlaceholder
                      colSpan={5}
                      loading={rowsLoading}
                      error={rowsError}
                    />
                  )}
                  {rows.map((row) => {
                    const busy = busyId === row.id;
                    const received =
                      row.status === "submitted" || row.status === "evaluated";
                    return (
                      <tr key={row.id} className="hover:bg-slate-50/80">
                        <td className="border border-slate-200 px-3 py-2.5 !text-left">
                          <div className="font-medium text-slate-900">
                            {row.trainee_name}
                          </div>
                          <div className="text-xs text-slate-500">
                            {row.trainee_email || "—"}
                            {row.trainee_mobile
                              ? ` · ${row.trainee_mobile}`
                              : ""}
                          </div>
                          <div className="mt-1 text-[10px] font-semibold text-slate-400">
                            {statusLabel(row.status)}
                          </div>
                          <AttendanceNote status={row.attendance} />
                        </td>
                        <td className="border border-slate-200 px-3 py-2.5 text-center">
                          <button
                            type="button"
                            disabled={busy || row.status === "evaluated"}
                            onClick={() => void openSendLinkModal([row])}
                            className="rounded-lg border border-indigo-300 bg-indigo-50 px-2.5 py-1.5 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
                          >
                            {row.link_sent_at ? "Resend Link" : "Send Link"}
                          </button>
                          {row.link_sent_at ? (
                            <div className="mt-1 text-[10px] text-slate-500">
                              Sent{" "}
                              {formatDateTime(row.link_sent_at)}
                            </div>
                          ) : null}
                          {usesGeneralQuestions(row.questions) ? (
                            <div className="mt-1 inline-flex items-center gap-1 text-[10px] font-semibold text-amber-700">
                              General Questions
                              <InfoHint label="About general questions">
                                This test was sent with 4 general questions
                                because its question paper could not be read. It
                                did not test this training. Before it is
                                evaluated, use Resend Link to send a real
                                question paper.
                              </InfoHint>
                            </div>
                          ) : null}
                        </td>
                        <td className="border border-slate-200 px-3 py-2.5 text-center">
                          {received ? (
                            <div>
                              <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-bold text-emerald-700">
                                Received
                              </span>
                              {row.submitted_at ? (
                                <div className="mt-1 text-[10px] text-slate-500">
                                  {formatDateTime(row.submitted_at)}
                                </div>
                              ) : null}
                            </div>
                          ) : (
                            <span className="text-xs text-slate-400">
                              Pending
                            </span>
                          )}
                        </td>
                        <td className="border border-slate-200 px-3 py-2.5 text-center">
                          <div className="inline-flex flex-col items-center gap-1.5">
                            {row.status === "evaluated" ? (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => openEvaluate(row)}
                                className="rounded-lg border border-indigo-300 bg-indigo-50 px-2.5 py-1 text-[11px] font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
                                title="Reevaluate answers"
                              >
                                Reevaluate
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={!received || busy}
                                onClick={() => openEvaluate(row)}
                                className="rounded-lg bg-indigo-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                              >
                                Evaluate
                              </button>
                            )}
                            <AiMarksNote marks={aiMarks.marksFor(row)} />
                          </div>
                        </td>
                        <td className="border border-slate-200 px-3 py-2.5 text-center text-slate-800">
                          {row.score != null
                            ? `${row.score}${
                                row.max_score != null
                                  ? ` / ${row.max_score}`
                                  : ""
                              }`
                            : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      ) : null}

      {sendLinkRows.length ? (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="send-question-link-title"
        >
          <div className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-xl bg-white p-5 shadow-xl">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2
                  id="send-question-link-title"
                  className="text-lg font-semibold text-slate-900"
                >
                  Send Question Paper Link
                </h2>
                <p className="mt-1 text-sm text-slate-600">
                  {sendLinkRows.length === 1
                    ? sendLinkRows[0].trainee_name
                    : `${sendLinkRows.length} trainees`}{" "}
                  · {sendLinkRows[0].programme_title}
                </p>
              </div>
              <button
                type="button"
                className="modal-close"
                disabled={linksSent !== null}
                onClick={closeSendLink}
                title="Close"
                aria-label="Close"
              >
                <Icon name="close" />
              </button>
            </div>

            {loadingSendPapers ? (
              <p className="text-sm text-slate-500">Loading question papers…</p>
            ) : (
              <div className="grid gap-3">
                <label className="text-xs font-semibold text-slate-600">
                  Question Paper *
                  <select
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal text-slate-900"
                    value={sendPaperId}
                    onChange={(e) => {
                      setSendPaperId(e.target.value);
                      setSendError(null);
                    }}
                  >
                    <option value="">Select question paper</option>
                    {sendPapers.map((paper) => (
                      <option key={paper.id} value={paper.id}>
                        {paper.file_name}
                        {paper.created_at
                          ? ` · ${formatDate(paper.created_at)}`
                          : ""}
                        {flattenQuestionsFromAsset(paper.content_json).length
                          ? ""
                          : " · No readable questions"}
                      </option>
                    ))}
                  </select>
                </label>
                {sendPapers.length === 0 || sendPaperUnreadable ? (
                  <div
                    role="alert"
                    className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"
                  >
                    <p className="flex items-center gap-2 font-semibold">
                      {sendPapers.length === 0
                        ? "No Question Paper Yet"
                        : "This Paper Cannot Be Sent"}
                      <InfoHint label="Which papers can be sent">
                        The online test needs questions saved in the app. Papers
                        generated with AI in Training Questions Paper have them.
                        An uploaded PDF, Word file or link does not.
                      </InfoHint>
                    </p>
                    <p className="mt-1">
                      {sendPapers.length === 0
                        ? "This training has no question paper."
                        : "The app cannot read any questions from it."}{" "}
                      {anySendPaperUsable
                        ? "Select another paper from the list."
                        : isTrainerView
                          ? "Ask an admin to generate a paper with AI in Training Questions Paper."
                          : "Generate a paper with AI in Training Questions Paper, then send that one."}
                    </p>
                    {!anySendPaperUsable && !isTrainerView ? (
                      <Link
                        to={`/dashboard/quality-international/training-programmes?matter=${encodeURIComponent(sendLinkRows[0].programme_id ?? "")}&matterTab=question_paper`}
                        className="mt-2 inline-block font-semibold text-indigo-700 underline"
                      >
                        Open Training Questions Paper
                      </Link>
                    ) : null}
                  </div>
                ) : null}
                <label className="text-xs font-semibold text-slate-600">
                  Instructions (Optional)
                  <textarea
                    rows={3}
                    className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-normal text-slate-900"
                    placeholder="e.g. Attempt all MCQs. Clause answers must include clause number."
                    value={sendInstructions}
                    onChange={(e) => setSendInstructions(e.target.value)}
                  />
                </label>
              </div>
            )}

            {sendError ? (
              <p role="alert" className="mt-3 text-sm text-red-600">
                {sendError}
              </p>
            ) : null}
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700"
                disabled={linksSent !== null}
                onClick={closeSendLink}
              >
                Cancel
              </button>
              <button
                type="button"
                className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
                disabled={
                  linksSent !== null ||
                  loadingSendPapers ||
                  !sendPaperId ||
                  sendPaperUnreadable
                }
                onClick={() => void confirmSendQuestionLink()}
              >
                {linksSent === null
                  ? "Send Link"
                  : sendLinkRows.length === 1
                    ? "Sending…"
                    : `Sent ${linksSent} of ${sendLinkRows.length}…`}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {evaluateRow ? (
        <div
          className="fixed inset-0 z-[60] flex flex-col bg-white"
          role="dialog"
          aria-modal="true"
        >
          <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-200 px-4 py-4 sm:px-6">
            <div>
              <h2 className="text-lg font-semibold text-slate-900">
                Evaluate — {evaluateRow.trainee_name}
              </h2>
              <p className="mt-1 text-sm text-slate-500">
                {evaluateRow.programme_title}
                {evaluationTotals().max > 0
                  ? ` · Max ${evaluationTotals().max}`
                  : ""}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={aiEvaluating || busyId === evaluateRow.id}
                onClick={() => void runAiEvaluation()}
                className="rounded-lg border border-violet-300 bg-violet-50 px-3 py-1.5 text-xs font-semibold text-violet-800 hover:bg-violet-100 disabled:opacity-50"
              >
                {aiEvaluating ? "AI Evaluating…" : "AI Evaluate"}
              </button>
              <button
                type="button"
                className="modal-close"
                onClick={() => setEvaluateRow(null)}
               title="Close" aria-label="Close">
                  <Icon name="close" />
                </button>
            </div>
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6">
            <div className="mx-auto w-full max-w-4xl space-y-4">
              {usesGeneralQuestions(evaluateRow.questions) ? (
                <p
                  role="alert"
                  className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"
                >
                  These are general questions, not this training's question
                  paper, so the result does not show what was learned.
                </p>
              ) : null}
              {(evaluateRow.questions ?? []).map((q, idx) => {
                const ans = (evaluateRow.answers ?? []).find(
                  (a) => a.questionId === q.id,
                );
                const traineeAnswer =
                  ans?.selectedOption != null && q.options
                    ? q.options[ans.selectedOption]
                    : ans?.textAnswer?.trim() || null;
                const correctText =
                  q.type === "mcq" &&
                  q.correctOptionIndex != null &&
                  q.options?.[q.correctOptionIndex]
                    ? q.options[q.correctOptionIndex]
                    : null;
                return (
                  <div
                    key={q.id}
                    className="rounded-xl border border-slate-200 p-4"
                  >
                    <p className="text-sm font-semibold text-slate-900">
                      Q{idx + 1}. {q.text}{" "}
                      <span className="text-xs font-normal text-slate-500">
                        ({q.marks} marks · {q.type === "mcq" ? "MCQ" : "Text"})
                      </span>
                    </p>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <div className="rounded-lg bg-slate-50 p-3 text-sm">
                        <p className="text-xs font-semibold text-slate-500">
                          Trainee Answer
                        </p>
                        <p className="mt-1 text-slate-800">
                          {traineeAnswer || (
                            <span className="text-slate-400">No answer</span>
                          )}
                        </p>
                        {correctText ? (
                          <p className="mt-2 text-xs text-slate-500">
                            Answer Key:{" "}
                            <span className="font-medium text-slate-700">
                              {correctText}
                            </span>
                          </p>
                        ) : null}
                      </div>
                      <div className="grid gap-2">
                        <label className="text-xs font-semibold text-slate-600">
                          Marks Awarded (Max {q.marks})
                          <input
                            type="number"
                            min={0}
                            max={q.marks}
                            step="0.5"
                            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                            value={questionMarks[q.id]?.awardedMarks ?? ""}
                            onChange={(e) =>
                              setQuestionMarks((prev) => ({
                                ...prev,
                                [q.id]: {
                                  awardedMarks: e.target.value,
                                  feedback: prev[q.id]?.feedback ?? "",
                                },
                              }))
                            }
                          />
                        </label>
                        <label className="text-xs font-semibold text-slate-600">
                          Feedback
                          <textarea
                            rows={2}
                            className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                            value={questionMarks[q.id]?.feedback ?? ""}
                            onChange={(e) =>
                              setQuestionMarks((prev) => ({
                                ...prev,
                                [q.id]: {
                                  awardedMarks:
                                    prev[q.id]?.awardedMarks ?? "",
                                  feedback: e.target.value,
                                },
                              }))
                            }
                          />
                        </label>
                      </div>
                    </div>
                  </div>
                );
              })}

              {(evaluateRow.questions ?? []).length === 0 ? (
                <EmptyState message="No questions on this evaluation." />
              ) : null}

              <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-4">
                <h3 className="text-sm font-semibold text-indigo-950">
                  Total & Result
                </h3>
                <div className="mt-3 grid gap-3 sm:grid-cols-3">
                  <div>
                    <p className="text-xs font-semibold text-slate-600">
                      Total Marks
                    </p>
                    <p className="mt-1 text-lg font-semibold text-slate-900">
                      {evaluationTotals().total}
                      <span className="text-sm font-normal text-slate-500">
                        {" "}
                        / {evaluationTotals().max}
                      </span>
                    </p>
                  </div>
                  <label className="text-xs font-semibold text-slate-600">
                    Result *
                    <select
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      value={evalForm.passed}
                      onChange={(e) =>
                        setEvalForm((f) => ({ ...f, passed: e.target.value }))
                      }
                    >
                      <option value="true">Passed</option>
                      <option value="false">Failed</option>
                    </select>
                  </label>
                  <label className="text-xs font-semibold text-slate-600 sm:col-span-1">
                    Overall Notes
                    <textarea
                      rows={2}
                      className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                      value={evalForm.notes}
                      onChange={(e) =>
                        setEvalForm((f) => ({ ...f, notes: e.target.value }))
                      }
                    />
                  </label>
                </div>
              </div>
            </div>
          </div>

          <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 border-t border-slate-200 px-4 py-4 sm:px-6">
            <div className="mr-auto [&>p]:mb-0">
              <ActionNotice error={error} message={message} />
            </div>
            <button
              type="button"
              className="rounded-lg border border-slate-300 px-4 py-2 text-sm font-semibold text-slate-700"
              onClick={() => setEvaluateRow(null)}
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busyId === evaluateRow.id || aiEvaluating}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
              onClick={() => void saveEvaluation()}
            >
              {busyId === evaluateRow.id ? "Saving…" : "Save Evaluation"}
            </button>
          </div>
        </div>
      ) : null}

      {viewRow ? (
        <div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-xl bg-white p-5 shadow-xl">
            <div className="mb-4 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  Answers — {viewRow.trainee_name}
                </h2>
                <p className="text-sm text-slate-500">{viewRow.programme_title}</p>
              </div>
              <button
                type="button"
                className="modal-close"
                onClick={() => setViewRow(null)}
               title="Close" aria-label="Close">
                  <Icon name="close" />
                </button>
            </div>
            <div className="space-y-3">
              {(viewRow.questions ?? []).map((q) => {
                const ans = (viewRow.answers ?? []).find(
                  (a) => a.questionId === q.id,
                );
                return (
                  <div
                    key={q.id}
                    className="rounded-lg border border-slate-200 p-3 text-sm"
                  >
                    <p className="font-semibold text-slate-900">
                      {q.text}{" "}
                      <span className="text-xs font-normal text-slate-500">
                        ({q.marks} marks)
                      </span>
                    </p>
                    <p className="mt-2 text-slate-700">
                      {ans?.selectedOption != null && q.options
                        ? q.options[ans.selectedOption]
                        : ans?.textAnswer?.trim() || (
                            <span className="text-slate-400">No answer</span>
                          )}
                    </p>
                  </div>
                );
              })}
              {!viewRow.answers?.length ? (
                <EmptyState message="No answers submitted yet." />
              ) : null}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** Numbers of the questions without an answer, as shown on the sheet. */
function unansweredNumbers(
  row: Pick<TraineeEvaluation, "questions" | "answers">,
): number[] {
  const byId = new Map((row.answers ?? []).map((a) => [a.questionId, a]));
  return (row.questions ?? []).flatMap((q, i) => {
    const answer = byId.get(q.id);
    const answered =
      q.type === "mcq"
        ? answer?.selectedOption != null
        : Boolean(answer?.textAnswer?.trim());
    return answered ? [] : [i + 1];
  });
}

export function TraineeEvaluationsPage() {
  const { profile } = useWorkspaceScopedProfile();
  const readOnly = useWorkspaceReadOnly();
  type EvalNotice = {
    id: string;
    title: string;
    body: string;
    link: string | null;
    duplicateIds: string[];
  };
  type TraineeEvalRow = TraineeEvaluation & {
    programme_title: string;
    notification: EvalNotice | null;
  };
  const [rows, setRows] = useState<TraineeEvalRow[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [viewNotice, setViewNotice] = useState<EvalNotice | null>(null);
  const [active, setActive] = useState<TraineeEvalRow | null>(null);
  const [answers, setAnswers] = useState<
    Record<string, { selectedOption?: number; textAnswer?: string }>
  >({});
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [submittingId, setSubmittingId] = useState<string | null>(null);
  /** By evaluation, once an answer has changed. */
  const [saveStates, setSaveStates] = useState<Record<string, SaveState>>({});
  const savers = useRef(
    new Map<string, ReturnType<typeof createAutosaver<TraineeEvaluationAnswer[]>>>(),
  );

  async function load() {
    if (!profile) return;
    const [{ data, error: loadErr }, { data: notices }] = await Promise.all([
      firebaseClient
        .from("trainee_evaluations")
        .select("*")
        .eq("user_id", profile.id)
        .in("status", ["link_sent", "in_progress", "submitted", "evaluated"])
        .order("updated_at", { ascending: false }),
      firebaseClient
        .from("app_notifications")
        .select("id, title, body, link, metadata")
        .eq("user_id", profile.id)
        .eq("kind", "evaluation_invite")
        .order("created_at", { ascending: false })
        .limit(40),
    ]);
    if (loadErr) {
      setError(loadErr.message);
      setRows([]);
      setSelectedIds([]);
      return;
    }
    const noticeList = (notices ?? []) as Array<{
      id: string;
      title: string;
      body: string;
      link: string | null;
      metadata: Record<string, unknown> | null;
    }>;
    const list = (data ?? []) as TraineeEvaluation[];
    const programmeIds = [
      ...new Set(
        list.map((e) => e.programme_id).filter((id): id is string => Boolean(id)),
      ),
    ];
    const { data: progs } = programmeIds.length
      ? await firebaseClient
          .from("training_programmes")
          .select("id, title")
          .in("id", programmeIds)
      : { data: [] as Array<{ id: string; title: string }> };
    const titleById = new Map(
      ((progs ?? []) as Array<{ id: string; title: string }>).map((p) => [
        p.id,
        p.title,
      ]),
    );

    const noticesByEvalId = new Map<string, typeof noticeList>();
    const noticesByProgramme = new Map<string, typeof noticeList>();
    for (const n of noticeList) {
      const evalId =
        typeof n.metadata?.evaluation_id === "string"
          ? n.metadata.evaluation_id
          : null;
      if (evalId) {
        const bucket = noticesByEvalId.get(evalId) ?? [];
        bucket.push(n);
        noticesByEvalId.set(evalId, bucket);
        continue;
      }
      const titleKey = n.title.replace(/^Question paper:\s*/i, "").trim();
      if (titleKey) {
        const bucket = noticesByProgramme.get(titleKey) ?? [];
        bucket.push(n);
        noticesByProgramme.set(titleKey, bucket);
      }
    }

    const usedNoticeIds = new Set<string>();
    const next: TraineeEvalRow[] = list.map((e) => {
      const programme_title =
        (e.programme_id && titleById.get(e.programme_id)) || "Programme";
      const matched = (
        noticesByEvalId.get(e.id) ??
        noticesByProgramme.get(programme_title) ??
        []
      ).filter((n) => !usedNoticeIds.has(n.id));
      for (const n of matched) usedNoticeIds.add(n.id);
      const primary = matched[0] ?? null;
      const open = e.status === "link_sent" || e.status === "in_progress";
      const draft = open && !readOnly ? newerDraft(e.id, e.updated_at) : null;
      return {
        ...e,
        answers: draft ?? e.answers,
        programme_title,
        notification: primary
          ? {
              id: primary.id,
              title: primary.title,
              body: primary.body,
              link: primary.link,
              duplicateIds: matched.map((n) => n.id),
            }
          : null,
      };
    });

    setRows(next);
    setSelectedIds((prev) =>
      prev.filter((id) => next.some((r) => r.id === id)),
    );
  }

  useEffect(() => {
    void load();
  }, [profile?.id]);

  // Phones may close a page in the background without warning.
  useEffect(() => {
    const open = savers.current;
    const saveNow = () => open.forEach((s) => s.flush());
    document.addEventListener("visibilitychange", saveNow);
    return () => {
      document.removeEventListener("visibilitychange", saveNow);
      saveNow();
      // What did not get through is kept in the browser for the next visit.
      open.forEach((s) => s.stop());
      open.clear();
    };
  }, []);

  function patchRow(id: string, patch: Partial<TraineeEvalRow>) {
    setRows((prev) => prev.map((r) => (r.id === id ? { ...r, ...patch } : r)));
  }

  /** One saver per answer sheet, so an older save never lands on a newer one. */
  function saverOf(evaluationId: string) {
    const existing = savers.current.get(evaluationId);
    if (existing) return existing;
    const saver = createAutosaver<TraineeEvaluationAnswer[]>({
      save: (list) =>
        updateDoc(doc(firestore, "trainee_evaluations", evaluationId), {
          answers: list,
          status: "in_progress",
          updated_at: new Date().toISOString(),
        }),
      onState: (state) => {
        if (state === "saved") dropDraft(evaluationId);
        setSaveStates((prev) => ({ ...prev, [evaluationId]: state }));
      },
    });
    savers.current.set(evaluationId, saver);
    return saver;
  }

  function changeAnswers(
    row: TraineeEvalRow,
    next: Record<string, { selectedOption?: number; textAnswer?: string }>,
  ) {
    setAnswers(next);
    const list = (row.questions ?? []).map((q) => ({
      questionId: q.id,
      ...next[q.id],
    }));
    patchRow(row.id, { answers: list, status: "in_progress" });
    keepDraft(row.id, list);
    saverOf(row.id).change(list);
  }

  function closeAttempt() {
    if (active) savers.current.get(active.id)?.flush();
    setActive(null);
    setError(null);
  }

  /** The opened answer sheet as it is now, with the latest answers. */
  const activeRow = active
    ? (rows.find((r) => r.id === active.id) ?? active)
    : null;
  const unanswered = activeRow ? unansweredNumbers(activeRow) : [];

  function toggleSelect(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  function toggleSelectAll() {
    if (rows.length > 0 && selectedIds.length === rows.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(rows.map((r) => r.id));
    }
  }

  /** The instructions stay available here after they have been read. */
  function closeNotice(notice: EvalNotice) {
    setViewNotice(null);
    if (readOnly) return;
    void firebaseClient
      .from("app_notifications")
      .update({ read_at: new Date().toISOString() })
      .in("id", notice.duplicateIds)
      .is("read_at", null);
  }

  function openAttempt(row: TraineeEvalRow) {
    if (readOnly) return;
    setError(null);
    setMessage(null);
    setActive(row);
    const map: Record<string, { selectedOption?: number; textAnswer?: string }> =
      {};
    for (const a of row.answers ?? []) {
      map[a.questionId] = {
        selectedOption: a.selectedOption,
        textAnswer: a.textAnswer,
      };
    }
    setAnswers(map);
    if (row.status === "submitted" || row.status === "evaluated") return;

    if (newerDraft(row.id, row.updated_at)) {
      // Answers from an earlier visit that never reached the server.
      changeAnswers(row, map);
    } else if (row.status === "link_sent") {
      patchRow(row.id, { status: "in_progress" });
      void firebaseClient
        .from("trainee_evaluations")
        .update({ status: "in_progress" })
        .eq("id", row.id)
        .then(({ error: openErr }) => {
          if (openErr) console.error(openErr.message);
        });
    }
  }

  async function submitEvaluation(row: TraineeEvalRow) {
    if (readOnly || !profile) return;
    if (row.status === "submitted" || row.status === "evaluated") return;
    setError(null);
    setMessage(null);

    const answerList = row.answers ?? [];
    if (!row.questions?.length) {
      setError("Open the question paper and answer the questions before submitting.");
      return;
    }
    const missing = unansweredNumbers(row);
    if (missing.length) {
      setError(
        `Answer every question before submitting. Still open: ${missing.map((n) => `Q${n}`).join(", ")}.`,
      );
      return;
    }

    setSubmittingId(row.id);
    // The answers go along, so nothing depends on a save that is still waiting.
    savers.current.get(row.id)?.stop();
    savers.current.delete(row.id);
    setSaveStates(({ [row.id]: _, ...others }) => others);
    const slow = setTimeout(
      () =>
        setMessage(
          "Still connecting. Keep this page open: your answers are submitted as soon as the internet is back.",
        ),
      6000,
    );
    const now = new Date().toISOString();
    try {
      await updateDoc(doc(firestore, "trainee_evaluations", row.id), {
        answers: answerList,
        status: "submitted",
        submitted_at: now,
        updated_at: now,
      });
    } catch (err) {
      setMessage(null);
      setError(
        `Your answers could not be submitted: ${
          err instanceof Error ? err.message : "please try again."
        }`,
      );
      return;
    } finally {
      clearTimeout(slow);
      setSubmittingId(null);
    }
    dropDraft(row.id);
    setActive(null);
    setMessage("Answer sheet submitted successfully.");
    await load();
  }

  const locked = useMemo(
    () =>
      active?.status === "submitted" ||
      active?.status === "evaluated" ||
      readOnly,
    [active?.status, readOnly],
  );

  const unsaved = Object.values(saveStates).find(
    (state) => state === "offline" || state === "refused",
  );

  return (
    <div>
      <PageHeader
        title={
          isOrgLearnerRole(profile?.role)
            ? "Training Evaluation"
            : "My Evaluations"
        }
      />
      {active ? null : <ActionNotice error={error} message={message} />}
      {!active && unsaved ? (
        <div className="mb-3">
          <AnswerSaveStatus state={unsaved} />
        </div>
      ) : null}

      {rows.length === 0 ? (
        <EmptyState message="No evaluation invitations yet." />
      ) : (
        <Panel className="!p-0 overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500">
                <tr>
                  <th className="w-12 border border-slate-200 px-3 py-2.5 text-center">
                    <input
                      type="checkbox"
                      checked={
                        rows.length > 0 && selectedIds.length === rows.length
                      }
                      onChange={toggleSelectAll}
                      aria-label="Select all evaluations"
                      className="h-4 w-4"
                    />
                  </th>
                  <th className="border border-slate-200 px-3 py-2.5 text-left">
                    Training Programme
                  </th>
                  <th className="border border-slate-200 px-3 py-2.5 text-center">
                    Question Paper
                  </th>
                  <th className="border border-slate-200 px-3 py-2.5 text-center">
                    Status
                  </th>
                  <th className="border border-slate-200 px-3 py-2.5 text-center">
                    Score
                  </th>
                  <th className="border border-slate-200 px-3 py-2.5 text-center">
                    Notification
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row.id} className="hover:bg-slate-50/80">
                    <td className="border border-slate-200 px-3 py-2.5 text-center">
                      <input
                        type="checkbox"
                        checked={selectedIds.includes(row.id)}
                        onChange={() => toggleSelect(row.id)}
                        aria-label={`Select ${row.programme_title}`}
                        className="h-4 w-4"
                      />
                    </td>
                    <td className="border border-slate-200 px-3 py-2.5 !text-left font-medium text-slate-900">
                      {row.programme_title}
                      {row.link_sent_at ? (
                        // Tells repeated trainings of one programme apart.
                        <p className="mt-0.5 text-xs font-normal text-slate-500">
                          Received {formatDate(row.link_sent_at)}
                        </p>
                      ) : null}
                    </td>
                    <td className="border border-slate-200 px-3 py-2.5 text-center">
                      <button
                        type="button"
                        onClick={() => openAttempt(row)}
                        disabled={readOnly}
                        className="rounded-lg bg-amber-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-600 disabled:opacity-50"
                      >
                        {row.status === "submitted" ||
                        row.status === "evaluated"
                          ? "View"
                          : "Open Question Paper"}
                      </button>
                    </td>
                    <td className="border border-slate-200 px-3 py-2.5 text-center">
                      {row.status === "submitted" ||
                      row.status === "evaluated" ? (
                        <span className="inline-flex rounded-lg border border-emerald-200 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-800">
                          Submitted
                        </span>
                      ) : (
                        <button
                          type="button"
                          disabled={readOnly || submittingId === row.id}
                          onClick={() => void submitEvaluation(row)}
                          className="rounded-lg bg-emerald-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                        >
                          {submittingId === row.id ? "Submitting…" : "Submit"}
                        </button>
                      )}
                      {row.status === "in_progress" ? (
                        <div className="mt-1 text-[10px] font-semibold text-amber-700">
                          Not Submitted Yet
                        </div>
                      ) : null}
                    </td>
                    <td className="border border-slate-200 px-3 py-2.5 text-center text-slate-700">
                      {row.score != null
                        ? `${row.score}${row.max_score != null ? ` / ${row.max_score}` : ""}`
                        : "—"}
                    </td>
                    <td className="border border-slate-200 px-3 py-2.5 text-center">
                      {row.notification ? (
                        <button
                          type="button"
                          className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100"
                          onClick={() => setViewNotice(row.notification)}
                        >
                          View Notification
                        </button>
                      ) : (
                        <span className="text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
      )}

      {viewNotice ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-xl bg-white p-5 shadow-xl">
            <div className="mb-3 flex items-start justify-between gap-3">
              <h2 className="text-base font-semibold text-slate-900">
                {viewNotice.title}
              </h2>
              <button
                type="button"
                className="modal-close"
                onClick={() => setViewNotice(null)}
               title="Close" aria-label="Close">
                  <Icon name="close" />
                </button>
            </div>
            <p className="whitespace-pre-line text-sm text-slate-700">
              {viewNotice.body}
            </p>
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                onClick={() => closeNotice(viewNotice)}
              >
                Done
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {active ? (
        <div
          className="fixed inset-0 z-50 flex flex-col bg-white"
          role="dialog"
          aria-modal="true"
        >
          <div className="flex min-h-0 flex-1 flex-col overflow-hidden">
            <div className="flex shrink-0 items-start justify-between gap-3 border-b border-slate-200 px-4 py-4 sm:px-6">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-lg font-semibold text-slate-900">
                    {active.programme_title}
                  </h2>
                  {!locked ? (
                    <InfoHint label="About the answer sheet">
                      Your answers are saved as you go, also when the internet
                      drops for a while. When every question is answered, press
                      Submit. After that, answers can no longer be changed.
                    </InfoHint>
                  ) : null}
                </div>
                <p className="text-sm text-slate-500">
                  Online answer sheet · {active.questions?.length ?? 0} questions
                </p>
              </div>
              <button
                type="button"
                className="modal-close"
                onClick={closeAttempt}
               title="Close" aria-label="Close">
                  <Icon name="close" />
                </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto px-4 py-5 sm:px-6">
              <div className="mx-auto w-full max-w-4xl space-y-4">
                {(active.questions ?? []).map((q, idx) => (
                  <div
                    key={q.id}
                    className="rounded-lg border border-slate-200 p-3"
                  >
                    <p className="text-sm font-semibold text-slate-900">
                      Q{idx + 1}. {q.text}{" "}
                      <span className="text-xs font-normal text-slate-500">
                        ({q.marks} marks)
                      </span>
                    </p>
                    {q.type === "mcq" && q.options?.length ? (
                      <div className="mt-2 space-y-1.5">
                        {q.options.map((opt, oi) => (
                          <label
                            key={oi}
                            className="flex items-start gap-2 text-sm text-slate-700"
                          >
                            <input
                              type="radio"
                              name={q.id}
                              disabled={locked || submittingId === active.id}
                              checked={answers[q.id]?.selectedOption === oi}
                              onChange={() =>
                                changeAnswers(active, {
                                  ...answers,
                                  [q.id]: { selectedOption: oi },
                                })
                              }
                              className="mt-1"
                            />
                            <span>{opt}</span>
                          </label>
                        ))}
                      </div>
                    ) : (
                      <textarea
                        rows={3}
                        disabled={locked || submittingId === active.id}
                        className="mt-2 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm disabled:bg-slate-50"
                        value={answers[q.id]?.textAnswer ?? ""}
                        onChange={(e) =>
                          changeAnswers(active, {
                            ...answers,
                            [q.id]: { textAnswer: e.target.value },
                          })
                        }
                      />
                    )}
                  </div>
                ))}
              </div>
            </div>

            {!locked ? (
              <div className="shrink-0 border-t border-slate-200 px-4 py-4 sm:px-6">
                <ActionNotice error={error} message={message} />
                <div className="flex flex-wrap items-center justify-end gap-3">
                  <span className="mr-auto text-sm font-medium text-slate-600">
                    {(activeRow?.questions?.length ?? 0) - unanswered.length} of{" "}
                    {activeRow?.questions?.length ?? 0} answered · Not submitted
                    yet
                  </span>
                  <AnswerSaveStatus state={saveStates[active.id]} />
                  <button
                    type="button"
                    onClick={closeAttempt}
                    className="shrink-0 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-700"
                  >
                    Save and Close
                  </button>
                  <button
                    type="button"
                    disabled={submittingId === active.id}
                    onClick={() => activeRow && void submitEvaluation(activeRow)}
                    className="shrink-0 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-700 disabled:opacity-50"
                  >
                    {submittingId === active.id ? "Submitting…" : "Submit"}
                  </button>
                </div>
              </div>
            ) : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}

function AnswerSaveStatus({ state }: { state: SaveState | undefined }) {
  if (!state) return null;
  if (state === "refused") {
    return (
      <p role="alert" className="text-sm text-red-600">
        Your last answers could not be saved. The test may already be submitted.
        Reload the page to check.
      </p>
    );
  }
  return (
    <p
      role="status"
      className={`text-sm ${state === "offline" ? "text-amber-700" : "text-slate-500"}`}
    >
      {state === "saved"
        ? "All answers saved."
        : state === "saving"
          ? "Saving…"
          : "No connection. Your answers are kept on this device and saved when the internet is back."}
    </p>
  );
}
