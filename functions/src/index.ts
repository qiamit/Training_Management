import { onRequest } from "firebase-functions/v2/https";
import { handleCreateIndividual } from "./handlers/createIndividual";
import { handleCreateOrganization } from "./handlers/createOrganization";
import { handleCreateTrainer } from "./handlers/createTrainer";
import { handleDeleteTrainer } from "./handlers/deleteTrainer";
import { handleDraftTrainingInvitationEmail } from "./handlers/draftTrainingInvitationEmail";
import { handleEvaluateTraineeAnswers } from "./handlers/evaluateTraineeAnswers";
import { handleGenerateAnswerSheet } from "./handlers/generateAnswerSheet";
import { handleGeneratePresentation } from "./handlers/generatePresentation";
import { handleGenerateQuestionPaper } from "./handlers/generateQuestionPaper";
import { handleRateTrainingEffectiveness } from "./handlers/rateTrainingEffectiveness";
import { handleSendTrainingInvitation } from "./handlers/sendTrainingInvitation";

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
  region: "us-central1",
  cors: ALLOWED_CORS_ORIGINS,
  timeoutSeconds: 120,
  memory: "512MiB" as const,
  maxInstances: 10,
};

const aiOpts = {
  region: "us-central1",
  cors: ALLOWED_CORS_ORIGINS,
  timeoutSeconds: 300,
  memory: "1GiB" as const,
  maxInstances: 10,
};

export const createIndividual = onRequest(defaultOpts, handleCreateIndividual);
export const createOrganization = onRequest(
  defaultOpts,
  handleCreateOrganization,
);
export const createTrainer = onRequest(defaultOpts, handleCreateTrainer);
export const deleteTrainer = onRequest(defaultOpts, handleDeleteTrainer);
export const sendTrainingInvitation = onRequest(
  defaultOpts,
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
