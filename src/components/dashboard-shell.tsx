import { useEffect, useMemo, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Icon, type IconName } from "@/components/icon";
import { ErrorBoundary } from "@/components/ErrorBoundary";
import { InfoHint } from "@/components/info-hint";
import { AssistantPanel } from "@/features/assistant/AssistantPanel";
import { NotificationBell } from "@/features/notifications/NotificationBell";
import { useAppTheme } from "@/features/theme/use-app-theme";
import { useAuth } from "@/features/auth/AuthProvider";

export type DashboardNavItem = {
  label: string;
  href: string;
  description?: string;
  icon?: IconName;
  /** Optional sidebar group label (renders once before this item) */
  section?: string;
  /** Render this section as a collapsible dropdown tab */
  sectionDropdown?: boolean;
  /** Show in user-card dropdown instead of main nav */
  userMenu?: boolean;
  /** Count of items waiting for action, shown as a small pill */
  badge?: number;
};

type NavGroup = {
  key: string;
  section?: string;
  dropdown: boolean;
  items: DashboardNavItem[];
};

function groupNavItems(items: DashboardNavItem[]): NavGroup[] {
  const groups: NavGroup[] = [];
  for (const item of items) {
    const last = groups[groups.length - 1];
    if (item.section && last?.section === item.section) {
      last.items.push(item);
      if (item.sectionDropdown) last.dropdown = true;
      continue;
    }
    groups.push({
      key: item.section ?? item.href,
      section: item.section,
      dropdown: Boolean(item.sectionDropdown),
      items: [item],
    });
  }
  return groups;
}

function itemIsActive(
  activeHref: string,
  item: DashboardNavItem,
  rootHref?: string,
) {
  return (
    activeHref === item.href ||
    (item.href !== rootHref && activeHref.startsWith(`${item.href}/`))
  );
}

export type DashboardBrand = {
  name: string;
  logoUrl?: string | null;
  subtitle?: string;
  /** org = full acronym; person = first+last initials */
  markMode?: "org" | "person";
};

export type DashboardShellProps = {
  portalLabel: string;
  userEmail: string;
  userRoleLabel: string;
  userName?: string;
  brand?: DashboardBrand;
  workspaceTitle?: string;
  workspaceControls?: React.ReactNode;
  navItems: DashboardNavItem[];
  children: React.ReactNode;
};

/** Full acronym from organization name, e.g. QIRLPL */
function orgAcronym(name: string) {
  const acronym = name
    .trim()
    .split(/[\s._-]+/)
    .filter(Boolean)
    .map((word) => word[0] ?? "")
    .join("")
    .toUpperCase();
  return acronym || "ORG";
}

/** Learner initials, e.g. Yamini Nayak → YN */
function personInitials(name: string) {
  const parts = name
    .trim()
    .split(/[\s._-]+/)
    .filter(Boolean);
  if (parts.length === 0) return "LR";
  if (parts.length === 1) {
    return parts[0].slice(0, 2).toUpperCase();
  }
  const first = parts[0][0] ?? "";
  const last = parts[parts.length - 1][0] ?? "";
  return `${first}${last}`.toUpperCase();
}

function brandMarkText(brand: DashboardBrand) {
  if (brand.markMode === "person") {
    return personInitials(brand.name);
  }
  return orgAcronym(brand.name);
}

function WorkspaceMark({ brand }: { brand: DashboardBrand }) {
  return (
    <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-[10px] bg-accent text-[11px] font-semibold text-white">
      {brand.logoUrl ? (
        <img
          src={brand.logoUrl}
          alt=""
          className="h-full w-full bg-white object-contain p-0.5"
        />
      ) : (
        <span aria-hidden="true">{brandMarkText(brand).slice(0, 4)}</span>
      )}
    </span>
  );
}

export function DashboardShell({
  portalLabel,
  userEmail,
  userRoleLabel,
  userName,
  brand,
  workspaceTitle,
  workspaceControls,
  navItems,
  children,
}: DashboardShellProps) {
  const { signOut } = useAuth();
  const location = useLocation();
  const activeHref = location.pathname;
  const displayName = userName?.trim() || userEmail.split("@")[0] || "User";
  const shellBrand: DashboardBrand = brand ?? {
    name: workspaceTitle?.trim() || portalLabel,
  };
  const { style: themeStyle, appearance } = useAppTheme();
  const mainNavItems = useMemo(
    () => navItems.filter((item) => !item.userMenu),
    [navItems],
  );
  const userMenuItems = useMemo(
    () => navItems.filter((item) => item.userMenu),
    [navItems],
  );
  const rootHref = mainNavItems[0]?.href ?? navItems[0]?.href;
  const navGroups = useMemo(() => groupNavItems(mainNavItems), [mainNavItems]);

  const [openDropdowns, setOpenDropdowns] = useState<Record<string, boolean>>(
    {},
  );
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(() => {
    try {
      return localStorage.getItem("tm-dashboard-sidebar-open") !== "0";
    } catch {
      return true;
    }
  });

  useEffect(() => {
    setMobileNavOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    try {
      localStorage.setItem(
        "tm-dashboard-sidebar-open",
        sidebarOpen ? "1" : "0",
      );
    } catch {
      /* ignore */
    }
  }, [sidebarOpen]);

  useEffect(() => {
    if (!mobileNavOpen) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setMobileNavOpen(false);
    }
    document.addEventListener("keydown", onKeyDown);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKeyDown);
      document.body.style.overflow = previous;
    };
  }, [mobileNavOpen]);

  useEffect(() => {
    setOpenDropdowns((prev) => {
      const next = { ...prev };
      for (const group of navGroups) {
        if (!group.dropdown || !group.section) continue;
        const childActive = group.items.some((item) =>
          itemIsActive(activeHref, item, rootHref),
        );
        if (childActive) next[group.section] = true;
      }
      return next;
    });
  }, [activeHref, navGroups, rootHref]);

  const allItems = [...mainNavItems, ...userMenuItems];
  function renderNavLink(item: DashboardNavItem, compact = false) {
    const isActive = itemIsActive(activeHref, item, rootHref);
    return (
      <Link
        key={item.href}
        to={item.href}
        onClick={() => setMobileNavOpen(false)}
        aria-current={isActive ? "page" : undefined}
        aria-label={compact ? item.label : undefined}
        title={compact ? item.label : undefined}
        className={`relative flex items-center rounded-[10px] text-sm transition-colors ${
          compact ? "h-10 w-10 justify-center" : "gap-3 px-3 py-2"
        } ${
          isActive
            ? "bg-accent font-medium text-white"
            : "text-ink hover:bg-fill"
        }`}
      >
        <span className={isActive ? "" : "text-accent"}>
          <Icon name={item.icon ?? "document"} />
        </span>
        {compact ? null : (
          <span className="min-w-0 flex-1 truncate">{item.label}</span>
        )}
        {item.badge ? (
          <span
            className={`inline-flex min-w-5 items-center justify-center rounded-full px-1.5 text-[11px] font-semibold ${
              compact ? "absolute -right-1 -top-1" : ""
            } ${isActive ? "bg-white text-accent" : "bg-red-500 text-white"}`}
            aria-label={`${item.badge} waiting`}
          >
            {item.badge}
          </span>
        ) : null}
      </Link>
    );
  }

  function renderNav() {
    return navGroups.map((group, groupIndex) => {
      if (group.dropdown && group.section) {
        const section = group.section;
        const childActive = group.items.some((item) =>
          itemIsActive(activeHref, item, rootHref),
        );
        const isOpen = openDropdowns[section] ?? childActive;
        return (
          <div key={group.key} className={groupIndex > 0 ? "pt-4" : undefined}>
            <button
              type="button"
              aria-expanded={isOpen}
              onClick={() =>
                setOpenDropdowns((prev) => ({
                  ...prev,
                  [section]: !(prev[section] ?? childActive),
                }))
              }
              className="flex w-full items-center justify-between rounded-[10px] px-3 py-1.5 text-xs font-semibold text-ink-2 transition-colors hover:bg-fill"
            >
              {section}
              <Icon
                name="chevronRight"
                className={`h-3.5 w-3.5 transition-transform ${isOpen ? "rotate-90" : ""}`}
              />
            </button>
            {isOpen ? (
              <div className="mt-1 space-y-0.5">
                {group.items.map((item) => renderNavLink(item))}
              </div>
            ) : null}
          </div>
        );
      }
      return (
        <div key={group.key} className={groupIndex > 0 ? "pt-4" : undefined}>
          {group.section ? (
            <p className="px-3 pb-1 text-xs font-semibold text-ink-2">
              {group.section}
            </p>
          ) : null}
          <div className="space-y-0.5">
            {group.items.map((item) => renderNavLink(item))}
          </div>
        </div>
      );
    });
  }

  const managementLinks =
    userMenuItems.length > 0 ? (
      <div className="pt-4">
        <p className="px-3 pb-1 text-xs font-semibold text-ink-2">Management</p>
        <div className="space-y-0.5">
          {userMenuItems.map((item) => renderNavLink(item))}
        </div>
      </div>
    ) : null;

  const accountCard = (
    <div className="flex items-center gap-2.5">
      <span
        className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-fill text-xs font-semibold text-ink-2"
        aria-hidden="true"
      >
        {personInitials(displayName)}
      </span>
      <div className="min-w-0 flex-1 leading-tight">
        <p className="truncate text-sm font-medium text-ink">{displayName}</p>
        <p className="truncate text-xs text-ink-2" title={userEmail}>
          {userRoleLabel}
        </p>
      </div>
      <button
        type="button"
        onClick={() => void signOut()}
        title="Sign Out"
        aria-label="Sign out"
        className="icon-button"
      >
        <Icon name="signOut" />
      </button>
    </div>
  );

  return (
    <div
      className="app-theme h-dvh w-full overflow-hidden bg-surface-alt text-ink"
      data-appearance={appearance}
      style={themeStyle}
    >
      <div className="flex h-full w-full">
        <aside
          className={`hidden h-full shrink-0 flex-col border-r border-line bg-sidebar transition-[width] duration-200 lg:flex ${
            sidebarOpen ? "w-64" : "w-[72px]"
          }`}
        >
          <div
            className={`flex h-14 shrink-0 items-center ${
              sidebarOpen ? "gap-2.5 px-4" : "justify-center"
            }`}
          >
            <WorkspaceMark brand={shellBrand} />
            {sidebarOpen ? (
              <div className="min-w-0 flex-1 leading-tight">
                <p
                  className="truncate text-sm font-semibold text-ink"
                  title={shellBrand.name}
                >
                  {shellBrand.name}
                </p>
                <p className="truncate text-xs text-ink-2">
                  {shellBrand.subtitle ?? portalLabel}
                </p>
              </div>
            ) : null}
          </div>

          {sidebarOpen ? (
            <nav
              aria-label="Main navigation"
              className="min-h-0 flex-1 overflow-y-auto px-3 py-2"
            >
              {renderNav()}
              {managementLinks}
            </nav>
          ) : (
            <nav
              aria-label="Main navigation"
              className="flex min-h-0 flex-1 flex-col items-center gap-1 overflow-y-auto py-2"
            >
              {allItems.map((item) => renderNavLink(item, true))}
            </nav>
          )}

          <div className="shrink-0 border-t border-line p-3">
            {sidebarOpen ? (
              accountCard
            ) : (
              <button
                type="button"
                onClick={() => void signOut()}
                title="Sign Out"
                aria-label="Sign out"
                className="icon-button mx-auto flex"
              >
                <Icon name="signOut" />
              </button>
            )}
          </div>
        </aside>

        <div className="flex min-h-0 min-w-0 flex-1 flex-col">
          <header className="z-20 flex h-14 shrink-0 items-center gap-3 border-b border-line bg-bar px-3 backdrop-blur-xl sm:px-6">
            <button
              type="button"
              aria-label={sidebarOpen ? "Hide sidebar" : "Show sidebar"}
              aria-expanded={sidebarOpen}
              title={sidebarOpen ? "Hide Sidebar" : "Show Sidebar"}
              onClick={() => setSidebarOpen((open) => !open)}
              className="icon-button hidden lg:inline-flex"
            >
              <Icon name="sidebar" className="h-5 w-5" />
            </button>
            <button
              type="button"
              aria-label="Open menu"
              aria-expanded={mobileNavOpen}
              onClick={() => setMobileNavOpen(true)}
              className="icon-button lg:hidden"
            >
              <Icon name="menu" className="h-5 w-5" />
            </button>
            <p className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">
              <span className="lg:hidden">{shellBrand.name}</span>
            </p>
            {workspaceControls}
            <NotificationBell />
          </header>

          <main className="min-h-0 min-w-0 flex-1 overflow-auto px-4 py-5 sm:px-6 sm:py-6 lg:px-8">
            <div className="mx-auto h-full w-full min-w-0 max-w-[1600px]">
              <ErrorBoundary fallbackTitle="This section failed to load">
                {children}
              </ErrorBoundary>
            </div>
          </main>
        </div>
      </div>

      {mobileNavOpen ? (
        <div
          className="fixed inset-0 z-50 lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Navigation menu"
        >
          <button
            type="button"
            aria-label="Close menu"
            className="absolute inset-0 bg-black/30"
            onClick={() => setMobileNavOpen(false)}
          />
          <div className="absolute inset-y-0 left-0 flex w-[min(19rem,86vw)] flex-col bg-white shadow-2xl">
            <div className="flex h-16 shrink-0 items-center gap-2.5 px-4">
              <WorkspaceMark brand={shellBrand} />
              <p className="min-w-0 flex-1 truncate text-sm font-semibold text-ink">
                {shellBrand.name}
              </p>
              <button
                type="button"
                aria-label="Close menu"
                onClick={() => setMobileNavOpen(false)}
                className="modal-close"
              >
                <Icon name="close" />
              </button>
            </div>
            <nav
              aria-label="Main navigation"
              className="min-h-0 flex-1 overflow-y-auto px-3 pb-4"
            >
              {renderNav()}
              {managementLinks}
            </nav>
            <div className="shrink-0 border-t border-line p-3">
              {accountCard}
            </div>
          </div>
        </div>
      ) : null}
      <AssistantPanel />
    </div>
  );
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3 sm:mb-6">
      {/* On wider screens the title keeps its full width; wide action bars
          wrap onto the next line instead of squeezing the title. */}
      <div className="min-w-0 flex-1 sm:min-w-fit">
        <div className="flex items-center gap-2">
          <h1 className="text-2xl font-bold tracking-tight text-ink sm:text-[28px]">
            {title}
          </h1>
          {description ? (
            <InfoHint label={`About ${title}`}>{description}</InfoHint>
          ) : null}
        </div>
      </div>
      {actions ? (
        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:justify-end">
          {actions}
        </div>
      ) : null}
    </div>
  );
}

export function Panel({
  children,
  className = "",
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`min-w-0 rounded-xl bg-white p-4 shadow-tile sm:p-5 ${className}`}
    >
      {children}
    </div>
  );
}

export function EmptyState({ message }: { message: string }) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl bg-white px-4 py-12 text-center shadow-tile">
      <span className="text-ink-3">
        <Icon name="inbox" className="h-8 w-8" />
      </span>
      <p className="max-w-md text-sm text-ink-2">{message}</p>
    </div>
  );
}

export function StatCard({
  label,
  value,
  icon,
  href,
}: {
  label: string;
  value: string | number;
  icon?: IconName;
  href?: string;
}) {
  const body = (
    <>
      <div className="flex items-center justify-between gap-2">
        <p className="text-[13px] font-medium text-ink-2">{label}</p>
        {icon ? (
          <span className="text-accent">
            <Icon name={icon} />
          </span>
        ) : null}
      </div>
      <p className="mt-2 truncate text-[26px] font-semibold leading-tight tracking-tight text-ink">
        {value}
      </p>
    </>
  );
  const className = "block min-w-0 rounded-xl bg-white p-4 shadow-tile";
  return href ? (
    <Link
      to={href}
      className={`${className} transition-shadow hover:shadow-card`}
    >
      {body}
    </Link>
  ) : (
    <div className={className}>{body}</div>
  );
}

export function SummaryList({
  title,
  href,
  rows,
  empty,
  loading = false,
}: {
  title: string;
  href?: string;
  rows: Array<{ id: string; title: string; detail: string }>;
  empty: string;
  loading?: boolean;
}) {
  return (
    <section className="min-w-0 rounded-xl bg-white shadow-tile">
      <div className="flex items-center justify-between gap-3 px-4 pb-1 pt-4">
        <h2 className="text-[15px] font-semibold text-ink">{title}</h2>
        {href ? (
          <Link
            to={href}
            className="text-[13px] font-medium text-accent-ink hover:underline"
          >
            View All
          </Link>
        ) : null}
      </div>
      {rows.length === 0 ? (
        <p className="px-4 py-8 text-center text-sm text-ink-2">
          {loading ? "Loading…" : empty}
        </p>
      ) : (
        <ul className="px-4 pb-1">
          {rows.map((row) => (
            <li
              key={row.id}
              className="flex items-baseline justify-between gap-4 border-b border-line py-3 text-sm last:border-b-0"
            >
              <span className="min-w-0 truncate font-medium text-ink">
                {row.title}
              </span>
              <span className="shrink-0 text-[13px] text-ink-2">
                {row.detail}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
