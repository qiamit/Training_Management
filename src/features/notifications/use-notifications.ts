import {
  collection,
  doc,
  limit,
  onSnapshot,
  orderBy,
  query,
  where,
  writeBatch,
} from "firebase/firestore";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/features/auth/AuthProvider";
import { firestore } from "@/lib/firebase/config";
import type { AppNotification } from "@/lib/firebase/types";
import { isVisibleTo } from "./notifications";

const NEWEST = 50;

/**
 * The signed-in person's own newest notifications, kept up to date while the
 * page is open. In a QI preview of someone else's dashboard they are still the
 * staff member's own.
 */
export function useNotifications() {
  const { profile, qiMode } = useAuth();
  const userId = profile?.id;
  const role = profile?.role;
  const [all, setAll] = useState<AppNotification[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setAll(null);
    setFailed(false);
    if (!userId) return;
    return onSnapshot(
      query(
        collection(firestore, "app_notifications"),
        where("user_id", "==", userId),
        orderBy("created_at", "desc"),
        limit(NEWEST),
      ),
      (snap) => setAll(snap.docs.map((d) => ({ ...d.data(), id: d.id }) as AppNotification)),
      () => setFailed(true),
    );
  }, [userId, attempt]);

  const items = useMemo(
    () => (role ? (all ?? []).filter((n) => isVisibleTo(n, role, qiMode)) : []),
    [all, role, qiMode],
  );
  const unread = useMemo(() => items.filter((n) => !n.read_at), [items]);

  const markRead = useCallback(async (rows: AppNotification[]) => {
    const now = new Date().toISOString();
    const batch = writeBatch(firestore);
    const fresh = rows.filter((n) => !n.read_at);
    if (fresh.length === 0) return;
    for (const n of fresh) {
      batch.update(doc(firestore, "app_notifications", n.id), {
        read_at: now,
        updated_at: now,
      });
    }
    await batch.commit();
  }, []);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  return { items, unread, loading: all === null && !failed, failed, markRead, retry };
}
