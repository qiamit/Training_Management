import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { SERVICES_LIST } from "./site-data";

export function ServicesPage() {
  const [selectedCategory, setSelectedCategory] = useState<string>("All");

  const categories = useMemo(
    () => ["All", ...Array.from(new Set(SERVICES_LIST.map((s) => s.category)))],
    [],
  );

  const visibleServices = useMemo(
    () =>
      selectedCategory === "All"
        ? SERVICES_LIST
        : SERVICES_LIST.filter((s) => s.category === selectedCategory),
    [selectedCategory],
  );

  return (
    <div>
      {/* Header */}
      <section className="border-b border-[#d4a857]/20 bg-gradient-to-b from-[#0a1b2e] to-[#06101c] py-14 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#d4a857]">
              Services
            </p>
            <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-[#f0d49a] sm:text-4xl lg:text-5xl">
              What we deliver for your laboratory
            </h1>
            <p className="mt-4 text-base leading-7 text-[#b3c8de]">
              Ten specialized service lines covering annual laboratory training
              plans, custom SOP sessions, technical test-method coaching,
              measurement uncertainty workshops, independent internal audits,
              and audit-ready competence documentation.
            </p>
          </div>

          {/* Category Filter Chips */}
          <div className="mt-8 flex flex-wrap gap-2">
            {categories.map((cat) => {
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  onClick={() => setSelectedCategory(cat)}
                  className={
                    active
                      ? "rounded-xl border border-[#d4a857]/60 bg-[#d4a857]/20 px-3.5 py-2 text-xs font-bold text-[#f0d9a0]"
                      : "rounded-xl border border-white/10 bg-white/[0.04] px-3.5 py-2 text-xs font-semibold text-[#a9bdd4] transition hover:border-[#d4a857]/35 hover:text-[#f0d49a]"
                  }
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Services Detailed Grid */}
      <section className="border-b border-white/10 bg-[#06101c] py-14 sm:py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="grid gap-6 lg:grid-cols-2">
            {visibleServices.map((svc) => (
              <article
                key={svc.code}
                className="flex flex-col rounded-2xl border border-[#d4a857]/18 bg-[#0d1c30]/90 p-6 transition hover:border-[#d4a857]/45"
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-[#1f5f8b] text-xs font-extrabold text-white ring-1 ring-[#d4a857]/35">
                      {svc.code}
                    </span>
                    <span className="rounded-full border border-[#d4a857]/30 bg-[#d4a857]/10 px-2.5 py-0.5 text-[11px] font-semibold text-[#f0d9a0]">
                      {svc.category}
                    </span>
                  </div>
                  <div className="flex flex-wrap justify-end gap-1.5">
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

                <h2 className="mt-4 text-lg font-bold text-[#f0d49a]">
                  {svc.title}
                </h2>
                <p className="mt-2 text-sm leading-6 text-[#c2d4e8]">
                  {svc.details}
                </p>

                <div className="mt-4 rounded-xl border border-white/10 bg-[#081525] p-4">
                  <p className="text-[11px] font-bold uppercase tracking-wider text-[#d4a857]">
                    Key Deliverables
                  </p>
                  <ul className="mt-2 space-y-1.5 text-xs leading-5 text-[#a9bdd4]">
                    {svc.deliverables.map((item) => (
                      <li key={item} className="flex items-start gap-2">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-[#d4a857]" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="mt-5 flex flex-wrap items-center gap-3 pt-1">
                  <Link
                    to="/login/organization?mode=signup"
                    className="rounded-lg bg-[#1f5f8b] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-[#2874a8]"
                  >
                    Request via Organization Portal
                  </Link>
                  <Link
                    to="/contact"
                    className="rounded-lg border border-white/15 bg-white/[0.04] px-3.5 py-2 text-xs font-semibold text-[#d2e2f2] transition hover:bg-white/10"
                  >
                    Enquire Now →
                  </Link>
                </div>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Delivery Modes Comparison */}
      <section className="bg-[#081524] py-14 sm:py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#d4a857]">
              Flexible Delivery Formats
            </p>
            <h2 className="mt-2 text-2xl font-extrabold text-[#f0d49a]">
              Choose the mode that fits your lab operations
            </h2>
          </div>

          <div className="mt-8 grid gap-5 md:grid-cols-3">
            {[
              {
                mode: "Live Online",
                badge: "Pan-India Access",
                body: "Interactive Zoom, Google Meet, Webex, or Microsoft Teams sessions with live calculation walkthroughs, screen-shared SOPs, and digital evaluations.",
                bestFor: "Multi-site labs, individuals, and cost-effective quarterly refreshers.",
              },
              {
                mode: "On-Site at Your Lab",
                badge: "Hands-On Practical",
                body: "QICTPL trainers and internal auditors visit your laboratory for bench-side test demonstrations, equipment checks, and physical vertical audits.",
                bestFor: "Test-method hands-on coaching, mock assessments, and full-team training.",
              },
              {
                mode: "Blended / Hybrid",
                badge: "Zero Downtime",
                body: "Combine online standard & theory sessions across shifts with targeted on-site practical witnessing and online post-training evaluations.",
                bestFor: "High-throughput industrial plants & continuous-shift QC laboratories.",
              },
            ].map((item) => (
              <div
                key={item.mode}
                className="rounded-2xl border border-[#d4a857]/20 bg-[#0f2036] p-6"
              >
                <span className="rounded-full border border-[#d4a857]/30 bg-[#d4a857]/10 px-2.5 py-0.5 text-[11px] font-bold text-[#f0d9a0]">
                  {item.badge}
                </span>
                <h3 className="mt-3 text-lg font-bold text-[#f0d49a]">
                  {item.mode}
                </h3>
                <p className="mt-2 text-sm leading-6 text-[#a9bdd4]">
                  {item.body}
                </p>
                <p className="mt-4 border-t border-white/10 pt-3 text-xs text-[#8ac2ea]">
                  <strong>Best for:</strong> {item.bestFor}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
