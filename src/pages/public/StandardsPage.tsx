import { Link } from "react-router-dom";
import { STANDARDS_LIST } from "./site-data";

const AUDIT_EVIDENCE_ITEMS = [
  {
    clause: "ISO/IEC 17025 Cl. 6.2.2 & 6.2.5",
    requirement: "Competence Requirements & Personnel Records",
    howQiHelps:
      "Every trainee profile maintains qualification, experience, skills, completed trainings, and downloadable certificates in one auditable history.",
  },
  {
    clause: "ISO/IEC 17025 Cl. 6.2.5(d) & (f)",
    requirement: "Training Effectiveness Monitoring",
    howQiHelps:
      "QICTPL runs formal post-training question papers, scoring, and documented effectiveness ratings (Effective / Partial / Not Effective) per trainee.",
  },
  {
    clause: "ISO/IEC 17025 Cl. 7.6 & NABL 141",
    requirement: "Evaluation of Measurement Uncertainty",
    howQiHelps:
      "Practical GUM-based workshops equip analysts to construct, verify, and defend uncertainty budgets during technical assessor interviews.",
  },
  {
    clause: "ISO/IEC 17025 Cl. 8.8",
    requirement: "Independent Internal Audits",
    howQiHelps:
      "Our qualified external internal auditors perform impartial clause-by-clause and vertical audits with actionable RCA & CAPA follow-up.",
  },
];

export function StandardsPage() {
  return (
    <div>
      {/* Header */}
      <section className="border-b border-[#d4a857]/20 bg-gradient-to-b from-[#0a1b2e] to-[#06101c] py-14 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#d4a857]">
              Standards &amp; Compliance
            </p>
            <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-[#f0d49a] sm:text-4xl lg:text-5xl">
              International standards &amp; NABL accreditation readiness
            </h1>
            <p className="mt-4 text-base leading-7 text-[#b3c8de]">
              Explore the ISO/IEC standards, metrology frameworks, and
              accreditation guidelines supported by QICTPL&apos;s faculty,
              auditors, and digital competence platform.
            </p>
          </div>
        </div>
      </section>

      {/* Standards Grid */}
      <section className="border-b border-white/10 bg-[#06101c] py-14 sm:py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-6 lg:grid-cols-2">
            {STANDARDS_LIST.map((std) => (
              <article
                key={std.code}
                className="flex flex-col rounded-2xl border border-[#d4a857]/20 bg-[#0d1c30] p-6"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-lg font-extrabold text-[#f0d49a]">
                    {std.code}
                  </span>
                  <span className="rounded-full border border-[#d4a857]/35 bg-[#d4a857]/12 px-3 py-0.5 text-[11px] font-bold text-[#f0d9a0]">
                    {std.badge}
                  </span>
                </div>
                <h2 className="mt-1 text-sm font-semibold text-[#8ac2ea]">
                  {std.title}
                </h2>
                <p className="mt-3 text-sm leading-6 text-[#b3c8de]">
                  {std.overview}
                </p>

                <div className="mt-4 flex-1 rounded-xl border border-white/10 bg-[#081525] p-4">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#d4a857]">
                    Core Modules &amp; Clause Focus
                  </p>
                  <ul className="mt-2.5 space-y-2 text-xs leading-5 text-[#a9bdd4]">
                    {std.keyTopics.map((topic) => (
                      <li key={topic} className="flex items-start gap-2">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#d4a857]" />
                        <span>{topic}</span>
                      </li>
                    ))}
                  </ul>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Audit Readiness Mapping */}
      <section className="bg-[#081524] py-14 sm:py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#d4a857]">
              Audit Readiness Evidence
            </p>
            <h2 className="mt-2 text-2xl font-extrabold text-[#f0d49a] sm:text-3xl">
              How QICTPL satisfies NABL &amp; accreditation assessor checks
            </h2>
          </div>

          <div className="mt-8 grid gap-4 md:grid-cols-2">
            {AUDIT_EVIDENCE_ITEMS.map((item) => (
              <div
                key={item.clause}
                className="rounded-2xl border border-white/10 bg-[#0f2036] p-5"
              >
                <p className="text-xs font-bold text-[#d4a857]">{item.clause}</p>
                <h3 className="mt-1 text-base font-bold text-[#f0d49a]">
                  {item.requirement}
                </h3>
                <p className="mt-2 text-sm leading-6 text-[#a9bdd4]">
                  {item.howQiHelps}
                </p>
              </div>
            ))}
          </div>

          <div className="mt-10 flex flex-wrap gap-3">
            <Link
              to="/trainings"
              className="rounded-xl bg-[#1f5f8b] px-5 py-3 text-sm font-bold text-white hover:bg-[#2874a8]"
            >
              Browse Training Calendar →
            </Link>
            <Link
              to="/contact"
              className="rounded-xl border border-[#d4a857]/40 bg-[#d4a857]/12 px-5 py-3 text-sm font-bold text-[#f0d9a0] hover:bg-[#d4a857]/20"
            >
              Book a Gap Assessment / Internal Audit
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
