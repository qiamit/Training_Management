import { firebaseClient } from "@/lib/firebase/client";

export type ChannelResult = {
  status: "sent" | "failed" | "not_configured";
  reason?: string;
};

export type InvitationResult = {
  id: string;
  name: string;
  app: ChannelResult;
  email: ChannelResult;
  whatsapp: ChannelResult;
  whatsappLink: string | null;
};

export type InvitationOutcome = {
  results: InvitationResult[];
  missingSettings: { email: string[]; whatsapp: string[] };
  /** Set when some participants were never attempted. */
  error: string | null;
};

type InvitationDetails = {
  sessionId: string;
  trainingRequestId: string;
  programmeTitle: string;
  /** Address of an onsite or hybrid training. */
  venue?: string;
  /** Platform and link are empty for a purely onsite training. */
  meetingPlatform: string;
  meetingLink: string;
  meetingPassword?: string;
  startsAt: string;
  trainerName: string;
  emailSubject?: string;
  emailHtmlTemplate?: string;
};

// The server function accepts at most this many participants per call.
const BATCH_SIZE = 50;

export async function sendInvitations(
  participants: Array<{ id: string; name: string }>,
  details: InvitationDetails,
): Promise<InvitationOutcome> {
  const outcome: InvitationOutcome = {
    results: [],
    missingSettings: { email: [], whatsapp: [] },
    error: null,
  };

  for (let start = 0; start < participants.length; start += BATCH_SIZE) {
    const batch = participants.slice(start, start + BATCH_SIZE);
    const { data, error } = await firebaseClient.functions.invoke<{
      results?: InvitationResult[];
      missingSettings?: InvitationOutcome["missingSettings"];
      error?: string;
    }>("send-training-invitation", {
      body: { ...details, participantIds: batch.map((p) => p.id) },
    });

    if (error || !data?.results) {
      outcome.error =
        error?.message ?? data?.error ?? "The server sent no delivery results.";
      const notAttempted: ChannelResult = {
        status: "failed",
        reason: "Not confirmed as sent.",
      };
      for (const p of participants.slice(start)) {
        outcome.results.push({
          ...p,
          app: notAttempted,
          email: notAttempted,
          whatsapp: notAttempted,
          whatsappLink: null,
        });
      }
      break;
    }

    outcome.results.push(...data.results);
    if (data.missingSettings) outcome.missingSettings = data.missingSettings;
  }

  return outcome;
}

/** True when at least one participant was reached on at least one channel. */
export function anyInvitationSent({ results }: InvitationOutcome): boolean {
  return results.some((r) =>
    [r.app, r.email, r.whatsapp].some((channel) => channel.status === "sent"),
  );
}
