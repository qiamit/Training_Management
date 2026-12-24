import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { InfoHint } from "@/components/info-hint";
import { courseRef, withTraining } from "@/features/join-training/chosen-training";
import { firebaseClient } from "@/lib/firebase/client";
import { PageShell, Pager, PanelHeading, TabPanel } from "./PageTabs";
import { useFitLayout, usePageTab, usePagination } from "./page-tabs-hooks";
import { CURRICULUM_CATALOGUE } from "./site-data";

const TRAININGS_TABS = [
  { id: "calendar", label: "Live Calendar" },
  { id: "curriculum", label: "Core Curriculum" },
] as const;

type UpcomingTrainingRow = {
  training_code: string;
  title: string;
  programme_title: string | null;
  training_date: string | null;
  status: string;
  mode: string;
};

type UpcomingFilter = "all" | "ongoing" | "scheduled" | "completed" | "hold";

function normalizeTrainingStatus(status: string) {
  return status.trim().toLowerCase().replace(/_/g, " ");
}

function isOngoingTraining(status: string) {
  const value = normalizeTrainingStatus(status);
  return value === "in progress" || value === "ongoing";
}

function isScheduledTraining(status: string) {
  return normalizeTrainingStatus(status) === "scheduled";
}

export function TrainingsPage() {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rows, setRows] = useState<UpcomingTrainingRow[]>([]);
  const [filter, setFilter] = useState<UpcomingFilter>("all");
  const [search, setSearch] = useState("");
  const [actionTraining, setActionTraining] =
    useState<UpcomingTrainingRow | null>(null);

  useEffect(() => {
    let cancelled = false;
    async function loadUpcoming() {
      setLoading(true);
      setError(null);
      const { data, error: rpcError } = await firebaseClient.rpc(
        "list_upcoming_trainings",
      );
      if (cancelled) return;
      if (rpcError) {
        setRows([]);
        setError(
          "The live schedule could not be loaded right now. Please try again shortly.",
        );
      } else {
        setRows((data ?? []) as UpcomingTrainingRow[]);
      }
      setLoading(false);
    }
    void loadUpcoming();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!actionTraining) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setActionTraining(null);
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [actionTraining]);

  const filteredRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((row) => {
      const status = normalizeTrainingStatus(row.status);
      if (filter === "ongoing" && !isOngoingTraining(row.status)) return false;
      if (filter === "scheduled" && status !== "scheduled") return false;
      if (filter === "completed" && status !== "completed") return false;
      if (filter === "hold" && status !== "hold") return false;
      if (q) {
        const hay = `${row.programme_title ?? ""} ${row.title} ${row.training_code} ${row.mode}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [filter, rows, search]);

  const [tab, setTab] = usePageTab(TRAININGS_TABS);
  const { fit, tall } = useFitLayout();
  // Fit layout paginates so the page never scrolls; mobile shows everything.
  const trainingPager = usePagination(filteredRows, fit ? (tall ? 8 : 5) : 0);
  const coursePager = usePagination(
    CURRICULUM_CATALOGUE,
    fit ? (tall ? 6 : 3) : 0,
  );

  return (
    <PageShell
      eyebrow="Training Calendar & Programmes"
      title={<>Upcoming Trainings &amp; Core Curriculum</>}
      hint="Browse live scheduled batches directly from our training platform or explore our standard ISO/IEC, measurement uncertainty, and technical method courses. Need a custom date for your lab? Submit a request through the Organization or Individual portal."
      hintLabel="About trainings"
      tabs={TRAININGS_TABS}
      active={tab}
      onChange={setTab}
      label="Trainings page sections"
    >
      {/* Live Scheduled Trainings */}
      <TabPanel id="calendar" active={tab}>
        <div>
          <div className="rounded-2xl border border-line bg-white p-4">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div className="flex items-center gap-2">
                <h2 className="text-lg font-bold text-ink">
                  Live Upcoming &amp; Active Trainings
                </h2>
                <InfoHint label="About live trainings">
                  Synced directly with QICTPL&apos;s live training schedule.
                </InfoHint>
              </div>
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search programme, code, or mode…"
                className="w-full rounded-xl border border-line bg-surface-alt px-3.5 py-2 text-sm text-ink-2 placeholder:text-ink-3 focus:border-accent focus:outline-none sm:w-72"
              />
            </div>

            <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Filter trainings by status">
              {(
                [
                  { id: "all", label: "All" },
                  { id: "ongoing", label: "Ongoing" },
                  { id: "scheduled", label: "Scheduled" },
                  { id: "hold", label: "Hold" },
                  { id: "completed", label: "Completed" },
                ] as const
              ).map((option) => {
                const active = filter === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setFilter(option.id)}
                    className={
                      active
                        ? "rounded-full bg-accent/10 px-3 py-1 text-xs font-bold text-ink"
                        : "rounded-full border border-line bg-white px-3 py-1 text-xs font-semibold text-ink-2 transition hover:text-accent"
                    }
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>

            <div className="mt-4">
              {loading ? (
                <p className="py-10 text-center text-sm text-ink-2">
                  Loading scheduled trainings…
                </p>
              ) : error ? (
                <p className="py-10 text-center text-sm text-red-700">
                  {error}
                </p>
              ) : filteredRows.length === 0 ? (
                <div className="rounded-xl border border-line bg-surface-alt px-5 py-8 text-center">
                  <p className="text-sm font-semibold text-ink-2">
                    No live batches matched this filter right now.
                  </p>
                  <p className="mt-1.5 text-xs text-ink-2">
                    Request any standard or custom training below — our team
                    schedules batches weekly for organizations and individuals.
                  </p>
                  <div className="mt-4 flex flex-wrap justify-center gap-3">
                    <Link
                      to="/login/organization?mode=signup"
                      className="rounded-full bg-accent px-4 py-2 text-xs font-bold text-white hover:bg-accent-hover"
                    >
                      Request as Organization
                    </Link>
                    <Link
                      to="/login/individual?mode=signup"
                      className="rounded-full border border-line bg-accent/10 px-4 py-2 text-xs font-bold text-ink hover:bg-accent/10"
                    >
                      Register as Individual
                    </Link>
                  </div>
                </div>
              ) : (
                <>
                <div className="overflow-x-auto rounded-xl border border-line">
                  <table className="w-full min-w-[42rem] border-collapse text-left text-sm">
                    <thead className="bg-white text-[11px] font-semibold text-ink-2">
                      <tr>
                        <th className="border-b border-line px-4 py-2">
                          Programme / Title
                        </th>
                        <th className="border-b border-line px-4 py-2 text-center">
                          Date
                        </th>
                        <th className="border-b border-line px-4 py-2 text-center">
                          Mode
                        </th>
                        <th className="border-b border-line px-4 py-2 text-center">
                          Status
                        </th>
                        <th className="border-b border-line px-4 py-2 text-center">
                          Action
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {trainingPager.pageItems.map((row) => {
                        const ongoing = isOngoingTraining(row.status);
                        const scheduled = isScheduledTraining(row.status);
                        return (
                          <tr
                            key={row.training_code}
                            className="border-b border-line last:border-b-0 hover:bg-white/[0.03]"
                          >
                            <td className="px-4 py-2.5 font-semibold text-ink">
                              {row.programme_title || row.title}
                              {row.training_code ? (
                                <span className="mt-0.5 block text-[11px] font-normal text-ink-3 lg:ml-2 lg:mt-0 lg:inline">
                                  Code: {row.training_code}
                                </span>
                              ) : null}
                            </td>
                            <td className="whitespace-nowrap px-4 py-2.5 text-center text-ink-2">
                              {row.training_date
                                ? new Date(
                                    `${row.training_date}T00:00:00`,
                                  ).toLocaleDateString("en-IN", {
                                    day: "2-digit",
                                    month: "short",
                                    year: "numeric",
                                  })
                                : "—"}
                            </td>
                            <td className="whitespace-nowrap px-4 py-2.5 text-center capitalize text-ink-2">
                              {row.mode || "—"}
                            </td>
                            <td className="whitespace-nowrap px-4 py-2.5 text-center">
                              <span className="inline-flex rounded-full border border-line bg-accent/10 px-2.5 py-0.5 text-[11px] font-semibold text-ink">
                                {row.status}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-4 py-2.5 text-center">
                              {ongoing || scheduled ? (
                                <button
                                  type="button"
                                  onClick={() => setActionTraining(row)}
                                  className="rounded-full bg-accent px-3 py-1.5 text-xs font-bold text-white transition hover:bg-accent-hover"
                                >
                                  {scheduled ? "Join Training" : "Join / Login"}
                                </button>
                              ) : (
                                <span className="text-xs text-ink-3">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
                <Pager
                  className="mt-3"
                  label="Trainings"
                  page={trainingPager.page}
                  pageCount={trainingPager.pageCount}
                  onPage={trainingPager.setPage}
                />
                </>
              )}
            </div>
          </div>
        </div>
      </TabPanel>

      {/* Core Training Curriculum Catalogue */}
      <TabPanel id="curriculum" active={tab} alt center>
        <div>
          <PanelHeading
            className="max-w-2xl"
            eyebrow="Signature Programmes"
            title={<>Standard &amp; On-Demand Laboratory Courses</>}
            hintLabel="About the curriculum"
          >
            Available for open individual enrollment or dedicated in-house
            batches customized to your laboratory&apos;s scope.
          </PanelHeading>

          <div className="mt-5 grid gap-4 md:grid-cols-2 lg:grid-cols-3">
            {coursePager.pageItems.map((course) => (
              <div
                key={course.title}
                className="flex flex-col rounded-2xl border border-line bg-white p-4"
              >
                <span className="w-fit rounded-full border border-line bg-accent/10 px-2.5 py-0.5 text-[11px] font-bold text-ink">
                  {course.category}
                </span>
                <h3 className="mt-3 text-base font-bold text-ink">
                  {course.title}
                </h3>
                <dl className="mt-3 flex-1 space-y-1 text-xs text-ink-2">
                  <div>
                    <dt className="inline font-semibold text-ink-2">
                      Duration:{" "}
                    </dt>
                    <dd className="inline">{course.duration}</dd>
                  </div>
                  <div>
                    <dt className="inline font-semibold text-ink-2">
                      Delivery:{" "}
                    </dt>
                    <dd className="inline">{course.mode}</dd>
                  </div>
                  <div>
                    <dt className="inline font-semibold text-ink-2">
                      Audience:{" "}
                    </dt>
                    <dd className="inline">{course.audience}</dd>
                  </div>
                </dl>
                <div className="mt-4 flex gap-2">
                  <Link
                    to={withTraining(
                      "/login/organization?mode=signup",
                      courseRef(course.title),
                    )}
                    className="flex-1 rounded-full bg-accent px-3 py-2 text-center text-xs font-bold text-white hover:bg-accent-hover"
                  >
                    Book for Team
                  </Link>
                  <Link
                    to={withTraining(
                      "/login/individual?mode=signup",
                      courseRef(course.title),
                    )}
                    className="flex-1 rounded-full border border-line bg-accent/10 px-3 py-2 text-center text-xs font-bold text-ink hover:bg-accent/10"
                  >
                    Join Solo
                  </Link>
                </div>
              </div>
            ))}
          </div>
          <Pager
            className="mt-4"
            label="Courses"
            page={coursePager.page}
            pageCount={coursePager.pageCount}
            onPage={coursePager.setPage}
          />
        </div>
      </TabPanel>

      {/* Join Choice Modal */}
      {actionTraining ? (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-white/75 p-4 backdrop-blur-[2px]"
          role="presentation"
          onClick={() => setActionTraining(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="training-login-choice-title"
            className="w-full max-w-md rounded-2xl border border-line bg-white p-6 shadow-card"
            onClick={(event) => event.stopPropagation()}
          >
            {(() => {
              const scheduled = isScheduledTraining(actionTraining.status);
              const mode = scheduled ? "?mode=signup" : "";
              const orgPath = withTraining(
                `/login/organization${mode}`,
                actionTraining.training_code,
              );
              const individualPath = withTraining(
                `/login/individual${mode}`,
                actionTraining.training_code,
              );
              return (
                <>
                  <h2
                    id="training-login-choice-title"
                    className="text-lg font-bold text-ink"
                  >
                    {scheduled ? "Join Training As" : "Continue As"}
                  </h2>
                  <p className="mt-2 text-sm leading-6 text-ink-2">
                    {scheduled
                      ? "Open Organization or Individual Signup for "
                      : "Do you want to open Login / Signup as an Organization or as an Individual for "}
                    <span className="font-semibold text-ink">
                      {actionTraining.programme_title || actionTraining.title}
                    </span>
                    ?
                  </p>
                  <div className="mt-5 grid gap-3 sm:grid-cols-2">
                    <Link
                      to={orgPath}
                      onClick={() => setActionTraining(null)}
                      className="inline-flex items-center justify-center rounded-full bg-accent px-4 py-3 text-sm font-bold text-white transition hover:bg-accent-hover"
                    >
                      Organization{scheduled ? " Signup" : ""}
                    </Link>
                    <Link
                      to={individualPath}
                      onClick={() => setActionTraining(null)}
                      className="inline-flex items-center justify-center rounded-full border border-line bg-accent/10 px-4 py-3 text-sm font-bold text-ink transition hover:border-accent hover:bg-accent/10"
                    >
                      Individual{scheduled ? " Signup" : ""}
                    </Link>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActionTraining(null)}
                    className="mt-4 w-full rounded-full border border-line px-4 py-2.5 text-sm font-semibold text-ink-2 transition hover:bg-white/[0.04]"
                  >
                    Cancel
                  </button>
                </>
              );
            })()}
          </div>
        </div>
      ) : null}
    </PageShell>
  );
}
