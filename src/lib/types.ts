export interface Rec {
  id: string;
  createdAt: string;
}
export type Role = "admin" | "executive" | "head" | "bdm" | "rm" | "sales" | "legal" | "banking" | "hr" | "payroll" | "finance" | "inventory" | "employee" | "auditor";
export type DeptCode = "EXE" | "LEG" | "MBK" | "TAX" | "CMP" | "BDV" | "HRD" | "FIN" | "ADM";
export type Service = "Corporate Legal" | "Merchant Banking" | "Transaction Advisory" | "Compliance Advisory" | "Corporate Advisory";

export interface User extends Rec {
  name: string;
  email: string;
  role: Role;
  title: string;
  dept: DeptCode;
  managerId: string | null;
  office: string;
  hue: number;
  phone: string;
  joined: string;
  mfa: boolean;
  active: boolean;
  featured?: boolean;
}
export interface Department {
  code: DeptCode;
  name: string;
  headId: string;
  practice: boolean;
}

export type OrgStatus = "Client" | "Prospect" | "Dormant";
export interface Org extends Rec {
  ref: string;
  name: string;
  industry: string;
  segment: string;
  city: string;
  status: OrgStatus;
  rmId: string;
  dept: DeptCode;
  since: string | null;
  renewal: string | null;
  related: string[];
  note: string;
}
export interface Contact extends Rec {
  orgId: string;
  name: string;
  title: string;
  email: string;
  phone: string;
  primary: boolean;
  authorised: boolean;
}

export type LeadStatus = "New" | "Unreviewed" | "Contacted" | "Qualified" | "Nurturing" | "Converted" | "Disqualified";
export interface Triage {
  service: Service;
  dept: DeptCode;
  priority: "High" | "Medium" | "Low";
  ownerId: string;
  nextAction: string;
  missing: string[];
}
export interface Lead extends Rec {
  ref: string;
  company: string;
  orgId: string | null;
  contact: string;
  email: string;
  phone: string;
  city: string;
  service: Service | null;
  source: string;
  campaign: string | null;
  referrer: string | null;
  requirement: string;
  value: number;
  status: LeadStatus;
  ownerId: string | null;
  dept: DeptCode | null;
  lastActivityAt: string;
  firstResponseAt: string | null;
  nextFollowUp: string | null;
  oppId: string | null;
  confirmed: boolean;
}

export type Stage = "Qualification" | "Initial Meeting" | "Requirement Review" | "Proposal Preparation" | "Proposal Submitted" | "Negotiation" | "Due Diligence" | "Won" | "Lost";
export interface Opp extends Rec {
  ref: string;
  name: string;
  company: string;
  orgId: string | null;
  leadId: string | null;
  service: Service;
  dept: DeptCode;
  pipeline: "Legal & advisory" | "Merchant banking";
  value: number;
  stage: Stage;
  probability: number;
  closeDate: string;
  ownerId: string;
  history: { stage: Stage; at: string; by: string | null }[];
  lostReason: string | null;
  closedAt: string | null;
  requirement: string;
}
export type ProposalStatus = "Draft" | "In review" | "Approved" | "Changes requested" | "Sent" | "Accepted";
export interface Proposal extends Rec {
  ref: string;
  oppId: string;
  template: string;
  sections: { heading: string; body: string }[];
  fee: number;
  discount: number;
  status: ProposalStatus;
  authorId: string;
  version: number;
  sentAt: string | null;
  aiRunId: string | null;
}

export interface KeyDate {
  id: string;
  label: string;
  date: string;
  done: boolean;
  dependsOn?: string | null;
}
export interface Engagement extends Rec {
  ref: string;
  kind: "matter" | "mandate";
  title: string;
  orgId: string;
  oppId: string | null;
  area: string; // practice area or transaction type
  dept: DeptCode;
  leadId: string; // responsible partner or deal owner
  team: string[];
  status: string;
  restricted: boolean;
  value: number;
  opened: string;
  closed: string | null;
  dates: KeyDate[];
  conflict: { status: "Not run" | "Clear" | "Potential conflict" | "Waived"; note: string; by: string | null; at: string | null };
  checklist: { item: string; done: boolean; by: string | null; at: string | null }[]; // due diligence (mandates) or closure (matters)
  reviews: { step: string; status: "Pending" | "Approved"; by: string | null; at: string | null }[];
  notes: { at: string; by: string; text: string }[];
  hours: number;
  budget: number;
}

export interface DocExtraction {
  type: string;
  summary: string;
  parties: { name: string; quote: string }[];
  dates: { label: string; date: string; quote: string }[];
  points: { text: string; quote: string }[];
  missing: string[];
}
export interface Doc extends Rec {
  ref: string;
  name: string;
  engagementId: string | null;
  orgId: string | null;
  type: string;
  text: string;
  versions: { v: number; at: string; by: string; note: string }[];
  extraction: DocExtraction | null;
  verifiedBy: string | null;
  verifiedAt: string | null;
}

export type EntityType = "lead" | "opp" | "org" | "engagement" | "payroll" | "asset" | "person" | "none";
export interface Task extends Rec {
  title: string;
  ownerId: string;
  due: string;
  status: "Open" | "In progress" | "Done";
  priority: "High" | "Medium" | "Low";
  on: EntityType;
  onId: string | null;
  source: "Manual" | "Workflow" | "AI";
  doneAt: string | null;
  escalated: boolean;
}
export interface Activity extends Rec {
  kind: "Call" | "Email" | "Meeting" | "Note" | "System";
  by: string | null;
  on: EntityType;
  onId: string;
  text: string;
}

export type ApprovalKind = "Proposal" | "Commercial terms" | "Payroll" | "Purchase" | "Conflict waiver";
export interface Approval extends Rec {
  ref: string;
  kind: ApprovalKind;
  title: string;
  detail: string;
  amount: number | null;
  onId: string;
  href: string;
  requestedBy: string;
  approverId: string;
  status: "Pending" | "Approved" | "Rejected";
  decidedBy: string | null;
  decidedAt: string | null;
  note: string | null;
}

export interface WorkflowDef {
  key: string;
  name: string;
  trigger: string;
  condition: string;
  steps: string[];
  param: { label: string; value: number } | null;
}
export interface Workflow extends WorkflowDef {
  enabled: boolean;
}
export interface WorkflowRun extends Rec {
  key: string;
  subject: string;
  href: string | null;
  status: "Completed" | "Failed" | "Skipped";
  steps: { label: string; ok: boolean; detail: string }[];
  dedupe: string | null;
}

export interface Review extends Rec {
  userId: string;
  cycle: string;
  kpis: Record<string, { target: number; actual: number }>;
  goals: { text: string; progress: number }[];
  history: number[]; // last six months
  selfNote: string;
  managerNote: string;
  status: "Self review" | "Manager review" | "HR sign-off" | "Completed";
  coaching: { at: string; by: string; text: string }[];
  plan: { id: string; text: string; due: string; done: boolean; by: string }[];
}

export interface PayLine {
  userId: string;
  days: number;
  basic: number;
  allowances: number;
  deductions: number;
  net: number;
  exception: string | null;
  resolved: string | null;
}
export interface Payroll extends Rec {
  ref: string;
  period: string; // YYYY-MM
  status: "In preparation" | "Awaiting approval" | "Approved" | "Returned" | "Released";
  preparedBy: string | null;
  approvedBy: string | null;
  releasedAt: string | null;
  lines: PayLine[];
  log: { at: string; by: string; text: string }[];
}
export interface Leave extends Rec {
  userId: string;
  kind: "Annual" | "Sick" | "Casual";
  from: string;
  to: string;
  days: number;
  reason: string;
  status: "Pending" | "Approved" | "Declined";
  decidedBy: string | null;
}

export interface Asset extends Rec {
  ref: string;
  name: string;
  category: string;
  serial: string;
  purchased: string;
  cost: number;
  vendor: string;
  status: "Available" | "Assigned" | "In repair" | "Retired";
  userId: string | null;
  office: string;
  history: { at: string; text: string; by: string | null }[];
  maintenance: { at: string; kind: "Service" | "Repair" | "Upgrade"; text: string; cost: number; by: string | null }[];
}
export interface StockItem extends Rec {
  ref: string;
  name: string;
  office: string;
  qty: number;
  threshold: number;
  unitCost: number;
}
export interface Purchase extends Rec {
  ref: string;
  item: string;
  stockId: string | null;
  qty: number;
  amount: number;
  vendor: string;
  reason: string;
  by: string;
  status: "Awaiting approval" | "Approved" | "Rejected" | "Received";
}

export interface Notice extends Rec {
  userId: string;
  text: string;
  href: string;
  read: boolean;
}
export interface Audit extends Rec {
  by: string | null;
  action: string;
  entity: string;
  detail: string;
}
export interface SavedReport extends Rec {
  by: string;
  name: string;
  tab: string;
  query: string;
  schedule: "None" | "Weekly" | "Monthly";
}
export interface ImportBatch extends Rec {
  by: string;
  source: string;
  rows: number;
  imported: number;
  duplicates: number;
  invalid: number;
  issues: string[];
  status: "Trial" | "Imported";
}

/* ── AI ── */
export type AgentKey = "intake" | "qualify" | "copilot" | "followup" | "proposal" | "document" | "performance" | "knowledge" | "management";
export interface Citation {
  id: string;
  title: string;
  href?: string;
}
export interface AgentOutput {
  answer: string;
  confidence: "high" | "medium" | "low";
  citations: Citation[];
  handoff: { needed: boolean; to: string | null; reason: string | null };
  triage?: Triage;
  questions?: string[];
  actions?: string[];
  draft?: { to: string; subject: string; body: string; leadId?: string | null; orgId?: string | null };
  sections?: { heading: string; body: string }[];
  missing?: string[];
  doc?: DocExtraction;
  insights?: string[];
}
export interface AiRun extends Rec {
  traceId: string;
  agent: AgentKey;
  by: string | null;
  prompt: string;
  answer: string;
  sources: string[];
  mode: "live" | "offline";
  model: string;
  latencyMs: number;
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
  validation: "passed" | "repaired";
  tools: string[];
  promptVersion: string;
  note: string | null;
  outcome: "accepted" | "modified" | "dismissed" | null;
  feedback: "up" | "down" | null;
}

export interface Settings {
  orgName: string;
  primary: string;
  accent: string;
  tourEnabled: boolean;
  requireMfa: boolean;
  discountLimit: number;
  purchaseLimit: number;
  leaderboards: "Managers only" | "Sales team" | "Off";
  aiEnabled: boolean;
  pipelines: PipelineConfig[];
}

/** A sales pipeline: probability per stage, and whether it uses the due diligence stage. */
export interface PipelineConfig {
  name: Opp["pipeline"];
  probs: Record<string, number>;
  diligence: boolean;
}

export interface Workspace {
  seededAt: string;
  clock: { anchor: string; startedAt: number };
  settings: Settings;
  users: User[];
  departments: Department[];
  orgs: Org[];
  contacts: Contact[];
  leads: Lead[];
  opps: Opp[];
  proposals: Proposal[];
  engagements: Engagement[];
  docs: Doc[];
  tasks: Task[];
  activities: Activity[];
  approvals: Approval[];
  workflows: Workflow[];
  runs: WorkflowRun[];
  reviews: Review[];
  targets: Record<string, number>; // quarterly sales target per person
  payrolls: Payroll[];
  leaves: Leave[];
  assets: Asset[];
  stock: StockItem[];
  purchases: Purchase[];
  notices: Notice[];
  audit: Audit[];
  reports: SavedReport[];
  imports: ImportBatch[];
  aiRuns: AiRun[];
}
