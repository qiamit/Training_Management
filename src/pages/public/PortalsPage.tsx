import { useState } from "react";
import { Link } from "react-router-dom";
import { PageShell, PanelHeading, TabPanel } from "./PageTabs";
import { useFitLayout, usePageTab } from "./page-tabs-hooks";
import { FAQ_ITEMS } from "./site-data";

const PORTALS_TABS = [
  { id: "portals", label: "Portals" },
  { id: "faq", label: "FAQ" },
] as const;

const PORTAL_DETAILS = [
  {
    role: "organization",
    mark: "OR",
    title: "Organization Portal",
    subtitle: "For Testing Labs, Calibration Labs, PT Providers & Plants",
    accent: "border-emerald-400/30 bg-emerald-500/10 text-emerald-700",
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
    accent: "border-amber-400/30 bg-amber-500/10 text-amber-700",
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
    accent: "border-sky-400/30 bg-sky-500/10 text-sky-700",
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
    accent: "border-indigo-400/30 bg-indigo-500/10 text-indigo-700",
    features: [
      "Centralized control over client organizations, individuals, trainers & programmes",
      "Assign programmes, send email/WhatsApp/portal invitations, and manage finance",
      "Preview organization and learner workspaces in read-only audit mode",
      "Configure company letterhead, bank details, and AI teaching assistants",
    ],
    canSignUp: true,
  },
] as const;

type PortalDetail = (typeof PORTAL_DETAILS)[number];

function PortalActions({ portal }: { portal: PortalDetail }) {
  return (
    <div className="flex flex-wrap gap-3 border-t border-line pt-4">
      <Link
        to={`/login/${portal.role}`}
        className="rounded-xl bg-accent px-4 py-2.5 text-xs font-bold text-white transition hover:bg-accent-hover"
      >
        Sign In →
      </Link>
      {portal.canSignUp ? (
        <Link
          to={`/login/${portal.role}?mode=signup`}
          className="rounded-xl border border-line bg-accent/10 px-4 py-2.5 text-xs font-bold text-ink transition hover:bg-accent/15"
        >
          Create Account
        </Link>
      ) : (
        <Link
          to="/contact"
          className="rounded-xl border border-line bg-white px-4 py-2.5 text-xs font-semibold text-ink-2 transition hover:bg-surface-alt"
        >
          Request Trainer Access
        </Link>
      )}
    </div>
  );
}

function PortalFeatures({
  portal,
  className,
}: {
  portal: PortalDetail;
  className: string;
}) {
  return (
    <ul className={`text-sm leading-6 text-ink-2 ${className}`}>
      {portal.features.map((feat) => (
        <li key={feat} className="flex items-start gap-2.5">
          <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
          <span>{feat}</span>
        </li>
      ))}
    </ul>
  );
}

export function PortalsPage() {
  const [tab, setTab] = usePageTab(PORTALS_TABS);
  const { fit } = useFitLayout();
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [selectedRole, setSelectedRole] = useState<PortalDetail["role"]>(
    PORTAL_DETAILS[0].role,
  );
  const currentPortal =
    PORTAL_DETAILS.find((portal) => portal.role === selectedRole) ??
    PORTAL_DETAILS[0];

  return (
    <PageShell
      eyebrow="Digital Competence Platform"
      title="Role-based portals for complete training governance"
      tabs={PORTALS_TABS}
      active={tab}
      onChange={setTab}
      label="Portals page sections"
    >
      {/* 4 Portals */}
      <TabPanel id="portals" active={tab} center>
        <p className="max-w-5xl text-sm leading-6 text-ink-2">
          QICTPL combines expert training delivery with a dedicated cloud
          platform — eliminating scattered spreadsheets, missing attendance
          sheets, and last-minute certificate hunts before NABL assessments.
        </p>

        {fit ? (
          /* Desktop fit layout: portal selector + selected portal detail */
          <>
            <div
              className="mt-4 grid grid-cols-4 gap-3"
              role="group"
              aria-label="Choose a portal"
            >
              {PORTAL_DETAILS.map((portal) => {
                const active = portal.role === currentPortal.role;
                return (
                  <button
                    key={portal.role}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setSelectedRole(portal.role)}
                    className={`flex items-start gap-3 rounded-2xl border p-3.5 text-left transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent ${
                      active
                        ? "border-accent bg-white shadow-card"
                        : "border-line bg-surface-alt hover:bg-white"
                    }`}
                  >
                    <span
                      className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border text-xs font-extrabold ${portal.accent}`}
                    >
                      {portal.mark}
                    </span>
                    <span className="min-w-0">
                      <span className="block text-sm font-bold text-ink">
                        {portal.title}
                      </span>
                      <span className="mt-0.5 block text-xs leading-4 text-ink-2">
                        {portal.subtitle}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>

            <article
              className="mt-4 rounded-2xl border border-line bg-white p-5"
              aria-live="polite"
            >
              <h2 className="text-lg font-bold text-ink">
                {currentPortal.title}
              </h2>
              <p className="mt-0.5 text-xs text-ink-2">
                {currentPortal.subtitle}
              </p>
              <PortalFeatures
                portal={currentPortal}
                className="mb-4 mt-4 grid grid-cols-2 gap-x-8 gap-y-2"
              />
              <PortalActions portal={currentPortal} />
            </article>
          </>
        ) : (
          /* Mobile / scrolling layout: every portal card */
          <div className="mt-6 grid gap-5 md:grid-cols-2">
            {PORTAL_DETAILS.map((portal) => (
              <article
                key={portal.role}
                className="flex flex-col rounded-2xl border border-line bg-white p-5"
              >
                <div className="flex items-start gap-3.5">
                  <span
                    className={`inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border text-xs font-extrabold ${portal.accent}`}
                  >
                    {portal.mark}
                  </span>
                  <div>
                    <h2 className="text-lg font-bold text-ink">
                      {portal.title}
                    </h2>
                    <p className="mt-0.5 text-xs text-ink-2">
                      {portal.subtitle}
                    </p>
                  </div>
                </div>
                <PortalFeatures
                  portal={portal}
                  className="mb-5 mt-5 flex-1 space-y-2.5"
                />
                <PortalActions portal={portal} />
              </article>
            ))}
          </div>
        )}
      </TabPanel>

      {/* FAQs */}
      <TabPanel id="faq" active={tab} alt center innerClassName="lg:max-w-4xl">
        <PanelHeading
          className="text-center"
          eyebrow="Frequently Asked Questions"
          title={<>Common questions from labs &amp; learners</>}
        />

        <div className="mt-5 space-y-2">
          {FAQ_ITEMS.map((item, idx) => {
            const isOpen = openFaq === idx;
            return (
              <div
                key={item.q}
                className="overflow-hidden rounded-2xl border border-line bg-white"
              >
                <button
                  type="button"
                  aria-expanded={isOpen}
                  onClick={() => setOpenFaq(isOpen ? null : idx)}
                  className="flex w-full items-center justify-between gap-4 px-5 py-3 text-left focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-accent"
                >
                  <span className="text-sm font-bold text-ink">{item.q}</span>
                  <span className="shrink-0 text-lg font-bold leading-none text-accent">
                    {isOpen ? "−" : "+"}
                  </span>
                </button>
                {isOpen ? (
                  <div className="border-t border-line px-5 py-3 text-[13px] leading-5 text-ink-2">
                    {item.a}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
      </TabPanel>
    </PageShell>
  );
}
