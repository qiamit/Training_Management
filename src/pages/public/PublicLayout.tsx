import { useEffect, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router-dom";
import {
  BRAND,
  brandMapsUrl,
  brandPhoneTel,
  brandWhatsAppUrl,
} from "@/lib/brand";
import { LOGIN_OPTIONS } from "./site-data";

const NAV_LINKS = [
  { to: "/", label: "Home", end: true },
  { to: "/about", label: "About" },
  { to: "/services", label: "Services" },
  { to: "/standards", label: "Standards" },
  { to: "/trainings", label: "Trainings" },
  { to: "/portals", label: "Portals" },
  { to: "/contact", label: "Contact" },
];

const FOOTER_LINKS = [
  { to: "/about", label: "About" },
  { to: "/services", label: "Services" },
  { to: "/trainings", label: "Trainings" },
  { to: "/portals?tab=faq", label: "FAQ" },
  { to: "/contact", label: "Contact" },
];

export function PublicLayout() {
  const [loginOpen, setLoginOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const loginRef = useRef<HTMLDivElement>(null);
  const { pathname } = useLocation();

  // Scroll to top and close menus on route navigation
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" as ScrollBehavior });
    setLoginOpen(false);
    setMobileMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    function onPointerDown(event: MouseEvent) {
      if (!loginRef.current?.contains(event.target as Node)) {
        setLoginOpen(false);
      }
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setLoginOpen(false);
        setMobileMenuOpen(false);
      }
    }
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, []);

  return (
    <div className="flex min-h-dvh flex-col bg-white text-ink-2 [@media(min-width:1024px)_and_(min-height:700px)]:h-dvh [@media(min-width:1024px)_and_(min-height:700px)]:overflow-hidden">
      {/* Top Info Strip */}
      <div className="hidden border-b border-line bg-white text-xs text-ink-2 md:block">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-6 py-1.5">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
            <a
              href={`mailto:${BRAND.email}`}
              className="transition hover:text-accent"
            >
              {BRAND.email}
            </a>
            <span className="text-ink-3">|</span>
            {BRAND.contactPeople.map((person, idx) => (
              <span key={person.phone} className="inline-flex items-center gap-1.5">
                {idx > 0 ? <span className="mr-1.5 text-ink-3">·</span> : null}
                <a
                  href={`tel:${brandPhoneTel(person.phone)}`}
                  className="transition hover:text-accent"
                >
                  {person.name}: +91 {person.phone}
                </a>
              </span>
            ))}
          </div>
          <div className="flex items-center gap-3 text-[11px] font-medium text-accent">
            <span>ISO/IEC 17025 · ISO/IEC 17043 · ISO 15189 · NABL</span>
          </div>
        </div>
      </div>

      {/* Main Sticky Header */}
      <header className="sticky top-0 z-40 border-b border-line bg-white/95 shadow-card backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8 lg:py-2.5">
          <Link to="/" className="group flex min-w-0 items-center gap-3">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-accent to-[#42a1ff] text-sm font-extrabold tracking-wide text-white ring-1 ring-accent/30 shadow-md">
              {BRAND.initials}
            </span>
            <span className="min-w-0">
              <span className="block truncate text-sm font-bold leading-tight tracking-tight text-ink sm:text-base lg:text-lg">
                {BRAND.shortName}
              </span>
              <span className="hidden truncate text-[11px] font-medium text-ink-2 sm:block">
                Compliance &amp; Training Private Limited ({BRAND.tradingAs})
              </span>
            </span>
          </Link>

          {/* Desktop Navigation */}
          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-1 lg:flex"
          >
            {NAV_LINKS.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `rounded-lg px-3 py-2 text-sm font-semibold transition ${
                    isActive
                      ? "bg-accent/10 text-ink ring-1 ring-accent/30"
                      : "text-ink-2 hover:bg-white/[0.05] hover:text-accent"
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
          </nav>

          {/* Right Actions: Login Dropdown + Mobile Hamburger */}
          <div className="flex shrink-0 items-center gap-2">
            <div className="relative" ref={loginRef}>
              <button
                type="button"
                aria-expanded={loginOpen}
                aria-haspopup="menu"
                onClick={() => setLoginOpen((open) => !open)}
                className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-accent px-3.5 py-2 text-sm font-bold text-white shadow-card transition hover:bg-accent-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
              >
                Portal Login
                <svg
                  viewBox="0 0 20 20"
                  fill="currentColor"
                  className={`h-4 w-4 transition-transform ${loginOpen ? "rotate-180" : ""}`}
                  aria-hidden="true"
                >
                  <path
                    fillRule="evenodd"
                    d="M5.23 7.21a.75.75 0 011.06.02L10 11.17l3.71-3.94a.75.75 0 111.08 1.04l-4.25 4.5a.75.75 0 01-1.08 0l-4.25-4.5a.75.75 0 01.02-1.06z"
                    clipRule="evenodd"
                  />
                </svg>
              </button>

              {loginOpen ? (
                <div
                  role="menu"
                  className="absolute right-0 z-50 mt-2 w-[min(20rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-line bg-white shadow-2xl shadow-black/10"
                >
                  <p className="border-b border-line px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-accent">
                    Choose Portal
                  </p>
                  {LOGIN_OPTIONS.map((option) => (
                    <Link
                      key={option.role}
                      role="menuitem"
                      to={`/login/${option.role}`}
                      onClick={() => setLoginOpen(false)}
                      className="flex items-center gap-3 border-b border-white/[0.05] px-4 py-3.5 transition last:border-b-0 hover:bg-white/[0.05]"
                    >
                      <span
                        className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg text-[11px] font-bold tracking-wide ring-1 ${option.markClass}`}
                        aria-hidden="true"
                      >
                        {option.mark}
                      </span>
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold text-ink">
                          {option.label}
                        </span>
                        <span className="mt-0.5 block text-xs leading-5 text-ink-2">
                          {option.hint}
                        </span>
                      </span>
                    </Link>
                  ))}
                </div>
              ) : null}
            </div>

            <button
              type="button"
              aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
              aria-expanded={mobileMenuOpen}
              onClick={() => setMobileMenuOpen((open) => !open)}
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-line bg-white/[0.05] text-ink transition hover:bg-black/5 lg:hidden"
            >
              {mobileMenuOpen ? (
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              ) : (
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M4 6h16M4 12h16M4 18h16" />
                </svg>
              )}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {mobileMenuOpen ? (
          <nav
            aria-label="Mobile navigation"
            className="border-t border-line bg-surface-alt px-4 py-3 lg:hidden"
          >
            <div className="grid gap-1">
              {NAV_LINKS.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={() => setMobileMenuOpen(false)}
                  className={({ isActive }) =>
                    `rounded-lg px-3.5 py-2.5 text-sm font-semibold transition ${
                      isActive
                        ? "bg-accent/10 text-ink ring-1 ring-accent/30"
                        : "text-ink-2 hover:bg-white/[0.05] hover:text-accent"
                    }`
                  }
                >
                  {item.label}
                </NavLink>
              ))}
            </div>
          </nav>
        ) : null}
      </header>

      {/* Main Page Content */}
      <main className="flex-1 [@media(min-width:1024px)_and_(min-height:700px)]:flex [@media(min-width:1024px)_and_(min-height:700px)]:min-h-0 [@media(min-width:1024px)_and_(min-height:700px)]:flex-col [@media(min-width:1024px)_and_(min-height:700px)]:overflow-hidden">
        <Outlet />
      </main>

      {/* Slim single-row footer (desktop fit layout) */}
      <footer className="hidden border-t border-line bg-white text-xs text-ink-3 [@media(min-width:1024px)_and_(min-height:700px)]:block">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-6 px-8 py-2">
          <p className="min-w-0 truncate">
            © {new Date().getFullYear()} {BRAND.legalName}
          </p>
          <nav
            aria-label="Footer navigation"
            className="flex shrink-0 items-center gap-4 font-medium text-ink-2"
          >
            {FOOTER_LINKS.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className="transition hover:text-accent"
              >
                {item.label}
              </Link>
            ))}
            <a
              href={brandMapsUrl()}
              target="_blank"
              rel="noreferrer"
              className="transition hover:text-accent"
            >
              Map ↗
            </a>
          </nav>
          <p className="flex shrink-0 items-center gap-4 text-ink-2">
            <a
              href={`tel:${brandPhoneTel(BRAND.phones[0])}`}
              className="transition hover:text-accent"
            >
              +91 {BRAND.phones[0]}
            </a>
            <a
              href={`mailto:${BRAND.email}`}
              className="transition hover:text-accent"
            >
              {BRAND.email}
            </a>
          </p>
        </div>
      </footer>

      {/* Full multi-column footer (mobile / scrolling layout) */}
      <footer className="border-t border-line bg-white text-ink-2 [@media(min-width:1024px)_and_(min-height:700px)]:hidden">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-2 lg:grid-cols-4 lg:px-8">
          <div className="space-y-3">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-accent text-xs font-extrabold text-ink ring-1 ring-accent/30">
                {BRAND.initials}
              </span>
              <span className="text-sm font-bold text-ink">
                {BRAND.shortName}
              </span>
            </div>
            <p className="text-xs font-semibold text-ink-2">
              {BRAND.legalName}
            </p>
            <p className="text-xs leading-6 text-ink-3">
              {BRAND.footerLine} Specialized training, internal audits,
              measurement uncertainty workshops, and digital competence records
              for accredited laboratories &amp; industrial QC plants.
            </p>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-accent">
              Website
            </h3>
            <ul className="mt-3 space-y-2 text-sm">
              {NAV_LINKS.map((item) => (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    className="transition hover:text-accent"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-accent">
              Portal Access
            </h3>
            <ul className="mt-3 space-y-2 text-sm">
              {LOGIN_OPTIONS.map((opt) => (
                <li key={opt.role}>
                  <Link
                    to={`/login/${opt.role}`}
                    className="transition hover:text-accent"
                  >
                    {opt.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-accent">
              Registered Office
            </h3>
            <div className="mt-3 space-y-1 text-xs leading-6">
              {BRAND.addressLines.map((line) => (
                <p key={line}>{line}</p>
              ))}
            </div>
            <div className="mt-3 space-y-1 text-xs">
              <p>
                <a
                  href={`mailto:${BRAND.email}`}
                  className="font-semibold text-ink-2 hover:text-accent"
                >
                  {BRAND.email}
                </a>
              </p>
              <p className="flex flex-wrap gap-x-3 gap-y-1">
                {BRAND.contactPeople.map((c) => (
                  <a
                    key={c.phone}
                    href={`tel:${brandPhoneTel(c.phone)}`}
                    className="hover:text-accent"
                  >
                    {c.name}: {c.phone}
                  </a>
                ))}
              </p>
              <div className="flex flex-wrap gap-3 pt-2">
                <a
                  href={brandMapsUrl()}
                  target="_blank"
                  rel="noreferrer"
                  className="text-accent hover:text-accent"
                >
                  Google Maps →
                </a>
                <a
                  href={brandWhatsAppUrl(
                    BRAND.phones[0],
                    "Hello QICTPL, I would like to enquire about laboratory training / internal audit services.",
                  )}
                  target="_blank"
                  rel="noreferrer"
                  className="text-emerald-700 hover:text-emerald-700"
                >
                  WhatsApp →
                </a>
              </div>
            </div>
          </div>
        </div>

        <div className="border-t border-line">
          <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 py-4 text-xs text-ink-3 sm:flex-row sm:px-6 lg:px-8">
            <p>
              © {new Date().getFullYear()} {BRAND.legalName}. All rights reserved.
            </p>
            <p>ISO/IEC 17025 · ISO/IEC 17043 · ISO 15189 · NABL Competence Platform</p>
          </div>
        </div>
      </footer>
    </div>
  );
}
