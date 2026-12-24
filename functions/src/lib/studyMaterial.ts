import { safeJsonForScript, sanitizeHttpUrl } from "./html";

type Row = Record<string, unknown>;

/** Question papers and answer sheets are never study material. */
const SHAREABLE_CATEGORIES = ["matter_files", "presentation"];

/**
 * Statuses only QI staff can set. A learner or organization can create a
 * request naming anyone, but only as "pending", so that never opens a file.
 */
const ASSIGNED_REQUEST_STATUSES = [
  "approved",
  "hold",
  "scheduled",
  "in_progress",
  "completed",
];

export type StudyMaterialItem = {
  id: string;
  name: string;
  type: "file" | "text" | "website" | "youtube";
  mimeType: string;
  size: number | null;
  /** Only for website and YouTube links; files are opened by id. */
  url: string | null;
};

/**
 * Programmes a learner was assigned to by QI staff. Enrollments are not used:
 * the security rules let an organization's admin create them.
 */
export function assignedProgrammeIds(args: {
  userId: string;
  requests: Row[];
  assignments: Row[];
}): string[] {
  const ids = new Set<string>();
  for (const r of args.requests) {
    if (
      Array.isArray(r.employee_ids) &&
      r.employee_ids.includes(args.userId) &&
      ASSIGNED_REQUEST_STATUSES.includes(String(r.status)) &&
      typeof r.programme_id === "string" &&
      r.programme_id
    ) {
      ids.add(r.programme_id);
    }
  }
  for (const a of args.assignments) {
    if (
      a.user_id === args.userId &&
      a.status === "active" &&
      typeof a.programme_id === "string" &&
      a.programme_id
    ) {
      ids.add(a.programme_id);
    }
  }
  return [...ids];
}

export function isSharedWithLearners(asset: Row): boolean {
  return (
    asset.shared_with_learners === true &&
    SHAREABLE_CATEGORIES.includes(String(asset.category))
  );
}

/** What a learner's browser is told about a shared asset; null if unusable. */
export function toStudyMaterialItem(asset: Row): StudyMaterialItem | null {
  const sourceType = String(asset.source_type || "file");
  const isLink = sourceType === "website" || sourceType === "youtube";
  const url = isLink ? sanitizeHttpUrl(String(asset.file_url ?? "")) : null;
  if (isLink ? !url : !storagePathOf(asset)) return null;
  return {
    id: String(asset.id),
    name: String(asset.file_name || "File"),
    type: isLink || sourceType === "text"
      ? (sourceType as StudyMaterialItem["type"])
      : "file",
    mimeType: String(asset.mime_type || ""),
    size: typeof asset.file_size === "number" ? asset.file_size : null,
    url,
  };
}

/** Full Storage path of an uploaded file, or null for links and bad paths. */
export function storagePathOf(asset: Row): string | null {
  const path = String(asset.storage_path || "").replace(/^\/+/, "");
  if (!path || path.startsWith("external/")) return null;
  return `training-assets/${path}`;
}

export function isHtmlFile(asset: Row): boolean {
  return (
    String(asset.mime_type || "").toLowerCase().includes("html") ||
    /\.html?$/i.test(String(asset.file_name || ""))
  );
}

/**
 * Removes the trainer notes from a presentation made by generatePresentation.
 * Other HTML is returned as it is. Returns null when the file is such a
 * presentation but its slides cannot be read, so the notes never slip through.
 */
export function withoutTrainerNotes(html: string): string | null {
  if (!html.includes("Trainer note:")) return html;
  const match = html.match(
    /const slides = (\[[\s\S]*?\]);\s*(?:const |let )/,
  );
  if (!match) return null;
  try {
    const slides = JSON.parse(match[1]) as Row[];
    const clean = safeJsonForScript(
      slides.map(({ notes: _notes, ...slide }) => slide),
    );
    return html.replace(match[1], () => clean);
  } catch {
    return null;
  }
}
