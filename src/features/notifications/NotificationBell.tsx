import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import { Icon } from "@/components/icon";
import { InfoHint } from "@/components/info-hint";
import type { AppNotification } from "@/lib/firebase/types";
import { appLink, notificationIcon, outsideLink, timeAgo } from "./notifications";
import { useNotifications } from "./use-notifications";

/** Bell in the top bar of every signed-in page, with the person's own news. */
export function NotificationBell() {
  const { items, unread, loading, failed, markRead, retry } = useNotifications();
  const navigate = useNavigate();
  const location = useLocation();
  const [open, setOpen] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [saveFailed, setSaveFailed] = useState(false);
  const bellRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => setOpen(false), [location.pathname]);

  useEffect(() => {
    if (!open) return;
    panelRef.current?.focus();
    function onPointerDown(event: PointerEvent) {
      const target = event.target as Node;
      if (!panelRef.current?.contains(target) && !bellRef.current?.contains(target)) {
        setOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      setOpen(false);
      bellRef.current?.focus();
    }
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  function read(rows: AppNotification[]) {
    setSaveFailed(false);
    markRead(rows).catch(() => setSaveFailed(true));
  }

  function choose(item: AppNotification) {
    read([item]);
    const page = appLink(item.link);
    if (page) {
      setOpen(false);
      navigate(page);
    } else {
      setExpandedId((id) => (id === item.id ? null : item.id));
    }
  }

  function toggle() {
    setExpandedId(null);
    setSaveFailed(false);
    setOpen((value) => !value);
  }

  const panel = (
    <div
      ref={panelRef}
      role="dialog"
      aria-label="Notifications"
      tabIndex={-1}
      className="fixed right-2 top-[3.75rem] z-40 flex max-h-[min(34rem,calc(100dvh-5rem))] w-[calc(100vw-1rem)] flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-card outline-none sm:right-6 sm:w-96"
    >
      <div className="flex shrink-0 items-center gap-2 border-b border-line px-4 py-3">
        <h2 className="text-[15px] font-semibold text-ink">Notifications</h2>
        <InfoHint label="About notifications">
          Your newest 50 notifications. Select one to open it; it is then marked
          as read.
        </InfoHint>
        {unread.length > 0 ? (
          <button
            type="button"
            onClick={() => read(unread)}
            className="ml-auto text-accent-ink hover:underline"
          >
            <span className="text-[13px] font-medium">Mark All as Read</span>
          </button>
        ) : null}
      </div>
      {saveFailed ? (
        <p role="alert" className="px-4 pt-3 text-[13px] text-red-600">
          Could not mark as read. Please try again.
        </p>
      ) : null}
      {failed ? (
        <div className="px-4 py-10 text-center">
          <p className="text-sm text-red-600">Notifications could not be loaded.</p>
          <button
            type="button"
            onClick={retry}
            className="mt-2 text-accent-ink hover:underline"
          >
            <span className="text-[13px] font-medium">Try Again</span>
          </button>
        </div>
      ) : items.length === 0 ? (
        <p className="px-4 py-10 text-center text-sm text-ink-2">
          {loading ? "Loading…" : "No notifications yet."}
        </p>
      ) : (
        <ul className="min-h-0 flex-1 overflow-y-auto">
          {items.map((item) => (
            <NotificationRow
              key={item.id}
              item={item}
              expanded={expandedId === item.id}
              onChoose={() => choose(item)}
            />
          ))}
        </ul>
      )}
    </div>
  );

  // Drawn at the top of the themed page: the blurred top bar would otherwise
  // become the frame that the panel and its "?" are positioned in.
  const page = bellRef.current?.closest(".app-theme");

  return (
    <>
      <button
        ref={bellRef}
        type="button"
        onClick={toggle}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={
          unread.length > 0 ? `Notifications, ${unread.length} unread` : "Notifications"
        }
        title="Notifications"
        className="icon-button relative"
      >
        <Icon name="bell" className="h-5 w-5" />
        {unread.length > 0 ? (
          <span
            aria-hidden="true"
            className="absolute -right-1 -top-0.5 inline-flex h-[17px] min-w-[17px] items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-semibold leading-none text-white"
          >
            {unread.length > 9 ? "9+" : unread.length}
          </span>
        ) : null}
      </button>
      {open && page ? createPortal(panel, page) : null}
    </>
  );
}

function NotificationRow({
  item,
  expanded,
  onChoose,
}: {
  item: AppNotification;
  expanded: boolean;
  onChoose: () => void;
}) {
  const opensPage = Boolean(appLink(item.link));
  const outside = outsideLink(item.link);
  return (
    <li className="border-b border-line last:border-b-0">
      <button
        type="button"
        onClick={onChoose}
        aria-expanded={opensPage ? undefined : expanded}
        className="flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-fill"
      >
        <span className="mt-0.5 inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-accent/10 text-accent">
          <Icon name={notificationIcon(item.kind)} />
        </span>
        <span className="min-w-0 flex-1">
          <span
            className={`block break-words text-sm text-ink ${item.read_at ? "" : "font-semibold"}`}
          >
            {item.title}
          </span>
          <span
            className={`mt-0.5 block break-words text-[13px] text-ink-2 ${
              expanded ? "whitespace-pre-line" : "line-clamp-2"
            }`}
          >
            {item.body}
          </span>
          <span className="mt-1 block text-xs text-ink-2">{timeAgo(item.created_at)}</span>
        </span>
        {item.read_at ? null : (
          <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-accent">
            <span className="sr-only">Unread</span>
          </span>
        )}
      </button>
      {expanded && outside ? (
        <a
          href={outside}
          target="_blank"
          rel="noreferrer"
          className="mb-3 ml-[3.75rem] mt-2 inline-flex rounded-full bg-accent px-3.5 py-1.5 text-[13px] font-medium text-white"
        >
          {item.kind === "training_invitation" ? "Join Meeting" : "Open Link"}
        </a>
      ) : null}
    </li>
  );
}
