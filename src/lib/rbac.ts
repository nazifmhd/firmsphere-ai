// Roles, permissions and record-level visibility. Screens, store actions and
// the AI assistants all ask these same functions.

import type { Engagement, Lead, Opp, Org, Role, Task, User, Workspace } from "./types";

export type Permission =
  | "overview.firm"
  | "crm.view"
  | "leads.view"
  | "leads.edit"
  | "leads.assign"
  | "opps.view"
  | "opps.edit"
  | "clients.view"
  | "clients.edit"
  | "matters.view"
  | "matters.edit"
  | "mandates.view"
  | "mandates.edit"
  | "engagements.create"
  | "docs.verify"
  | "tasks.view"
  | "approvals.decide"
  | "workflows.view"
  | "workflows.manage"
  | "performance.self"
  | "performance.team"
  | "performance.all"
  | "reports.view"
  | "people.view"
  | "people.manage"
  | "payroll.view"
  | "payroll.prepare"
  | "payroll.approve"
  | "assets.view"
  | "assets.manage"
  | "purchases.request"
  | "ai.use"
  | "ai.oversight"
  | "admin.users"
  | "admin.settings"
  | "admin.import"
  | "audit.view";

export const ROLES: Role[] = ["admin", "executive", "head", "bdm", "rm", "sales", "legal", "banking", "hr", "payroll", "finance", "inventory", "employee", "auditor"];
const BD: Role[] = ["executive", "head", "bdm", "rm", "sales"];
const notAuditor = ROLES.filter((r) => r !== "auditor");

export const MATRIX: Record<Permission, Role[]> = {
  "overview.firm": ["executive", "auditor"],
  "crm.view": ["admin", ...BD, "auditor"],
  "leads.view": ["admin", ...BD, "auditor"],
  "leads.edit": ["bdm", "rm", "sales", "head"],
  "leads.assign": ["bdm", "head", "executive"],
  "opps.view": ["admin", ...BD, "auditor"],
  "opps.edit": ["bdm", "rm", "sales", "head"],
  "clients.view": ["admin", ...BD, "legal", "banking", "auditor"],
  "clients.edit": ["bdm", "rm", "head", "executive"],
  "matters.view": ["admin", "executive", "head", "legal", "rm", "auditor"],
  "matters.edit": ["head", "legal"],
  "mandates.view": ["admin", "executive", "head", "banking", "rm", "auditor"],
  "mandates.edit": ["head", "banking"],
  "engagements.create": ["head", "legal", "banking"],
  "docs.verify": ["head", "legal", "banking"],
  "tasks.view": notAuditor,
  "approvals.decide": ["executive", "head", "finance"],
  "workflows.view": ["admin", "executive", "head", "bdm", "auditor"],
  "workflows.manage": ["admin", "bdm"],
  "performance.self": notAuditor,
  "performance.team": ["executive", "head", "bdm", "hr"],
  "performance.all": ["executive", "hr"],
  "reports.view": ["executive", "head", "bdm", "hr", "payroll", "finance", "inventory", "auditor"],
  "people.view": ["admin", "executive", "head", "hr", "payroll", "auditor"],
  "people.manage": ["hr"],
  "payroll.view": ["payroll", "finance", "executive"],
  "payroll.prepare": ["payroll"],
  "payroll.approve": ["finance", "executive"],
  "assets.view": ["admin", "executive", "inventory", "finance", "auditor"],
  "assets.manage": ["inventory"],
  "purchases.request": ["inventory"],
  "ai.use": notAuditor,
  "ai.oversight": ["admin", "executive", "auditor"],
  "admin.users": ["admin"],
  "admin.settings": ["admin"],
  "admin.import": ["admin"],
  "audit.view": ["admin", "auditor", "executive"],
};

type U = Pick<User, "id" | "role" | "dept">;
export const can = (u: Pick<User, "role"> | null | undefined, p: Permission): boolean => Boolean(u && MATRIX[p].includes(u.role));

export class PermissionError extends Error {
  constructor(public perm: string) {
    super(`Permission denied: ${perm}`);
    this.name = "PermissionError";
  }
}

const FIRM_WIDE: Role[] = ["executive", "admin", "auditor"];

export function canSeeLead(u: U, l: Pick<Lead, "ownerId" | "dept">): boolean {
  if (!can(u, "leads.view")) return false;
  if (FIRM_WIDE.includes(u.role) || u.role === "bdm") return true;
  return l.ownerId === u.id || (u.role === "head" && l.dept === u.dept);
}
export function canSeeOpp(u: U, o: Pick<Opp, "ownerId" | "dept">): boolean {
  if (!can(u, "opps.view")) return false;
  if (FIRM_WIDE.includes(u.role) || u.role === "bdm") return true;
  return o.ownerId === u.id || (u.role === "head" && o.dept === u.dept);
}
/** Matters and mandates. A restricted engagement opens only for its team, the responsible person and the managing partner. */
export function canSeeEngagement(u: U, e: Engagement, orgs: Org[]): boolean {
  if (!can(u, e.kind === "matter" ? "matters.view" : "mandates.view")) return false;
  const onTeam = e.leadId === u.id || e.team.includes(u.id);
  if (e.restricted) return onTeam || u.role === "executive";
  if (onTeam || FIRM_WIDE.includes(u.role)) return true;
  if (u.role === "rm") return orgs.find((o) => o.id === e.orgId)?.rmId === u.id;
  return e.dept === u.dept;
}
export function canSeeOrg(u: U, o: Org, visible: Engagement[]): boolean {
  if (!can(u, "clients.view")) return false;
  if (FIRM_WIDE.includes(u.role) || u.role === "bdm" || o.rmId === u.id) return true;
  if (u.role === "head" && o.dept === u.dept) return true;
  return ["head", "legal", "banking"].includes(u.role) && visible.some((e) => e.orgId === o.id);
}
/** Everyone below a manager, however many levels down. */
export function reportsOf(s: Pick<Workspace, "users">, id: string): User[] {
  const under = new Map<string, User[]>();
  for (const u of s.users) if (u.managerId) (under.get(u.managerId) ?? under.set(u.managerId, []).get(u.managerId)!).push(u);
  const out: User[] = [];
  const walk = (m: string) => {
    for (const u of under.get(m) ?? []) {
      out.push(u);
      walk(u.id);
    }
  };
  walk(id);
  return out;
}
export function canSeePerson(s: Pick<Workspace, "users">, u: U, personId: string): boolean {
  return personId === u.id || can(u, "performance.all") || (can(u, "performance.team") && reportsOf(s, u.id).some((x) => x.id === personId));
}

export interface Scope {
  leads: Lead[];
  opps: Opp[];
  orgs: Org[];
  engagements: Engagement[];
  tasks: Task[];
}
/** The records one person may read. Screens, reports and AI retrieval start here. */
export function scopeFor(s: Workspace, u: User): Scope {
  const engagements = s.engagements.filter((e) => canSeeEngagement(u, e, s.orgs));
  const open = new Set(engagements.map((e) => e.id));
  const team = new Set([u.id, ...(can(u, "performance.team") ? reportsOf(s, u.id).map((x) => x.id) : [])]);
  return {
    leads: s.leads.filter((l) => canSeeLead(u, l)),
    opps: s.opps.filter((o) => canSeeOpp(u, o)),
    orgs: s.orgs.filter((o) => canSeeOrg(u, o, engagements)),
    engagements,
    tasks: s.tasks.filter((t) => (team.has(t.ownerId) || u.role === "executive") && (t.on !== "engagement" || t.ownerId === u.id || open.has(t.onId!))),
  };
}

export const ROLE_LABEL: Record<Role, string> = {
  admin: "Super administrator",
  executive: "Managing partner",
  head: "Practice head",
  bdm: "Business development manager",
  rm: "Relationship manager",
  sales: "Sales executive",
  legal: "Legal professional",
  banking: "Merchant banking team",
  hr: "HR officer",
  payroll: "Payroll officer",
  finance: "Finance approver",
  inventory: "Inventory administrator",
  employee: "Employee",
  auditor: "Auditor (read-only)",
};

export const PERM_LABEL: Record<Permission, string> = {
  "overview.firm": "Firm-wide overview",
  "crm.view": "Open the CRM workspace",
  "leads.view": "View leads",
  "leads.edit": "Create and edit leads",
  "leads.assign": "Assign and reassign leads",
  "opps.view": "View opportunities",
  "opps.edit": "Create and move opportunities",
  "clients.view": "View clients",
  "clients.edit": "Edit clients",
  "matters.view": "View legal matters",
  "matters.edit": "Edit legal matters",
  "mandates.view": "View mandates",
  "mandates.edit": "Edit mandates",
  "engagements.create": "Open engagements",
  "docs.verify": "Verify document extractions",
  "tasks.view": "Tasks",
  "approvals.decide": "Decide approvals",
  "workflows.view": "View workflows",
  "workflows.manage": "Configure workflows",
  "performance.self": "Own performance",
  "performance.team": "Team performance",
  "performance.all": "All performance records",
  "reports.view": "Reports",
  "people.view": "Employee directory",
  "people.manage": "Manage employee records",
  "payroll.view": "View payroll",
  "payroll.prepare": "Prepare payroll",
  "payroll.approve": "Approve payroll",
  "assets.view": "View assets and stock",
  "assets.manage": "Manage assets and stock",
  "purchases.request": "Request purchases",
  "ai.use": "Use AI assistants",
  "ai.oversight": "AI oversight",
  "admin.users": "Manage users",
  "admin.settings": "Firm settings",
  "admin.import": "Import and migrate data",
  "audit.view": "Audit history",
};
export const PERM_GROUPS: { label: string; perms: Permission[] }[] = [
  { label: "Business development", perms: ["crm.view", "leads.view", "leads.edit", "leads.assign", "opps.view", "opps.edit", "clients.view", "clients.edit"] },
  { label: "Professional work", perms: ["matters.view", "matters.edit", "mandates.view", "mandates.edit", "engagements.create", "docs.verify"] },
  { label: "Work and performance", perms: ["overview.firm", "tasks.view", "approvals.decide", "workflows.view", "workflows.manage", "performance.self", "performance.team", "performance.all", "reports.view"] },
  { label: "People, pay and assets", perms: ["people.view", "people.manage", "payroll.view", "payroll.prepare", "payroll.approve", "assets.view", "assets.manage", "purchases.request"] },
  { label: "Oversight", perms: ["ai.use", "ai.oversight", "admin.users", "admin.settings", "admin.import", "audit.view"] },
];
