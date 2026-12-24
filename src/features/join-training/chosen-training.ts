import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { firebaseClient } from "@/lib/firebase/client";
import type { AppRole, TrainingRequest } from "@/lib/firebase/types";
import { dashboardPathForRole, type LoginRole } from "@/lib/auth/roles";
import { CURRICULUM_CATALOGUE } from "@/pages/public/site-data";

/**
 * Carries the training a visitor picked on the website through signup, email
 * verification and sign-in, up to the request form on their Training Plan.
 *
 * Only a reference travels (a training code or a catalogue course id), in the
 * URL and in this browser's storage. The title shown to the person is always
 * looked up again, so a crafted link cannot put its own text on our pages.
 */
export const TRAINING_PARAM = "training";

const STORAGE_KEY = "tm-chosen-training";
const KEEP_MS = 7 * 24 * 60 * 60 * 1000;
const COURSE_PREFIX = "course-";
const NOTE_PREFIX = "Chosen on the website: ";

/** Select value for a chosen training that is not a published programme. */
export const CUSTOM_PROGRAMME = "__chosen-on-website__";

export type ChosenTraining = {
  ref: string;
  title: string;
  code: string | null;
  date: string | null;
};

export type TrainingRequestForm = {
  programme_id: string;
  preferred_date: string;
  /** Title of a training that is not in the published programme list. */
  custom_title: string;
  /** Tells QI staff which website training the request came from. */
  website_note: string;
};

export const EMPTY_REQUEST_FORM: TrainingRequestForm = {
  programme_id: "",
  preferred_date: "",
  custom_title: "",
  website_note: "",
};

export function courseRef(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return `${COURSE_PREFIX}${slug}`;
}

export function withTraining(path: string, ref: string | null): string {
  if (!ref) return path;
  const joiner = path.includes("?") ? "&" : "?";
  return `${path}${joiner}${TRAINING_PARAM}=${encodeURIComponent(ref)}`;
}

/** Only these portals can ask for a training. */
export function portalTakesTraining(portal: LoginRole | null): boolean {
  return portal === "organization" || portal === "individual";
}

/** Where to go after sign-in: the request form when a training was chosen. */
export function landingPathForRole(role: AppRole, ref: string | null): string {
  const home = dashboardPathForRole(role);
  if (!ref || !roleTakesTraining(role)) return home;
  return withTraining(`${home}/training-plan`, ref);
}

/** Organization employees are enrolled by their admin and have no plan page. */
export function roleTakesTraining(role: AppRole): boolean {
  return role === "individual" || role === "org_admin";
}

export function rememberTraining(ref: string): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ ref, at: Date.now() }));
  } catch {
    /* storage may be unavailable; the URL still carries the reference */
  }
}

export function recallTraining(): string | null {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as {
      ref?: unknown;
      at?: unknown;
    } | null;
    if (typeof saved?.ref !== "string" || typeof saved.at !== "number") {
      return null;
    }
    return Date.now() - saved.at < KEEP_MS ? saved.ref : null;
  } catch {
    return null;
  }
}

export function forgetTraining(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* storage may be unavailable */
  }
}

type LookupResult =
  | { status: "found"; training: ChosenTraining }
  | { status: "gone" }
  | { status: "failed" };

async function lookUpTraining(ref: string): Promise<LookupResult> {
  if (ref.startsWith(COURSE_PREFIX)) {
    const course = CURRICULUM_CATALOGUE.find((c) => courseRef(c.title) === ref);
    if (!course) return { status: "gone" };
    return {
      status: "found",
      training: { ref, title: course.title, code: null, date: null },
    };
  }
  const { data, error } = await firebaseClient.rpc("list_upcoming_trainings");
  if (error) return { status: "failed" };
  const row = (
    (data ?? []) as Array<{
      training_code: string;
      title: string;
      programme_title: string | null;
      training_date: string | null;
    }>
  ).find((r) => r.training_code === ref);
  if (!row) return { status: "gone" };
  return {
    status: "found",
    training: {
      ref,
      title: row.programme_title || row.title.replace(/^Request: /, ""),
      code: row.training_code,
      date: row.training_date,
    },
  };
}

/** Looks up the chosen training; `null` while loading or without a choice. */
export function useTrainingLookup(ref: string | null): LookupResult | null {
  const [state, setState] = useState<{
    ref: string;
    result: LookupResult;
  } | null>(null);

  useEffect(() => {
    if (!ref) return;
    let cancelled = false;
    void lookUpTraining(ref).then((result) => {
      if (!cancelled) setState({ ref, result });
    });
    return () => {
      cancelled = true;
    };
  }, [ref]);

  return ref && state?.ref === ref ? state.result : null;
}

/** The choice as it arrives on a Training Plan page, from the URL. */
export function useArrivingTraining(enabled: boolean) {
  const [searchParams, setSearchParams] = useSearchParams();
  const ref = enabled ? searchParams.get(TRAINING_PARAM) : null;
  const lookup = useTrainingLookup(ref);

  const clear = useCallback(() => {
    if (!ref) return;
    setSearchParams(
      (prev) => {
        const next = new URLSearchParams(prev);
        next.delete(TRAINING_PARAM);
        return next;
      },
      { replace: true },
    );
  }, [ref, setSearchParams]);

  // The URL now holds the choice, so the next sign-in must not repeat it.
  useEffect(() => {
    if (ref) forgetTraining();
  }, [ref]);

  return { lookup, clear };
}

function todayIso(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function sameTitle(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase();
}

/** Request form filled in for the training chosen on the website. */
export function requestFormFor(
  chosen: ChosenTraining,
  programmes: Array<{ id: string; title: string }>,
): TrainingRequestForm {
  const match = programmes.find((p) => sameTitle(p.title, chosen.title));
  return {
    programme_id: match?.id ?? CUSTOM_PROGRAMME,
    preferred_date:
      chosen.date && chosen.date >= todayIso() ? chosen.date : "",
    custom_title: match ? "" : chosen.title,
    website_note: `${NOTE_PREFIX}${chosen.title}${chosen.code ? ` (${chosen.code})` : ""}`,
  };
}

/** Request form for editing a request that was already sent. */
export function requestFormFrom(request: TrainingRequest): TrainingRequestForm {
  const noteAt = (request.message ?? "").indexOf(NOTE_PREFIX);
  return {
    programme_id: request.programme_id ?? CUSTOM_PROGRAMME,
    preferred_date: request.preferred_date ?? "",
    custom_title: request.programme_id ? "" : requestTitle(request),
    website_note: noteAt >= 0 ? request.message.slice(noteAt) : "",
  };
}

export function requestTitle(request: TrainingRequest): string {
  return request.title.replace(/^Request: /, "");
}

/** The fields of a training request that come from the form. */
export function requestFields(
  form: TrainingRequestForm,
  programmes: Array<{ id: string; title: string }>,
  message: string,
) {
  const custom = form.programme_id === CUSTOM_PROGRAMME;
  const title = custom
    ? form.custom_title
    : programmes.find((p) => p.id === form.programme_id)?.title;
  return {
    programme_id: custom ? null : form.programme_id,
    title: `Request: ${title || "Training"}`,
    message: form.website_note ? `${message} · ${form.website_note}` : message,
    preferred_date: form.preferred_date,
  };
}

/** True when these requests already place the person in the chosen batch. */
export function isAlreadyAssigned(
  chosen: ChosenTraining,
  requests: TrainingRequest[],
): boolean {
  return !!chosen.code && requests.some((r) => r.training_code === chosen.code);
}

/** True when a request for the same training is still waiting for an answer. */
export function isAlreadyRequested(
  chosen: ChosenTraining,
  requests: TrainingRequest[],
): boolean {
  const note = requestFormFor(chosen, []).website_note;
  return requests.some(
    (r) => r.status === "pending" && (r.message ?? "").endsWith(note),
  );
}
