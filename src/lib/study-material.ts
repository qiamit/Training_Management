import { firebaseClient } from "@/lib/firebase/client";
import {
  firebaseAuth,
  firebaseFunctionsBaseUrl,
} from "@/lib/firebase/config";
import type { ProgrammeTrainingAssetCategory } from "@/lib/firebase/types";

export type StudyMaterialItem = {
  id: string;
  name: string;
  type: "file" | "text" | "website" | "youtube";
  mimeType: string;
  size: number | null;
  url: string | null;
};

export type StudyMaterialProgramme = {
  id: string;
  title: string;
  items: StudyMaterialItem[];
};

export type StudyMaterialView =
  | "pdf"
  | "image"
  | "html"
  | "text"
  | "youtube"
  | "website"
  | "download";

/** Question papers and answer sheets can never be shared with learners. */
export function isShareableCategory(
  category: ProgrammeTrainingAssetCategory,
): boolean {
  return category === "matter_files" || category === "presentation";
}

/** How an item opens in the app; "download" when it cannot be shown. */
export function studyMaterialView(item: StudyMaterialItem): StudyMaterialView {
  if (item.type === "youtube") {
    return youtubeVideoId(item.url) ? "youtube" : "website";
  }
  if (item.type === "website") return "website";
  const mime = item.mimeType.toLowerCase();
  const name = item.name.toLowerCase();
  if (mime.includes("html") || /\.html?$/.test(name)) return "html";
  if (mime.includes("pdf") || name.endsWith(".pdf")) return "pdf";
  if (mime.startsWith("image/") || /\.(png|jpe?g|webp|gif)$/.test(name)) {
    return "image";
  }
  if (mime.startsWith("text/") || /\.(txt|md|csv)$/.test(name)) return "text";
  return "download";
}

export function youtubeVideoId(url: string | null): string | null {
  try {
    const u = new URL(url ?? "");
    const host = u.hostname.replace(/^(www|m)\./, "");
    const id =
      host === "youtu.be"
        ? u.pathname.slice(1)
        : host === "youtube.com"
          ? (u.searchParams.get("v") ??
            u.pathname.match(/^\/(?:embed|shorts|live)\/([^/]+)/)?.[1])
          : null;
    return id && /^[\w-]{6,20}$/.test(id) ? id : null;
  } catch {
    return null;
  }
}

export async function listStudyMaterial(userId: string): Promise<{
  programmes: StudyMaterialProgramme[];
  error: string | null;
}> {
  const { data, error } = await firebaseClient.functions.invoke<{
    programmes?: StudyMaterialProgramme[];
  }>("studyMaterial", { body: { userId } });
  return error
    ? { programmes: [], error: error.message }
    : { programmes: data?.programmes ?? [], error: null };
}

/** Asks the server for a file. It checks the learner's access every time. */
async function requestFile(
  userId: string,
  assetId: string,
  link: boolean,
  signal?: AbortSignal,
): Promise<Response> {
  const token = await firebaseAuth.currentUser?.getIdToken();
  const res = await fetch(`${firebaseFunctionsBaseUrl}/studyMaterial`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token ?? ""}`,
    },
    body: JSON.stringify({ userId, assetId, link }),
    signal,
  });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as {
      error?: string;
    } | null;
    throw new Error(body?.error || "The file could not be opened.");
  }
  return res;
}

/** The file behind a temporary link, or null when it cannot be read there. */
async function downloadFromLink(
  url: string,
  signal?: AbortSignal,
): Promise<ArrayBuffer | null> {
  try {
    const res = await fetch(url, { signal });
    return res.ok ? await res.arrayBuffer() : null;
  } catch (err) {
    if (signal?.aborted) throw err;
    return null;
  }
}

/**
 * Downloads one file. The server answers with a temporary link to it, or with
 * the file itself: always for slides, which lose their trainer notes on the
 * way, and for any file it can make no link to.
 */
export async function fetchStudyMaterialFile(
  userId: string,
  item: StudyMaterialItem,
  signal?: AbortSignal,
): Promise<Blob> {
  const res = await requestFile(userId, item.id, true, signal);
  let content: ArrayBuffer | null;
  if (res.headers.get("Content-Type")?.includes("application/json")) {
    const { url } = (await res.json()) as { url: string };
    content = await downloadFromLink(url, signal);
  } else {
    content = await res.arrayBuffer();
  }
  content ??= await (
    await requestFile(userId, item.id, false, signal)
  ).arrayBuffer();
  const type =
    studyMaterialView(item) === "pdf" ? "application/pdf" : item.mimeType;
  return new Blob([content], { type });
}
