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
    <div className="flex min-h-dvh flex-col bg-[#06101c] text-[#c2d4e8]">
      {/* Top Info Strip */}
      <div className="hidden border-b border-[#d4a857]/15 bg-[#040b14] text-xs text-[#9bb1c9] md:block">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-4 px-6 py-2">
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1">
            <a
              href={`mailto:${BRAND.email}`}
              className="transition hover:text-[#f0d49a]"
            >
              {BRAND.email}
            </a>
            <span className="text-white/20">|</span>
            {BRAND.contactPeople.map((person, idx) => (
              <span key={person.phone} className="inline-flex items-center gap-1.5">
                {idx > 0 ? <span className="mr-1.5 text-white/20">·</span> : null}
                <a
                  href={`tel:${brandPhoneTel(person.phone)}`}
                  className="transition hover:text-[#f0d49a]"
                >
                  {person.name}: +91 {person.phone}
                </a>
              </span>
            ))}
          </div>
          <div className="flex items-center gap-3 text-[11px] font-medium text-[#d4a857]/90">
            <span>ISO/IEC 17025 · ISO/IEC 17043 · ISO 15189 · NABL</span>
          </div>
        </div>
      </div>

      {/* Main Sticky Header */}
      <header className="sticky top-0 z-40 border-b border-[#d4a857]/20 bg-[#06101c]/95 shadow-[0_8px_30px_rgba(0,0,0,0.28)] backdrop-blur-xl">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
          <Link to="/" className="group flex min-w-0 items-center gap-3">
            <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#1f5f8b] to-[#0f2b46] text-sm font-extrabold tracking-wide text-[#f0d49a] ring-1 ring-[#d4a857]/45 shadow-md">
              {BRAND.initials}
            </span>
            <span className="min-w-0">
              <span className="block truncate bg-gradient-to-r from-[#f0d49a] via-[#f7e3b8] to-[#8ac2ea] bg-clip-text text-sm font-bold leading-tight tracking-tight text-transparent sm:text-base lg:text-lg">
                {BRAND.shortName}
              </span>
              <span className="hidden truncate text-[11px] font-medium text-[#9bb1c9] sm:block">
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
                      ? "bg-[#d4a857]/15 text-[#f0d49a] ring-1 ring-[#d4a857]/35"
                      : "text-[#b8cce0] hover:bg-white/[0.05] hover:text-[#f0d49a]"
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
                className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[#1f5f8b] px-3.5 py-2 text-sm font-bold text-white shadow-[0_8px_24px_rgba(31,95,139,0.32)] transition hover:bg-[#2874a8] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#d4a857]"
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
                  className="absolute right-0 z-50 mt-2 w-[min(20rem,calc(100vw-1.5rem))] overflow-hidden rounded-2xl border border-[#d4a857]/25 bg-[#0f1c2e] shadow-2xl shadow-black/55"
                >
                  <p className="border-b border-white/10 px-4 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-[#d4a857]">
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
                        <span className="block text-sm font-semibold text-[#f0d49a]">
                          {option.label}
                        </span>
                        <span className="mt-0.5 block text-xs leading-5 text-[#b7c4d4]">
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
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/15 bg-white/[0.05] text-[#f0d49a] transition hover:bg-white/10 lg:hidden"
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
            className="border-t border-white/10 bg-[#0a1626] px-4 py-3 lg:hidden"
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
                        ? "bg-[#d4a857]/15 text-[#f0d49a] ring-1 ring-[#d4a857]/35"
                        : "text-[#c2d4e8] hover:bg-white/[0.05] hover:text-[#f0d49a]"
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
      <main className="flex-1">
        <Outlet />
      </main>

      {/* Executive Multi-Column Footer */}
      <footer className="border-t border-[#d4a857]/20 bg-[#040b14] text-[#9bb1c9]">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 py-12 sm:px-6 md:grid-cols-2 lg:grid-cols-4 lg:px-8">
          <div className="space-y-3">
            <div className="flex items-center gap-2.5">
              <span className="inline-flex h-9 w-9 items-center justify-center rounded-lg bg-[#1f5f8b] text-xs font-extrabold text-[#f0d49a] ring-1 ring-[#d4a857]/40">
                {BRAND.initials}
              </span>
              <span className="text-sm font-bold text-[#f0d49a]">
                {BRAND.shortName}
              </span>
            </div>
            <p className="text-xs font-semibold text-[#cfe0f2]">
              {BRAND.legalName}
            </p>
            <p className="text-xs leading-6 text-[#8da5bf]">
              {BRAND.footerLine} Specialized training, internal audits,
              measurement uncertainty workshops, and digital competence records
              for accredited laboratories &amp; industrial QC plants.
            </p>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#d4a857]">
              Website
            </h3>
            <ul className="mt-3 space-y-2 text-sm">
              {NAV_LINKS.map((item) => (
                <li key={item.to}>
                  <Link
                    to={item.to}
                    className="transition hover:text-[#f0d49a]"
                  >
                    {item.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#d4a857]">
              Portal Access
            </h3>
            <ul className="mt-3 space-y-2 text-sm">
              {LOGIN_OPTIONS.map((opt) => (
                <li key={opt.role}>
                  <Link
                    to={`/login/${opt.role}`}
                    className="transition hover:text-[#f0d49a]"
                  >
                    {opt.label}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <h3 className="text-xs font-bold uppercase tracking-wider text-[#d4a857]">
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
                  className="font-semibold text-[#cfe0f2] hover:text-[#f0d49a]"
                >
                  {BRAND.email}
                </a>
              </p>
              <p className="flex flex-wrap gap-x-3 gap-y-1">
                {BRAND.contactPeople.map((c) => (
                  <a
                    key={c.phone}
                    href={`tel:${brandPhoneTel(c.phone)}`}
                    className="hover:text-[#f0d49a]"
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
                  className="text-[#8ac2ea] hover:text-[#f0d49a]"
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
                  className="text-emerald-400 hover:text-emerald-300"
                >
                  WhatsApp →
                </a>
              </div>
            </div>
          </div>
        </div>

        <div className="border-t border-white/10">
          <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-2 px-4 py-4 text-xs text-[#7c94ae] sm:flex-row sm:px-6 lg:px-8">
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
