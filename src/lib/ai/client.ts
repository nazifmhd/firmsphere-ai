"use client";

// Builds each assistant's request from records the signed-in person may read
// (scopeFor), calls the model route, and records every run with its trace.

import { KPI_DEFS, SERVICE_DEPT, SERVICES, TEMPLATES } from "../catalog";
import { can, canSeePerson, PermissionError, reportsOf, scopeFor, type Scope } from "../rbac";
import { bdLoad, clientHealth, deptName, findDuplicates, headline, isClosed, isLive, isOpenLead, isOverdue, leadScore, ownersFor, quarterOf, reviewScore, salesStats, triage, upcomingDates, userName, workload } from "../rules";
import { useStore } from "../store";
import type { AgentKey, Engagement, Lead, Opp, Org, User, Workspace } from "../types";
import { clockNow, fmtDate, inr, inrShort, isoDate, sum } from "../util";
import { agentAllowed, AGENTS, PROMPT_VERSION } from "./agents";
import { offlineAnswer, toOutput, type AgentRequest, type AgentResponse, type CopilotCtx, type DocumentCtx, type FollowupCtx, type IntakeCtx, type KnowledgeCtx, type ManagementCtx, type PerformanceCtx, type ProposalCtx, type Source } from "./shared";

export interface AgentOpts {
  leadId?: string;
  oppId?: string;
  orgId?: string;
  engagementId?: string;
  personId?: string;
  fee?: number;
  discount?: number;
  docName?: string;
  docText?: string;
  history?: AgentRequest["history"];
  now?: Date;
}
type S = Workspace;
const day = (iso: string) => fmtDate(iso);
const cut = (t: string, max = 220) => (t.length > max ? `${t.slice(0, max - 1)}…` : t);

const engHref = (e: Engagement) => `/${e.kind === "matter" ? "matters" : "mandates"}/${e.ref}`;
const timeline = (s: S, on: string, id: string, max = 8) =>
  s.activities.filter((a) => a.on === on && a.onId === id).sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, max).map((a) => `${day(a.createdAt)} ${a.kind}: ${cut(a.text)}`);
const openTasks = (s: S, on: string, id: string, now: Date) =>
  s.tasks.filter((t) => t.on === on && t.onId === id && t.status !== "Done").sort((a, b) => a.due.localeCompare(b.due)).slice(0, 6).map((t) => `${t.title}, due ${day(t.due)}${isOverdue(t, now) ? " (late)" : ""}, ${userName(s, t.ownerId)}`);

/* ── One-record facts ── */
function leadRecord(s: S, l: Lead, now: Date): CopilotCtx["record"] {
  const t = triage(s, l);
  return {
    kind: "Lead", ref: l.ref, name: l.company, status: l.status, owner: userName(s, l.ownerId),
    facts: [`Requirement: ${l.requirement}`, `Expected fee ${inrShort(l.value)}`, `Source: ${l.source}`, `Contact: ${l.contact || "not recorded"}`, `Service: ${l.service ?? "not set"}`],
    timeline: timeline(s, "lead", l.id), open_tasks: openTasks(s, "lead", l.id, now), dates: l.nextFollowUp ? [`Next follow-up ${day(l.nextFollowUp)}`] : [],
    next_steps: [t.nextAction, ...t.missing.slice(0, 2).map((m) => `Ask for ${m.charAt(0).toLowerCase() + m.slice(1)}`)],
  };
}
function oppRecord(s: S, o: Opp, now: Date): CopilotCtx["record"] {
  const p = [...s.proposals].reverse().find((x) => x.oppId === o.id);
  const step: Record<string, string> = { Qualification: "Arrange the first meeting", "Initial Meeting": "Record the requirement in full", "Requirement Review": "Prepare the proposal", "Proposal Preparation": "Submit the proposal for review", "Proposal Submitted": "Follow up on the proposal", Negotiation: "Settle the open commercial points", "Due Diligence": "Close the remaining checks" };
  return {
    kind: "Opportunity", ref: o.ref, name: `${o.name}, ${o.company}`, status: o.stage, owner: userName(s, o.ownerId),
    facts: [`Value ${inrShort(o.value)} at ${o.probability}% probability`, `Expected close ${day(o.closeDate)}`, p ? `Proposal ${p.ref} is ${p.status.toLowerCase()}` : "No proposal yet", `Requirement: ${o.requirement}`, ...(o.lostReason ? [`Lost: ${o.lostReason}`] : [])],
    timeline: timeline(s, "opp", o.id), open_tasks: openTasks(s, "opp", o.id, now), dates: [`Expected close ${day(o.closeDate)}`],
    next_steps: isClosed(o) ? [o.stage === "Won" ? "Open the engagement" : "Ask for feedback on the decision"] : [step[o.stage] ?? "Agree the next step", "Confirm who makes the decision"],
  };
}
function orgRecord(s: S, sc: Scope, o: Org, now: Date): CopilotCtx["record"] {
  const h = clientHealth({ ...s, engagements: sc.engagements, opps: sc.opps }, o, now);
  const eng = sc.engagements.filter((e) => e.orgId === o.id && isLive(e));
  const opps = sc.opps.filter((x) => x.orgId === o.id && !isClosed(x));
  return {
    kind: o.status === "Client" ? "Client" : o.status, ref: o.ref, name: o.name, status: o.status, owner: userName(s, o.rmId),
    facts: [`Relationship is ${h.label.toLowerCase()}: ${h.reasons.join("; ").toLowerCase()}`, eng.length ? `Active work: ${eng.map((e) => `${e.title} (${e.ref}, ${e.status})`).join("; ")}` : "No active engagements you can open", opps.length ? `Open opportunities: ${opps.map((x) => `${x.name} (${x.ref}, ${x.stage}, ${inrShort(x.value)})`).join("; ")}` : "No open opportunities", `${o.industry}, ${o.city}`, ...(o.renewal ? [`Renewal ${day(o.renewal)}`] : []), ...(o.related.length ? [`Related parties: ${o.related.join(", ")}`] : [])],
    timeline: timeline(s, "org", o.id), open_tasks: openTasks(s, "org", o.id, now), dates: o.renewal ? [`Renewal ${day(o.renewal)}`] : [],
    next_steps: [h.label === "At risk" ? "Call the client this week" : "Book the next relationship review", ...(opps.length ? [`Move ${opps[0].ref} forward`] : ["Ask about plans for the next quarter"])],
  };
}
function engRecord(s: S, e: Engagement, now: Date): CopilotCtx["record"] {
  const open = e.checklist.filter((c) => !c.done);
  const next = e.dates.find((d) => !d.done);
  return {
    kind: e.kind === "matter" ? "Legal matter" : "Merchant banking mandate", ref: e.ref, name: e.title, status: e.status, owner: userName(s, e.leadId),
    facts: [`Client: ${s.orgs.find((o) => o.id === e.orgId)!.name}`, next ? `Next date: ${next.label} on ${day(next.date)}` : "No dates left", `Conflict check: ${e.conflict.status.toLowerCase()}`, `${e.checklist.length - open.length} of ${e.checklist.length} ${e.kind === "matter" ? "closure" : "due diligence"} items done`, `${e.hours} of ${e.budget} budgeted hours used`],
    timeline: timeline(s, "engagement", e.id), open_tasks: openTasks(s, "engagement", e.id, now), dates: e.dates.map((d) => `${d.label}: ${day(d.date)}${d.done ? " (done)" : d.date < isoDate(now) ? " (late)" : ""}`),
    next_steps: [e.conflict.status === "Not run" ? "Run the conflict check" : next ? `Prepare for: ${next.label.charAt(0).toLowerCase() + next.label.slice(1)}` : "Close the engagement", ...(open.length && e.kind === "mandate" ? [`Collect: ${open[0].item.toLowerCase()}`] : []), "Send the client a short progress update"],
  };
}
function findRecord(s: S, sc: Scope, o: AgentOpts, now: Date): { record: CopilotCtx["record"]; href: string } {
  const denied = () => new PermissionError("this record");
  if (o.leadId) {
    const x = sc.leads.find((y) => y.id === o.leadId);
    if (!x) throw denied();
    return { record: leadRecord(s, x, now), href: `/leads/${x.ref}` };
  }
  if (o.oppId) {
    const x = sc.opps.find((y) => y.id === o.oppId);
    if (!x) throw denied();
    return { record: oppRecord(s, x, now), href: `/opportunities/${x.ref}` };
  }
  if (o.engagementId) {
    const x = sc.engagements.find((y) => y.id === o.engagementId);
    if (!x) throw denied();
    return { record: engRecord(s, x, now), href: engHref(x) };
  }
  const x = sc.orgs.find((y) => y.id === o.orgId);
  if (!x) throw denied();
  return { record: orgRecord(s, sc, x, now), href: `/clients/${x.ref}` };
}

/* ── Knowledge retrieval: only within the person's scope ── */
const STOP = new Set("the a an and or of for to in on at is are was were be this that these those what which who when where how many much show me my our we i you your with from by about any all do does did has have list find tell give status latest current please can could".split(" "));
interface Found {
  heading: string;
  rows: string[];
  total: number;
  sources: Source[];
  noAccess?: string;
}
export function search(s: S, u: User, q: string, now: Date): Found {
  const sc = scopeFor(s, u);
  const t = q.toLowerCase();
  const src = (id: string, title: string, body: string, href: string): Source => ({ id, title, body, href });
  const make = <T>(list: T[], heading: (n: number) => string, row: (x: T) => string, source: (x: T) => Source): Found => ({ heading: heading(list.length), rows: list.slice(0, 8).map(row), total: list.length, sources: list.slice(0, 8).map(source) });
  const none = (what: string): Found => ({ heading: "", rows: [], total: 0, sources: [], noAccess: what });
  const oppSrc = (o: Opp) => src(o.ref, `${o.ref} ${o.company}`, `${o.name}. Stage ${o.stage}. Value ${inrShort(o.value)}. Owner ${userName(s, o.ownerId)}. Expected close ${day(o.closeDate)}.`, `/opportunities/${o.ref}`);
  const engSrc = (e: Engagement) => src(e.ref, `${e.ref} ${e.title}`, `${e.kind === "matter" ? "Matter" : "Mandate"} for ${s.orgs.find((o) => o.id === e.orgId)!.name}. Status ${e.status}. Responsible ${userName(s, e.leadId)}. ${e.dates.filter((d) => !d.done).map((d) => `${d.label} ${day(d.date)}`).slice(0, 2).join(". ")}`, engHref(e));

  if (/\b(payroll|payslip|salar(y|ies)|net pay)\b/.test(t)) {
    if (!can(u, "payroll.view")) return none("payroll records");
    return make(s.payrolls, (n) => `${n} payroll periods are on file.`, (p) => `${p.ref}: ${p.status.toLowerCase()}, ${p.lines.length} people, net ${inrShort(sum(p.lines.map((l) => l.net)))}`, (p) => src(p.ref, p.ref, `${p.status}. ${p.lines.filter((l) => l.exception && !l.resolved).length} open exceptions.`, "/payroll"));
  }
  if (/\b(leave|holiday|absence)\b/.test(t)) {
    if (!can(u, "people.manage") && !can(u, "performance.team")) return none("other people's leave");
    const team = new Set(can(u, "people.manage") ? s.users.map((x) => x.id) : reportsOf(s, u.id).map((x) => x.id));
    return make(s.leaves.filter((l) => l.status === "Pending" && team.has(l.userId)), (n) => `${n} leave request${n === 1 ? " is" : "s are"} waiting for a decision.`, (l) => `${userName(s, l.userId)}: ${l.days} day${l.days === 1 ? "" : "s"} from ${day(l.from)}`, (l) => src(`LEAVE-${l.id}`, `Leave, ${userName(s, l.userId)}`, `${l.kind} leave from ${day(l.from)} to ${day(l.to)}`, "/people?tab=leave"));
  }
  if (/\b(laptop|asset|equipment|monitor|stock|inventory)s?\b/.test(t)) {
    if (!can(u, "assets.view")) return none("the asset register");
    const free = s.assets.filter((a) => a.status === "Available" && (!/laptop/.test(t) || a.category === "Laptops"));
    return make(free, (n) => `${n} ${/laptop/.test(t) ? "laptops" : "assets"} are available.`, (a) => `${a.name} (${a.ref}), ${a.office}`, (a) => src(a.ref, `${a.ref} ${a.name}`, `${a.category}. ${a.status}. ${a.office}.`, "/assets"));
  }
  if (/\b(await\w*|need\w*|waiting|prepar\w+)\b.*\bproposals?\b|\bproposals?\b.*\b(await\w*|prepar\w+|outstanding)\b/.test(t)) {
    if (!can(u, "opps.view")) return none("opportunities");
    return make(sc.opps.filter((o) => o.stage === "Proposal Preparation").sort((a, b) => b.value - a.value), (n) => `${n} opportunit${n === 1 ? "y is" : "ies are"} at proposal preparation.`, (o) => `${o.company}: ${o.name} (${o.ref}), ${inrShort(o.value)}, ${userName(s, o.ownerId)}`, oppSrc);
  }
  if (/\b(overdue|late|missed)\b/.test(t) && !/\b(matters?|mandates?)\b/.test(t)) {
    const named = s.users.find((x) => t.includes(x.name.toLowerCase()) || (x.featured && t.includes(x.name.split(" ")[0].toLowerCase())));
    const list = sc.tasks.filter((x) => isOverdue(x, now) && (!named || x.ownerId === named.id) && (!/follow/.test(t) || x.on === "lead" || x.on === "opp" || x.on === "org")).sort((a, b) => a.due.localeCompare(b.due));
    return make(list, (n) => `${n} ${/follow/.test(t) ? "follow-up" : "task"}${n === 1 ? " is" : "s are"} overdue${named ? ` for ${named.name}` : ""}. The oldest come first.`, (x) => `${x.title}, due ${day(x.due)}, ${userName(s, x.ownerId)}`, (x) => src(`TASK-${x.id}`, x.title, `Due ${day(x.due)}. Owner ${userName(s, x.ownerId)}. Priority ${x.priority}.`, "/work"));
  }
  if (/\b(approvals?|decisions?)\b/.test(t)) return make(s.approvals.filter((a) => a.status === "Pending" && (a.approverId === u.id || a.requestedBy === u.id)), (n) => `${n} approval${n === 1 ? " involves" : "s involve"} you.`, (a) => `${a.title} (${a.ref}), waiting for ${userName(s, a.approverId)}`, (a) => src(a.ref, `${a.ref} ${a.title}`, a.detail, "/work?tab=approvals"));
  const aboutMandates = /\b(mandates?|milestones?)\b/.test(t);
  if (/\b(deadlines?|milestones?|due|dates?|this week|next week|upcoming)\b/.test(t) && (aboutMandates || /\b(matters?|engagements?|cases?|deadlines?)\b/.test(t))) {
    if (!can(u, "matters.view") && !can(u, "mandates.view")) return none("matters and mandates");
    const days = /next (two|2) weeks|fortnight|month/.test(t) ? 14 : aboutMandates ? 14 : 7;
    const list = upcomingDates(sc.engagements.filter((e) => (aboutMandates ? e.kind === "mandate" : /\bmatters?\b/.test(t) ? e.kind === "matter" : true)), now, days);
    const f = make(list, (n) => `${n} date${n === 1 ? " falls" : "s fall"} in the next ${days} days or ${n === 1 ? "is" : "are"} already late.`, (x) => `${x.e.title} (${x.e.ref}): ${x.d.label} on ${day(x.d.date)}${x.late ? ", late" : ""}, ${userName(s, x.e.leadId)}`, (x) => engSrc(x.e));
    f.sources = f.sources.filter((x, i, all) => all.findIndex((y) => y.id === x.id) === i);
    return f;
  }

  // Otherwise: score records by the words in the question.
  const words = [...new Set(t.replace(/[^a-z0-9-]+/g, " ").split(" ").filter((w) => w.length > 2 && !STOP.has(w)))];
  const hits: { score: number; row: string; source: Source }[] = [];
  const score = (text: string) => {
    const h = ` ${text.toLowerCase()}`;
    return words.reduce((a, w) => a + (h.includes(` ${w}`) || h.includes(`(${w}`) ? (w.length > 5 || /\d/.test(w) ? 3 : 1) : 0), 0);
  };
  const add = (text: string, row: string, source: Source, boost = 0) => {
    const n = score(text);
    if (n >= 3) hits.push({ score: n + boost, row, source });
  };
  for (const o of sc.orgs) {
    const r = clientHealth(s, o, now);
    add(`${o.name} ${o.ref} ${o.industry} client`, `${o.name} (${o.ref}): ${o.status.toLowerCase()}, relationship ${r.label.toLowerCase()}, managed by ${userName(s, o.rmId)}`, src(o.ref, o.name, orgRecord(s, sc, o, now).facts.join(". "), `/clients/${o.ref}`), 2);
  }
  for (const o of sc.opps) add(`${o.company} ${o.ref} ${o.name} ${o.service} opportunity`, `${o.name} for ${o.company} (${o.ref}): ${o.stage}, ${inrShort(o.value)}`, oppSrc(o), isClosed(o) ? 0 : 1);
  for (const e of sc.engagements) add(`${e.title} ${e.ref} ${e.area} ${s.orgs.find((o) => o.id === e.orgId)!.name} ${e.kind}`, `${e.title} (${e.ref}): ${e.status}, ${userName(s, e.leadId)}`, engSrc(e), isLive(e) ? 1 : 0);
  for (const l of sc.leads) if (isOpenLead(l)) add(`${l.company} ${l.ref} ${l.contact} lead`, `${l.company} (${l.ref}): ${l.status} lead, ${userName(s, l.ownerId)}`, src(l.ref, `${l.ref} ${l.company}`, `${l.requirement} Expected fee ${inrShort(l.value)}.`, `/leads/${l.ref}`));
  const openEng = new Map(sc.engagements.map((e) => [e.id, e]));
  for (const d of s.docs) {
    const e = d.engagementId ? openEng.get(d.engagementId) : undefined;
    if (e) add(`${d.name} ${d.ref} ${d.type} ${d.text}`, `${d.name} (${d.ref}) on ${e.ref}`, src(d.ref, d.name, cut(d.text, 900), `${engHref(e)}?tab=documents`), /\b(document|agreement|letter|clause|resolution|term)\w*\b/.test(t) ? 3 : -1);
  }
  hits.sort((a, b) => b.score - a.score);
  const best = hits.filter((h) => h.score >= (hits[0]?.score ?? 0) * 0.55).slice(0, 6);
  return { heading: best.length === 1 ? "One record matches." : `${best.length} records match.`, rows: best.map((h) => h.row), total: best.length, sources: best.map((h) => h.source) };
}

/* ── Management figures ── */
export function managementContext(s: S, u: User, now: Date): ManagementCtx {
  const sc = scopeFor(s, u);
  const h = headline(sc, now);
  const stages = [...new Set(sc.opps.filter((o) => !isClosed(o)).map((o) => o.stage))].map((stage) => {
    const list = sc.opps.filter((o) => o.stage === stage);
    return { stage, count: list.length, value: inrShort(sum(list.map((o) => o.value))) };
  });
  const pending = s.approvals.filter((a) => a.status === "Pending" && (can(u, "overview.firm") || a.approverId === u.id));
  const dates = upcomingDates(sc.engagements, now, 7);
  const late = dates.filter((d) => d.late).length;
  const conflicts = sc.engagements.filter((e) => isLive(e) && e.conflict.status === "Potential conflict").length;
  const failed = s.runs.filter((r) => r.status === "Failed").length;
  const unreviewed = sc.leads.filter((l) => l.status === "Unreviewed" || l.status === "New").length;
  const attention = [
    pending.length && `${pending.length} approval${pending.length === 1 ? " is" : "s are"} waiting for a decision`,
    h.overdue && `${h.overdue} task${h.overdue === 1 ? " is" : "s are"} overdue`,
    late && `${late} engagement date${late === 1 ? " has" : "s have"} passed`,
    conflicts && `${conflicts} potential conflict${conflicts === 1 ? " needs" : "s need"} a decision`,
    unreviewed && `${unreviewed} new lead${unreviewed === 1 ? " has" : "s have"} not been reviewed`,
    failed && can(u, "workflows.view") && `${failed} workflow run${failed === 1 ? "" : "s"} failed`,
  ].filter((x): x is string => Boolean(x));
  return {
    scope: can(u, "overview.firm") ? "The firm" : u.role === "bdm" ? "Business development" : deptName(s, u.dept),
    figures: { open_opportunities: h.open, pipeline: inrShort(h.pipeline), expected_revenue: inrShort(h.expected), won_this_quarter: inrShort(h.wonQuarter), win_rate_percent: h.winRate, open_leads: h.openLeads, lead_conversion_percent: Math.round(h.leadConversion), clients: h.clients, live_engagements: h.engagements, overdue_tasks: h.overdue, dates_next_7_days: dates.length - late, average_deal: inrShort(h.avgDeal), period: quarterOf(now).label },
    stages, attention,
  };
}

/* ── Request builder ── */
export function buildRequest(s: S, u: User, agent: AgentKey, question: string, o: AgentOpts = {}): AgentRequest {
  if (!agentAllowed(u, agent)) throw new PermissionError("ai.use");
  const now = o.now ?? clockNow();
  const sc = scopeFor(s, u);
  const out = (context: unknown, sources: Source[] = []): AgentRequest => ({ agent, question, sources, context: context as Record<string, unknown>, history: o.history });

  if (agent === "intake" || agent === "qualify") {
    const l = sc.leads.find((x) => x.id === o.leadId);
    if (!l) throw new PermissionError("this lead");
    const t = triage(s, l);
    const score = leadScore(l, now);
    const pool = ownersFor(s).map((x) => ({ name: x.name, id: x.id, title: x.title, open_work: bdLoad(s, x.id) })).sort((a, b) => a.open_work - b.open_work);
    const owners = [...pool.filter((x) => x.id === t.ownerId || x.id === l.ownerId), ...pool].filter((x, i, all) => all.findIndex((y) => y.id === x.id) === i).slice(0, 8);
    const ctx: IntakeCtx = {
      lead: { ref: l.ref, company: l.company, contact: l.contact, source: l.source, city: l.city, requirement: l.requirement, expected_fee: inrShort(l.value) },
      services: SERVICES.map((service) => ({ service, department: deptName(s, SERVICE_DEPT[service]), code: SERVICE_DEPT[service] })),
      owners,
      duplicates: findDuplicates({ leads: sc.leads, orgs: s.orgs }, l, l.id).map((d) => ({ ref: d.ref, name: d.name, reason: d.reason })).slice(0, 3),
      suggested: { service: t.service, department: deptName(s, t.dept), priority: t.priority, owner: userName(s, t.ownerId), next_action: t.nextAction, missing: t.missing },
      score: { total: score.total, parts: score.parts.map((p) => `${p.label}: ${p.points} of ${p.max}`) },
    };
    return out(ctx);
  }
  if (agent === "copilot") {
    const { record, href } = findRecord(s, sc, o, now);
    return out({ record } satisfies CopilotCtx, [{ id: record.ref, title: `${record.ref} ${record.name}`, body: record.facts.join(". "), href }]);
  }
  if (agent === "followup") {
    const { record } = findRecord(s, sc, o, now);
    const lead = o.leadId ? sc.leads.find((x) => x.id === o.leadId) : undefined;
    const opp = o.oppId ? sc.opps.find((x) => x.id === o.oppId) : undefined;
    const org = s.orgs.find((x) => x.id === (o.orgId ?? opp?.orgId ?? lead?.orgId));
    const c = s.contacts.find((x) => x.orgId === org?.id && x.primary);
    const from = lead ?? s.leads.find((x) => x.id === opp?.leadId);
    const last = s.activities.filter((a) => a.kind !== "System" && a.onId === (o.leadId ?? o.oppId ?? o.orgId)).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    const p = opp ? [...s.proposals].reverse().find((x) => x.oppId === opp.id && (x.status === "Sent" || x.status === "Accepted")) : undefined;
    const ctx: FollowupCtx = {
      to: { name: from?.contact ?? c?.name ?? "", email: from?.email ?? c?.email ?? "", company: record.kind === "Lead" ? record.name : (opp?.company ?? org?.name ?? record.name) },
      sender: { name: u.name, title: u.title },
      about: opp ? `${opp.name} for ${opp.company}` : lead ? `Your enquiry about ${(lead.service ?? "our services").toLowerCase()}` : `Our work with ${record.name}`,
      last_contact: last ? day(last.createdAt) : null,
      open_items: p ? [`We would welcome your comments on proposal ${p.ref}`] : lead ? triage(s, lead).missing.slice(0, 2).map((m) => `We still need ${m.charAt(0).toLowerCase() + m.slice(1)}`) : [],
      approved_fee: p ? inr(p.fee * (1 - p.discount / 100)) : null,
    };
    return out(ctx);
  }
  if (agent === "proposal") {
    const opp = sc.opps.find((x) => x.id === o.oppId);
    if (!opp) throw new PermissionError("this opportunity");
    const t = TEMPLATES.find((x) => x.services.includes(opp.service))!;
    const fee = inr((o.fee ?? opp.value) * (1 - (o.discount ?? 0) / 100));
    const head = s.departments.find((d) => d.code === opp.dept)!;
    const exceptional = (o.discount ?? 0) > (s.workflows.find((w) => w.key === "terms.exception")?.param?.value ?? s.settings.discountLimit);
    const boss = s.users.find((x) => x.role === "executive")!.name;
    const fill = (g: string) => g.replace(/\{company\}/g, opp.company).replace("{requirement}", opp.requirement.charAt(0).toLowerCase() + opp.requirement.slice(1)).replace("{service}", opp.service.toLowerCase()).replace("{owner}", userName(s, opp.ownerId)).replace("{department}", head.name).replace("{fee}", fee);
    const lead = s.leads.find((x) => x.id === opp.leadId);
    const ctx: ProposalCtx = {
      opportunity: { ref: opp.ref, name: opp.name, company: opp.company, service: opp.service, requirement: opp.requirement, owner: userName(s, opp.ownerId) },
      template: { name: t.name, sections: t.sections.map((x) => ({ heading: x.heading, standard: fill(x.guide) })) },
      fee_text: fee, discount_percent: o.discount ?? 0,
      reviewer: exceptional || head.headId === u.id ? boss : userName(s, head.headId),
      missing: lead ? triage(s, lead).missing : ["Company registration details"],
    };
    return out(ctx);
  }
  if (agent === "document") return out({ name: o.docName ?? "Document", text: (o.docText ?? "").slice(0, 20_000) } satisfies DocumentCtx);
  if (agent === "performance") {
    const manager = can(u, "performance.team");
    const team = can(u, "performance.all") ? s.users.filter((x) => x.id !== u.id && x.role !== "auditor") : manager ? reportsOf(s, u.id) : [];
    const named = o.personId ? s.users.find((x) => x.id === o.personId) : team.find((x) => question.toLowerCase().includes(x.name.toLowerCase()));
    if (named && !canSeePerson(s, u, named.id)) throw new PermissionError("this person's record");
    const about = named ? [named] : manager ? team : [u];
    const measure = (x: User) => {
      const r = s.reviews.find((y) => y.userId === x.id);
      const w = workload(s, x.id, now);
      const st = s.targets[x.id] ? salesStats(s, x.id, now) : null;
      return {
        name: x.name, title: x.title, review_score: r ? reviewScore(r, KPI_DEFS) : 0, measures: r ? KPI_DEFS.filter((k) => r.kpis[k.key]).map((k) => `${k.label}: ${r.kpis[k.key].actual} of ${r.kpis[k.key].target}`) : [],
        ...(st ? { target: inrShort(st.target), won: inrShort(st.won), achievement_percent: Math.round((st.won / Math.max(1, st.target)) * 100), follow_up_percent: st.followUpPct } : {}),
        overdue: w.overdue, open_tasks: w.open, engagements: w.engagements,
      };
    };
    const rows = about.map(measure);
    const byLoad = /\b(workload|busy|uneven|capacity|overload\w*)\b/i.test(question);
    const byLate = /\b(late|overdue|follow)\b/i.test(question);
    rows.sort((a, b) => (byLoad ? b.open_tasks - a.open_tasks : byLate ? b.overdue - a.overdue : (a.achievement_percent ?? a.review_score) - (b.achievement_percent ?? b.review_score)));
    return out({ viewer: named?.id === u.id || !manager ? "self" : "manager", period: quarterOf(now).label, subject: named?.name ?? null, people: rows.slice(0, 10), team_size: about.length } satisfies PerformanceCtx);
  }
  if (agent === "management") return out(managementContext(s, u, now));
  const f = search(s, u, question, now);
  return out({ finding: { heading: f.heading, rows: f.rows, total: f.total }, no_access: f.noAccess ?? null } satisfies KnowledgeCtx, f.sources);
}

export async function callAgent(req: AgentRequest): Promise<AgentResponse> {
  let res: AgentResponse;
  try {
    const r = await fetch("/api/ai", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(req) });
    if (!r.ok) throw new Error(((await r.json().catch(() => ({}))) as { message?: string }).message ?? `Request failed (${r.status})`);
    res = (await r.json()) as AgentResponse;
  } catch (e) {
    const { output } = toOutput(req.agent, offlineAnswer(req), req.sources, req.context, req.question);
    res = { output, meta: { traceId: `tr_local_${Date.now().toString(36)}`, mode: "offline", model: "rules-engine", latencyMs: 0, tokensIn: 0, tokensOut: 0, costUsd: 0, validation: "passed", reason: e instanceof Error ? e.message : "Network error" } };
  }
  // Links stay in the browser; the route only sees IDs and text.
  res.output.citations = res.output.citations.map((c) => ({ ...c, href: req.sources.find((x) => x.id === c.id)?.href }));
  return res;
}

export async function runAgent(agent: AgentKey, question: string, opts: AgentOpts = {}): Promise<{ runId: string; response: AgentResponse }> {
  const s = useStore.getState();
  const u = s.users.find((x) => x.id === s.userId);
  if (!s.settings.aiEnabled) throw new Error("AI assistants are switched off in Administration");
  if (!u || !agentAllowed(u, agent)) {
    s.log("access.denied", "assistant", `${u?.name ?? "A visitor"} was blocked from the ${AGENTS[agent].name}`);
    throw new Error("You don't have permission to use this assistant");
  }
  let req: AgentRequest;
  try {
    req = buildRequest(s, u, agent, question, opts);
  } catch (e) {
    if (e instanceof PermissionError) {
      s.log("access.denied", "assistant", `${u.name} asked the ${AGENTS[agent].name} about a record they can't open`);
      throw new Error("You don't have access to that record");
    }
    throw e;
  }
  const response = await callAgent(req);
  const m = response.meta;
  const runId = useStore.getState().recordAiRun({
    traceId: m.traceId, agent, by: u.id, prompt: question, answer: response.output.answer, sources: response.output.citations.map((c) => c.id), mode: m.mode, model: m.model, latencyMs: m.latencyMs, tokensIn: m.tokensIn, tokensOut: m.tokensOut, costUsd: m.costUsd, validation: m.validation,
    tools: AGENTS[agent].tools, promptVersion: PROMPT_VERSION, note: m.reason ?? null,
  });
  return { runId, response };
}
