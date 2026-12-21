import { useCallback, useMemo, useState, useSyncExternalStore } from "react";
import { useSearchParams } from "react-router-dom";

/**
 * Desktop "fit to screen" layout condition. Must stay in sync with the
 * Tailwind arbitrary variant used across src/pages/public:
 * [@media(min-width:1024px)_and_(min-height:700px)]
 */
export const FIT_QUERY = "(min-width: 1024px) and (min-height: 700px)";
/** Fit layout on a taller viewport — lists can show more items per page. */
export const TALL_QUERY = "(min-width: 1024px) and (min-height: 840px)";

export function useMediaQuery(query: string) {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const mql = window.matchMedia(query);
      mql.addEventListener("change", onChange);
      return () => mql.removeEventListener("change", onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}

/** `fit`: fixed no-scroll desktop layout is active. `tall`: and viewport is tall. */
export function useFitLayout() {
  const fit = useMediaQuery(FIT_QUERY);
  const tall = useMediaQuery(TALL_QUERY);
  return { fit, tall };
}

export type PageTabDef = { id: string; label: string };

/** Active section tab kept in the URL as `?tab=<id>` (first tab = no param). */
export function usePageTab(tabs: readonly PageTabDef[], param = "tab") {
  const [searchParams, setSearchParams] = useSearchParams();
  const requested = searchParams.get(param);
  const active =
    tabs.find((tab) => tab.id === requested)?.id ?? tabs[0]?.id ?? "";
  const defaultId = tabs[0]?.id;

  const setActive = useCallback(
    (id: string) => {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        if (id === defaultId) next.delete(param);
        else next.set(param, id);
        return next;
      });
    },
    [defaultId, param, setSearchParams],
  );

  return [active, setActive] as const;
}

/** Client-side pagination; pass `pageSize <= 0` to show everything. */
export function usePagination<T>(items: readonly T[], pageSize: number) {
  const [page, setPage] = useState(0);
  const size = pageSize > 0 ? pageSize : Math.max(items.length, 1);
  const pageCount = Math.max(1, Math.ceil(items.length / size));
  const current = Math.min(page, pageCount - 1);
  const pageItems = useMemo(
    () => items.slice(current * size, current * size + size),
    [current, items, size],
  );
  return { page: current, pageCount, pageItems, setPage };
}
