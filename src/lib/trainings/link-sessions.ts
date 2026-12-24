import {
  collection,
  doc,
  getCountFromServer,
  getDocs,
  query,
  updateDoc,
  where,
} from "firebase/firestore";
import { firestore, inChunks } from "@/lib/firebase/client";

/** Sessions that belong to no training, found by an earlier look. */
const ORPHANS_KEY = "qi-sessions-without-training";

function knownOrphans(): number {
  return Number(localStorage.getItem(ORPHANS_KEY)) || 0;
}

/**
 * Sessions made before `training_request_id` existed: without it their learners
 * cannot open the session. Two counts tell whether any are left, so this costs
 * next to nothing once they are linked.
 */
export async function linkOlderSessions(): Promise<void> {
  const sessions = collection(firestore, "training_sessions");
  const [all, linked] = await Promise.all([
    getCountFromServer(sessions),
    getCountFromServer(query(sessions, where("training_request_id", ">", ""))),
  ]);
  if (all.data().count - linked.data().count <= knownOrphans()) return;

  const unlinked = (await getDocs(sessions)).docs
    .filter((d) => !d.data().training_request_id)
    .map((d) => d.id);
  const requests = await Promise.all(
    inChunks(unlinked).map((ids) =>
      getDocs(
        query(
          collection(firestore, "training_requests"),
          where("session_id", "in", ids),
        ),
      ),
    ),
  );
  const requestBySession = new Map(
    requests.flatMap((snap) =>
      snap.docs.map((d) => [d.data().session_id as string, d.id] as const),
    ),
  );
  for (const chunk of inChunks([...requestBySession], 20)) {
    await Promise.all(
      chunk.map(([sessionId, requestId]) =>
        updateDoc(doc(sessions, sessionId), {
          training_request_id: requestId,
          updated_at: new Date().toISOString(),
        }),
      ),
    );
  }
  localStorage.setItem(
    ORPHANS_KEY,
    String(unlinked.length - requestBySession.size),
  );
}
