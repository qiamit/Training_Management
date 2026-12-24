import type { ReactNode } from "react";

/** Full-page message for loading, blocked and error states. */
export function StatusScreen({
  message,
  title,
  children,
}: {
  message: ReactNode;
  title?: string;
  children?: ReactNode;
}) {
  return (
    <div className="app-theme flex min-h-dvh flex-col items-center justify-center bg-surface-alt px-4 text-center text-ink">
      {title || children ? (
        <div className="w-full max-w-sm rounded-2xl bg-white p-7 shadow-card">
          {title ? <h1 className="text-lg font-semibold">{title}</h1> : null}
          <p className={`text-[15px] text-ink-2 ${title ? "mt-2" : ""}`}>
            {message}
          </p>
          {children ? (
            <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
              {children}
            </div>
          ) : null}
        </div>
      ) : (
        <p className="text-sm text-ink-2">{message}</p>
      )}
    </div>
  );
}

export function HomeLink() {
  return (
    <a
      href="/"
      className="rounded-full bg-accent px-5 py-2 text-sm font-semibold text-white hover:bg-accent-hover"
    >
      Back to Home
    </a>
  );
}
