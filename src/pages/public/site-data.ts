export const LOGIN_OPTIONS = [
  {
    role: "organization" as const,
    label: "Organization Login",
    hint: "Labs, plants & tenant admins",
    mark: "OR",
    markClass: "bg-[#2a4a6a]/45 text-[#d7e6f4] ring-[#7ea3c4]/35",
  },
  {
    role: "individual" as const,
    label: "Individual Login",
    hint: "Learners & organization employees",
    mark: "IN",
    markClass: "bg-[#3a556f]/50 text-[#e8eef5] ring-[#9bb4c9]/30",
  },
  {
    role: "trainer" as const,
    label: "Trainer Login",
    hint: "All trainers — deliver & evaluate sessions",
    mark: "TR",
    markClass: "bg-[#1e4d72]/55 text-[#dceaf6] ring-[#6f9bc0]/35",
  },
  {
    role: "quality-international" as const,
    label: "QI Staff Login",
    hint: "Platform operators & QI staff",
    mark: "QI",
    markClass: "bg-white/12 text-white ring-white/25",
  },
];

export const LIFECYCLE_STEPS = [
  {
    step: "01",
    title: "Assess competence needs",
    body: "Identify technical, quality-system, and analyst skill gaps against ISO standards, lab SOPs, test methods, and NABL accreditation expectations.",
  },
  {
    step: "02",
    title: "Plan the annual calendar",
    body: "Structure a yearly training calendar prioritized by scope risk, new equipment/methods, personnel onboarding, and upcoming audit timelines.",
  },
  {
    step: "03",
    title: "Deliver expert training",
    body: "Conduct technical, method-focused, and compliance programmes online, on-site, or blended with laboratory-experienced faculty and assessors.",
  },
  {
    step: "04",
    title: "Verify competence",
    body: "Administer structured question papers, practical assessments, and effectiveness evaluations to demonstrate verifiable staff competence.",
  },
  {
    step: "05",
    title: "Close audit & skill gaps",
    body: "Convert assessment and internal audit observations into targeted retraining, coaching, and documented corrective actions.",
  },
  {
    step: "06",
    title: "Keep evidence audit-ready",
    body: "Maintain centralized digital attendance, evaluations, effectiveness reviews, and issued certificates ready for surveillance and reassessment.",
  },
];

export const SERVICES_LIST = [
  {
    code: "01",
    category: "Planning",
    title: "Training according to your yearly plans",
    summary:
      "We plan, schedule, and deliver competence training aligned to your annual laboratory training calendar.",
    details:
      "Most accredited laboratories struggle to execute their annual training plan consistently before surveillance visits. QICTPL takes end-to-end scheduling ownership across all quarters so every analyst, technician, and quality manager meets planned training hours on time.",
    deliverables: [
      "Annual Training Needs Identification (TNI) & Matrix",
      "Quarter-wise scheduled calendar with automated reminders",
      "Progress dashboard for lab management & QA heads",
    ],
    standards: ["ISO/IEC 17025 Cl. 6.2", "ISO 15189", "NABL"],
  },
  {
    code: "02",
    category: "Custom Training",
    title: "Trainings on your programmes",
    summary:
      "Custom sessions built around your SOPs, methods, instruments, and quality system requirements.",
    details:
      "Bring your own syllabus, lab SOPs, or internal programme requirements. Our trainers design custom slide decks, case studies, and assessments tailored directly to your laboratory scope, matrices, and instruments.",
    deliverables: [
      "Programme-specific presentation & reference notes",
      "Custom evaluation paper aligned to your SOPs",
      "Direct submission & tracking inside the QICTPL portal",
    ],
    standards: ["Custom SOPs", "Lab QMS", "IS / ASTM / APHA"],
  },
  {
    code: "03",
    category: "Technical",
    title: "Technical training on test methods",
    summary:
      "Hands-on and method-focused training for analysts covering technique, accuracy, and documentation.",
    details:
      "Deep technical training on chemical, mechanical, metallurgical, construction material, water, environmental, food, and calibration test methods — emphasizing sample handling, repeatability, quality control checks, and raw data traceability.",
    deliverables: [
      "Method verification & validation walkthroughs",
      "Intermediate checks, calibration curves & QC charting",
      "Practical analyst competence checklists",
    ],
    standards: ["ISO/IEC 17025 Cl. 7.2", "Method Verification", "IQC / PT"],
  },
  {
    code: "04",
    category: "Auditing",
    title: "Internal audit of your lab",
    summary:
      "Independent internal audits as per ISO/IEC 17025 and ISO/IEC 17043 with clear findings and follow-up.",
    details:
      "Objective third-party internal audits conducted by experienced laboratory assessors covering management system clauses, technical vertical audits, witnessing of tests, record verification, and Non-Conformity (NC) closure guidance.",
    deliverables: [
      "Audit plan, clause-wise checklist & vertical audit trail",
      "Detailed NC & Opportunity for Improvement (OFI) report",
      "Root Cause Analysis (RCA) & CAPA closure verification",
    ],
    standards: ["ISO/IEC 17025 Cl. 8.8", "ISO/IEC 17043", "ISO 19011"],
  },
  {
    code: "05",
    category: "Verification",
    title: "Competence evaluation & certificates",
    summary:
      "Assessments, effectiveness review, and training certificates that support NABL and accreditation evidence.",
    details:
      "Every training session is backed by online/written evaluations, structured scoring, post-training effectiveness ratings (Effective / Partial / Not Effective), and professionally formatted A4 certificates downloadable directly by trainees and organizations.",
    deliverables: [
      "Structured MCQ & subjective competence evaluations",
      "Documented training effectiveness review report",
      "Digital certificates with unique training code & date",
    ],
    standards: ["ISO/IEC 17025 Cl. 6.2.5", "NABL Evidence"],
  },
  {
    code: "06",
    category: "Delivery",
    title: "Online & expert-led delivery",
    summary:
      "Zoom, Google Meet, Webex, and Teams sessions with expert trainers and structured learning records.",
    details:
      "Interactive instructor-led live online training sessions with screen-shared calculations, live Q&A, attendance logging, and automated email/WhatsApp/portal joining invitations so multi-location teams can attend effortlessly.",
    deliverables: [
      "Live interactive sessions via Zoom / Meet / Webex / Teams",
      "Automated trainee invites & portal schedule access",
      "Digital training materials & reference handouts",
    ],
    standards: ["Pan-India Remote", "Multi-Site Labs"],
  },
  {
    code: "07",
    category: "Compliance",
    title: "Audit-ready training records",
    summary:
      "Attendance, evaluations, and certificates organized so your lab stays ready for surveillance and reassessment.",
    details:
      "Stop scrambling through folders before an assessment. All training requests, schedules, participant rosters, evaluation sheets, effectiveness ratings, invoices, and certificates stay linked by unique training codes inside your dedicated portal.",
    deliverables: [
      "Centralized employee competence history",
      "Instant PDF certificate & evaluation retrieval",
      "Complete audit trail from plan to certification",
    ],
    standards: ["ISO/IEC 17025 Cl. 8.4", "Surveillance Ready"],
  },
  {
    code: "08",
    category: "Metrology",
    title: "Uncertainty of measurement training",
    summary:
      "Practical GUM-based sessions to build reliable uncertainty budgets for methods, instruments, and reporting.",
    details:
      "Step-by-step workshops based on JCGM 100 (GUM) and NABL 141 covering Type A & Type B components, sensitivity coefficients, combined & expanded uncertainty, CMC calculation for calibration labs, and decision rules for statements of conformity.",
    deliverables: [
      "Worked Excel uncertainty budget templates",
      "Hands-on calculation exercises on lab-specific parameters",
      "Decision rule & guard-banding reporting guidance",
    ],
    standards: ["JCGM 100 (GUM)", "NABL 141", "ISO/IEC 17025 Cl. 7.6"],
  },
  {
    code: "09",
    category: "QMS Coaching",
    title: "Quality system & documentation coaching",
    summary:
      "Guidance on quality manuals, SOPs, forms, and controlled records aligned to accreditation requirements.",
    details:
      "Practical coaching for Quality Managers and Technical Managers on building lean, audit-compliant documentation: Quality Manuals, Procedures, Work Instructions, Risk & Opportunity registers, Management Review inputs, and Equipment/Calibration registers.",
    deliverables: [
      "Gap review of existing QMS documentation",
      "Risk-based thinking & MRM preparation coaching",
      "Document control & record retention best practices",
    ],
    standards: ["ISO/IEC 17025 Cl. 8", "ISO 9001:2015"],
  },
  {
    code: "10",
    category: "In-House",
    title: "On-site & blended training support",
    summary:
      "Flexible delivery at your laboratory or in hybrid format so teams can learn without disrupting operations.",
    details:
      "Our trainers visit your laboratory or plant for bench-side technical demonstrations, instrument calibration checks, and live mock audits — or combine on-site practicals with online theory sessions to optimize downtime and budget.",
    deliverables: [
      "Bench-side practical demonstration on your instruments",
      "Shift-friendly blended schedules for active plants/labs",
      "On-site mock audit & team readiness briefing",
    ],
    standards: ["Testing & Calibration Labs", "Industrial QC Plants"],
  },
];

export const STANDARDS_LIST = [
  {
    code: "ISO/IEC 17025:2017",
    title: "Testing & Calibration Laboratories",
    badge: "Flagship Focus",
    overview:
      "Comprehensive awareness, implementation, internal auditor, and technical competence programmes aligned with all structural, resource, process, and management system requirements.",
    keyTopics: [
      "Clause 6.2 Personnel competence, authorization & monitoring",
      "Clause 7.2 Method selection, verification & validation",
      "Clause 7.6 Evaluation of measurement uncertainty (GUM)",
      "Clause 7.7 Ensuring validity of results (IQC, PT/ILC, control charts)",
      "Clause 7.8.6 Statements of conformity & decision rules",
      "Clause 8.5–8.9 Risk/opportunity, internal audits & MRM",
    ],
  },
  {
    code: "ISO/IEC 17043:2023",
    title: "Proficiency Testing (PT) Providers",
    badge: "Updated 2023 Edition",
    overview:
      "Specialized training and internal audit support for Proficiency Testing providers transitioning to or maintaining compliance with ISO/IEC 17043:2023.",
    keyTopics: [
      "PT scheme design, homogeneity & stability testing",
      "Statistical design & performance evaluation (ISO 13528)",
      "Confidentiality, impartiality & subcontracting controls",
      "Assigned values, z-scores, En numbers & PT reporting",
      "Internal auditing of PT provider operations",
    ],
  },
  {
    code: "ISO 15189:2022",
    title: "Medical & Clinical Laboratories",
    badge: "Healthcare & Diagnostics",
    overview:
      "Quality management, risk management, pre-analytical/analytical/post-analytical controls, and internal auditor training for diagnostic and pathology laboratories.",
    keyTopics: [
      "Patient safety & risk-based laboratory management",
      "IQC, EQAS & biological reference intervals",
      "Method verification & measurement uncertainty in clinical testing",
      "Competence assessment of medical laboratory personnel",
    ],
  },
  {
    code: "ISO/IEC 17020:2012",
    title: "Inspection Bodies",
    badge: "Type A / B / C Bodies",
    overview:
      "Training for inspection personnel and technical managers covering impartiality, independence criteria, inspection methods, and audit readiness.",
    keyTopics: [
      "Impartiality & independence requirements (Annex A)",
      "Inspector qualification, witnessing & competence records",
      "Handling inspection items, reports & certificates",
      "Internal audit & management system compliance",
    ],
  },
  {
    code: "ISO 9001:2015",
    title: "Quality Management Systems",
    badge: "Enterprise & Plants",
    overview:
      "Practical QMS awareness, process-approach documentation, risk-based thinking, and internal auditor training for manufacturing plants and industrial service organizations.",
    keyTopics: [
      "Context of organization, leadership & quality objectives",
      "Process mapping, KPIs & continual improvement",
      "Internal auditing (ISO 19011) & CAPA effectiveness",
      "Integration with ISO/IEC 17025 Option B management systems",
    ],
  },
  {
    code: "JCGM 100 (GUM) & NABL",
    title: "Metrology, Uncertainty & Accreditation Policies",
    badge: "Technical Deep Dive",
    overview:
      "Applied metrology and NABL policy workshops ensuring labs meet exact assessor expectations during initial accreditation, surveillance, and scope extension.",
    keyTopics: [
      "Measurement uncertainty modeling & Excel budget validation",
      "Metrological traceability & calibration certificate interpretation",
      "NABL policy compliance, symbol usage & scope definition",
      "Root Cause Analysis (5-Why, Fishbone) & effective NC closure",
    ],
  },
];

export const SECTORS_SERVED = [
  {
    title: "Testing Laboratories",
    body: "Chemical, mechanical, metallurgical, construction materials, coal/minerals, water, environment, and food testing labs.",
  },
  {
    title: "Calibration Laboratories",
    body: "Electro-technical, thermal, mechanical, dimensional, mass, pressure, and fluid-flow calibration facilities.",
  },
  {
    title: "Proficiency Testing Providers",
    body: "ISO/IEC 17043 PT organizers requiring scheme design, statistical analysis, and internal audit support.",
  },
  {
    title: "Industrial QC & Steel/Power Plants",
    body: "In-house plant laboratories in steel, sponge iron, cement, power, mining, and manufacturing corridors.",
  },
  {
    title: "Medical & Diagnostic Labs",
    body: "Clinical biochemistry, pathology, microbiology, and molecular testing labs aligned with ISO 15189.",
  },
  {
    title: "Independent Professionals",
    body: "Lab analysts, QA/QC engineers, internal auditors, and fresh graduates building accredited laboratory careers.",
  },
];

export const CURRICULUM_CATALOGUE = [
  {
    category: "Accreditation & QMS",
    title: "ISO/IEC 17025:2017 Awareness & Implementation",
    duration: "2 Days (16 hrs)",
    mode: "Online / On-site",
    audience: "Lab Analysts, Quality & Technical Managers",
  },
  {
    category: "Internal Auditing",
    title: "Internal Auditor Course on ISO/IEC 17025:2017 & ISO 19011",
    duration: "4 Days (32 hrs)",
    mode: "Online / Blended",
    audience: "QA Managers, Senior Analysts, Prospective Auditors",
  },
  {
    category: "Metrology",
    title: "Estimation of Measurement Uncertainty (GUM / NABL 141)",
    duration: "2 Days (16 hrs)",
    mode: "Online / On-site",
    audience: "Testing & Calibration Engineers, Authorized Signatories",
  },
  {
    category: "Proficiency Testing",
    title: "ISO/IEC 17043:2023 & ISO 13528 Statistical Evaluation",
    duration: "3 Days (24 hrs)",
    mode: "Online / On-site",
    audience: "PT Coordinators, Statisticians, Quality Managers",
  },
  {
    category: "Technical Competence",
    title: "Method Validation, Verification & Quality Control Charts",
    duration: "2 Days (16 hrs)",
    mode: "Online / On-site",
    audience: "Analytical Chemists, Testing Supervisors",
  },
  {
    category: "Compliance & CAPA",
    title: "Root Cause Analysis, CAPA & Decision Rules for Audits",
    duration: "1 Day (8 hrs)",
    mode: "Online / On-site",
    audience: "Laboratory Heads, QA Officers, Compliance Teams",
  },
];

export const WHY_QI_PILLARS = [
  {
    title: "Laboratory-first expertise",
    body: "Built exclusively for testing, calibration, PT, and plant QC laboratories — not generic corporate soft-skill training.",
  },
  {
    title: "End-to-end lifecycle ownership",
    body: "From annual training plan and custom syllabus creation to live delivery, evaluations, effectiveness review, and certificates.",
  },
  {
    title: "Standards & NABL aligned",
    body: "Every module, checklist, and record maps directly to ISO/IEC 17025, ISO/IEC 17043, ISO 15189, and NABL assessor expectations.",
  },
  {
    title: "Integrated digital platform",
    body: "Dedicated web portals for Organizations, Individual Learners, Trainers, and QI Staff keep every record structured and accessible.",
  },
  {
    title: "Practical, audit-tested faculty",
    body: "Learn from practicing laboratory professionals and technical assessors who focus on real calculations, methods, and NC closure.",
  },
  {
    title: "Flexible delivery across India",
    body: "Attend live online from any location or schedule on-site bench-side training at your facility in Chhattisgarh and pan-India.",
  },
];

export const FAQ_ITEMS = [
  {
    q: "How can my laboratory manage its entire yearly training plan with QICTPL?",
    a: "Sign up through the Organization Portal, add your employees, and submit your annual training plan or custom programme requests. QICTPL schedules expert trainers, conducts online/on-site sessions, runs evaluations, and stores certificates directly in your organization dashboard.",
  },
  {
    q: "Are QICTPL training certificates accepted as competence evidence during NABL audits?",
    a: "Yes. Every training programme includes attendance tracking, documented competence evaluation (question paper & scoring), training effectiveness review, and a formal certificate with training code and date — fulfilling ISO/IEC 17025 Clause 6.2 record expectations.",
  },
  {
    q: "Can individual analysts or students join trainings without an organization account?",
    a: "Yes. Independent professionals, analysts, and learners can create an account via the Individual Portal, browse upcoming trainings, request programmes, complete evaluations, and download their certificates directly.",
  },
  {
    q: "Do you conduct on-site training and independent internal audits at our laboratory?",
    a: "Yes. Beyond live online sessions on Zoom, Google Meet, Webex, and Microsoft Teams, our trainers and auditors travel to client laboratories and industrial plants for on-site practical training and ISO/IEC 17025 / 17043 internal audits.",
  },
  {
    q: "How do organization employees access their assigned trainings and certificates?",
    a: "Organization Admins create or invite employees from their dashboard. Employees then sign in via the Individual Login portal to view assigned trainings, join online meetings, submit evaluations, and download A4 PDF certificates.",
  },
];
