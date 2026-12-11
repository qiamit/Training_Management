import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { firebaseClient } from "@/lib/firebase/client";
import { CURRICULUM_CATALOGUE } from "./site-data";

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
        setError(rpcError.message);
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

  return (
    <div>
      {/* Hero */}
      <section className="border-b border-[#d4a857]/20 bg-gradient-to-b from-[#0a1b2e] to-[#06101c] py-14 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-3xl">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#d4a857]">
              Training Calendar &amp; Programmes
            </p>
            <h1 className="mt-2 text-3xl font-extrabold tracking-tight text-[#f0d49a] sm:text-4xl lg:text-5xl">
              Upcoming trainings &amp; core curriculum
            </h1>
            <p className="mt-4 text-base leading-7 text-[#b3c8de]">
              Browse live scheduled batches directly from our training platform
              or explore our standard ISO/IEC, measurement uncertainty, and
              technical method courses. Need a custom date for your lab? Submit
              a request through the Organization or Individual portal.
            </p>
          </div>
        </div>
      </section>

      {/* Live Scheduled Trainings Section */}
      <section className="border-b border-white/10 bg-[#06101c] py-14">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="rounded-2xl border border-[#d4a857]/22 bg-[#0d1c30] p-5 sm:p-6">
            <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
              <div>
                <h2 className="text-xl font-extrabold text-[#f0d49a]">
                  Live Upcoming &amp; Active Trainings
                </h2>
                <p className="mt-1 text-xs text-[#9eb4cc]">
                  Synced directly with QICTPL&apos;s live training schedule.
                </p>
              </div>
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search programme, code, or mode…"
                className="w-full rounded-xl border border-white/15 bg-[#081424] px-3.5 py-2 text-sm text-[#e2eefb] placeholder:text-[#6f86a0] focus:border-[#d4a857]/60 focus:outline-none sm:w-72"
              />
            </div>

            <div className="mt-4 flex flex-wrap gap-2">
              {(
                [
                  { id: "all", label: "All" },
                  { id: "ongoing", label: "Ongoing" },
                  { id: "scheduled", label: "Scheduled" },
                  { id: "hold", label: "Hold" },
                  { id: "completed", label: "Completed" },
                ] as const
              ).map((tab) => {
                const active = filter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilter(tab.id)}
                    className={
                      active
                        ? "rounded-lg border border-[#d4a857]/55 bg-[#d4a857]/20 px-3 py-1.5 text-xs font-bold text-[#f0d9a0]"
                        : "rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-semibold text-[#a9bdd4] transition hover:border-[#d4a857]/35 hover:text-[#f0d9a0]"
                    }
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            <div className="mt-5">
              {loading ? (
                <p className="py-10 text-center text-sm text-[#93a9c2]">
                  Loading scheduled trainings…
                </p>
              ) : error ? (
                <p className="py-10 text-center text-sm text-red-300">
                  {error}
                </p>
              ) : filteredRows.length === 0 ? (
                <div className="rounded-xl border border-white/10 bg-[#081525] px-5 py-10 text-center">
                  <p className="text-sm font-semibold text-[#d2e2f2]">
                    No live batches matched this filter right now.
                  </p>
                  <p className="mt-1.5 text-xs text-[#93a9c2]">
                    Request any standard or custom training below — our team
                    schedules batches weekly for organizations and individuals.
                  </p>
                  <div className="mt-4 flex flex-wrap justify-center gap-3">
                    <Link
                      to="/login/organization?mode=signup"
                      className="rounded-lg bg-[#1f5f8b] px-4 py-2 text-xs font-bold text-white hover:bg-[#2874a8]"
                    >
                      Request as Organization
                    </Link>
                    <Link
                      to="/login/individual?mode=signup"
                      className="rounded-lg border border-[#d4a857]/35 bg-[#d4a857]/12 px-4 py-2 text-xs font-bold text-[#f0d9a0] hover:bg-[#d4a857]/20"
                    >
                      Register as Individual
                    </Link>
                  </div>
                </div>
              ) : (
                <div className="overflow-x-auto rounded-xl border border-white/10">
                  <table className="w-full min-w-[42rem] border-collapse text-left text-sm">
                    <thead className="bg-[#162a44] text-[11px] font-semibold uppercase tracking-wide text-[#d4a857]">
                      <tr>
                        <th className="border-b border-white/10 px-4 py-3">
                          Programme / Title
                        </th>
                        <th className="border-b border-white/10 px-4 py-3 text-center">
                          Date
                        </th>
                        <th className="border-b border-white/10 px-4 py-3 text-center">
                          Mode
                        </th>
                        <th className="border-b border-white/10 px-4 py-3 text-center">
                          Status
                        </th>
                        <th className="border-b border-white/10 px-4 py-3 text-center">
                          Action
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredRows.map((row) => {
                        const ongoing = isOngoingTraining(row.status);
                        const scheduled = isScheduledTraining(row.status);
                        return (
                          <tr
                            key={row.training_code}
                            className="border-b border-white/5 last:border-b-0 hover:bg-white/[0.03]"
                          >
                            <td className="px-4 py-3.5 font-semibold text-[#f0d49a]">
                              {row.programme_title || row.title}
                              {row.training_code ? (
                                <span className="mt-0.5 block text-[11px] font-normal text-[#8da5bf]">
                                  Code: {row.training_code}
                                </span>
                              ) : null}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3.5 text-center text-[#a9bdd4]">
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
                            <td className="whitespace-nowrap px-4 py-3.5 text-center capitalize text-[#a9bdd4]">
                              {row.mode || "—"}
                            </td>
                            <td className="whitespace-nowrap px-4 py-3.5 text-center">
                              <span className="inline-flex rounded-full border border-[#d4a857]/25 bg-[#d4a857]/12 px-2.5 py-0.5 text-[11px] font-semibold text-[#f0d9a0]">
                                {row.status}
                              </span>
                            </td>
                            <td className="whitespace-nowrap px-4 py-3.5 text-center">
                              {ongoing || scheduled ? (
                                <button
                                  type="button"
                                  onClick={() => setActionTraining(row)}
                                  className="rounded-lg bg-[#1f5f8b] px-3 py-1.5 text-xs font-bold text-white transition hover:bg-[#2874a8]"
                                >
                                  {scheduled ? "Join Training" : "Join / Login"}
                                </button>
                              ) : (
                                <span className="text-xs text-[#6f8298]">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Core Training Curriculum Catalogue */}
      <section className="bg-[#081524] py-14 sm:py-16">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="max-w-2xl">
            <p className="text-xs font-bold uppercase tracking-[0.16em] text-[#d4a857]">
              Signature Programmes
            </p>
            <h2 className="mt-2 text-2xl font-extrabold text-[#f0d49a] sm:text-3xl">
              Standard &amp; on-demand laboratory courses
            </h2>
            <p className="mt-2 text-sm text-[#a9bdd4]">
              Available for open individual enrollment or dedicated in-house
              batches customized to your laboratory&apos;s scope.
            </p>
          </div>

          <div className="mt-8 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
            {CURRICULUM_CATALOGUE.map((course) => (
              <div
                key={course.title}
                className="flex flex-col rounded-2xl border border-white/10 bg-[#0f2036] p-5"
              >
                <span className="w-fit rounded-full border border-[#d4a857]/30 bg-[#d4a857]/10 px-2.5 py-0.5 text-[11px] font-bold text-[#f0d9a0]">
                  {course.category}
                </span>
                <h3 className="mt-3 text-base font-bold text-[#f0d49a]">
                  {course.title}
                </h3>
                <dl className="mt-4 flex-1 space-y-1.5 text-xs text-[#9eb4cc]">
                  <div>
                    <dt className="inline font-semibold text-[#cfe0f2]">
                      Duration:{" "}
                    </dt>
                    <dd className="inline">{course.duration}</dd>
                  </div>
                  <div>
                    <dt className="inline font-semibold text-[#cfe0f2]">
                      Delivery:{" "}
                    </dt>
                    <dd className="inline">{course.mode}</dd>
                  </div>
                  <div>
                    <dt className="inline font-semibold text-[#cfe0f2]">
                      Audience:{" "}
                    </dt>
                    <dd className="inline">{course.audience}</dd>
                  </div>
                </dl>
                <div className="mt-5 flex gap-2">
                  <Link
                    to="/login/organization?mode=signup"
                    className="flex-1 rounded-lg bg-[#1f5f8b] px-3 py-2 text-center text-xs font-bold text-white hover:bg-[#2874a8]"
                  >
                    Book for Team
                  </Link>
                  <Link
                    to="/login/individual?mode=signup"
                    className="flex-1 rounded-lg border border-[#d4a857]/35 bg-[#d4a857]/12 px-3 py-2 text-center text-xs font-bold text-[#f0d9a0] hover:bg-[#d4a857]/20"
                  >
                    Join Solo
                  </Link>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Join Choice Modal */}
      {actionTraining ? (
        <div
          className="fixed inset-0 z-[90] flex items-center justify-center bg-[#050a14]/75 p-4 backdrop-blur-[2px]"
          role="presentation"
          onClick={() => setActionTraining(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="training-login-choice-title"
            className="w-full max-w-md rounded-2xl border border-[#d4a857]/25 bg-[#0f1c2e] p-6 shadow-[0_24px_60px_rgba(0,0,0,0.5)]"
            onClick={(event) => event.stopPropagation()}
          >
            {(() => {
              const scheduled = isScheduledTraining(actionTraining.status);
              const orgPath = scheduled
                ? "/login/organization?mode=signup"
                : "/login/organization";
              const individualPath = scheduled
                ? "/login/individual?mode=signup"
                : "/login/individual";
              return (
                <>
                  <h2
                    id="training-login-choice-title"
                    className="text-lg font-bold text-[#f0d49a]"
                  >
                    {scheduled ? "Join Training as" : "Continue as"}
                  </h2>
                  <p className="mt-2 text-sm leading-6 text-[#a9bdd4]">
                    {scheduled
                      ? "Open Organization or Individual Signup for "
                      : "Do you want to open Login / Signup as an Organization or as an Individual for "}
                    <span className="font-semibold text-[#f0d9a0]">
                      {actionTraining.programme_title || actionTraining.title}
                    </span>
                    ?
                  </p>
                  <div className="mt-5 grid gap-3 sm:grid-cols-2">
                    <Link
                      to={orgPath}
                      onClick={() => setActionTraining(null)}
                      className="inline-flex items-center justify-center rounded-xl bg-[#1f5f8b] px-4 py-3 text-sm font-bold text-white transition hover:bg-[#2874a8]"
                    >
                      Organization{scheduled ? " Signup" : ""}
                    </Link>
                    <Link
                      to={individualPath}
                      onClick={() => setActionTraining(null)}
                      className="inline-flex items-center justify-center rounded-xl border border-[#d4a857]/35 bg-[#d4a857]/12 px-4 py-3 text-sm font-bold text-[#f0d9a0] transition hover:border-[#d4a857]/55 hover:bg-[#d4a857]/20"
                    >
                      Individual{scheduled ? " Signup" : ""}
                    </Link>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActionTraining(null)}
                    className="mt-4 w-full rounded-xl border border-white/10 px-4 py-2.5 text-sm font-semibold text-[#a9bdd4] transition hover:bg-white/[0.04]"
                  >
                    Cancel
                  </button>
                </>
              );
            })()}
          </div>
        </div>
      ) : null}
    </div>
  );
}
