import { pipeline } from "node:stream/promises";
import * as logger from "firebase-functions/logger";
import type { Request } from "firebase-functions/v2/https";
import type { Response } from "express";
import {
  adminBucket,
  adminDb,
  handlePreflightOrMethod,
  isApprovedQiStaff,
  sendJson,
  setCorsHeaders,
  verifyBearerUser,
} from "../firebaseAdmin";
import {
  assignedProgrammeIds,
  isHtmlFile,
  isSharedWithLearners,
  storagePathOf,
  toStudyMaterialItem,
  withoutTrainerNotes,
} from "../lib/studyMaterial";

type Body = {
  /** Open this file. Without it, the shared material is listed. */
  assetId?: unknown;
  /** Answer with a short-lived link to the file where one can be made. */
  link?: unknown;
  /** QI staff only: see what this learner sees. */
  userId?: unknown;
};

async function loadAssignedProgrammeIds(userId: string): Promise<string[]> {
  const [requests, assignments] = await Promise.all([
    adminDb
      .collection("training_requests")
      .where("employee_ids", "array-contains", userId)
      .get(),
    adminDb
      .collection("programme_assignments")
      .where("user_id", "==", userId)
      .get(),
  ]);
  return assignedProgrammeIds({
    userId,
    requests: requests.docs.map((d) => d.data()),
    assignments: assignments.docs.map((d) => d.data()),
  });
}

async function listMaterial(programmeIds: string[]) {
  const programmes = await Promise.all(
    programmeIds.map(async (programmeId) => {
      const [programme, assets] = await Promise.all([
        adminDb.collection("training_programmes").doc(programmeId).get(),
        adminDb
          .collection("programme_training_assets")
          .where("programme_id", "==", programmeId)
          .select(
            "id",
            "category",
            "source_type",
            "file_name",
            "file_url",
            "storage_path",
            "file_size",
            "mime_type",
            "shared_with_learners",
            "created_at",
          )
          .get(),
      ]);
      return {
        id: programmeId,
        title: String(programme.data()?.title || "Training"),
        items: assets.docs
          .map((d) => ({ ...d.data(), id: d.id }) as Record<string, unknown>)
          .filter(isSharedWithLearners)
          .sort((a, b) =>
            String(a.created_at).localeCompare(String(b.created_at)),
          )
          .map(toStudyMaterialItem)
          .filter((item) => item !== null),
      };
    }),
  );
  return programmes
    .filter((p) => p.items.length > 0)
    .sort((a, b) => a.title.localeCompare(b.title));
}

/** Time to start a download; one that has started may take longer. */
const LINK_LIFETIME_MS = 5 * 60 * 1000;

/**
 * A link that opens this one file straight from Storage, so that large files
 * do not pass through this function. Making one needs a permission on the
 * functions' service account (README, "File storage"). Null without it: the
 * caller then sends the file itself.
 */
async function temporaryLink(path: string): Promise<string | null> {
  try {
    const [url] = await adminBucket.file(path).getSignedUrl({
      version: "v4",
      action: "read",
      expires: Date.now() + LINK_LIFETIME_MS,
      responseDisposition: "attachment",
      responseType: "application/octet-stream",
    });
    return url;
  } catch (err) {
    logger.warn("No direct link to study material, sending the file instead", {
      err,
    });
    return null;
  }
}

export async function handleStudyMaterial(
  req: Request,
  res: Response,
): Promise<void> {
  if (handlePreflightOrMethod(req, res)) return;

  try {
    const { caller, error, status } = await verifyBearerUser(req);
    if (!caller) {
      sendJson(req, res, { error: error ?? "Unauthorized" }, status ?? 401);
      return;
    }
    const { profile } = caller;
    if (profile?.approval_status !== "approved" || profile.is_active !== true) {
      sendJson(req, res, { error: "Your account is not active." }, 403);
      return;
    }

    const body = (req.body ?? {}) as Body;
    let userId = caller.uid;
    if (typeof body.userId === "string" && body.userId !== caller.uid) {
      if (!isApprovedQiStaff(profile) || !/^[\w-]{1,128}$/.test(body.userId)) {
        sendJson(req, res, { error: "Not allowed." }, 403);
        return;
      }
      userId = body.userId;
    }

    const programmeIds = await loadAssignedProgrammeIds(userId);

    if (body.assetId === undefined) {
      sendJson(req, res, { programmes: await listMaterial(programmeIds) });
      return;
    }

    // One answer for "no such file", "not shared" and "not your training".
    const notFound = () =>
      sendJson(req, res, { error: "This file is not available to you." }, 404);
    if (
      typeof body.assetId !== "string" ||
      !/^[\w-]{1,128}$/.test(body.assetId)
    ) {
      notFound();
      return;
    }
    const snap = await adminDb
      .collection("programme_training_assets")
      .doc(body.assetId)
      .get();
    const asset = snap.data();
    const path = asset ? storagePathOf(asset) : null;
    if (
      !asset ||
      !path ||
      !isSharedWithLearners(asset) ||
      !programmeIds.includes(String(asset.programme_id))
    ) {
      notFound();
      return;
    }

    const file = adminBucket.file(path);
    const [exists] = await file.exists();
    if (!exists) {
      notFound();
      return;
    }

    let html: string | null = null;
    if (isHtmlFile(asset)) {
      const [content] = await file.download();
      html = withoutTrainerNotes(content.toString("utf8"));
      if (html === null) {
        logger.error("Trainer notes could not be removed", { id: snap.id });
        sendJson(req, res, { error: "This presentation cannot be opened." }, 500);
        return;
      }
    } else if (body.link === true) {
      const url = await temporaryLink(path);
      if (url) {
        res.set("Cache-Control", "private, no-store");
        sendJson(req, res, { url });
        return;
      }
    }

    setCorsHeaders(req, res);
    res.set("Cache-Control", "private, no-store");
    res.set("X-Content-Type-Options", "nosniff");
    res.set("Content-Disposition", "attachment");
    res.set("Content-Type", "application/octet-stream");
    if (html !== null) {
      res.status(200).send(Buffer.from(html, "utf8"));
      return;
    }
    await pipeline(file.createReadStream(), res);
  } catch (err) {
    logger.error("handleStudyMaterial failed", { err });
    if (res.headersSent) {
      res.destroy();
      return;
    }
    sendJson(req, res, { error: "Could not load the study material." }, 500);
  }
}
