import { useState, type FormEvent } from "react";
import { InfoHint } from "@/components/info-hint";
import {
  BRAND,
  brandMapsEmbedUrl,
  brandMapsUrl,
  brandPhoneTel,
  brandWhatsAppUrl,
} from "@/lib/brand";
import { PageShell, TabPanel } from "./PageTabs";
import { usePageTab } from "./page-tabs-hooks";
import { SERVICES_LIST, STANDARDS_LIST } from "./site-data";

const CONTACT_TABS = [
  { id: "enquiry", label: "Enquiry Form" },
  { id: "details", label: "Contact Details" },
  { id: "map", label: "Location Map" },
] as const;

const FIELD_CLASS =
  "w-full rounded-xl border border-line bg-surface-alt px-3.5 py-2 text-sm text-ink placeholder:text-ink-3 focus:border-accent focus:outline-none";
const LABEL_CLASS = "mb-1 block text-xs font-semibold text-ink-2";

export function ContactPage() {
  const [tab, setTab] = usePageTab(CONTACT_TABS);
  const [name, setName] = useState("");
  const [organization, setOrganization] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [service, setService] = useState(SERVICES_LIST[0].title);
  const [standard, setStandard] = useState(STANDARDS_LIST[0].code);
  const [deliveryMode, setDeliveryMode] = useState("Online / Live Virtual");
  const [message, setMessage] = useState("");
  const [submittedNotice, setSubmittedNotice] = useState<string | null>(null);

  function buildEnquiryBody() {
    return [
      "Training / Audit Enquiry — QICTPL Website",
      "----------------------------------------",
      `Name: ${name.trim() || "Not provided"}`,
      `Organization / Lab: ${organization.trim() || "Individual / Not provided"}`,
      `Phone: ${phone.trim() || "Not provided"}`,
      `Email: ${email.trim() || "Not provided"}`,
      `Service Needed: ${service}`,
      `Target Standard: ${standard}`,
      `Preferred Delivery: ${deliveryMode}`,
      "",
      "Details / Requirements:",
      message.trim() || "Please share training schedule & proposal details.",
    ].join("\n");
  }

  function onEmailSubmit(e: FormEvent) {
    e.preventDefault();
    const subject = `QICTPL Enquiry: ${service} (${standard})`;
    const body = buildEnquiryBody();
    window.location.href = `mailto:${BRAND.email}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
    setSubmittedNotice(
      `Your email app has been opened addressed to ${BRAND.email}. You can also send this enquiry directly on WhatsApp below.`,
    );
  }

  function onWhatsAppSend() {
    const url = brandWhatsAppUrl(BRAND.phones[0], buildEnquiryBody());
    window.open(url, "_blank", "noopener,noreferrer");
    setSubmittedNotice("Opened WhatsApp with your pre-filled enquiry.");
  }

  return (
    <PageShell
      eyebrow="Contact Us"
      title="Connect with Quality International"
      hint="Reach out for annual laboratory training proposals, custom SOP workshops, ISO/IEC 17025 or 17043 internal audits, or portal onboarding assistance."
      hintLabel="About contacting us"
      tabs={CONTACT_TABS}
      active={tab}
      onChange={setTab}
      label="Contact page sections"
    >
      {/* Quick Training / Audit Enquiry Form */}
      <TabPanel id="enquiry" active={tab} alt center>
        <div className="rounded-2xl border border-line bg-white p-5">
          <p className="text-xs font-bold uppercase tracking-wider text-accent">
            Request a Proposal
          </p>
          <div className="mt-1 flex items-center gap-2">
            <h2 className="text-xl font-extrabold text-ink">
              Training or Internal Audit Enquiry
            </h2>
            <InfoHint label="About the enquiry form">
              Share your requirements below and send directly via Email or
              WhatsApp for a fast response from our team.
            </InfoHint>
          </div>

          <form
            onSubmit={onEmailSubmit}
            className="mt-4 grid gap-x-4 gap-y-3 sm:grid-cols-2 lg:grid-cols-4"
          >
            <label className="block text-sm">
              <span className={LABEL_CLASS}>Your Name *</span>
              <input
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Full name"
                className={FIELD_CLASS}
              />
            </label>

            <label className="block text-sm">
              <span className={LABEL_CLASS}>Laboratory / Organization</span>
              <input
                type="text"
                value={organization}
                onChange={(e) => setOrganization(e.target.value)}
                placeholder="Lab or company name"
                className={FIELD_CLASS}
              />
            </label>

            <label className="block text-sm">
              <span className={LABEL_CLASS}>Phone / WhatsApp *</span>
              <input
                type="tel"
                required
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98XXXXXXXX"
                className={FIELD_CLASS}
              />
            </label>

            <label className="block text-sm">
              <span className={LABEL_CLASS}>Email Address *</span>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@laboratory.com"
                className={FIELD_CLASS}
              />
            </label>

            <label className="block text-sm sm:col-span-2">
              <span className={LABEL_CLASS}>Service Required</span>
              <select
                value={service}
                onChange={(e) => setService(e.target.value)}
                className={FIELD_CLASS}
              >
                {SERVICES_LIST.map((s) => (
                  <option key={s.code} value={s.title}>
                    {s.title}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-sm">
              <span className={LABEL_CLASS}>Primary Standard</span>
              <select
                value={standard}
                onChange={(e) => setStandard(e.target.value)}
                className={FIELD_CLASS}
              >
                {STANDARDS_LIST.map((std) => (
                  <option key={std.code} value={std.code}>
                    {std.code} — {std.title}
                  </option>
                ))}
              </select>
            </label>

            <label className="block text-sm">
              <span className={LABEL_CLASS}>Delivery Preference</span>
              <select
                value={deliveryMode}
                onChange={(e) => setDeliveryMode(e.target.value)}
                className={FIELD_CLASS}
              >
                <option>Online / Live Virtual</option>
                <option>On-Site at Our Laboratory</option>
                <option>Blended (Online + On-Site)</option>
              </select>
            </label>

            <label className="block text-sm sm:col-span-2 lg:col-span-4">
              <span className={LABEL_CLASS}>
                Additional Requirements (Team Size, Preferred Dates, Test
                Methods)
              </span>
              <textarea
                rows={3}
                value={message}
                onChange={(e) => setMessage(e.target.value)}
                placeholder="Tell us about your team size, lab scope, or target audit dates…"
                className={`${FIELD_CLASS} resize-none`}
              />
            </label>

            <div className="flex flex-wrap items-center gap-3 sm:col-span-2 lg:col-span-4">
              <button
                type="submit"
                className="inline-flex min-h-10 items-center justify-center rounded-xl bg-accent px-5 py-2 text-sm font-bold text-white shadow-card transition hover:bg-accent-hover"
              >
                Send via Email →
              </button>
              <button
                type="button"
                onClick={onWhatsAppSend}
                className="inline-flex min-h-10 items-center justify-center rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-5 py-2 text-sm font-bold text-emerald-700 transition hover:bg-emerald-500/25"
              >
                Send on WhatsApp ↗
              </button>
              {submittedNotice ? (
                <p
                  role="status"
                  className="min-w-0 flex-1 basis-64 rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700"
                >
                  {submittedNotice}
                </p>
              ) : null}
            </div>
          </form>
        </div>
      </TabPanel>

      {/* Direct Contacts + Office Info */}
      <TabPanel id="details" active={tab} center>
        <div className="grid gap-5 lg:grid-cols-3">
          <div className="rounded-2xl border border-line bg-white p-5">
            <p className="text-xs font-bold uppercase tracking-wider text-accent">
              Direct Contact Persons
            </p>
            <div className="mt-4 space-y-3">
              {BRAND.contactPeople.map((person) => (
                <div
                  key={person.phone}
                  className="rounded-xl border border-line bg-white p-4"
                >
                  <p className="text-base font-bold text-ink">{person.name}</p>
                  <p className="text-xs text-ink-2">{person.role}</p>
                  <div className="mt-3 flex flex-wrap items-center gap-3">
                    <a
                      href={`tel:${brandPhoneTel(person.phone)}`}
                      className="rounded-lg bg-accent px-3 py-1.5 text-xs font-bold text-white hover:bg-accent-hover"
                    >
                      Call +91 {person.phone}
                    </a>
                    <a
                      href={brandWhatsAppUrl(
                        person.phone,
                        `Hello ${person.name}, I would like to enquire about QICTPL services.`,
                      )}
                      target="_blank"
                      rel="noreferrer"
                      className="rounded-lg border border-emerald-400/35 bg-emerald-500/10 px-3 py-1.5 text-xs font-bold text-emerald-700 hover:bg-emerald-500/20"
                    >
                      WhatsApp ↗
                    </a>
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-line bg-white p-5">
            <p className="text-xs font-bold uppercase tracking-wider text-accent">
              Official Email &amp; Hours
            </p>
            <div className="mt-3 space-y-2 text-sm">
              <p>
                <span className="text-ink-2">Email: </span>
                <a
                  href={`mailto:${BRAND.email}`}
                  className="font-semibold text-ink hover:underline"
                >
                  {BRAND.email}
                </a>
              </p>
              <p>
                <span className="text-ink-2">Website: </span>
                <a
                  href={BRAND.website}
                  className="font-semibold text-accent hover:text-accent-hover"
                >
                  {BRAND.websiteLabel}
                </a>
              </p>
              <p>
                <span className="text-ink-2">Office Hours: </span>
                <span className="text-ink-2">{BRAND.businessHours}</span>
              </p>
            </div>
          </div>

          <div className="rounded-2xl border border-line bg-white p-5">
            <p className="text-xs font-bold uppercase tracking-wider text-accent">
              Registered Office Address
            </p>
            <p className="mt-2 text-sm font-bold text-ink">{BRAND.legalName}</p>
            <div className="mt-2 space-y-1 text-sm leading-6 text-ink-2">
              {BRAND.addressLines.map((line) => (
                <p key={line}>{line}</p>
              ))}
            </div>
            <a
              href={brandMapsUrl()}
              target="_blank"
              rel="noreferrer"
              className="mt-4 inline-flex items-center text-sm font-bold text-accent hover:text-accent-hover"
            >
              Open Directions in Google Maps →
            </a>
          </div>
        </div>
      </TabPanel>

      {/* Embedded Google Map */}
      <TabPanel id="map" active={tab} alt fill>
        <div className="flex flex-col overflow-hidden rounded-2xl border border-line bg-white [@media(min-width:1024px)_and_(min-height:700px)]:min-h-0 [@media(min-width:1024px)_and_(min-height:700px)]:flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-5 py-3">
            <p className="text-sm font-bold text-ink">
              Office Location — Siltara Industrial Area, Phase-II, Raipur
            </p>
            <a
              href={brandMapsUrl()}
              target="_blank"
              rel="noreferrer"
              className="text-xs font-semibold text-accent hover:text-accent-hover"
            >
              Open Full Map ↗
            </a>
          </div>
          <iframe
            title="QICTPL Office Location Map"
            src={brandMapsEmbedUrl()}
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
            className="h-80 w-full border-0 [@media(min-width:1024px)_and_(min-height:700px)]:h-auto [@media(min-width:1024px)_and_(min-height:700px)]:min-h-0 [@media(min-width:1024px)_and_(min-height:700px)]:flex-1"
          />
        </div>
      </TabPanel>
    </PageShell>
  );
}
