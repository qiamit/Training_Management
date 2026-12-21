import { useState } from "react";
import { Link } from "react-router-dom";
import { PageShell, PanelHeading, TabPanel } from "./PageTabs";
import { useFitLayout, usePageTab } from "./page-tabs-hooks";
import { STANDARDS_LIST } from "./site-data";

type Standard = (typeof STANDARDS_LIST)[number];

const STANDARDS_TABS = [
  { id: "standards", label: "Standards" },
  { id: "audit-readiness", label: "Audit Readiness" },
] as const;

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

function StandardCard({ std }: { std: Standard }) {
  return (
    <article className="flex flex-col rounded-2xl border border-line bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-lg font-extrabold text-ink">{std.code}</span>
        <span className="rounded-full border border-line bg-accent/10 px-3 py-0.5 text-[11px] font-bold text-ink">
          {std.badge}
        </span>
      </div>
      <h2 className="mt-1 text-sm font-semibold text-accent-ink">{std.title}</h2>

      <div className="mt-3 grid flex-1 gap-4 lg:grid-cols-2 lg:gap-5">
        <p className="text-sm leading-6 text-ink-2">{std.overview}</p>
        <div className="rounded-xl border border-line bg-surface-alt p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-accent">
            Core Modules &amp; Clause Focus
          </p>
          <ul className="mt-2.5 space-y-1.5 text-xs leading-5 text-ink-2">
            {std.keyTopics.map((topic) => (
              <li key={topic} className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                <span>{topic}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </article>
  );
}

export function StandardsPage() {
  const [tab, setTab] = usePageTab(STANDARDS_TABS);
  const { fit } = useFitLayout();
  const [selectedCode, setSelectedCode] = useState<string>(
    STANDARDS_LIST[0].code,
  );
  const currentStandard =
    STANDARDS_LIST.find((std) => std.code === selectedCode) ??
    STANDARDS_LIST[0];

  return (
    <PageShell
      eyebrow="Standards & Compliance"
      title={<>International standards &amp; NABL accreditation readiness</>}
      tabs={STANDARDS_TABS}
      active={tab}
      onChange={setTab}
      label="Standards page sections"
    >
      {/* Standards */}
      <TabPanel id="standards" active={tab} fill>
        <p className="max-w-4xl text-sm leading-6 text-ink-2">
          Explore the ISO/IEC standards, metrology frameworks, and accreditation
          guidelines supported by QICTPL&apos;s faculty, auditors, and digital
          competence platform.
        </p>

        {fit ? (
          /* Desktop fit layout: standards list + selected standard detail */
          <div className="mt-4 grid min-h-0 flex-1 grid-cols-[21rem_1fr] gap-5">
            <ul
              className="min-h-0 space-y-1 overflow-y-auto rounded-2xl border border-line bg-surface-alt p-1.5"
              aria-label="Standards"
            >
              {STANDARDS_LIST.map((std) => {
                const active = std.code === currentStandard.code;
                return (
                  <li key={std.code}>
                    <button
                      type="button"
                      aria-current={active ? "true" : undefined}
                      onClick={() => setSelectedCode(std.code)}
                      className={`block w-full rounded-xl px-3 py-2 text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent ${
                        active ? "bg-white shadow-sm" : "hover:bg-white/60"
                      }`}
                    >
                      <span
                        className={`block truncate text-sm font-bold ${
                          active ? "text-ink" : "text-ink-2"
                        }`}
                      >
                        {std.code}
                      </span>
                      <span className="block truncate text-xs text-ink-2">
                        {std.title}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="min-h-0 overflow-y-auto">
              <StandardCard std={currentStandard} />
            </div>
          </div>
        ) : (
          /* Mobile / scrolling layout: every standard card */
          <div className="mt-6 grid gap-5">
            {STANDARDS_LIST.map((std) => (
              <StandardCard key={std.code} std={std} />
            ))}
          </div>
        )}
      </TabPanel>

      {/* Audit Readiness Mapping */}
      <TabPanel id="audit-readiness" active={tab} alt center>
        <PanelHeading
          className="max-w-3xl"
          eyebrow="Audit Readiness Evidence"
          title={
            <>How QICTPL satisfies NABL &amp; accreditation assessor checks</>
          }
        />
        <div className="mt-5 grid gap-3 md:grid-cols-2">
          {AUDIT_EVIDENCE_ITEMS.map((item) => (
            <div
              key={item.clause}
              className="rounded-2xl border border-line bg-white p-4"
            >
              <p className="text-xs font-bold text-accent">{item.clause}</p>
              <h3 className="mt-1 text-base font-bold text-ink">
                {item.requirement}
              </h3>
              <p className="mt-1.5 text-sm leading-6 text-ink-2">
                {item.howQiHelps}
              </p>
            </div>
          ))}
        </div>

        <div className="mt-6 flex flex-wrap gap-3">
          <Link
            to="/trainings"
            className="rounded-xl bg-accent px-5 py-2.5 text-sm font-bold text-white hover:bg-accent-hover"
          >
            Browse Training Calendar →
          </Link>
          <Link
            to="/contact"
            className="rounded-xl border border-accent bg-accent/10 px-5 py-2.5 text-sm font-bold text-ink hover:bg-accent/15"
          >
            Book a Gap Assessment / Internal Audit
          </Link>
        </div>
      </TabPanel>
    </PageShell>
  );
}
