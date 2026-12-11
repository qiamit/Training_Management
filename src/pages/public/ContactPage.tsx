import { useState, type FormEvent } from "react";
import {
  BRAND,
  brandMapsEmbedUrl,
  brandMapsUrl,
  brandPhoneTel,
  brandWhatsAppUrl,
} from "@/lib/brand";
import { SERVICES_LIST, STANDARDS_LIST } from "./site-data";

export function ContactPage() {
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
    <div>
      {/* Hero */}
      <section className="border-b border-[#d4a857]/20 bg-gradient-to-b from-[#0a1b2e] to-[#06101c] py-14 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#d4a857]">
              Contact Us
            </p>
            <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-[#f0d49a] sm:text-4xl lg:text-5xl">
              Connect with Quality International
            </h1>
            <p className="mt-4 text-base leading-7 text-[#b3c8de]">
              Reach out for annual laboratory training proposals, custom SOP
              workshops, ISO/IEC 17025 or 17043 internal audits, or portal
              onboarding assistance.
            </p>
          </div>
        </div>
      </section>

      {/* Main Content Grid */}
      <section className="border-b border-white/10 bg-[#06101c] py-14 sm:py-16">
        <div className="mx-auto grid max-w-7xl gap-8 px-4 sm:px-6 lg:grid-cols-5 lg:px-8">
          {/* Left: Direct Contacts + Office Info */}
          <div className="space-y-5 lg:col-span-2">
            <div className="rounded-2xl border border-[#d4a857]/20 bg-[#0d1c30] p-6">
              <p className="text-xs font-bold uppercase tracking-wider text-[#d4a857]">
                Direct Contact Persons
              </p>
              <div className="mt-4 space-y-3">
                {BRAND.contactPeople.map((person) => (
                  <div
                    key={person.phone}
                    className="rounded-xl border border-white/10 bg-[#12243b] p-4"
                  >
                    <p className="text-base font-bold text-[#f0d49a]">
                      {person.name}
                    </p>
                    <p className="text-xs text-[#93a9c2]">{person.role}</p>
                    <div className="mt-3 flex flex-wrap items-center gap-3">
                      <a
                        href={`tel:${brandPhoneTel(person.phone)}`}
                        className="rounded-lg bg-[#1f5f8b] px-3 py-1.5 text-xs font-bold text-white hover:bg-[#2874a8]"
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
                        className="rounded-lg border border-emerald-400/35 bg-emerald-500/10 px-3 py-1.5 text-xs font-bold text-emerald-300 hover:bg-emerald-500/20"
                      >
                        WhatsApp ↗
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#0d1c30] p-6">
              <p className="text-xs font-bold uppercase tracking-wider text-[#d4a857]">
                Official Email &amp; Hours
              </p>
              <div className="mt-3 space-y-2 text-sm">
                <p>
                  <span className="text-[#93a9c2]">Email: </span>
                  <a
                    href={`mailto:${BRAND.email}`}
                    className="font-semibold text-[#f0d49a] hover:underline"
                  >
                    {BRAND.email}
                  </a>
                </p>
                <p>
                  <span className="text-[#93a9c2]">Website: </span>
                  <a
                    href={BRAND.website}
                    className="font-semibold text-[#8ac2ea] hover:text-[#f0d49a]"
                  >
                    {BRAND.websiteLabel}
                  </a>
                </p>
                <p>
                  <span className="text-[#93a9c2]">Office Hours: </span>
                  <span className="text-[#d2e2f2]">{BRAND.businessHours}</span>
                </p>
              </div>
            </div>

            <div className="rounded-2xl border border-white/10 bg-[#0d1c30] p-6">
              <p className="text-xs font-bold uppercase tracking-wider text-[#d4a857]">
                Registered Office Address
              </p>
              <p className="mt-2 text-sm font-bold text-[#f0d49a]">
                {BRAND.legalName}
              </p>
              <div className="mt-2 space-y-1 text-sm leading-6 text-[#b3c8de]">
                {BRAND.addressLines.map((line) => (
                  <p key={line}>{line}</p>
                ))}
              </div>
              <a
                href={brandMapsUrl()}
                target="_blank"
                rel="noreferrer"
                className="mt-4 inline-flex items-center text-sm font-bold text-[#8ac2ea] hover:text-[#f0d49a]"
              >
                Open Directions in Google Maps →
              </a>
            </div>
          </div>

          {/* Right: Quick Training / Audit Enquiry Form */}
          <div className="rounded-2xl border border-[#d4a857]/20 bg-[#0d1c30] p-6 sm:p-8 lg:col-span-3">
            <p className="text-xs font-bold uppercase tracking-wider text-[#d4a857]">
              Request a Proposal
            </p>
            <h2 className="mt-1.5 text-2xl font-extrabold text-[#f0d49a]">
              Training or Internal Audit Enquiry
            </h2>
            <p className="mt-1.5 text-sm text-[#9eb4cc]">
              Share your requirements below and send directly via Email or
              WhatsApp for a fast response from our team.
            </p>

            <form onSubmit={onEmailSubmit} className="mt-6 grid gap-4 sm:grid-cols-2">
              <label className="block text-sm">
                <span className="mb-1.5 block text-xs font-semibold text-[#cfe0f2]">
                  Your Name *
                </span>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Full name"
                  className="w-full rounded-xl border border-white/15 bg-[#081424] px-3.5 py-2.5 text-sm text-white placeholder:text-[#6f86a0] focus:border-[#d4a857]/60 focus:outline-none"
                />
              </label>

              <label className="block text-sm">
                <span className="mb-1.5 block text-xs font-semibold text-[#cfe0f2]">
                  Laboratory / Organization
                </span>
                <input
                  type="text"
                  value={organization}
                  onChange={(e) => setOrganization(e.target.value)}
                  placeholder="Lab or company name"
                  className="w-full rounded-xl border border-white/15 bg-[#081424] px-3.5 py-2.5 text-sm text-white placeholder:text-[#6f86a0] focus:border-[#d4a857]/60 focus:outline-none"
                />
              </label>

              <label className="block text-sm">
                <span className="mb-1.5 block text-xs font-semibold text-[#cfe0f2]">
                  Phone / WhatsApp *
                </span>
                <input
                  type="tel"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  placeholder="+91 98XXXXXXXX"
                  className="w-full rounded-xl border border-white/15 bg-[#081424] px-3.5 py-2.5 text-sm text-white placeholder:text-[#6f86a0] focus:border-[#d4a857]/60 focus:outline-none"
                />
              </label>

              <label className="block text-sm">
                <span className="mb-1.5 block text-xs font-semibold text-[#cfe0f2]">
                  Email Address *
                </span>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@laboratory.com"
                  className="w-full rounded-xl border border-white/15 bg-[#081424] px-3.5 py-2.5 text-sm text-white placeholder:text-[#6f86a0] focus:border-[#d4a857]/60 focus:outline-none"
                />
              </label>

              <label className="block text-sm sm:col-span-2">
                <span className="mb-1.5 block text-xs font-semibold text-[#cfe0f2]">
                  Service Required
                </span>
                <select
                  value={service}
                  onChange={(e) => setService(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-[#081424] px-3.5 py-2.5 text-sm text-white focus:border-[#d4a857]/60 focus:outline-none"
                >
                  {SERVICES_LIST.map((s) => (
                    <option key={s.code} value={s.title}>
                      {s.title}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-sm">
                <span className="mb-1.5 block text-xs font-semibold text-[#cfe0f2]">
                  Primary Standard
                </span>
                <select
                  value={standard}
                  onChange={(e) => setStandard(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-[#081424] px-3.5 py-2.5 text-sm text-white focus:border-[#d4a857]/60 focus:outline-none"
                >
                  {STANDARDS_LIST.map((std) => (
                    <option key={std.code} value={std.code}>
                      {std.code} — {std.title}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block text-sm">
                <span className="mb-1.5 block text-xs font-semibold text-[#cfe0f2]">
                  Delivery Preference
                </span>
                <select
                  value={deliveryMode}
                  onChange={(e) => setDeliveryMode(e.target.value)}
                  className="w-full rounded-xl border border-white/15 bg-[#081424] px-3.5 py-2.5 text-sm text-white focus:border-[#d4a857]/60 focus:outline-none"
                >
                  <option>Online / Live Virtual</option>
                  <option>On-Site at Our Laboratory</option>
                  <option>Blended (Online + On-Site)</option>
                </select>
              </label>

              <label className="block text-sm sm:col-span-2">
                <span className="mb-1.5 block text-xs font-semibold text-[#cfe0f2]">
                  Additional Requirements (Team size, preferred dates, test methods)
                </span>
                <textarea
                  rows={4}
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="Tell us about your team size, lab scope, or target audit dates…"
                  className="w-full rounded-xl border border-white/15 bg-[#081424] px-3.5 py-2.5 text-sm text-white placeholder:text-[#6f86a0] focus:border-[#d4a857]/60 focus:outline-none"
                />
              </label>

              {submittedNotice ? (
                <p className="rounded-xl border border-emerald-400/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200 sm:col-span-2">
                  {submittedNotice}
                </p>
              ) : null}

              <div className="flex flex-wrap gap-3 pt-1 sm:col-span-2">
                <button
                  type="submit"
                  className="inline-flex min-h-11 items-center justify-center rounded-xl bg-[#1f5f8b] px-5 py-2.5 text-sm font-bold text-white shadow-md transition hover:bg-[#2874a8]"
                >
                  Send via Email →
                </button>
                <button
                  type="button"
                  onClick={onWhatsAppSend}
                  className="inline-flex min-h-11 items-center justify-center rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-5 py-2.5 text-sm font-bold text-emerald-200 transition hover:bg-emerald-500/25"
                >
                  Send on WhatsApp ↗
                </button>
              </div>
            </form>
          </div>
        </div>
      </section>

      {/* Embedded Google Map */}
      <section className="bg-[#081524] py-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="overflow-hidden rounded-2xl border border-[#d4a857]/20 bg-[#0d1c30]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 px-5 py-3.5">
              <p className="text-sm font-bold text-[#f0d49a]">
                Office Location — Siltara Industrial Area, Phase-II, Raipur
              </p>
              <a
                href={brandMapsUrl()}
                target="_blank"
                rel="noreferrer"
                className="text-xs font-semibold text-[#8ac2ea] hover:text-[#f0d49a]"
              >
                Open Full Map ↗
              </a>
            </div>
            <iframe
              title="QICTPL Office Location Map"
              src={brandMapsEmbedUrl()}
              loading="lazy"
              referrerPolicy="no-referrer-when-downgrade"
              className="h-80 w-full border-0 sm:h-96"
            />
          </div>
        </div>
      </section>
    </div>
  );
}
