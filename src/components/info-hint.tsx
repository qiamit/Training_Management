import { useEffect, useId, useRef, useState } from "react";

const WIDTH = 300;

/**
 * A small "?" that shows explanatory text on hover, keyboard focus or tap,
 * so pages do not need a paragraph of guidance under every heading.
 */
export function InfoHint({
  children,
  label = "Help",
}: {
  children: React.ReactNode;
  label?: string;
}) {
  const id = useId();
  const ref = useRef<HTMLButtonElement>(null);
  const [pos, setPos] = useState<{ top: number; left: number } | null>(null);

  function show() {
    const rect = ref.current?.getBoundingClientRect();
    if (!rect) return;
    const width = Math.min(WIDTH, window.innerWidth - 16);
    const left = Math.max(
      8,
      Math.min(rect.left - 12, window.innerWidth - width - 8),
    );
    setPos({ top: rect.bottom + 6, left });
  }
  const hide = () => setPos(null);

  useEffect(() => {
    if (!pos) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setPos(null);
    };
    const close = () => setPos(null);
    window.addEventListener("keydown", onKey);
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [pos]);

  return (
    <span className="inline-flex align-middle" onMouseLeave={hide}>
      <button
        ref={ref}
        type="button"
        aria-label={label}
        aria-describedby={pos ? id : undefined}
        onMouseEnter={show}
        onFocus={show}
        onBlur={hide}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          show();
        }}
        className="inline-flex h-[18px] w-[18px] shrink-0 cursor-help items-center justify-center rounded-full border border-line bg-white text-[11px] font-semibold normal-case leading-none tracking-normal text-ink-2 hover:border-accent hover:text-accent"
      >
        ?
      </button>
      {pos ? (
        <span
          id={id}
          role="tooltip"
          style={{ top: pos.top, left: pos.left, width: WIDTH }}
          className="fixed z-[90] max-w-[calc(100vw-1rem)] rounded-xl border border-line bg-white px-3 py-2 text-left text-xs font-normal normal-case leading-relaxed tracking-normal text-ink-2 shadow-card"
        >
          {children}
        </span>
      ) : null}
    </span>
  );
}
