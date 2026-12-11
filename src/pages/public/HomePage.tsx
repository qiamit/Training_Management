import { Link } from "react-router-dom";
import { BRAND, brandMapsUrl } from "@/lib/brand";
import {
  LIFECYCLE_STEPS,
  LOGIN_OPTIONS,
  SECTORS_SERVED,
  SERVICES_LIST,
  STANDARDS_LIST,
} from "./site-data";

export function HomePage() {
  return (
    <div>
      {/* Executive Hero */}
      <section className="relative overflow-hidden border-b border-[#d4a857]/18 bg-gradient-to-b from-[#071525] via-[#0c1e33] to-[#06101c]">
        <div
          className="pointer-events-none absolute inset-0 opacity-60"
          style={{
            backgroundImage:
              "radial-gradient(ellipse 65% 50% at 50% 0%, rgba(212,168,87,0.18), transparent 65%), radial-gradient(ellipse 45% 40% at 85% 30%, rgba(31,95,139,0.22), transparent 65%)",
          }}
          aria-hidden="true"
        />
        <div className="relative mx-auto max-w-7xl px-4 py-14 sm:px-6 sm:py-20 lg:px-8 lg:py-24">
          <div className="mx-auto max-w-4xl text-center">
            <span className="inline-flex items-center gap-2 rounded-full border border-[#d4a857]/35 bg-[#d4a857]/12 px-4 py-1.5 text-xs font-bold tracking-wide text-[#f0d9a0]">
              {BRAND.legalName}
            </span>
            <h1 className="mt-6 bg-gradient-to-r from-[#f5dfa9] via-[#fff2cf] to-[#98ccf0] bg-clip-text text-3xl font-extrabold leading-tight tracking-tight text-transparent sm:text-5xl lg:text-6xl">
              Train for standards. Prove competence. Stay audit-ready.
            </h1>
            <p className="mx-auto mt-5 max-w-3xl text-base leading-7 text-[#b3c8de] sm:text-lg">
              India&apos;s dedicated laboratory compliance &amp; technical training
              partner for <strong className="text-[#f0d49a]">ISO/IEC 17025</strong>,{" "}
              <strong className="text-[#f0d49a]">ISO/IEC 17043</strong>,{" "}
              <strong className="text-[#f0d49a]">ISO 15189</strong>, and{" "}
              <strong className="text-[#f0d49a]">NABL</strong> readiness — backed
              by a complete digital training management platform from yearly
              planning to verified certificates.
            </p>

            <div className="mt-8 flex flex-wrap items-center justify-center gap-3.5">
              <Link
                to="/trainings"
                className="inline-flex min-h-12 items-center justify-center rounded-xl bg-[#1f5f8b] px-6 py-3 text-sm font-bold text-white shadow-[0_10px_28px_rgba(31,95,139,0.38)] transition hover:bg-[#2874a8]"
              >
                View Upcoming Trainings →
              </Link>
              <Link
                to="/services"
                className="inline-flex min-h-12 items-center justify-center rounded-xl border border-[#d4a857]/40 bg-[#d4a857]/12 px-6 py-3 text-sm font-bold text-[#f0d9a0] transition hover:border-[#d4a857]/65 hover:bg-[#d4a857]/20"
              >
                Explore 10 Services
              </Link>
              <Link
                to="/contact"
                className="inline-flex min-h-12 items-center justify-center rounded-xl border border-white/15 bg-white/[0.05] px-6 py-3 text-sm font-semibold text-[#d2e2f2] transition hover:bg-white/10"
              >
                Request Training / Audit
              </Link>
            </div>
          </div>

          {/* Trust Stats Strip */}
          <div className="mt-14 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
            {[
              { label: "Core Services", value: "10+", sub: "Training, Audits & QMS" },
              { label: "ISO Standards", value: "6+", sub: "17025 · 17043 · 15189 · 9001" },
              { label: "Delivery Modes", value: "3 Ways", sub: "Online · On-Site · Blended" },
              { label: "Digital Portals", value: "4 Roles", sub: "Org · Learner · Trainer · QI" },
            ].map((stat) => (
              <div
                key={stat.label}
                className="rounded-2xl border border-[#d4a857]/20 bg-[#0d1c30]/85 px-4 py-4 text-center backdrop-blur-sm"
              >
                <p className="text-2xl font-extrabold text-[#f0d49a] sm:text-3xl">
                  {stat.value}
                </p>
                <p className="mt-1 text-xs font-bold uppercase tracking-wider text-[#d4a857]">
                  {stat.label}
                </p>
                <p className="mt-0.5 text-xs text-[#93a9c2]">{stat.sub}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Managed Training Lifecycle (01-06) */}
      <section className="border-b border-white/10 bg-[#081524] py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#d4a857]">
              Managed Training Lifecycle
            </p>
            <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-[#f0d49a] sm:text-3xl">
              From annual training plan to audit-ready evidence
            </h2>
            <p className="mt-3 text-sm leading-6 text-[#a9bdd4] sm:text-base">
              QICTPL manages the complete competence-development cycle for your
              laboratory — planning requirements, coordinating expert delivery,
              measuring effectiveness, and maintaining reliable compliance records.
            </p>
          </div>

          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {LIFECYCLE_STEPS.map((item) => (
              <article
                key={item.step}
                className="group rounded-2xl border border-[#d4a857]/18 bg-[#0f2036]/90 p-5 transition hover:-translate-y-0.5 hover:border-[#d4a857]/45 hover:bg-[#132842]"
              >
                <div className="flex items-start gap-3.5">
                  <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[#1f5f8b] text-xs font-extrabold text-white ring-1 ring-[#d4a857]/40">
                    {item.step}
                  </span>
                  <div>
                    <h3 className="text-base font-bold text-[#f0d49a]">
                      {item.title}
                    </h3>
                    <p className="mt-2 text-sm leading-6 text-[#9eb4cc]">
                      {item.body}
                    </p>
                  </div>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Featured Services Preview */}
      <section className="border-b border-white/10 bg-[#06101c] py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-end">
            <div className="max-w-2xl">
              <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#d4a857]">
                What We Deliver
              </p>
              <h2 className="mt-2 text-2xl font-extrabold tracking-tight text-[#f0d49a] sm:text-3xl">
                Specialized training, internal audits &amp; QMS coaching
              </h2>
              <p className="mt-2 text-sm leading-6 text-[#a9bdd4]">
                Every service is built specifically for testing, calibration, PT,
                and industrial QC laboratories.
              </p>
            </div>
            <Link
              to="/services"
              className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-[#d4a857]/40 bg-[#d4a857]/12 px-4 py-2.5 text-sm font-bold text-[#f0d9a0] transition hover:bg-[#d4a857]/20"
            >
              View All 10 Services →
            </Link>
          </div>

          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {SERVICES_LIST.slice(0, 6).map((svc) => (
              <div
                key={svc.code}
                className="flex flex-col rounded-2xl border border-white/10 bg-[#0d1c30]/80 p-5 transition hover:border-[#d4a857]/35"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[#1f5f8b] text-xs font-bold text-white">
                    {svc.code}
                  </span>
                  <span className="rounded-full border border-[#d4a857]/30 bg-[#d4a857]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#f0d9a0]">
                    {svc.category}
                  </span>
                </div>
                <h3 className="mt-3.5 text-base font-bold text-[#f0d49a]">
                  {svc.title}
                </h3>
                <p className="mt-2 flex-1 text-sm leading-6 text-[#9eb4cc]">
                  {svc.summary}
                </p>
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {svc.standards.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-md bg-white/[0.05] px-2 py-0.5 text-[11px] font-medium text-[#b5cae0]"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Standards & Sectors Split */}
      <section className="border-b border-white/10 bg-[#091728] py-16 sm:py-20">
        <div className="mx-auto grid max-w-7xl gap-10 px-4 sm:px-6 lg:grid-cols-2 lg:px-8">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#d4a857]">
              Standards Coverage
            </p>
            <h2 className="mt-2 text-2xl font-extrabold text-[#f0d49a]">
              Aligned to global accreditation frameworks
            </h2>
            <p className="mt-2 text-sm leading-6 text-[#a9bdd4]">
              Our training curricula, internal audit checklists, and competence
              evaluations map clause-by-clause to international standards.
            </p>
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              {STANDARDS_LIST.map((std) => (
                <div
                  key={std.code}
                  className="rounded-xl border border-[#d4a857]/20 bg-[#0e2138] p-4"
                >
                  <p className="text-sm font-extrabold text-[#f0d49a]">
                    {std.code}
                  </p>
                  <p className="mt-1 text-xs font-medium text-[#9eb4cc]">
                    {std.title}
                  </p>
                </div>
              ))}
            </div>
            <Link
              to="/standards"
              className="mt-5 inline-flex text-sm font-bold text-[#8ac2ea] hover:text-[#f0d49a]"
            >
              Read full Standards &amp; Audit Readiness guide →
            </Link>
          </div>

          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#d4a857]">
              Who We Serve
            </p>
            <h2 className="mt-2 text-2xl font-extrabold text-[#f0d49a]">
              Built for laboratories, plants &amp; QA teams
            </h2>
            <p className="mt-2 text-sm leading-6 text-[#a9bdd4]">
              Whether you operate an accredited testing facility, calibration
              lab, PT scheme, or industrial plant QC lab, QICTPL scales to your
              team.
            </p>
            <div className="mt-6 grid gap-3 sm:grid-cols-2">
              {SECTORS_SERVED.map((sector) => (
                <div
                  key={sector.title}
                  className="rounded-xl border border-white/10 bg-[#0d1d31] p-4"
                >
                  <h3 className="text-sm font-bold text-[#f0d49a]">
                    {sector.title}
                  </h3>
                  <p className="mt-1 text-xs leading-5 text-[#9eb4cc]">
                    {sector.body}
                  </p>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* Portal Quick Access Cards */}
      <section className="border-b border-white/10 bg-[#06101c] py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-3xl text-center">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#d4a857]">
              Digital Training Platform
            </p>
            <h2 className="mt-2 text-2xl font-extrabold text-[#f0d49a] sm:text-3xl">
              One unified platform for every stakeholder
            </h2>
            <p className="mt-2 text-sm leading-6 text-[#a9bdd4]">
              Sign in to your role-based workspace to manage training plans,
              join sessions, submit evaluations, and download certificates.
            </p>
          </div>

          <div className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {LOGIN_OPTIONS.map((opt) => (
              <Link
                key={opt.role}
                to={`/login/${opt.role}`}
                className="group flex flex-col rounded-2xl border border-[#d4a857]/20 bg-[#0d1c30] p-5 transition hover:-translate-y-0.5 hover:border-[#d4a857]/55 hover:bg-[#132740]"
              >
                <span
                  className={`inline-flex h-11 w-11 items-center justify-center rounded-xl text-xs font-extrabold ring-1 ${opt.markClass}`}
                >
                  {opt.mark}
                </span>
                <h3 className="mt-4 text-base font-bold text-[#f0d49a]">
                  {opt.label}
                </h3>
                <p className="mt-1.5 flex-1 text-xs leading-5 text-[#9eb4cc]">
                  {opt.hint}
                </p>
                <span className="mt-4 text-xs font-bold text-[#8ac2ea] group-hover:text-[#f0d49a]">
                  Open Portal →
                </span>
              </Link>
            ))}
          </div>

          <div className="mt-8 text-center">
            <Link
              to="/portals"
              className="text-sm font-semibold text-[#d4a857] hover:text-[#f0d49a]"
            >
              Learn how each portal works &amp; view FAQs →
            </Link>
          </div>
        </div>
      </section>

      {/* Bottom Contact CTA */}
      <section className="bg-gradient-to-r from-[#0c1f35] via-[#122b47] to-[#0c1f35] py-14">
        <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-6 px-4 text-center sm:px-6 lg:flex-row lg:text-left">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#d4a857]">
              Ready for Your Next Assessment?
            </p>
            <h2 className="mt-1.5 text-2xl font-extrabold text-[#f0d49a]">
              Plan your laboratory&apos;s annual training or internal audit with QICTPL
            </h2>
            <p className="mt-2 text-sm text-[#b3c8de]">
              Headquartered at Siltara Industrial Area, Raipur — delivering
              online &amp; on-site across India.
            </p>
          </div>
          <div className="flex shrink-0 flex-wrap justify-center gap-3">
            <Link
              to="/contact"
              className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[#1f5f8b] px-5 py-2.5 text-sm font-bold text-white shadow-lg transition hover:bg-[#2874a8]"
            >
              Contact Us
            </Link>
            <a
              href={brandMapsUrl()}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-[#d4a857]/35 bg-[#d4a857]/12 px-5 py-2.5 text-sm font-bold text-[#f0d9a0] transition hover:bg-[#d4a857]/20"
            >
              Office Map ↗
            </a>
          </div>
        </div>
      </section>
    </div>
  );
}
