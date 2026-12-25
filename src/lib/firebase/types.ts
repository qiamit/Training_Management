export type AppRole =
  | "super_admin"
  | "trainer"
  | "employee"
  | "org_admin"
  | "org_employee"
  | "individual";

export type ApprovalStatus = "pending" | "approved" | "rejected";

export type OrgType = "platform" | "tenant" | "independent";

export type ProgrammeStatus = "draft" | "published" | "archived";

export type SessionStatus =
  | "scheduled"
  | "in_progress"
  | "completed"
  | "cancelled";

export type EnrollmentStatus =
  | "enrolled"
  | "attended"
  | "completed"
  | "dropped";

export type InvoiceStatus = "draft" | "sent" | "paid" | "void";

export type Organization = {
  id: string;
  name: string;
  type: OrgType;
  industry: string | null;
  employee_count: string | null;
  iso_accreditations: string[];
  city: string | null;
  country: string | null;
  contact_email: string | null;
  contact_phone: string | null;
  contact_person_name: string | null;
  status: string;
  notes: string | null;
  gst_number: string | null;
  address: string | null;
  pin_code: string | null;
  state: string | null;
  logo_url: string | null;
  created_at: string;
  updated_at: string;
};

export type OrgAccreditation = {
  id: string;
  org_id: string;
  accreditation_name: string;
  certificate_number: string;
  validity_date: string | null;
  scope: string;
  created_by: string | null;
  created_at: string;
  updated_at: string;
};

export type Profile = {
  id: string;
  org_id: string | null;
  full_name: string;
  role: AppRole;
  approval_status: ApprovalStatus;
  is_active: boolean;
  designation: string | null;
  mobile: string | null;
  city: string | null;
  country: string | null;
  address: string | null;
  state: string | null;
  pin_code: string | null;
  occupation: string | null;
  qualification: string | null;
  photo_url: string | null;
  education: string | null;
  experience: string | null;
  skills: string | null;
  date_of_birth: string | null;
  industry: string | null;
  employee_count: string | null;
  email: string | null;
  employee_code: string | null;
  department: string | null;
  created_at: string;
  updated_at: string;
  /** Set on self-signed-up organization employees: the invite they accepted. */
  invite_id?: string | null;
};

export type LearnerEducation = {
  id: string;
  user_id: string;
  institution: string;
  degree: string;
  field_of_study: string;
  start_year: string | null;
  end_year: string | null;
  grade: string | null;
  created_at: string;
  updated_at: string;
};

export type LearnerSkill = {
  id: string;
  user_id: string;
  skill_name: string;
  proficiency: string;
  created_at: string;
  updated_at: string;
};

export type TrainingProgramme = {
  id: string;
  title: string;
  description: string;
  status: ProgrammeStatus;
  duration_hours: number | null;
  category: string | null;
  price_cents: number;
  delivery_mode: string;
  training_matter: string | null;
  presentation_notes: string | null;
  question_paper_notes: string | null;
  answer_sheet_notes: string | null;
  created_by: string | null;
  submitted_by_org_id: string | null;
  submitted_by_user_id: string | null;
  submission_notes: string;
  created_at: string;
  updated_at: string;
};

export type ProgrammeTrainingAssetCategory =
  | "matter_files"
  | "presentation"
  | "question_paper"
  | "answer_sheet";

export type ProgrammeTrainingAssetSourceType =
  | "file"
  | "website"
  | "youtube"
  | "text";

export type ProgrammeTrainingAsset = {
  id: string;
  programme_id: string;
  category: ProgrammeTrainingAssetCategory;
  source_type: ProgrammeTrainingAssetSourceType;
  file_name: string;
  file_url: string;
  storage_path: string;
  file_size: number | null;
  mime_type: string | null;
  uploaded_by: string | null;
  content_json?: unknown | null;
  /** Absent on older files, which means not shared. */
  shared_with_learners?: boolean | null;
  created_at: string;
};

export type TraineeEvaluationStatus =
  | "pending_send"
  | "link_sent"
  | "in_progress"
  | "submitted"
  | "evaluated";

export type TraineeEvaluationQuestion = {
  id: string;
  text: string;
  marks: number;
  type: "mcq" | "text";
  options?: string[];
  correctOptionIndex?: number;
};

export type TraineeEvaluationAnswer = {
  questionId: string;
  selectedOption?: number;
  textAnswer?: string;
};

export type TraineeQuestionEvaluation = {
  questionId: string;
  awardedMarks: number;
  feedback?: string;
  isCorrect?: boolean | null;
};

export type TraineeEvaluation = {
  id: string;
  training_request_id: string;
  session_id: string | null;
  programme_id: string | null;
  user_id: string;
  status: TraineeEvaluationStatus;
  questions: TraineeEvaluationQuestion[];
  answers: TraineeEvaluationAnswer[] | null;
  question_evaluations: TraineeQuestionEvaluation[] | null;
  score: number | null;
  max_score: number | null;
  passed: boolean | null;
  evaluator_notes: string | null;
  evaluated_by: string | null;
  evaluated_at: string | null;
  link_sent_at: string | null;
  submitted_at: string | null;
  effectiveness_rating: "effective" | "partial" | "not_effective" | null;
  effectiveness_notes: string | null;
  effectiveness_rated_at: string | null;
  created_at: string;
  updated_at: string;
};

export type TrainingSession = {
  id: string;
  /** Lets the learners on this training read the session (see firestore.rules). */
  training_request_id?: string | null;
  programme_id: string;
  title: string;
  starts_at: string | null;
  ends_at: string | null;
  location: string | null;
  status: SessionStatus;
  org_id: string | null;
  trainer_id: string | null;
  capacity: number | null;
  mode: string;
  notes: string | null;
  meeting_platform: string | null;
  meeting_link: string | null;
  meeting_password: string | null;
  meeting_started_at: string | null;
  meeting_ended_at: string | null;
  recording_url: string | null;
  meeting_ai_summary: string | null;
  created_at: string;
  updated_at: string;
};

export type Enrollment = {
  id: string;
  session_id: string;
  user_id: string;
  status: EnrollmentStatus;
  created_at: string;
};

export type Assessment = {
  id: string;
  session_id: string;
  title: string;
  passing_score: number;
  created_at: string;
};

export type AssessmentAttempt = {
  id: string;
  assessment_id: string;
  user_id: string;
  score: number | null;
  passed: boolean | null;
  submitted_at: string;
};

export type Certificate = {
  id: string;
  user_id: string;
  /** Missing on certificates made before trainings were recorded here. */
  training_request_id?: string | null;
  programme_id: string | null;
  session_id: string | null;
  title: string;
  issued_at: string;
  storage_path: string | null;
  created_at: string;
};

/** Party block snapshotted onto an invoice (supplier or buyer). */
export type InvoiceParty = {
  name: string;
  address: string | null;
  gstin: string | null;
  pan: string | null;
  state: string | null;
  /** Two-digit GST state code, e.g. "07" for Delhi. */
  state_code: string | null;
  email: string | null;
};

export type InvoiceLineItem = {
  description: string;
  /** Service Accounting Code. Null on a non-GST invoice. */
  sac: string | null;
  quantity: number;
  /** Rate per unit in paise, tax-exclusive. */
  rate_cents: number;
  /** quantity x rate_cents, in paise. */
  taxable_cents: number;
};

export type InvoiceKind = "tax_invoice" | "invoice";
export type InvoiceTaxType = "intra" | "inter" | "none";

/**
 * `amount_cents` is always the grand total payable (taxable value + GST).
 * Every field after `created_at` is a snapshot written when the invoice is
 * issued; invoices created before GST support have none of them and render as
 * a plain legacy invoice.
 */
export type Invoice = {
  id: string;
  org_id: string | null;
  invoice_number: string;
  amount_cents: number;
  currency: string;
  status: InvoiceStatus;
  issued_at: string | null;
  due_at: string | null;
  notes: string | null;
  training_request_id: string | null;
  user_id: string | null;
  created_at: string;
  updated_at?: string | null;
  invoice_kind?: InvoiceKind | null;
  /** Indian financial year, e.g. "2026-27". */
  financial_year?: string | null;
  /** Running number within the financial year. Never reused. */
  sequence_number?: number | null;
  /** "org-<orgId>" or "user-<userId>": who is billed for the training. */
  payer_key?: string | null;
  payment_ids?: string[] | null;
  supplier?: InvoiceParty | null;
  buyer?: InvoiceParty | null;
  buyer_kind?: "organization" | "individual" | null;
  place_of_supply?: string | null;
  /** True when the buyer's state was unknown and intra-state was assumed. */
  place_of_supply_assumed?: boolean | null;
  line_items?: InvoiceLineItem[] | null;
  gst_applicable?: boolean | null;
  /** GST rate in basis points (18% = 1800). */
  gst_rate_bps?: number | null;
  tax_type?: InvoiceTaxType | null;
  taxable_cents?: number | null;
  cgst_cents?: number | null;
  sgst_cents?: number | null;
  igst_cents?: number | null;
  tax_total_cents?: number | null;
  amount_in_words?: string | null;
  payment_reference?: string | null;
  payment_method?: PaymentMethod | null;
  paid_on?: string | null;
  voided_at?: string | null;
  voided_by?: string | null;
  void_reason?: string | null;
};

export type TrainingParticipantPaymentStatus =
  | "pending"
  | "link_sent"
  | "submitted"
  | "paid"
  | "waived";

export type PaymentMethod =
  | "upi"
  | "neft"
  | "imps"
  | "rtgs"
  | "cheque"
  | "cash"
  | "other";

/**
 * `amount_cents` is the tax-exclusive training charge (taxable value). GST, when
 * the provider is registered, is added on top on the payer's page and invoice.
 */
export type TrainingParticipantPayment = {
  id: string;
  training_request_id: string;
  user_id: string;
  /** Set when an organization pays for this learner. */
  org_id?: string | null;
  amount_cents: number;
  currency: string;
  payment_status: TrainingParticipantPaymentStatus;
  payment_link: string | null;
  payment_link_sent_at: string | null;
  notes: string | null;
  created_at: string;
  updated_at: string;
  /** UTR / transaction id supplied by the payer. */
  payment_reference?: string | null;
  payment_method?: PaymentMethod | null;
  /** Date the payer made the payment (YYYY-MM-DD). */
  paid_on?: string | null;
  /** Storage path of the uploaded screenshot / PDF, if any. */
  proof_storage_path?: string | null;
  proof_submitted_at?: string | null;
  proof_submitted_by?: string | null;
  verified_at?: string | null;
  verified_by?: string | null;
  /** Set by staff when a proof is rejected; status returns to link_sent. */
  rejection_reason?: string | null;
};

export type OrgInvite = {
  id: string;
  org_id: string;
  email: string;
  token: string;
  invited_by: string | null;
  accepted_at: string | null;
  expires_at: string;
  created_at: string;
  employee_code: string | null;
  designation: string | null;
  department: string | null;
  full_name: string | null;
  mobile: string | null;
};

export type ProgrammeAssignment = {
  id: string;
  programme_id: string;
  org_id: string | null;
  user_id: string | null;
  assigned_by: string | null;
  status: string;
  notes: string | null;
  assigned_at: string;
};

export type TrainingRequest = {
  id: string;
  org_id: string | null;
  programme_id: string | null;
  /** Human-readable Training ID (e.g. TRN-20260713-A1B2C3) */
  training_code: string;
  title: string;
  message: string;
  preferred_date: string | null;
  status: string;
  requested_by: string | null;
  employee_ids: string[];
  trainer_id: string | null;
  training_date: string | null;
  session_id: string | null;
  invitation_sent_at: string | null;
  /**
   * Organizations billed for their own people on a training that belongs to no
   * organization (staff assigned a mixed group). Lets each pay its share.
   */
  payer_org_ids?: string[] | null;
  hidden_from_qi: boolean;
  created_at: string;
  updated_at: string;
};

export type AttendanceStatus = "present" | "partial" | "absent";

/**
 * One learner on one training day. The id is
 * `<training_request_id>_<attendance_date>_<user_id>`, so a day can never hold
 * two marks for the same learner.
 */
export type TrainingAttendance = {
  id: string;
  training_request_id: string;
  user_id: string;
  /** Calendar day of the training, YYYY-MM-DD. */
  attendance_date: string;
  status: AttendanceStatus;
  remark: string | null;
  /** Name when marked, so the record stays readable if the profile goes. */
  learner_name: string;
  marked_by: string;
  marked_by_name: string;
  marked_at: string;
  created_at: string;
  updated_at: string;
};

export type CompanySettings = {
  org_id: string;
  ai_enabled: boolean;
  ai_provider: string | null;
  ai_model: string | null;
  ai_api_key: string | null;
  ai_system_prompt: string | null;
  letterhead_company_name: string | null;
  letterhead_tagline: string | null;
  letterhead_header: string | null;
  letterhead_footer: string | null;
  letterhead_logo_url: string | null;
  letterhead_show_gst: boolean;
  letterhead_primary_color: string | null;
  letterhead_accent_color: string | null;
  letterhead_signatory_name: string | null;
  letterhead_signatory_designation: string | null;
  bank_name: string | null;
  bank_account_name: string | null;
  bank_account_number: string | null;
  bank_ifsc: string | null;
  bank_branch: string | null;
  bank_upi_id: string | null;
  /** False when the provider is not GST-registered: invoices carry no tax. */
  invoice_gst_applicable?: boolean | null;
  /** Default GST rate in percent (e.g. 18). */
  invoice_gst_rate_percent?: number | null;
  invoice_sac_code?: string | null;
  invoice_prefix?: string | null;
  invoice_pan?: string | null;
  /** Two-digit GST state code of the provider; derived from state when blank. */
  invoice_state_code?: string | null;
  /** Automatic reminders are sent only when true. */
  reminders_enabled?: boolean | null;
  theme_primary_color: string | null;
  theme_accent_color: string | null;
  theme_mode: string;
  theme_sidebar_style: string | null;
  meeting_prefer_free_external: boolean;
  meeting_default_platform: string;
  meeting_mute_on_entry: boolean;
  meeting_waiting_room: boolean;
  meeting_allow_screen_share: boolean;
  meeting_allow_chat: boolean;
  meeting_recording_enabled: boolean;
  meeting_ai_summary_enabled: boolean;
  created_at: string;
  updated_at: string;
};

export type CompanyAiProvider = {
  id: string;
  org_id: string;
  display_name: string;
  provider: string;
  model_name: string;
  /** Set by the server when a key is saved; the key itself never comes back. */
  key_version?: string;
  /** The key's last four characters. */
  key_hint?: string;
  /** Rows from before the keys were in Secret Manager, until AI is next used. */
  api_key?: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type CompanyAiSkill = {
  id: string;
  org_id: string;
  skill_name: string;
  skill_key: string;
  description: string;
  skill_prompt: string;
  is_active: boolean;
  created_at: string;
  updated_at: string;
};

export type EnquiryStatus = "new" | "contacted" | "closed";

/** An enquiry sent from the website's Contact page. */
export type Enquiry = {
  id: string;
  name: string;
  organization: string | null;
  phone: string;
  email: string;
  service: string | null;
  standard: string | null;
  delivery_mode: string | null;
  message: string | null;
  status: EnquiryStatus;
  handled_by: string | null;
  created_at: string;
  updated_at: string;
};

export type AppNotification = {
  id: string;
  user_id: string;
  title: string;
  body: string;
  kind: string;
  /** Page to open (/dashboard/...) or an outside address such as a meeting. */
  link?: string | null;
  metadata: Record<string, unknown>;
  read_at: string | null;
  created_at: string;
};
