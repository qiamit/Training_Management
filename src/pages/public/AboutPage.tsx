import { Link } from "react-router-dom";
import { InfoHint } from "@/components/info-hint";
import { BRAND, brandMapsUrl, brandPhoneTel, brandWhatsAppUrl } from "@/lib/brand";
import { PageShell, PanelHeading, TabPanel } from "./PageTabs";
import { usePageTab } from "./page-tabs-hooks";
import { WHY_QI_PILLARS } from "./site-data";

const ABOUT_TABS = [
  { id: "overview", label: "Overview" },
  { id: "how-we-work", label: "How We Work" },
  { id: "why-qictpl", label: "Why QICTPL" },
  { id: "team", label: "Team & Office" },
] as const;

const METHODOLOGY_STEPS = [
  {
    step: "01",
    title: "Assess Competence Gaps",
    body: "We map analyst, supervisor, and quality-team skill gaps directly against ISO/IEC 17025, ISO/IEC 17043, ISO 15189, lab SOPs, test methods, and recent audit observations.",
  },
  {
    step: "02",
    title: "Deliver Targeted Training",
    body: "Laboratory-experienced trainers deliver practical, calculation-driven sessions online, on-site at your facility, or in blended shift-friendly schedules.",
  },
  {
    step: "03",
    title: "Prove & Sustain Excellence",
    body: "Structured competence evaluations, effectiveness ratings, and verifiable digital certificates keep your team continuously audit-ready for surveillance and reassessment.",
  },
];

const MISSION_CARDS = [
  {
    tag: "Our Mission",
    title: "Practical Competence, Not Just Certificates",
    body: "To empower laboratory personnel and quality leaders with hands-on technical mastery, metrology clarity, and structured compliance records that stand up to the toughest assessments.",
  },
  {
    tag: "Our Vision",
    title: "India's Most Trusted Lab Competence Partner",
    body: "To become the benchmark digital-first training and internal-audit ecosystem for accredited laboratories, uniting expert faculty with effortless compliance documentation.",
  },
  {
    tag: "Our Commitment",
    title: BRAND.footerLine,
    body: "Every programme we design and every internal audit we conduct is governed by impartiality, technical rigor, measurable effectiveness, and long-term partnership.",
  },
];

export function AboutPage() {
  const [tab, setTab] = usePageTab(ABOUT_TABS);

  return (
    <PageShell
      eyebrow="About Us"
      title={
        <>Competence Training &amp; Compliance Built for Audit-Ready Laboratories</>
      }
      tabs={ABOUT_TABS}
      active={tab}
      onChange={setTab}
      label="About page sections"
    >
      {/* Intro + Mission, Vision, Quality Commitment */}
      <TabPanel id="overview" active={tab} alt center>
        <p className="max-w-4xl text-base leading-7 text-ink-2">
          <strong className="text-ink">{BRAND.legalName}</strong> (
          {BRAND.tradingAs}) is a specialized compliance, auditing, and
          technical competence training organization headquartered in Raipur,
          Chhattisgarh. We partner with testing laboratories, calibration
          laboratories, proficiency testing providers, and industrial QC plants
          across India to turn accreditation requirements into consistent
          day-to-day excellence.
        </p>
        <div className="mt-6 grid gap-4 lg:grid-cols-3">
          {MISSION_CARDS.map((card) => (
            <div
              key={card.tag}
              className="rounded-2xl border border-line bg-white p-5"
            >
              <p className="text-xs font-bold uppercase tracking-wider text-accent">
                {card.tag}
              </p>
              <h2 className="mt-2 text-lg font-bold text-ink">{card.title}</h2>
              <p className="mt-2 text-sm leading-6 text-ink-2">{card.body}</p>
            </div>
          ))}
        </div>
      </TabPanel>

      {/* 3-Step Methodology */}
      <TabPanel id="how-we-work" active={tab} center>
        <PanelHeading
          className="max-w-2xl"
          eyebrow="How We Work"
          title="Three-Stage Competence Assurance Model"
        />
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {METHODOLOGY_STEPS.map((item) => (
            <div
              key={item.step}
              className="rounded-2xl border border-line bg-white p-5"
            >
              <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-accent text-sm font-extrabold text-white">
                {item.step}
              </span>
              <h3 className="mt-3 text-lg font-bold text-ink">{item.title}</h3>
              <p className="mt-2 text-sm leading-6 text-ink-2">{item.body}</p>
            </div>
          ))}
        </div>
      </TabPanel>

      {/* Why Choose QICTPL */}
      <TabPanel id="why-qictpl" active={tab} alt center>
        <PanelHeading
          className="max-w-2xl"
          eyebrow="Why Quality International"
          title="Built for Laboratories That Must Stay Audit-Ready"
        />
        <div className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {WHY_QI_PILLARS.map((pillar) => (
            <div
              key={pillar.title}
              className="rounded-2xl border border-line bg-white p-4"
            >
              <h3 className="text-base font-bold text-ink">{pillar.title}</h3>
              <p className="mt-1.5 text-sm leading-6 text-ink-2">
                {pillar.body}
              </p>
            </div>
          ))}
        </div>
      </TabPanel>

      {/* Leadership & Registered Office */}
      <TabPanel id="team" active={tab} center>
        <div className="grid gap-5 lg:grid-cols-2">
          <div className="rounded-2xl border border-line bg-white p-6">
            <p className="text-xs font-bold uppercase tracking-wider text-accent">
              Key Contacts &amp; Leadership
            </p>
            <h2 className="mt-2 text-xl font-extrabold text-ink">
              Speak Directly with Our Team
              <span className="ml-2 inline-flex align-middle">
                <InfoHint label="About our contacts">
                  Have questions about annual training contracts, ISO/IEC 17025
                  internal audits, or custom workshops? Reach out directly.
                </InfoHint>
              </span>
            </h2>
            <div className="mt-4 grid gap-3 sm:grid-cols-2">
              {BRAND.contactPeople.map((person) => (
                <div
                  key={person.phone}
                  className="rounded-xl border border-line bg-white p-4"
                >
                  <p className="text-sm font-bold text-ink">{person.name}</p>
                  <p className="mt-0.5 text-xs text-ink-2">{person.role}</p>
                  <a
                    href={`tel:${brandPhoneTel(person.phone)}`}
                    className="mt-3 block text-sm font-semibold text-ink-2 hover:text-accent"
                  >
                    +91 {person.phone}
                  </a>
                  <a
                    href={brandWhatsAppUrl(
                      person.phone,
                      `Hello ${person.name}, I would like to connect regarding QICTPL training/audit services.`,
                    )}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-1.5 inline-block text-xs font-semibold text-emerald-700"
                  >
                    WhatsApp →
                  </a>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-line bg-white p-6">
            <p className="text-xs font-bold uppercase tracking-wider text-accent">
              Registered Corporate Office
            </p>
            <h2 className="mt-2 text-xl font-extrabold text-ink">
              {BRAND.legalName}
            </h2>
            <div className="mt-4 space-y-1 text-sm leading-6 text-ink-2">
              {BRAND.addressLines.map((line) => (
                <p key={line}>{line}</p>
              ))}
            </div>
            <p className="mt-3 text-xs text-ink-2">
              Hours: {BRAND.businessHours}
            </p>
            <div className="mt-5 flex flex-wrap gap-3">
              <a
                href={brandMapsUrl()}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-white hover:bg-accent-hover"
              >
                Open Google Maps ↗
              </a>
              <Link
                to="/contact"
                className="inline-flex items-center rounded-xl border border-line bg-accent/10 px-4 py-2.5 text-sm font-bold text-ink hover:bg-accent/15"
              >
                Send an Enquiry →
              </Link>
            </div>
          </div>
        </div>
      </TabPanel>
    </PageShell>
  );
}
