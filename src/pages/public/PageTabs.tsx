import type { KeyboardEvent, ReactNode } from "react";
import { InfoHint } from "@/components/info-hint";
import type { PageTabDef } from "./page-tabs-hooks";

type PageTabsBarProps = {
  tabs: readonly PageTabDef[];
  active: string;
  onChange: (id: string) => void;
  label: string;
  className?: string;
};

/** Segmented-control section tabs (desktop fit layout). */
export function PageTabsBar({
  tabs,
  active,
  onChange,
  label,
  className = "",
}: PageTabsBarProps) {
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const index = tabs.findIndex((tab) => tab.id === active);
    let nextIndex = -1;
    if (event.key === "ArrowRight") nextIndex = (index + 1) % tabs.length;
    else if (event.key === "ArrowLeft")
      nextIndex = (index - 1 + tabs.length) % tabs.length;
    else if (event.key === "Home") nextIndex = 0;
    else if (event.key === "End") nextIndex = tabs.length - 1;
    if (nextIndex < 0) return;
    event.preventDefault();
    const next = tabs[nextIndex];
    onChange(next.id);
    document.getElementById(`tab-${next.id}`)?.focus();
  }

  return (
    <div
      role="tablist"
      aria-label={label}
      onKeyDown={onKeyDown}
      className={`items-center gap-1 rounded-full bg-surface-alt p-1 ${className}`}
    >
      {tabs.map((tab) => {
        const selected = tab.id === active;
        return (
          <button
            key={tab.id}
            id={`tab-${tab.id}`}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls={`panel-${tab.id}`}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(tab.id)}
            className={`whitespace-nowrap rounded-full px-3.5 py-1.5 text-[13px] font-semibold transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
              selected
                ? "bg-white text-ink shadow-sm"
                : "text-ink-2 hover:text-ink"
            }`}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}

type PageShellProps = {
  /** Small uppercase label above the title. */
  eyebrow?: string;
  /** Page <h1>. Omit when the first panel carries its own hero heading. */
  title?: ReactNode;
  /** Explanatory text shown behind a "?" next to the title. */
  hint?: ReactNode;
  /** Accessible name for the hint button. */
  hintLabel?: string;
  tabs: readonly PageTabDef[];
  active: string;
  onChange: (id: string) => void;
  /** Accessible name for the tab list. */
  label: string;
  children: ReactNode;
};

/**
 * Page frame for the public site. On the desktop fit layout it fills the
 * available height: compact title row with section tabs, then the active
 * panel. On phones / short screens the tab bar is hidden and every panel is
 * stacked in a normal scrolling page.
 */
export function PageShell({
  eyebrow,
  title,
  hint,
  hintLabel = "About this page",
  tabs,
  active,
  onChange,
  label,
  children,
}: PageShellProps) {
  return (
    <div className="[@media(min-width:1024px)_and_(min-height:700px)]:flex [@media(min-width:1024px)_and_(min-height:700px)]:min-h-0 [@media(min-width:1024px)_and_(min-height:700px)]:flex-1 [@media(min-width:1024px)_and_(min-height:700px)]:flex-col">
      <div
        className={`border-b border-line bg-white bg-gradient-to-b from-surface-alt to-white [@media(min-width:1024px)_and_(min-height:700px)]:bg-none ${
          title ? "" : "hidden [@media(min-width:1024px)_and_(min-height:700px)]:block"
        }`}
      >
        <div
          className={`mx-auto flex max-w-7xl flex-col gap-3 px-4 py-9 sm:px-6 lg:px-8 [@media(min-width:1024px)_and_(min-height:700px)]:flex-row [@media(min-width:1024px)_and_(min-height:700px)]:items-center [@media(min-width:1024px)_and_(min-height:700px)]:gap-6 [@media(min-width:1024px)_and_(min-height:700px)]:py-2.5 ${
            title ? "[@media(min-width:1024px)_and_(min-height:700px)]:justify-between" : "[@media(min-width:1024px)_and_(min-height:700px)]:justify-center"
          }`}
        >
          {title ? (
            <div className="min-w-0">
              {eyebrow ? (
                <p className="text-xs font-bold uppercase tracking-[0.16em] text-accent">
                  {eyebrow}
                </p>
              ) : null}
              <h1 className="mt-1.5 text-3xl font-extrabold leading-tight tracking-tight text-ink [@media(min-width:1024px)_and_(min-height:700px)]:mt-0.5 [@media(min-width:1024px)_and_(min-height:700px)]:text-2xl">
                {title}
                {hint ? (
                  <span className="ml-2 inline-flex align-middle">
                    <InfoHint label={hintLabel}>{hint}</InfoHint>
                  </span>
                ) : null}
              </h1>
            </div>
          ) : null}
          <PageTabsBar
            tabs={tabs}
            active={active}
            onChange={onChange}
            label={label}
            className="hidden shrink-0 [@media(min-width:1024px)_and_(min-height:700px)]:inline-flex"
          />
        </div>
      </div>
      <div className="[@media(min-width:1024px)_and_(min-height:700px)]:flex [@media(min-width:1024px)_and_(min-height:700px)]:min-h-0 [@media(min-width:1024px)_and_(min-height:700px)]:flex-1 [@media(min-width:1024px)_and_(min-height:700px)]:flex-col">
        {children}
      </div>
    </div>
  );
}

type TabPanelProps = {
  id: string;
  active: string;
  /** Grey (surface-alt) background instead of white. */
  alt?: boolean;
  /** Vertically centre the content in the fit layout. */
  center?: boolean;
  /** Let children stretch to the full panel height in the fit layout. */
  fill?: boolean;
  className?: string;
  innerClassName?: string;
  children: ReactNode;
};

/**
 * One section of a page. Always rendered; in the fit layout only the active
 * one is shown (the panel scrolls internally only as a safety net).
 */
export function TabPanel({
  id,
  active,
  alt = false,
  center = false,
  fill = false,
  className = "",
  innerClassName = "",
  children,
}: TabPanelProps) {
  const selected = id === active;
  const layout = fill
    ? "[@media(min-width:1024px)_and_(min-height:700px)]:flex [@media(min-width:1024px)_and_(min-height:700px)]:min-h-0 [@media(min-width:1024px)_and_(min-height:700px)]:flex-1 [@media(min-width:1024px)_and_(min-height:700px)]:flex-col"
    : center
      ? "[@media(min-width:1024px)_and_(min-height:700px)]:flex [@media(min-width:1024px)_and_(min-height:700px)]:flex-1 [@media(min-width:1024px)_and_(min-height:700px)]:flex-col [@media(min-width:1024px)_and_(min-height:700px)]:justify-center"
      : "";
  return (
    <section
      id={`panel-${id}`}
      role="tabpanel"
      aria-labelledby={`tab-${id}`}
      className={`border-b border-line [@media(min-width:1024px)_and_(min-height:700px)]:border-b-0 ${
        alt ? "bg-surface-alt" : "bg-white"
      } ${selected ? "[@media(min-width:1024px)_and_(min-height:700px)]:flex [@media(min-width:1024px)_and_(min-height:700px)]:min-h-0 [@media(min-width:1024px)_and_(min-height:700px)]:flex-1 [@media(min-width:1024px)_and_(min-height:700px)]:flex-col [@media(min-width:1024px)_and_(min-height:700px)]:overflow-y-auto" : "[@media(min-width:1024px)_and_(min-height:700px)]:hidden"} ${className}`}
    >
      <div
        className={`mx-auto w-full max-w-7xl px-4 py-10 sm:px-6 lg:px-8 lg:py-4 ${layout} ${innerClassName}`}
      >
        {children}
      </div>
    </section>
  );
}

type PagerProps = {
  page: number;
  pageCount: number;
  onPage: (page: number) => void;
  /** What is being paged, e.g. "trainings". */
  label: string;
  className?: string;
};

/** Prev / next pager. Renders nothing when there is a single page. */
export function Pager({
  page,
  pageCount,
  onPage,
  label,
  className = "",
}: PagerProps) {
  if (pageCount <= 1) return null;
  const buttonClass =
    "rounded-full border border-line bg-white px-3.5 py-1.5 text-xs font-semibold text-ink transition hover:bg-surface-alt focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent disabled:cursor-not-allowed disabled:opacity-40";
  return (
    <nav
      aria-label={`${label} pagination`}
      className={`flex items-center justify-end gap-3 ${className}`}
    >
      <span className="text-xs text-ink-2" aria-live="polite">
        Page {page + 1} of {pageCount}
      </span>
      <button
        type="button"
        disabled={page <= 0}
        onClick={() => onPage(page - 1)}
        className={buttonClass}
      >
        ← Prev
      </button>
      <button
        type="button"
        disabled={page >= pageCount - 1}
        onClick={() => onPage(page + 1)}
        className={buttonClass}
      >
        Next →
      </button>
    </nav>
  );
}

/**
 * Eyebrow + heading used at the top of a panel. Explanatory text passed as
 * children is shown behind a "?" next to the heading, not as a paragraph.
 */
export function PanelHeading({
  eyebrow,
  title,
  children,
  hintLabel = "About this section",
  className = "",
}: {
  eyebrow: string;
  title: ReactNode;
  children?: ReactNode;
  hintLabel?: string;
  className?: string;
}) {
  return (
    <div className={className}>
      <p className="text-xs font-bold uppercase tracking-[0.16em] text-accent">
        {eyebrow}
      </p>
      <h2 className="mt-1.5 text-2xl font-extrabold tracking-tight text-ink">
        {title}
        {children ? (
          <span className="ml-2 inline-flex align-middle">
            <InfoHint label={hintLabel}>{children}</InfoHint>
          </span>
        ) : null}
      </h2>
    </div>
  );
}
