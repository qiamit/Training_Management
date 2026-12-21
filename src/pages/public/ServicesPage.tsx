import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { PageShell, PanelHeading, TabPanel } from "./PageTabs";
import { useFitLayout, usePageTab } from "./page-tabs-hooks";
import { SERVICES_LIST } from "./site-data";

type Service = (typeof SERVICES_LIST)[number];

const SERVICES_TABS = [
  { id: "catalogue", label: "All Services" },
  { id: "delivery", label: "Delivery Modes" },
] as const;

const DELIVERY_MODES = [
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
];

function ServiceCard({ svc }: { svc: Service }) {
  return (
    <article className="flex flex-col rounded-2xl border border-line bg-white p-5">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="inline-flex h-9 w-9 items-center justify-center rounded-xl bg-accent text-xs font-extrabold text-white">
            {svc.code}
          </span>
          <span className="rounded-full border border-line bg-accent/10 px-2.5 py-0.5 text-[11px] font-semibold text-ink">
            {svc.category}
          </span>
        </div>
        <div className="flex flex-wrap justify-end gap-1.5">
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

      <div className="mt-4 grid flex-1 gap-4 lg:grid-cols-[1.15fr_1fr] lg:gap-5">
        <div className="flex flex-col">
          <h2 className="text-lg font-bold text-ink">{svc.title}</h2>
          <p className="mt-2 flex-1 text-sm leading-6 text-ink-2">
            {svc.details}
          </p>
          <div className="mt-4 flex flex-wrap items-center gap-3">
            <Link
              to="/login/organization?mode=signup"
              className="rounded-lg bg-accent px-3.5 py-2 text-xs font-bold text-white transition hover:bg-accent-hover"
            >
              Request via Organization Portal
            </Link>
            <Link
              to="/contact"
              className="rounded-lg border border-line bg-white px-3.5 py-2 text-xs font-semibold text-ink-2 transition hover:bg-surface-alt"
            >
              Enquire Now →
            </Link>
          </div>
        </div>

        <div className="rounded-xl border border-line bg-surface-alt p-4">
          <p className="text-[11px] font-bold uppercase tracking-wider text-accent">
            Key Deliverables
          </p>
          <ul className="mt-2 space-y-1.5 text-xs leading-5 text-ink-2">
            {svc.deliverables.map((item) => (
              <li key={item} className="flex items-start gap-2">
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </article>
  );
}

export function ServicesPage() {
  const [tab, setTab] = usePageTab(SERVICES_TABS);
  const { fit } = useFitLayout();
  const [selectedCategory, setSelectedCategory] = useState<string>("All");
  const [selectedCode, setSelectedCode] = useState<string>(
    SERVICES_LIST[0].code,
  );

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

  const currentService =
    visibleServices.find((s) => s.code === selectedCode) ?? visibleServices[0];

  return (
    <PageShell
      eyebrow="Services"
      title="What we deliver for your laboratory"
      tabs={SERVICES_TABS}
      active={tab}
      onChange={setTab}
      label="Services page sections"
    >
      {/* Services catalogue */}
      <TabPanel id="catalogue" active={tab} fill>
        <p className="text-sm leading-6 text-ink-2">
          Ten specialized service lines covering annual laboratory training
          plans, custom SOP sessions, technical test-method coaching,
          measurement uncertainty workshops, independent internal audits, and
          audit-ready competence documentation.
        </p>

        {/* Category Filter Chips */}
        <div
          className="mt-3 flex flex-wrap gap-2"
          role="group"
          aria-label="Filter services by category"
        >
          {categories.map((cat) => {
            const active = selectedCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                aria-pressed={active}
                onClick={() => setSelectedCategory(cat)}
                className={
                  active
                    ? "rounded-full border border-accent bg-accent/10 px-3.5 py-1.5 text-xs font-bold text-ink"
                    : "rounded-full border border-line bg-white px-3.5 py-1.5 text-xs font-semibold text-ink-2 transition hover:text-accent"
                }
              >
                {cat}
              </button>
            );
          })}
        </div>

        {fit ? (
          /* Desktop fit layout: service list + selected service detail */
          <div className="mt-3 grid min-h-0 flex-1 grid-cols-[21rem_1fr] gap-5">
            <ul
              className="min-h-0 space-y-0.5 overflow-y-auto rounded-2xl border border-line bg-surface-alt p-1.5"
              aria-label="Services"
            >
              {visibleServices.map((svc) => {
                const active = svc.code === currentService?.code;
                return (
                  <li key={svc.code}>
                    <button
                      type="button"
                      aria-current={active ? "true" : undefined}
                      onClick={() => setSelectedCode(svc.code)}
                      className={`flex w-full items-center gap-2.5 rounded-xl px-2.5 py-1.5 text-left text-[13px] transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-accent ${
                        active
                          ? "bg-white font-bold text-ink shadow-sm"
                          : "font-medium text-ink-2 hover:text-ink"
                      }`}
                    >
                      <span
                        className={`inline-flex h-5 w-7 shrink-0 items-center justify-center rounded-md text-[11px] font-bold ${
                          active
                            ? "bg-accent text-white"
                            : "bg-white text-ink-2"
                        }`}
                      >
                        {svc.code}
                      </span>
                      <span className="truncate">{svc.title}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
            <div className="min-h-0 overflow-y-auto">
              {currentService ? <ServiceCard svc={currentService} /> : null}
            </div>
          </div>
        ) : (
          /* Mobile / scrolling layout: every service card */
          <div className="mt-6 grid gap-5">
            {visibleServices.map((svc) => (
              <ServiceCard key={svc.code} svc={svc} />
            ))}
          </div>
        )}
      </TabPanel>

      {/* Delivery Modes Comparison */}
      <TabPanel id="delivery" active={tab} alt center>
        <PanelHeading
          className="max-w-2xl"
          eyebrow="Flexible Delivery Formats"
          title="Choose the mode that fits your lab operations"
        />
        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {DELIVERY_MODES.map((item) => (
            <div
              key={item.mode}
              className="rounded-2xl border border-line bg-white p-5"
            >
              <span className="rounded-full border border-line bg-accent/10 px-2.5 py-0.5 text-[11px] font-bold text-ink">
                {item.badge}
              </span>
              <h3 className="mt-3 text-lg font-bold text-ink">{item.mode}</h3>
              <p className="mt-2 text-sm leading-6 text-ink-2">{item.body}</p>
              <p className="mt-4 border-t border-line pt-3 text-xs text-accent-ink">
                <strong>Best for:</strong> {item.bestFor}
              </p>
            </div>
          ))}
        </div>
      </TabPanel>
    </PageShell>
  );
}
