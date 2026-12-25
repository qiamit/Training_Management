import * as logger from "firebase-functions/logger";
import type { Request } from "firebase-functions/v2/https";
import type { Response } from "express";
import { adminDb, handlePreflightOrMethod, sendJson } from "../firebaseAdmin";

type PublicTraining = {
  training_code: string;
  title: string;
  programme_title: string | null;
  training_date: string | null;
  status: string;
  mode: string;
};

const CACHE_MS = 60_000;
let cache: { at: number; items: PublicTraining[] } | null = null;

function titleCaseStatus(raw: string): string {
  return raw
    .split("_")
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
    .join(" ");
}

/**
 * Public list for the website's Trainings page. Training requests hold
 * participant names, organization ids and messages, so the website never
 * reads that collection directly: this returns only the six fields below.
 */
export async function handleListUpcomingTrainings(
  req: Request,
  res: Response,
): Promise<void> {
  if (handlePreflightOrMethod(req, res)) return;

  try {
    if (cache && Date.now() - cache.at < CACHE_MS) {
      sendJson(req, res, { items: cache.items });
      return;
    }

    const [reqSnap, progSnap, sessSnap] = await Promise.all([
      adminDb
        .collection("training_requests")
        .where("status", "in", ["scheduled", "approved", "in_progress"])
        .get(),
      adminDb
        .collection("training_programmes")
        .where("status", "==", "published")
        .get(),
      adminDb
        .collection("training_sessions")
        .where("status", "in", ["scheduled", "in_progress"])
        .get(),
    ]);

    const programmeTitle = new Map<string, string>();
    const programmeMode = new Map<string, string>();
    progSnap.forEach((d) => {
      const { title, delivery_mode: mode } = d.data();
      if (typeof title === "string") programmeTitle.set(d.id, title);
      if (typeof mode === "string") programmeMode.set(d.id, mode.trim());
    });
    const sessionMode = new Map<string, string>();
    sessSnap.forEach((d) => {
      const mode = d.data().mode;
      if (typeof mode === "string") sessionMode.set(d.id, mode.trim());
    });

    const rows: Array<PublicTraining & { createdAt: string }> = [];
    reqSnap.forEach((d) => {
      const tr = d.data();
      if (!tr.trainer_id) return;
      const date = (tr.training_date || tr.preferred_date || null) as
        | string
        | null;
      const progTitle = tr.programme_id
        ? (programmeTitle.get(String(tr.programme_id)) ?? null)
        : null;
      const ownTitle = typeof tr.title === "string" ? tr.title.trim() : "";
      const mode =
        sessionMode.get(String(tr.session_id)) ||
        programmeMode.get(String(tr.programme_id));
      rows.push({
        training_code: String(tr.training_code ?? ""),
        title: ownTitle || progTitle || "Assigned training",
        programme_title: progTitle,
        training_date: date,
        status: titleCaseStatus(String(tr.status ?? "")),
        mode: mode || "online",
        createdAt: String(tr.created_at ?? ""),
      });
    });

    rows.sort((a, b) => {
      if (a.training_date && b.training_date) {
        const cmp = a.training_date.localeCompare(b.training_date);
        if (cmp !== 0) return cmp;
      } else if (a.training_date) {
        return -1;
      } else if (b.training_date) {
        return 1;
      }
      return b.createdAt.localeCompare(a.createdAt);
    });

    const items = rows.slice(0, 50).map(({ createdAt: _createdAt, ...rest }) => rest);
    cache = { at: Date.now(), items };
    sendJson(req, res, { items });
  } catch (error) {
    logger.error("listUpcomingTrainings failed", error);
    sendJson(req, res, { error: "Could not load upcoming trainings." }, 500);
  }
}
