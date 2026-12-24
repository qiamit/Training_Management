import { onRequest } from "firebase-functions/v2/https";
import { messageDeliverySecrets } from "./lib/messageDelivery";
import { REGION } from "./region";
import { handleCreateIndividual } from "./handlers/createIndividual";
import { handleCreateOrganization } from "./handlers/createOrganization";
import { handleCreateTrainer } from "./handlers/createTrainer";
import { handleDeleteTrainer } from "./handlers/deleteTrainer";
import { handleDraftTrainingInvitationEmail } from "./handlers/draftTrainingInvitationEmail";
import { handleEvaluateTraineeAnswers } from "./handlers/evaluateTraineeAnswers";
import { handleGenerateAnswerSheet } from "./handlers/generateAnswerSheet";
import { handleGeneratePresentation } from "./handlers/generatePresentation";
import { handleGenerateQuestionPaper } from "./handlers/generateQuestionPaper";
import { handleListUpcomingTrainings } from "./handlers/listUpcomingTrainings";
import { handleRateTrainingEffectiveness } from "./handlers/rateTrainingEffectiveness";
import { handleSendTrainingInvitation } from "./handlers/sendTrainingInvitation";
import { handleSubmitEnquiry } from "./handlers/submitEnquiry";

const ALLOWED_CORS_ORIGINS = [
  "https://qictpl.com",
  "https://www.qictpl.com",
  "https://training-management-8b88e.web.app",
  "https://training-management-8b88e.firebaseapp.com",
  "http://localhost:3000",
  "http://127.0.0.1:3000",
  "http://localhost:5173",
];

const defaultOpts = {
  region: REGION,
  cors: ALLOWED_CORS_ORIGINS,
  timeoutSeconds: 120,
  memory: "512MiB" as const,
  // Each copy takes 80 requests at once. More copies only make a flood of
  // requests cost more (README, "Staying free").
  maxInstances: 3,
};

const aiOpts = {
  region: REGION,
  cors: ALLOWED_CORS_ORIGINS,
  timeoutSeconds: 300,
  memory: "1GiB" as const,
  maxInstances: 3,
};

export const createIndividual = onRequest(defaultOpts, handleCreateIndividual);
export const createOrganization = onRequest(
  defaultOpts,
  handleCreateOrganization,
);
export const createTrainer = onRequest(defaultOpts, handleCreateTrainer);
export const deleteTrainer = onRequest(defaultOpts, handleDeleteTrainer);
// Public (no sign-in): sanitized list for the website's Trainings page.
export const listUpcomingTrainings = onRequest(
  defaultOpts,
  handleListUpcomingTrainings,
);
// Public (no sign-in): saves an enquiry from the website's Contact page.
export const submitEnquiry = onRequest(
  { ...defaultOpts, timeoutSeconds: 30, memory: "256MiB", maxInstances: 2 },
  handleSubmitEnquiry,
);
export const sendTrainingInvitation = onRequest(
  { ...defaultOpts, secrets: messageDeliverySecrets },
  handleSendTrainingInvitation,
);

export const draftTrainingInvitationEmail = onRequest(
  aiOpts,
  handleDraftTrainingInvitationEmail,
);
export const evaluateTraineeAnswers = onRequest(
  aiOpts,
  handleEvaluateTraineeAnswers,
);
export const generateAnswerSheet = onRequest(
  aiOpts,
  handleGenerateAnswerSheet,
);
export const generatePresentation = onRequest(
  aiOpts,
  handleGeneratePresentation,
);
export const generateQuestionPaper = onRequest(
  aiOpts,
  handleGenerateQuestionPaper,
);
export const rateTrainingEffectiveness = onRequest(
  aiOpts,
  handleRateTrainingEffectiveness,
);

// --- Agent access: API keys, MCP server and REST tool API -------------------
// (imports kept with the block so it stays one self-contained addition)
import { handleApi } from "./handlers/api";
import { handleApiKeys } from "./handlers/apiKeys";
import { handleMcp } from "./handlers/mcp";

export const apiKeys = onRequest(defaultOpts, handleApiKeys);
export const mcp = onRequest(defaultOpts, handleMcp);
export const api = onRequest(defaultOpts, handleApi);

// In-app Claude assistant for super admins (reads via the tools above;
// changes are only proposed and need the user's confirmation in the app).
import { handleAssistant } from "./handlers/assistant";

export const assistant = onRequest(aiOpts, handleAssistant);

// Signed-in learners: the shared files of their own trainings.
import { handleStudyMaterial } from "./handlers/studyMaterial";

export const studyMaterial = onRequest(defaultOpts, handleStudyMaterial);

// Every morning: reminders for trainings, open payments and unfinished tests.
import { onSchedule } from "firebase-functions/v2/scheduler";
import { readDeliveryConfig } from "./lib/messageDelivery";
import { runReminders } from "./handlers/sendReminders";

export const sendReminders = onSchedule(
  {
    region: REGION,
    schedule: "0 9 * * *",
    timeZone: "Asia/Kolkata",
    timeoutSeconds: 300,
    memory: "512MiB",
    // Once a day, no hurry: see the CPU limit in notificationEvents.ts.
    cpu: "gcf_gen1",
    concurrency: 1,
    maxInstances: 1,
    // A failed run is tried again; reminders already sent are not repeated.
    retryCount: 3,
    secrets: messageDeliverySecrets,
  },
  async () => {
    await runReminders(new Date(), readDeliveryConfig().email);
  },
);

// Database changes that people hear about in their notification bell.
export {
  notifyEvaluation,
  notifyNewEnquiry,
  notifyPayment,
  notifyTrainingRequest,
} from "./handlers/notificationEvents";

// AI marks for whole trainings, without a browser that has to stay open.
export { evaluateQueuedAnswers } from "./handlers/aiEvaluationQueue";
