// Fixed lists: services, stages, templates, workflow definitions and sample
// documents. Everything about the firm and its clients is invented.

import type { DeptCode, Service, WorkflowDef } from "./types";

export const ORG = { name: "Veltrane Associates", short: "Veltrane", domain: "veltrane.example", product: "FirmSphere" };
export const OFFICES = ["Mumbai", "New Delhi", "Bengaluru"] as const;

export const SERVICES: Service[] = ["Corporate Legal", "Merchant Banking", "Transaction Advisory", "Compliance Advisory", "Corporate Advisory"];
export const SERVICE_DEPT: Record<Service, DeptCode> = { "Corporate Legal": "LEG", "Merchant Banking": "MBK", "Transaction Advisory": "TAX", "Compliance Advisory": "CMP", "Corporate Advisory": "LEG" };
/** Words that point to a service in an enquiry. */
export const SERVICE_WORDS: [Service, RegExp][] = [
  ["Merchant Banking", /\b(ipo|public issue|rights issue|buy-?back|open offer|takeover|delisting|preferential issue|qip|listing|prospectus|lead manager|valuation report|fairness opinion)\b/i],
  ["Transaction Advisory", /\b(acqui\w+|merger|demerger|due diligence|share purchase|investor|fund ?rais\w+|series [a-e]|joint venture|divest\w*|term sheet)\b/i],
  ["Compliance Advisory", /\b(complian\w+|secretarial|annual filing|audit committee|policy|policies|data protection|insider trading|disclosure|regulat\w+)\b/i],
  ["Corporate Legal", /\b(contract\w*|agreement\w*|legal|litigation|dispute\w*|employment|ip|trademark\w*|shareholder\w*|lease|drafting|counsel)\b/i],
  ["Corporate Advisory", /\b(restructur\w+|governance|board|strategy|advisory|incorporat\w+|subsidiar\w+)\b/i],
];

export const SOURCES = ["Website", "Referral", "Event", "Partner", "Campaign", "Cold outreach"] as const;
export const CAMPAIGNS = ["Founders' legal clinic", "SME listing roadshow", "Governance briefing series", "Deal-ready webinar"] as const;
export const LEAD_STATUSES = ["New", "Unreviewed", "Contacted", "Qualified", "Nurturing", "Converted", "Disqualified"] as const;

export const STAGES = ["Qualification", "Initial Meeting", "Requirement Review", "Proposal Preparation", "Proposal Submitted", "Negotiation", "Due Diligence", "Won", "Lost"] as const;
export const STAGE_PROB: Record<(typeof STAGES)[number], number> = { Qualification: 10, "Initial Meeting": 20, "Requirement Review": 35, "Proposal Preparation": 45, "Proposal Submitted": 60, Negotiation: 75, "Due Diligence": 85, Won: 100, Lost: 0 };

export const MATTER_STATUSES = ["Intake", "Conflict Check", "Awaiting Engagement", "Active", "On Hold", "Completed", "Archived"] as const;
export const MANDATE_STAGES = ["Initial Discussion", "Requirement Assessment", "Mandate Proposal", "Mandate Signed", "Due Diligence", "Documentation", "Internal Review", "Execution", "Completed", "On Hold"] as const;
export const PRACTICE_AREAS = ["Mergers & acquisitions", "Commercial contracts", "Corporate governance", "Employment", "Regulatory & compliance", "Dispute resolution", "Private equity & venture"] as const;
export const TRANSACTION_TYPES = ["SME public issue", "Rights issue", "Buyback", "Open offer", "Preferential issue", "Valuation & fairness opinion", "M&A advisory"] as const;

export const DD_ITEMS = ["Constitutional documents", "Board and shareholder minutes", "Audited financial statements", "Material contracts", "Litigation register", "Related-party transactions", "Tax filings", "Promoter and director declarations"];
export const REVIEW_STEPS = ["Deal team review", "Legal review", "Head of merchant banking sign-off"];
export const CLOSURE_ITEMS = ["Final documents delivered", "Invoices raised", "Client feedback requested", "Originals returned", "File indexed for archive"];
export const MATTER_TASKS = ["Send engagement letter for signature", "Collect client identification documents", "Prepare a matter plan with key dates", "Hold kick-off call with the client"];
export const MANDATE_TASKS = ["Circulate the mandate letter", "Set up the due diligence register", "Agree the transaction timetable", "Schedule the internal review"];

export const INDUSTRIES = ["Manufacturing", "Renewable energy", "Technology", "Infrastructure", "Consumer products", "Healthcare", "Financial services", "Logistics", "Food & agriculture", "Textiles"] as const;
export const SEGMENTS = ["Listed company", "Large private", "Growth company", "Family business", "Start-up"] as const;

export interface ProposalTemplate {
  key: string;
  name: string;
  services: Service[];
  sections: { heading: string; guide: string }[];
}
export const TEMPLATES: ProposalTemplate[] = [
  {
    key: "legal",
    name: "Legal engagement proposal",
    services: ["Corporate Legal", "Corporate Advisory", "Compliance Advisory"],
    sections: [
      { heading: "Understanding of your requirement", guide: "We understand that {company} needs support with: {requirement}" },
      { heading: "Scope of work", guide: "Our {service} team will review the current position, advise on the options, prepare the documents needed and support {company} through to completion. Court appearances and government fees are outside this scope unless agreed in writing." },
      { heading: "Team", guide: "{owner} will be your relationship contact. A partner from {department} will lead the work and is responsible for its quality." },
      { heading: "Timetable", guide: "We can start within five working days of the signed engagement letter. A matter plan with key dates will follow the kick-off call." },
      { heading: "Professional fees", guide: "Our fee for this scope is {fee}, excluding taxes and out-of-pocket expenses. Work outside the scope is agreed in writing before it starts." },
      { heading: "Assumptions", guide: "This proposal assumes timely access to documents and people, and is subject to our conflict check and client acceptance process." },
    ],
  },
  {
    key: "banking",
    name: "Merchant banking mandate proposal",
    services: ["Merchant Banking", "Transaction Advisory"],
    sections: [
      { heading: "Transaction background", guide: "{company} has asked us to advise on: {requirement}" },
      { heading: "Scope of mandate", guide: "We will assess readiness, plan and run due diligence, coordinate the documentation and manage the transaction timetable with the other advisers." },
      { heading: "Deal team", guide: "{owner} will coordinate the relationship. The {department} department will staff the mandate, with the head of department responsible for internal review." },
      { heading: "Indicative milestones", guide: "Mandate letter, due diligence, documentation, internal review and execution. Dates are agreed after the requirement assessment." },
      { heading: "Professional fees", guide: "Our fee for this mandate is {fee}, excluding taxes, statutory fees and third-party costs." },
      { heading: "Conditions", guide: "The mandate is subject to satisfactory due diligence, internal approvals and all applicable regulatory requirements. We give no assurance on the outcome, pricing or timing of any transaction." },
    ],
  },
];

export const WORKFLOWS: WorkflowDef[] = [
  { key: "lead.new", name: "New lead assignment", trigger: "A lead is created", condition: "Always", steps: ["Check for duplicates", "Identify the service interest", "Assign the department", "Assign a relationship manager", "Create a first follow-up task", "Notify the assigned person"], param: { label: "First follow-up due in (hours)", value: 24 } },
  { key: "lead.inactive", name: "Follow-up reminder", trigger: "A lead has no recorded activity", condition: "Lead is open and quiet for the set number of days", steps: ["Find the quiet lead", "Notify the assigned person", "Create a follow-up task"], param: { label: "Days without activity", value: 10 } },
  { key: "task.escalate", name: "Overdue task escalation", trigger: "A task stays overdue", condition: "High priority, overdue by more than the set number of days", steps: ["Find the overdue task", "Notify the manager", "Mark the task as escalated"], param: { label: "Days overdue", value: 3 } },
  { key: "proposal.sent", name: "Proposal follow-up", trigger: "A proposal is sent", condition: "Always", steps: ["Update the opportunity stage", "Schedule a follow-up", "Notify the opportunity owner"], param: { label: "Follow up after (days)", value: 4 } },
  { key: "terms.exception", name: "Exceptional commercial terms", trigger: "A proposal is submitted for review", condition: "Discount is above the limit", steps: ["Compare the discount with the limit", "Send the approval to the managing partner"], param: { label: "Discount limit (%)", value: 10 } },
  { key: "opp.won", name: "Win handover", trigger: "An opportunity is won", condition: "Always", steps: ["Create or update the client record", "Assign the relationship manager", "Ask the practice head to open the engagement"], param: null },
  { key: "engagement.new", name: "New professional engagement", trigger: "An engagement is created", condition: "Always", steps: ["Generate a unique reference", "Assign the responsible professional", "Create standard tasks", "Generate the milestone checklist", "Notify the team"], param: null },
  { key: "deadline.near", name: "Upcoming deadline", trigger: "A key date approaches", condition: "Date falls within the set number of days", steps: ["Find the key date", "Notify the responsible professional", "Create a reminder task"], param: { label: "Days ahead", value: 5 } },
  { key: "payroll.prepared", name: "Payroll approval", trigger: "Payroll is submitted", condition: "No open exceptions", steps: ["Create the review task", "Notify the authorised approver", "Hold release until approved"], param: null },
  { key: "client.renewal", name: "Renewal reminder", trigger: "A client's renewal date approaches", condition: "Date falls within the set number of days", steps: ["Find the renewal", "Create a task for the relationship manager"], param: { label: "Days ahead", value: 30 } },
  { key: "stock.low", name: "Low stock alert", trigger: "Stock falls to its threshold", condition: "Quantity is at or below the threshold", steps: ["Compare stock with the threshold", "Notify the inventory administrator"], param: null },
  { key: "purchase.request", name: "Purchase approval", trigger: "A purchase is requested", condition: "Always", steps: ["Check the amount", "Send the approval to finance"], param: null },
];

export const KPI_DEFS = [
  { key: "bd", label: "Business development", weight: 20 },
  { key: "client", label: "Client servicing", weight: 15 },
  { key: "tasks", label: "Task completion", weight: 15 },
  { key: "tat", label: "Turnaround time", weight: 10 },
  { key: "quality", label: "Quality review", weight: 20 },
  { key: "collab", label: "Collaboration", weight: 10 },
  { key: "util", label: "Utilization", weight: 10 },
] as const;

export const VENDORS = ["Corvine Systems", "Papertrail Supplies", "Brightdesk Interiors", "Nimbus Mobile", "Cooper & Vane Office"];

export const INTEGRATIONS = [
  { key: "email", name: "Email and calendar", use: "Sends approved messages and syncs meetings", needs: "Mail provider access and admin consent" },
  { key: "sso", name: "Single sign-on", use: "Signs people in with the firm's identity provider", needs: "Identity provider metadata" },
  { key: "payroll", name: "Payroll provider", use: "Exchanges employee master data and approved payroll", needs: "Provider API access and licence" },
  { key: "accounting", name: "Accounting", use: "Passes won work and invoices to the ledger", needs: "Ledger API access" },
  { key: "telephony", name: "Telephony", use: "Logs calls against leads and clients", needs: "Telephony provider and call-recording policy" },
  { key: "messaging", name: "Business messaging", use: "Sends approved templates to opted-in contacts", needs: "Business account and approved templates" },
  { key: "esign", name: "E-signature", use: "Sends engagement letters for signature", needs: "Provider account" },
  { key: "dms", name: "Document management", use: "Stores matter documents in the firm's repository", needs: "Repository access and retention policy" },
];

const longDate = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
/** Sample documents, dated around the given day. */
export const sampleDocs = (now: Date) => SAMPLE_DOCS.map((d) => ({ ...d, text: d.text.replace(/\{\{(-?\d+)\}\}/g, (_, n: string) => longDate(new Date(now.getTime() + Number(n) * 86_400_000))) }));

const SAMPLE_DOCS = [
  {
    key: "spa",
    name: "Halcyon share purchase term sheet.txt",
    text: `TERM SHEET FOR PROPOSED SHARE PURCHASE
Date: {{-16}}
Parties: Halcyon Grid Storage Pvt. Ltd. (the Company) and Orrin Vale Capital LLP (the Investor).
1. Transaction. The Investor proposes to acquire 18% of the fully diluted share capital of the Company for a total consideration of ₹24,00,00,000.
2. Conditions precedent. Completion is subject to satisfactory legal and financial due diligence, board approval and execution of definitive agreements.
3. Exclusivity. The Company will not solicit other offers until {{42}}.
4. Long stop date. The parties intend to complete the transaction by {{101}}.
5. Board rights. The Investor may nominate one director while it holds at least 10% of the share capital.
6. Confidentiality. The terms of this document are confidential. Clauses 3 and 6 are binding; all other clauses are non-binding.
Signed for the Company: ____________`,
  },
  {
    key: "nda",
    name: "Mutual non-disclosure agreement.txt",
    text: `MUTUAL NON-DISCLOSURE AGREEMENT
Effective date: {{-19}}
Between: Arclight Infrastructure Group and Tessel Bridgeworks Ltd.
1. Purpose. The parties wish to explore a joint bid for a road concession.
2. Term. This agreement continues until {{711}}.
3. Permitted disclosure. Either party may disclose information to professional advisers who are bound by confidentiality.
4. Return of information. On written request, the recipient will return or destroy confidential information within 15 days.
5. Governing law. This agreement is governed by the laws of India and the courts at Mumbai have jurisdiction.`,
  },
  {
    key: "board",
    name: "Board resolution - rights issue.txt",
    text: `CERTIFIED COPY OF BOARD RESOLUTION
Meridian Industrial Holdings Pvt. Ltd.
Passed at the meeting of the Board of Directors held on {{-23}}
RESOLVED THAT the Company approves a rights issue of equity shares for an amount not exceeding ₹60,00,00,000, subject to applicable approvals.
RESOLVED FURTHER THAT Veltrane Associates be appointed as adviser to the issue.
RESOLVED FURTHER THAT the record date shall be {{33}}.
Certified true copy. Company Secretary: ____________`,
  },
];

export const ENQUIRY_EXAMPLE = {
  company: "Halcyon Grid Storage Pvt. Ltd.",
  contact: "Leena Fernandes",
  email: "leena.fernandes@halcyongrid.example",
  phone: "+91 22 5550 0148",
  city: "Mumbai",
  source: "Website" as const,
  requirement: "We are bringing in an investor for our battery storage business and need a legal team for the share purchase agreement, due diligence and shareholder agreement. We hope to complete before the end of March.",
  value: 4500000,
};

export const LOST_REASONS = ["Chose another adviser", "Budget not approved", "Project postponed", "Fees too high", "Conflict of interest"] as const;
