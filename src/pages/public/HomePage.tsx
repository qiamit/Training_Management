import { Link } from "react-router-dom";
import { InfoHint } from "@/components/info-hint";
import { BRAND, brandMapsUrl } from "@/lib/brand";
import { PageShell, PanelHeading, TabPanel } from "./PageTabs";
import { usePageTab } from "./page-tabs-hooks";
import {
  LIFECYCLE_STEPS,
  LOGIN_OPTIONS,
  SECTORS_SERVED,
  SERVICES_LIST,
  STANDARDS_LIST,
} from "./site-data";

const HOME_TABS = [
  { id: "overview", label: "Overview" },
  { id: "how-it-works", label: "How It Works" },
  { id: "services", label: "Services" },
  { id: "standards", label: "Standards" },
  { id: "who-we-serve", label: "Who We Serve" },
  { id: "portals", label: "Portals" },
  { id: "get-started", label: "Get Started" },
] as const;

const HERO_STATS = [
  { label: "Core Services", value: "10+", sub: "Training, Audits & QMS" },
  { label: "ISO Standards", value: "6+", sub: "17025 · 17043 · 15189 · 9001" },
  { label: "Delivery Modes", value: "3 Ways", sub: "Online · On-Site · Blended" },
  { label: "Digital Portals", value: "4 Roles", sub: "Org · Learner · Trainer · QI" },
];

export function HomePage() {
  const [tab, setTab] = usePageTab(HOME_TABS);

  return (
    <PageShell
      tabs={HOME_TABS}
      active={tab}
      onChange={setTab}
      label="Home page sections"
    >
      {/* Executive Hero + Trust Stats */}
      <TabPanel
        id="overview"
        active={tab}
        center
        className="relative bg-gradient-to-b from-surface-alt via-surface-alt to-white"
        innerClassName="relative"
      >
        <div
          className="pointer-events-none absolute inset-0 opacity-60"
          style={{
            backgroundImage:
              "radial-gradient(ellipse 65% 50% at 50% 0%, rgba(0,113,227,0.10), transparent 65%), radial-gradient(ellipse 45% 40% at 85% 30%, rgba(66,161,255,0.10), transparent 65%)",
          }}
          aria-hidden="true"
        />
        <div className="relative mx-auto max-w-4xl text-center">
          <span className="inline-flex items-center gap-2 rounded-full border border-line bg-accent/10 px-4 py-1.5 text-xs font-bold tracking-wide text-ink">
            {BRAND.legalName}
          </span>
          <h1 className="mt-4 text-3xl font-extrabold leading-tight tracking-tight text-ink sm:text-5xl">
            Train for Standards. Prove Competence. Stay Audit-Ready.
          </h1>
          <p className="mx-auto mt-4 max-w-3xl text-base leading-7 text-ink-2">
            India&apos;s dedicated laboratory compliance &amp; technical training
            partner for <strong className="text-ink">ISO/IEC 17025</strong>,{" "}
            <strong className="text-ink">ISO/IEC 17043</strong>,{" "}
            <strong className="text-ink">ISO 15189</strong>, and{" "}
            <strong className="text-ink">NABL</strong> readiness — backed by a
            complete digital training management platform from yearly planning
            to verified certificates.
          </p>

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3.5">
            <Link
              to="/trainings"
              className="inline-flex min-h-11 items-center justify-center rounded-xl bg-accent px-6 py-2.5 text-sm font-bold text-white shadow-card transition hover:bg-accent-hover"
            >
              View Upcoming Trainings →
            </Link>
            <Link
              to="/services"
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-accent bg-accent/10 px-6 py-2.5 text-sm font-bold text-ink transition hover:bg-accent/15"
            >
              Explore 10 Services
            </Link>
            <Link
              to="/contact"
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-line bg-white px-6 py-2.5 text-sm font-semibold text-ink-2 transition hover:bg-surface-alt"
            >
              Request Training / Audit
            </Link>
          </div>
        </div>

        <div className="relative mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4 sm:gap-4">
          {HERO_STATS.map((stat) => (
            <div
              key={stat.label}
              className="rounded-2xl border border-line bg-white px-4 py-3 text-center"
            >
              <p className="text-2xl font-extrabold text-ink">{stat.value}</p>
              <p className="mt-0.5 text-xs font-bold uppercase tracking-wider text-accent">
                {stat.label}
              </p>
              <p className="mt-0.5 text-xs text-ink-2">{stat.sub}</p>
            </div>
          ))}
        </div>
      </TabPanel>

      {/* Managed Training Lifecycle (01-06) */}
      <TabPanel id="how-it-works" active={tab} alt center>
        <PanelHeading
          className="mx-auto max-w-3xl text-center"
          eyebrow="Managed Training Lifecycle"
          title="From Annual Training Plan to Audit-Ready Evidence"
          hintLabel="About the training lifecycle"
        >
          QICTPL manages the complete competence-development cycle for your
          laboratory — planning requirements, coordinating expert delivery,
          measuring effectiveness, and maintaining reliable compliance records.
        </PanelHeading>

        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {LIFECYCLE_STEPS.map((item) => (
            <article
              key={item.step}
              className="rounded-2xl border border-line bg-white p-4"
            >
              <div className="flex items-start gap-3.5">
                <span className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent text-xs font-extrabold text-white">
                  {item.step}
                </span>
                <div>
                  <h3 className="text-base font-bold text-ink">{item.title}</h3>
                  <p className="mt-1.5 text-[13px] leading-5 text-ink-2">
                    {item.body}
                  </p>
                </div>
              </div>
            </article>
          ))}
        </div>
      </TabPanel>

      {/* Featured Services Preview */}
      <TabPanel id="services" active={tab} center>
        <div className="flex flex-col items-start justify-between gap-4 sm:flex-row sm:items-end">
          <PanelHeading
            className="max-w-2xl"
            eyebrow="What We Deliver"
            title={<>Specialized Training, Internal Audits &amp; QMS Coaching</>}
            hintLabel="About our services"
          >
            Every service is built specifically for testing, calibration, PT,
            and industrial QC laboratories.
          </PanelHeading>
          <Link
            to="/services"
            className="inline-flex shrink-0 items-center gap-1.5 rounded-xl border border-accent bg-accent/10 px-4 py-2.5 text-sm font-bold text-ink transition hover:bg-accent/15"
          >
            View All 10 Services →
          </Link>
        </div>

        <div className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {SERVICES_LIST.slice(0, 6).map((svc) => (
            <div
              key={svc.code}
              className="flex items-start gap-3 rounded-2xl border border-line bg-white p-4"
            >
              <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent text-xs font-bold text-white">
                {svc.code}
              </span>
              <div className="min-w-0">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-accent">
                  {svc.category}
                </p>
                <h3 className="text-base font-bold text-ink">{svc.title}</h3>
                <p className="mt-1 text-[13px] leading-5 text-ink-2">
                  {svc.summary}
                </p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {svc.standards.map((tag) => (
                    <span
                      key={tag}
                      className="rounded-md bg-surface-alt px-2 py-0.5 text-[11px] font-medium text-ink-2"
                    >
                      {tag}
                    </span>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      </TabPanel>

      {/* Standards Coverage */}
      <TabPanel id="standards" active={tab} alt center>
        <PanelHeading
          className="max-w-3xl"
          eyebrow="Standards Coverage"
          title="Aligned to Global Accreditation Frameworks"
          hintLabel="About standards coverage"
        >
          Our training curricula, internal audit checklists, and competence
          evaluations map clause-by-clause to international standards.
        </PanelHeading>
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {STANDARDS_LIST.map((std) => (
            <div
              key={std.code}
              className="rounded-xl border border-line bg-white p-4"
            >
              <p className="text-sm font-extrabold text-ink">{std.code}</p>
              <p className="mt-1 text-xs font-medium text-ink-2">{std.title}</p>
            </div>
          ))}
        </div>
        <Link
          to="/standards"
          className="mt-5 inline-flex w-fit text-sm font-bold text-accent hover:text-accent-hover"
        >
          Read the Full Standards &amp; Audit Readiness Guide →
        </Link>
      </TabPanel>

      {/* Who We Serve */}
      <TabPanel id="who-we-serve" active={tab} center>
        <PanelHeading
          className="max-w-3xl"
          eyebrow="Who We Serve"
          title={<>Built for Laboratories, Plants &amp; QA Teams</>}
          hintLabel="About who we serve"
        >
          Whether you operate an accredited testing facility, calibration lab,
          PT scheme, or industrial plant QC lab, QICTPL scales to your team.
        </PanelHeading>
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {SECTORS_SERVED.map((sector) => (
            <div
              key={sector.title}
              className="rounded-xl border border-line bg-white p-4"
            >
              <h3 className="text-sm font-bold text-ink">{sector.title}</h3>
              <p className="mt-1 text-xs leading-5 text-ink-2">{sector.body}</p>
            </div>
          ))}
        </div>
      </TabPanel>

      {/* Portal Quick Access Cards */}
      <TabPanel id="portals" active={tab} alt center>
        <PanelHeading
          className="mx-auto max-w-3xl text-center"
          eyebrow="Digital Training Platform"
          title="One Unified Platform for Every Stakeholder"
          hintLabel="About the portals"
        >
          Sign in to your role-based workspace to manage training plans, join
          sessions, submit evaluations, and download certificates.
        </PanelHeading>

        <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {LOGIN_OPTIONS.map((opt) => (
            <Link
              key={opt.role}
              to={`/login/${opt.role}`}
              className="group flex flex-col rounded-2xl border border-line bg-white p-5 transition hover:-translate-y-0.5 hover:border-accent"
            >
              <span
                className={`inline-flex h-11 w-11 items-center justify-center rounded-xl text-xs font-extrabold ring-1 ${opt.markClass}`}
              >
                {opt.mark}
              </span>
              <h3 className="mt-3 text-base font-bold text-ink">{opt.label}</h3>
              <p className="mt-1.5 flex-1 text-xs leading-5 text-ink-2">
                {opt.hint}
              </p>
              <span className="mt-3 text-xs font-bold text-accent">
                Open Portal →
              </span>
            </Link>
          ))}
        </div>

        <div className="mt-6 text-center">
          <Link
            to="/portals"
            className="text-sm font-semibold text-accent hover:text-accent-hover"
          >
            Learn How Each Portal Works &amp; View FAQs →
          </Link>
        </div>
      </TabPanel>

      {/* Bottom Contact CTA */}
      <TabPanel id="get-started" active={tab} center>
        <div className="mx-auto flex max-w-5xl flex-col items-center justify-between gap-6 rounded-3xl border border-line bg-surface-alt px-6 py-10 text-center lg:flex-row lg:px-10 lg:text-left">
          <div>
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-accent">
              Ready for Your Next Assessment?
            </p>
            <h2 className="mt-1.5 text-2xl font-extrabold text-ink">
              Plan Your Laboratory&apos;s Annual Training or Internal Audit with
              QICTPL
              <span className="ml-2 inline-flex align-middle">
                <InfoHint label="About our office">
                  Headquartered at Siltara Industrial Area, Raipur — delivering
                  online &amp; on-site across India.
                </InfoHint>
              </span>
            </h2>
          </div>
          <div className="flex shrink-0 flex-wrap justify-center gap-3">
            <Link
              to="/contact"
              className="inline-flex min-h-11 items-center justify-center rounded-xl bg-accent px-5 py-2.5 text-sm font-bold text-white shadow-card transition hover:bg-accent-hover"
            >
              Contact Us
            </Link>
            <a
              href={brandMapsUrl()}
              target="_blank"
              rel="noreferrer"
              className="inline-flex min-h-11 items-center justify-center rounded-xl border border-line bg-white px-5 py-2.5 text-sm font-bold text-ink transition hover:bg-accent/10"
            >
              Office Map ↗
            </a>
          </div>
        </div>
      </TabPanel>
    </PageShell>
  );
}
