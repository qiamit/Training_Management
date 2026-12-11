import { useState } from "react";
import { Link } from "react-router-dom";
import { FAQ_ITEMS } from "./site-data";

const PORTAL_DETAILS = [
  {
    role: "organization",
    mark: "OR",
    title: "Organization Portal",
    subtitle: "For Testing Labs, Calibration Labs, PT Providers & Plants",
    accent: "border-emerald-400/30 bg-emerald-500/10 text-emerald-300",
    features: [
      "Create and manage your annual laboratory training plan",
      "Add or invite organization employees and track their competence history",
      "Submit custom training programme requests aligned to your SOPs",
      "Track scheduled batches, invoices, payments, and employee certificates",
    ],
    canSignUp: true,
  },
  {
    role: "individual",
    mark: "IN",
    title: "Individual & Learner Portal",
    subtitle: "For Independent Learners & Organization Employees",
    accent: "border-amber-400/30 bg-amber-500/10 text-amber-300",
    features: [
      "View assigned & upcoming online/on-site trainings with direct joining links",
      "Attempt online competence evaluations and view trainer feedback",
      "Download A4 PDF training certificates anytime for audit/career records",
      "Maintain personal education, skills, and completed training portfolio",
    ],
    canSignUp: true,
  },
  {
    role: "trainer",
    mark: "TR",
    title: "Trainer Portal",
    subtitle: "For QICTPL Accredited Trainers & Technical Faculty",
    accent: "border-sky-400/30 bg-sky-500/10 text-sky-300",
    features: [
      "Access assigned training schedules, participant rosters, and meeting links",
      "Build presentations, question papers, and answer sheets with AI assistance",
      "Evaluate trainee submissions and record post-training effectiveness ratings",
      "Issue verified certificates seamlessly after session completion",
    ],
    canSignUp: false,
  },
  {
    role: "quality-international",
    mark: "QI",
    title: "QI Staff Control Center",
    subtitle: "For Quality International Operations & Super Administrators",
    accent: "border-indigo-400/30 bg-indigo-500/10 text-indigo-300",
    features: [
      "Centralized control over client organizations, individuals, trainers & programmes",
      "Assign programmes, send email/WhatsApp/portal invitations, and manage finance",
      "Preview organization and learner workspaces in read-only audit mode",
      "Configure company letterhead, bank details, and AI teaching assistants",
    ],
    canSignUp: true,
  },
] as const;

export function PortalsPage() {
  const [openFaq, setOpenFaq] = useState<number | null>(0);

  return (
    <div>
      {/* Hero */}
      <section className="border-b border-[#d4a857]/20 bg-gradient-to-b from-[#0a1b2e] to-[#06101c] py-14 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#d4a857]">
              Digital Competence Platform
            </p>
            <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-[#f0d49a] sm:text-4xl lg:text-5xl">
              Role-based portals for complete training governance
            </h1>
            <p className="mt-4 text-base leading-7 text-[#b3c8de]">
              QICTPL combines expert training delivery with a dedicated cloud
              platform — eliminating scattered spreadsheets, missing attendance
              sheets, and last-minute certificate hunts before NABL assessments.
            </p>
          </div>
        </div>
      </section>

      {/* 4 Portals */}
      <section className="border-b border-white/10 bg-[#06101c] py-14 sm:py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-6 lg:grid-cols-2">
            {PORTAL_DETAILS.map((portal) => (
              <article
                key={portal.role}
                className="flex flex-col rounded-2xl border border-[#d4a857]/20 bg-[#0d1c30] p-6"
              >
                <div className="flex items-start gap-3.5">
                  <span
                    className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border text-xs font-extrabold ${portal.accent}`}
                  >
                    {portal.mark}
                  </span>
                  <div>
                    <h2 className="text-lg font-bold text-[#f0d49a]">
                      {portal.title}
                    </h2>
                    <p className="mt-0.5 text-xs text-[#93a9c2]">
                      {portal.subtitle}
                    </p>
                  </div>
                </div>

                <ul className="mt-5 flex-1 space-y-2.5 text-sm leading-6 text-[#b3c8de]">
                  {portal.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-2.5">
                      <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-[#d4a857]" />
                      <span>{feat}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-6 flex flex-wrap gap-3 border-t border-white/10 pt-4">
                  <Link
                    to={`/login/${portal.role}`}
                    className="rounded-xl bg-[#1f5f8b] px-4 py-2.5 text-xs font-bold text-white transition hover:bg-[#2874a8]"
                  >
                    Sign In →
                  </Link>
                  {portal.canSignUp ? (
                    <Link
                      to={`/login/${portal.role}?mode=signup`}
                      className="rounded-xl border border-[#d4a857]/35 bg-[#d4a857]/12 px-4 py-2.5 text-xs font-bold text-[#f0d9a0] transition hover:bg-[#d4a857]/20"
                    >
                      Create Account
                    </Link>
                  ) : (
                    <Link
                      to="/contact"
                      className="rounded-xl border border-white/15 bg-white/[0.04] px-4 py-2.5 text-xs font-semibold text-[#c2d4e8] transition hover:bg-white/10"
                    >
                      Request Trainer Access
                    </Link>
                  )}
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* FAQs */}
      <section className="bg-[#081524] py-14 sm:py-16">
        <div className="mx-auto max-w-4xl px-4 sm:px-6 lg:px-8">
          <div className="text-center">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#d4a857]">
              Frequently Asked Questions
            </p>
            <h2 className="mt-2 text-2xl font-extrabold text-[#f0d49a] sm:text-3xl">
              Common questions from labs &amp; learners
            </h2>
          </div>

          <div className="mt-8 space-y-3">
            {FAQ_ITEMS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div
                  key={item.q}
                  className="overflow-hidden rounded-2xl border border-white/10 bg-[#0f2036]"
                >
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="flex w-full items-center justify-between gap-4 px-5 py-4 text-left"
                  >
                    <span className="text-sm font-bold text-[#f0d49a] sm:text-base">
                      {item.q}
                    </span>
                    <span className="shrink-0 text-lg font-bold text-[#d4a857]">
                      {isOpen ? "−" : "+"}
                    </span>
                  </button>
                  {isOpen ? (
                    <div className="border-t border-white/10 px-5 py-4 text-sm leading-6 text-[#a9bdd4]">
                      {item.a}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        </div>
      </section>
    </div>
  );
}
