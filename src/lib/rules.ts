// Deterministic business rules. No I/O and no AI: the same inputs always give
// the same answer, and the assistants only repeat what these functions return.

import { SERVICE_DEPT, SERVICE_WORDS, STAGE_PROB } from "./catalog";
import type { Scope } from "./rbac";
import type { DeptCode, Engagement, Lead, Opp, Org, PayLine, Review, Service, Task, Triage, User, Workspace } from "./types";
import { addDays, clockNow, DAY, daysBetween, isoDate, round2, sum } from "./util";

type S = Workspace;

/* ── Names and duplicates ── */
const SUFFIX = /\b(pvt|private|ltd|limited|llp|inc|group|co|company|the)\b\.?/gi;
export const normName = (n: string) => n.toLowerCase().replace(SUFFIX, " ").replace(/[^a-z0-9]+/g, " ").trim();
const digits = (p: string) => p.replace(/\D/g, "").slice(-10);
const pairs = (s: string) => Array.from({ length: Math.max(0, s.length - 1) }, (_, i) => s.slice(i, i + 2));
/** How alike two names are, 0 to 1 (shared letter pairs). */
export function similarity(a: string, b: string): number {
  const x = normName(a);
  const y = normName(b);
  if (!x || !y) return 0;
  if (x === y) return 1;
  if (x[0] !== y[0]) return 0;
  const p = pairs(x);
  const q = pairs(y);
  const total = p.length + q.length;
  let hit = 0;
  for (const t of p) {
    const i = q.indexOf(t);
    if (i >= 0) {
      hit++;
      q.splice(i, 1);
    }
  }
  return (2 * hit) / Math.max(1, total);
}
const ALIKE = 0.86;
export interface DuplicateHit {
  kind: "lead" | "client";
  ref: string;
  name: string;
  reason: string;
  id: string;
}
export function findDuplicates(s: Pick<S, "leads" | "orgs">, l: { company: string; email?: string; phone?: string }, exclude?: string): DuplicateHit[] {
  const out: DuplicateHit[] = [];
  const email = l.email?.trim().toLowerCase();
  const phone = digits(l.phone ?? "");
  if (normName(l.company).length < 3 && !email && phone.length < 8) return out;
  for (const o of s.orgs) if (similarity(o.name, l.company) >= ALIKE) out.push({ kind: "client", ref: o.ref, name: o.name, reason: o.status === "Client" ? "Already a client" : "Organisation already on file", id: o.id });
  for (const x of s.leads) {
    if (x.id === exclude) continue;
    const reason = email && x.email.toLowerCase() === email ? "Same email" : phone.length >= 8 && digits(x.phone) === phone ? "Same phone number" : similarity(x.company, l.company) >= ALIKE ? "Same or similar company name" : null;
    if (reason) out.push({ kind: "lead", ref: x.ref, name: x.company, reason, id: x.id });
  }
  return out.slice(0, 6);
}

/* ── Lead triage and scoring ── */
export function serviceFor(text: string): Service | null {
  const scores = SERVICE_WORDS.map(([svc, re]) => [svc, (text.match(new RegExp(re.source, "gi")) ?? []).length] as const).sort((a, b) => b[1] - a[1]);
  return scores[0][1] > 0 ? scores[0][0] : null;
}
export function missingInfo(l: Pick<Lead, "contact" | "email" | "phone" | "value" | "requirement">): string[] {
  const t = l.requirement.toLowerCase();
  return [
    !l.contact && "Contact person",
    !l.email && "Email address",
    !l.phone && "Phone number",
    !l.value && "Budget or expected fee",
    !/\b(by|before|end of|within|week|weeks|month|months|quarter|january|february|march|april|may|june|july|august|september|october|november|december)\b/.test(t) && "Target date",
    !/\b(registration|cin|incorporated)\b/.test(t) && "Company registration details",
    l.requirement.trim().length < 60 && "A fuller description of the requirement",
  ].filter((x): x is string => Boolean(x));
}
export const isOpenLead = (l: Lead) => !["Converted", "Disqualified"].includes(l.status);
/** Open leads and opportunities per person: new work goes to whoever has the least. */
export function bdLoad(s: Pick<S, "leads" | "opps">, userId: string): number {
  return s.leads.filter((l) => l.ownerId === userId && isOpenLead(l)).length + 2 * s.opps.filter((o) => o.ownerId === userId && !isClosed(o)).length;
}
export const ownersFor = (s: Pick<S, "users">): User[] => s.users.filter((u) => u.active && (u.role === "rm" || u.role === "sales"));
export function leadScore(l: Lead, now: Date): { total: number; parts: { label: string; points: number; max: number }[] } {
  const quiet = daysBetween(l.lastActivityAt, now);
  const bySource: Record<string, number> = { Referral: 20, Partner: 16, Event: 12, Website: 12, Campaign: 8 };
  const parts = [
    { label: "Expected value", points: l.value >= 1e7 ? 30 : l.value >= 4e6 ? 24 : l.value >= 1.5e6 ? 16 : l.value > 0 ? 8 : 0, max: 30 },
    { label: "Source", points: bySource[l.source] ?? 4, max: 20 },
    { label: "Service is clear", points: serviceFor(l.requirement) ? 15 : 5, max: 15 },
    { label: "Information is complete", points: Math.max(0, 20 - missingInfo(l).length * 4), max: 20 },
    { label: "Recent contact", points: quiet <= 3 ? 15 : quiet <= 10 ? 10 : quiet <= 30 ? 5 : 0, max: 15 },
  ];
  return { total: sum(parts.map((p) => p.points)), parts };
}
export function triage(s: S, l: Lead): Triage {
  const service = serviceFor(l.requirement) ?? l.service ?? "Corporate Legal";
  const missing = missingInfo(l);
  const org = l.orgId ? s.orgs.find((o) => o.id === l.orgId) : null;
  const pool = ownersFor(s);
  const has = (id: string | null | undefined) => Boolean(id && pool.some((u) => u.id === id));
  const ownerId = has(org?.rmId) ? org!.rmId : has(l.ownerId) ? l.ownerId! : pool.map((u) => ({ u, n: bdLoad(s, u.id) })).sort((a, b) => a.n - b.n || a.u.name.localeCompare(b.u.name))[0].u.id;
  const score = leadScore(l, clockNow()).total;
  return {
    service,
    dept: SERVICE_DEPT[service],
    priority: score >= 65 ? "High" : score >= 45 ? "Medium" : "Low",
    ownerId,
    nextAction: missing.includes("Phone number") && missing.includes("Email address") ? "Find contact details" : l.status === "Qualified" ? "Convert to an opportunity" : service === "Merchant Banking" ? "Schedule a requirement assessment call" : "Schedule an initial consultation",
    missing,
  };
}

/* ── Pipeline ── */
export const isClosed = (o: Pick<Opp, "stage">) => o.stage === "Won" || o.stage === "Lost";
export const weighted = (o: Opp) => (isClosed(o) ? 0 : (o.value * o.probability) / 100);
export const probabilityFor = (stage: Opp["stage"], pipe?: { probs: Record<string, number> }) => pipe?.probs[stage] ?? STAGE_PROB[stage];

/** Calendar quarter containing a date, labelled by the Indian financial year (April to March). */
export function quarterOf(d: Date): { from: Date; to: Date; label: string } {
  const q = Math.floor(d.getMonth() / 3);
  const fy = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1;
  return { from: new Date(d.getFullYear(), q * 3, 1), to: new Date(d.getFullYear(), q * 3 + 3, 1), label: `Q${((q + 3) % 4) + 1} FY${String(fy).slice(2)}-${String(fy + 1).slice(2)}` };
}
export const inRange = (iso: string | null, from: Date, to: Date) => Boolean(iso && new Date(iso) >= from && new Date(iso) < to);

export interface SalesStat {
  userId: string;
  target: number;
  won: number;
  wonCount: number;
  lostCount: number;
  pipeline: number;
  expected: number;
  leads: number;
  contacted: number;
  qualified: number;
  overdue: number;
  followUpPct: number;
}
export function salesStats(s: S, userId: string, now: Date): SalesStat {
  const q = quarterOf(now);
  const mine = s.opps.filter((o) => o.ownerId === userId);
  const leads = s.leads.filter((l) => l.ownerId === userId);
  const closed = mine.filter((o) => inRange(o.closedAt, q.from, q.to));
  const open = mine.filter((o) => !isClosed(o));
  const due = s.tasks.filter((t) => t.ownerId === userId && (t.on === "lead" || t.on === "opp") && new Date(t.due) < now);
  const late = due.filter((t) => t.status !== "Done").length;
  const won = closed.filter((o) => o.stage === "Won");
  return {
    userId,
    target: s.targets[userId] ?? 0,
    won: sum(won.map((o) => o.value)),
    wonCount: won.length,
    lostCount: closed.length - won.length,
    pipeline: sum(open.map((o) => o.value)),
    expected: Math.round(sum(open.map(weighted))),
    leads: leads.length,
    contacted: leads.filter((l) => l.firstResponseAt).length,
    qualified: leads.filter((l) => l.status === "Qualified" || l.status === "Converted").length,
    overdue: late,
    followUpPct: due.length ? Math.round(((due.length - late) / due.length) * 100) : 100,
  };
}

/* ── Tasks and workload ── */
export const isOverdue = (t: Task, now: Date) => t.status !== "Done" && new Date(t.due) < now;
export const isLive = (e: Pick<Engagement, "status">) => !["Completed", "Archived"].includes(e.status);
export function workload(s: S, userId: string, now: Date) {
  const mine = s.tasks.filter((t) => t.ownerId === userId);
  const open = mine.filter((t) => t.status !== "Done");
  return { assigned: mine.length, open: open.length, done: mine.length - open.length, overdue: open.filter((t) => isOverdue(t, now)).length, engagements: s.engagements.filter((e) => isLive(e) && (e.leadId === userId || e.team.includes(userId))).length };
}

/* ── Client health ── */
export function clientHealth(s: S, o: Org, now: Date): { score: number; label: "Strong" | "Steady" | "At risk"; reasons: string[] } {
  const last = s.activities.reduce((m, a) => (a.on === "org" && a.onId === o.id && a.kind !== "System" && a.createdAt > m ? a.createdAt : m), "");
  const quiet = last ? Math.max(0, daysBetween(last, now)) : 999;
  const live = s.engagements.filter((e) => e.orgId === o.id && isLive(e)).length;
  const open = s.opps.filter((x) => x.orgId === o.id && !isClosed(x)).length;
  const late = s.tasks.filter((t) => t.on === "org" && t.onId === o.id && isOverdue(t, now)).length;
  const renewal = o.renewal ? daysBetween(now, o.renewal) : null;
  let score = 40 + (quiet <= 21 ? 25 : quiet <= 60 ? 10 : 0);
  const reasons = [quiet === 999 ? "No contact recorded" : quiet === 0 ? "Last contact today" : quiet <= 60 ? `Last contact ${quiet} day${quiet === 1 ? "" : "s"} ago` : `No contact for ${quiet} days`];
  if (live) {
    score += Math.min(25, 15 + live * 5);
    reasons.push(`${live} active engagement${live === 1 ? "" : "s"}`);
  }
  if (open) {
    score += 10;
    reasons.push(`${open} open opportunit${open === 1 ? "y" : "ies"}`);
  }
  if (late) {
    score -= 10 * Math.min(2, late);
    reasons.push(`${late} overdue follow-up${late === 1 ? "" : "s"}`);
  }
  if (renewal !== null && renewal >= 0 && renewal <= 45) reasons.push(`Renewal in ${renewal} days`);
  score = Math.max(5, Math.min(100, score));
  return { score, label: score >= 70 ? "Strong" : score >= 50 ? "Steady" : "At risk", reasons };
}

/* ── Conflict check: the firm acting for parties related to each other ── */
export function conflictHits(s: Pick<S, "orgs" | "engagements">, orgId: string, engagementId?: string): string[] {
  const org = s.orgs.find((o) => o.id === orgId)!;
  const out = new Set<string>();
  for (const e of s.engagements) {
    if (e.id === engagementId || e.orgId === orgId || !isLive(e)) continue;
    const other = s.orgs.find((o) => o.id === e.orgId)!;
    const where = `an open ${e.kind}${e.restricted ? " (restricted)" : ` (${e.ref})`}`;
    if (org.related.some((n) => similarity(n, other.name) >= ALIKE)) out.add(`${other.name} is a related party of ${org.name} and has ${where}`);
    else if (other.related.some((n) => similarity(n, org.name) >= ALIKE)) out.add(`${org.name} is listed as a related party of ${other.name}, which has ${where}`);
  }
  return [...out];
}
export function activationBlock(e: Pick<Engagement, "conflict">): string | null {
  if (e.conflict.status === "Not run") return "Run the conflict check first";
  if (e.conflict.status === "Potential conflict") return "A potential conflict is open. It needs a waiver from the managing partner";
  return null;
}
const MANDATE_ORDER = ["Initial Discussion", "Requirement Assessment", "Mandate Proposal", "Mandate Signed", "Due Diligence", "Documentation", "Internal Review", "Execution", "Completed"];
/** Why a mandate can't move to a later stage yet. */
export function mandateBlock(e: Engagement, to: string): string | null {
  const i = MANDATE_ORDER.indexOf(to);
  if (i >= 3 && activationBlock(e)) return activationBlock(e);
  const open = e.checklist.filter((c) => !c.done).length;
  if (i >= 6 && open) return `${open} due diligence item${open === 1 ? " is" : "s are"} still open`;
  const pending = e.reviews.filter((r) => r.status === "Pending");
  if (i >= 7 && pending.length) return `Waiting for: ${pending.map((r) => r.step.toLowerCase()).join(", ")}`;
  return null;
}
/** A milestone can't be completed before the one it depends on. */
export function dateBlock(e: Engagement, id: string): string | null {
  const d = e.dates.find((x) => x.id === id);
  const dep = d?.dependsOn ? e.dates.find((x) => x.id === d.dependsOn) : null;
  return dep && !dep.done ? `“${dep.label}” comes first` : null;
}
export function upcomingDates(engagements: Engagement[], now: Date, days: number) {
  const until = isoDate(addDays(now, days));
  const today = isoDate(now);
  return engagements
    .filter((e) => isLive(e) && e.status !== "On Hold")
    .flatMap((e) => e.dates.filter((d) => !d.done && d.date <= until).map((d) => ({ e, d, late: d.date < today })))
    .sort((a, b) => a.d.date.localeCompare(b.d.date));
}

/* ── Performance ── */
export function reviewScore(r: Review, defs: readonly { key: string; weight: number }[]): number {
  const used = defs.filter((d) => r.kpis[d.key]);
  const total = sum(used.map((d) => d.weight));
  return Math.round(sum(used.map((d) => (Math.min(1.2, r.kpis[d.key].actual / Math.max(1, r.kpis[d.key].target)) * 100 * d.weight) / total)));
}
export const band = (score: number) => (score >= 100 ? "Above target" : score >= 90 ? "On target" : score >= 78 ? "Close to target" : "Needs support");

/* ── Payroll ── */
export const payNet = (l: Pick<PayLine, "basic" | "allowances" | "deductions">) => l.basic + l.allowances - l.deductions;
export const openExceptions = (lines: PayLine[]) => lines.filter((l) => l.exception && !l.resolved);

/* ── Headline numbers for a set of records ── */
export function headline(sc: Scope, now: Date) {
  const open = sc.opps.filter((o) => !isClosed(o));
  const from = new Date(now.getTime() - 365 * DAY);
  const to = addDays(now, 1);
  const won = sc.opps.filter((o) => o.stage === "Won" && inRange(o.closedAt, from, to));
  const lost = sc.opps.filter((o) => o.stage === "Lost" && inRange(o.closedAt, from, to));
  const q = quarterOf(now);
  const converted = sc.leads.filter((l) => l.status === "Converted").length;
  const wonValue = sum(won.map((o) => o.value));
  return {
    leads: sc.leads.length,
    openLeads: sc.leads.filter(isOpenLead).length,
    leadConversion: sc.leads.length ? round2((converted / sc.leads.length) * 100) : 0,
    clients: sc.orgs.filter((o) => o.status === "Client").length,
    open: open.length,
    pipeline: sum(open.map((o) => o.value)),
    expected: Math.round(sum(open.map(weighted))),
    won: won.length,
    wonValue,
    lost: lost.length,
    winRate: won.length + lost.length ? Math.round((won.length / (won.length + lost.length)) * 100) : 0,
    avgDeal: won.length ? Math.round(wonValue / won.length) : 0,
    wonQuarter: sum(won.filter((o) => inRange(o.closedAt, q.from, q.to)).map((o) => o.value)),
    engagements: sc.engagements.filter(isLive).length,
    overdue: sc.tasks.filter((t) => isOverdue(t, now)).length,
  };
}
export const deptName = (s: Pick<S, "departments">, c: DeptCode | null | undefined) => s.departments.find((d) => d.code === c)?.name ?? "—";
export const userName = (s: Pick<S, "users">, id: string | null | undefined) => (id ? s.users.find((u) => u.id === id)?.name : null) ?? "—";
