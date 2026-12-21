import { useEffect, useRef, useState } from "react";
import { InfoHint } from "@/components/info-hint";
import { useAuth } from "@/features/auth/AuthProvider";
import { functionsClient } from "@/lib/firebase/client";

type ChatMessage = { role: "user" | "assistant"; content: string };

type PendingAction = {
  tool: string;
  title: string;
  arguments: Record<string, string | number | boolean>;
};

type ChatResponse = {
  reply?: string;
  pendingAction?: PendingAction;
};

const SUGGESTIONS = [
  "Which training requests are waiting for approval?",
  "Whose payment is still pending?",
  "Give me this month's summary.",
];

function labelFor(key: string): string {
  return key.replace(/_/g, " ").replace(/^\w/, (c) => c.toUpperCase());
}

/**
 * Chat with Claude about the platform's data. Available to super admins.
 * Claude can look things up by itself; any change it suggests appears as a
 * card and is applied only when the user presses Confirm.
 */
export function AssistantPanel() {
  const { profile } = useAuth();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState<PendingAction | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!open) return;
    inputRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight });
  }, [messages, busy, pending]);

  if (profile?.role !== "super_admin") return null;

  async function send(text: string) {
    const content = text.trim();
    if (!content || busy) return;
    const next: ChatMessage[] = [...messages, { role: "user", content }];
    setMessages(next);
    setDraft("");
    setError(null);
    setPending(null);
    setBusy(true);
    const { data, error: fnError } = await functionsClient.invoke<ChatResponse>(
      "assistant",
      { body: { messages: next } },
    );
    setBusy(false);
    if (fnError) {
      setError(fnError.message);
      return;
    }
    setMessages([
      ...next,
      { role: "assistant", content: data?.reply ?? "No answer." },
    ]);
    setPending(data?.pendingAction ?? null);
  }

  async function confirmPending() {
    if (!pending || busy) return;
    setBusy(true);
    setError(null);
    const { error: fnError } = await functionsClient.invoke("assistant", {
      body: { confirm: { tool: pending.tool, arguments: pending.arguments } },
    });
    setBusy(false);
    if (fnError) {
      setError(fnError.message);
      return;
    }
    setMessages((prev) => [
      ...prev,
      { role: "assistant", content: `Done: ${pending.title}.` },
    ]);
    setPending(null);
  }

  function cancelPending() {
    if (!pending) return;
    setMessages((prev) => [
      ...prev,
      { role: "assistant", content: "Cancelled. Nothing was changed." },
    ]);
    setPending(null);
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="fixed bottom-5 right-5 z-[60] inline-flex items-center gap-2 rounded-full bg-accent px-4 py-3 text-sm font-semibold text-white shadow-card hover:bg-accent-hover print:hidden"
      >
        <span aria-hidden="true">✦</span> Ask QI
      </button>
    );
  }

  return (
    <section
      role="dialog"
      aria-label="QI assistant"
      className="fixed inset-x-3 bottom-3 z-[60] flex max-h-[min(640px,calc(100dvh-1.5rem))] flex-col overflow-hidden rounded-2xl border border-line bg-white shadow-card sm:inset-x-auto sm:right-5 sm:bottom-5 sm:w-[400px] print:hidden"
    >
      <header className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-ink">QI Assistant</h2>
          <InfoHint label="About QI assistant">
            Ask about requests, payments, trainers and certificates.
          </InfoHint>
        </div>
        <div className="flex items-center gap-1">
          {messages.length > 0 ? (
            <button
              type="button"
              onClick={() => {
                setMessages([]);
                setPending(null);
                setError(null);
              }}
              className="rounded-lg px-2 py-1 text-xs font-medium text-ink-2 hover:bg-surface-alt"
            >
              Clear
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setOpen(false)}
            aria-label="Close assistant"
            className="rounded-lg px-2 py-1 text-base leading-none text-ink-2 hover:bg-surface-alt"
          >
            ×
          </button>
        </div>
      </header>

      <div
        ref={listRef}
        className="flex-1 space-y-3 overflow-y-auto bg-surface-alt px-4 py-3"
        aria-live="polite"
      >
        {messages.length === 0 ? (
          <div className="space-y-2">
            <p className="text-xs text-ink-2">Try asking:</p>
            {SUGGESTIONS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => void send(s)}
                className="block w-full rounded-xl border border-line bg-white px-3 py-2 text-left text-sm text-ink hover:border-accent"
              >
                {s}
              </button>
            ))}
          </div>
        ) : null}

        {messages.map((m, i) => (
          <div
            key={i}
            className={`flex ${m.role === "user" ? "justify-end" : "justify-start"}`}
          >
            <p
              className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl px-3 py-2 text-sm ${
                m.role === "user"
                  ? "bg-accent text-white"
                  : "border border-line bg-white text-ink"
              }`}
            >
              {m.content}
            </p>
          </div>
        ))}

        {pending ? (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-amber-800">
              Needs Your Confirmation
            </p>
            <p className="mt-1 text-sm font-semibold text-ink">
              {pending.title}
            </p>
            <dl className="mt-2 space-y-1 text-xs text-ink-2">
              {Object.entries(pending.arguments).map(([key, value]) => (
                <div key={key} className="flex gap-2">
                  <dt className="shrink-0 font-medium">{labelFor(key)}:</dt>
                  <dd className="break-all">{String(value)}</dd>
                </div>
              ))}
            </dl>
            <div className="mt-3 flex gap-2">
              <button
                type="button"
                disabled={busy}
                onClick={() => void confirmPending()}
                className="rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
              >
                Confirm
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={cancelPending}
                className="rounded-lg border border-line bg-white px-3 py-1.5 text-xs font-semibold text-ink hover:bg-surface-alt disabled:opacity-50"
              >
                Cancel
              </button>
            </div>
          </div>
        ) : null}

        {busy ? <p className="text-xs text-ink-3">Working…</p> : null}
        {error ? (
          <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-xs text-red-700">
            {error}
          </p>
        ) : null}
      </div>

      <form
        className="flex items-end gap-2 border-t border-line p-3"
        onSubmit={(e) => {
          e.preventDefault();
          void send(draft);
        }}
      >
        <label htmlFor="assistant-input" className="sr-only">
          Message
        </label>
        <textarea
          id="assistant-input"
          ref={inputRef}
          value={draft}
          rows={2}
          maxLength={4000}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              void send(draft);
            }
          }}
          placeholder="Ask in Hindi or English…"
          className="min-h-[2.75rem] flex-1 resize-none rounded-xl border border-line px-3 py-2 text-sm text-ink"
        />
        <button
          type="submit"
          disabled={busy || !draft.trim()}
          className="rounded-xl bg-accent px-3 py-2 text-sm font-semibold text-white hover:bg-accent-hover disabled:opacity-50"
        >
          Send
        </button>
      </form>
    </section>
  );
}
