import { Link } from "react-router-dom";
import { BRAND, brandMapsUrl, brandPhoneTel, brandWhatsAppUrl } from "@/lib/brand";
import { WHY_QI_PILLARS } from "./site-data";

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

export function AboutPage() {
  return (
    <div>
      {/* Page Hero */}
      <section className="border-b border-[#d4a857]/20 bg-gradient-to-b from-[#0a1b2e] to-[#06101c] py-14 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#d4a857]">
              About Us
            </p>
            <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-[#f0d49a] sm:text-4xl lg:text-5xl">
              Competence training &amp; compliance built for audit-ready laboratories
            </h1>
            <p className="mt-4 text-base leading-7 text-[#b3c8de]">
              <strong className="text-[#f0d49a]">{BRAND.legalName}</strong>{" "}
              ({BRAND.tradingAs}) is a specialized compliance, auditing, and
              technical competence training organization headquartered in Raipur,
              Chhattisgarh. We partner with testing laboratories, calibration
              laboratories, proficiency testing providers, and industrial QC
              plants across India to turn accreditation requirements into
              consistent day-to-day excellence.
            </p>
          </div>
        </div>
      </section>

      {/* Mission, Vision, Quality Commitment */}
      <section className="border-b border-white/10 bg-[#081524] py-14 sm:py-16">
        <div className="mx-auto grid max-w-7xl gap-6 px-4 sm:px-6 lg:grid-cols-3 lg:px-8">
          {[
            {
              tag: "Our Mission",
              title: "Practical competence, not just certificates",
              body: "To empower laboratory personnel and quality leaders with hands-on technical mastery, metrology clarity, and structured compliance records that stand up to the toughest assessments.",
            },
            {
              tag: "Our Vision",
              title: "India's most trusted lab competence partner",
              body: "To become the benchmark digital-first training and internal-audit ecosystem for accredited laboratories, uniting expert faculty with effortless compliance documentation.",
            },
            {
              tag: "Our Commitment",
              title: BRAND.footerLine,
              body: "Every programme we design and every internal audit we conduct is governed by impartiality, technical rigor, measurable effectiveness, and long-term partnership.",
            },
          ].map((card) => (
            <div
              key={card.tag}
              className="rounded-2xl border border-[#d4a857]/20 bg-[#0f2036] p-6"
            >
              <p className="text-xs font-bold uppercase tracking-wider text-[#d4a857]">
                {card.tag}
              </p>
              <h2 className="mt-2 text-lg font-bold text-[#f0d49a]">
                {card.title}
              </h2>
              <p className="mt-3 text-sm leading-6 text-[#a9bdd4]">
                {card.body}
              </p>
            </div>
          ))}
        </div>
      </section>

      {/* 3-Step Methodology */}
      <section className="border-b border-white/10 bg-[#06101c] py-14 sm:py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#d4a857]">
              How We Work
            </p>
            <h2 className="mt-2 text-2xl font-extrabold text-[#f0d49a] sm:text-3xl">
              Three-stage competence assurance model
            </h2>
          </div>

          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {METHODOLOGY_STEPS.map((item) => (
              <div
                key={item.step}
                className="rounded-2xl border border-white/10 bg-[#0d1c30] p-6"
              >
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[#1f5f8b] text-sm font-extrabold text-white ring-1 ring-[#d4a857]/40">
                  {item.step}
                </span>
                <h3 className="mt-4 text-lg font-bold text-[#f0d49a]">
                  {item.title}
                </h3>
                <p className="mt-2 text-sm leading-6 text-[#9eb4cc]">
                  {item.body}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Why Choose QICTPL */}
      <section className="border-b border-white/10 bg-[#081524] py-14 sm:py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#d4a857]">
              Why Quality International
            </p>
            <h2 className="mt-2 text-2xl font-extrabold text-[#f0d49a] sm:text-3xl">
              Built for laboratories that must stay audit-ready
            </h2>
          </div>

          <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {WHY_QI_PILLARS.map((pillar) => (
              <div
                key={pillar.title}
                className="rounded-2xl border border-[#d4a857]/18 bg-[#0f2036] p-5"
              >
                <h3 className="text-base font-bold text-[#f0d49a]">
                  {pillar.title}
                </h3>
                <p className="mt-2 text-sm leading-6 text-[#9eb4cc]">
                  {pillar.body}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Leadership & Registered Office */}
      <section className="bg-[#06101c] py-14 sm:py-16">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 sm:px-6 lg:grid-cols-2 lg:px-8">
          <div className="rounded-2xl border border-[#d4a857]/20 bg-[#0d1c30] p-6 sm:p-7">
            <p className="text-xs font-bold uppercase tracking-wider text-[#d4a857]">
              Key Contacts &amp; Leadership
            </p>
            <h2 className="mt-2 text-xl font-extrabold text-[#f0d49a]">
              Speak directly with our team
            </h2>
            <p className="mt-2 text-sm text-[#9eb4cc]">
              Have questions about annual training contracts, ISO/IEC 17025
              internal audits, or custom workshops? Reach out directly:
            </p>
            <div className="mt-5 grid gap-4 sm:grid-cols-2">
              {BRAND.contactPeople.map((person) => (
                <div
                  key={person.phone}
                  className="rounded-xl border border-white/10 bg-[#12243b] p-4"
                >
                  <p className="text-sm font-bold text-[#f0d49a]">
                    {person.name}
                  </p>
                  <p className="mt-0.5 text-xs text-[#93a9c2]">{person.role}</p>
                  <a
                    href={`tel:${brandPhoneTel(person.phone)}`}
                    className="mt-3 block text-sm font-semibold text-[#cfe0f2] hover:text-[#f0d49a]"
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
                    className="mt-1.5 inline-block text-xs font-semibold text-emerald-400 hover:text-emerald-300"
                  >
                    WhatsApp →
                  </a>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-white/10 bg-[#0d1c30] p-6 sm:p-7">
            <p className="text-xs font-bold uppercase tracking-wider text-[#d4a857]">
              Registered Corporate Office
            </p>
            <h2 className="mt-2 text-xl font-extrabold text-[#f0d49a]">
              {BRAND.legalName}
            </h2>
            <div className="mt-4 space-y-1 text-sm leading-6 text-[#c2d4e8]">
              {BRAND.addressLines.map((line) => (
                <p key={line}>{line}</p>
              ))}
            </div>
            <p className="mt-3 text-xs text-[#93a9c2]">
              Hours: {BRAND.businessHours}
            </p>
            <div className="mt-6 flex flex-wrap gap-3">
              <a
                href={brandMapsUrl()}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center rounded-xl bg-[#1f5f8b] px-4 py-2.5 text-sm font-bold text-white hover:bg-[#2874a8]"
              >
                Open Google Maps ↗
              </a>
              <Link
                to="/contact"
                className="inline-flex items-center rounded-xl border border-[#d4a857]/35 bg-[#d4a857]/12 px-4 py-2.5 text-sm font-bold text-[#f0d9a0] hover:bg-[#d4a857]/20"
              >
                Send an Enquiry →
              </Link>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
