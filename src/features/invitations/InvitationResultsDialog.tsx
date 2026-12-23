import { useState } from "react";
import { Icon } from "@/components/icon";
import { InfoHint } from "@/components/info-hint";
import type {
  ChannelResult,
  InvitationOutcome,
  InvitationResult,
} from "./send-invitations";

const CELL = "border border-slate-200 px-3 py-2";

function ChannelStatus({ result }: { result: ChannelResult }) {
  if (result.status === "sent") {
    return <span className="font-semibold text-emerald-700">Sent</span>;
  }
  if (result.status === "not_configured") {
    return <span className="text-slate-500">Not Set Up</span>;
  }
  return (
    <span className="text-red-600">
      <span className="font-semibold">Not Sent</span>
      {result.reason ? (
        <span className="block text-xs">{result.reason}</span>
      ) : null}
    </span>
  );
}

/** Shows, person by person, which invitations really went out. */
export function InvitationResultsDialog({
  programmeTitle,
  outcome,
  onClose,
}: {
  programmeTitle: string;
  outcome: InvitationOutcome;
  onClose: () => void;
}) {
  const [openedIds, setOpenedIds] = useState<string[]>([]);
  const { results, missingSettings, error } = outcome;
  const sentCount = (channel: "app" | "email" | "whatsapp") =>
    `${results.filter((r) => r[channel].status === "sent").length}/${results.length}`;
  const missing = [...missingSettings.email, ...missingSettings.whatsapp];

  function whatsappCell(row: InvitationResult) {
    if (row.whatsapp.status === "sent" || !row.whatsappLink) {
      return <ChannelStatus result={row.whatsapp} />;
    }
    const opened = openedIds.includes(row.id);
    return (
      <div className="flex flex-col items-start gap-1.5">
        {row.whatsapp.status === "failed" ? (
          <ChannelStatus result={row.whatsapp} />
        ) : null}
        <a
          href={row.whatsappLink}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => setOpenedIds((ids) => [...ids, row.id])}
          className="rounded-lg border border-indigo-300 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
        >
          {opened ? "Open Again" : "Open WhatsApp"}
        </a>
      </div>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="invitation-results-title"
    >
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-xl bg-white p-5 shadow-xl">
        <div className="mb-4 flex items-start justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h2
                id="invitation-results-title"
                className="text-lg font-semibold text-slate-900"
              >
                Invitation Results
              </h2>
              <InfoHint label="About invitation results">
                Sent means the email or WhatsApp service accepted the message. A
                wrong address or number can still stop it later. Open WhatsApp
                starts a chat with the invitation typed in; press send there.
              </InfoHint>
            </div>
            <p className="mt-1 text-sm text-slate-700">{programmeTitle}</p>
          </div>
          <button
            type="button"
            title="Close"
            aria-label="Close"
            className="modal-close"
            onClick={onClose}
          >
            <Icon name="close" />
          </button>
        </div>

        {error ? (
          <p role="alert" className="mb-3 text-sm text-red-600">
            Sending stopped early: {error}
          </p>
        ) : null}
        {missing.length > 0 ? (
          <p className="mb-3 text-sm text-amber-800">
            {missingSettings.email.length > 0 && missingSettings.whatsapp.length > 0
              ? "Email and automatic WhatsApp are not set up yet."
              : missingSettings.email.length > 0
                ? "Email is not set up yet."
                : "Automatic WhatsApp is not set up yet."}{" "}
            <InfoHint label="Missing settings">
              Missing on the server: {missing.join(", ")}. The steps are in the
              README under Email and WhatsApp Invitations.
            </InfoHint>
          </p>
        ) : null}

        <div className="overflow-x-auto rounded-xl border border-slate-200">
          <table className="w-full min-w-[34rem] border-collapse text-left text-sm">
            <thead className="bg-slate-50 text-xs text-slate-500">
              <tr>
                <th className={CELL}>Name</th>
                <th className={CELL}>Portal ({sentCount("app")})</th>
                <th className={CELL}>WhatsApp ({sentCount("whatsapp")})</th>
                <th className={CELL}>Email ({sentCount("email")})</th>
              </tr>
            </thead>
            <tbody>
              {results.map((row) => (
                <tr key={row.id} className="align-top">
                  <td className={`${CELL} font-medium text-slate-900`}>
                    {row.name}
                  </td>
                  <td className={CELL}>
                    <ChannelStatus result={row.app} />
                  </td>
                  <td className={CELL}>{whatsappCell(row)}</td>
                  <td className={CELL}>
                    <ChannelStatus result={row.email} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
