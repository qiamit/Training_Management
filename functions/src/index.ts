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
import { handleImprovePresentationSlide } from "./handlers/improvePresentationSlide";
import { handleRateTrainingEffectiveness } from "./handlers/rateTrainingEffectiveness";
import { handleSendTrainingInvitation } from "./handlers/sendTrainingInvitation";

const defaultOpts = {
  region: "us-central1",
  cors: true,
  timeoutSeconds: 120,
  memory: "512MiB" as const,
};

const aiOpts = {
  region: "us-central1",
  cors: true,
  timeoutSeconds: 300,
  memory: "1GiB" as const,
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
export const improvePresentationSlide = onRequest(
  aiOpts,
  handleImprovePresentationSlide,
);
export const rateTrainingEffectiveness = onRequest(
  aiOpts,
  handleRateTrainingEffectiveness,
);
