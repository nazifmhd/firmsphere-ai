"use client";

// Application service layer: a persisted, per-browser workspace. Every
// changing action checks the signed-in person's permission and record access
// (whatever the screen shows), applies the rules, runs the matching workflow
// and writes an audit entry. Messages, payments and payroll are recorded here
// only; nothing is sent to an inbox, bank or provider.

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { CLOSURE_ITEMS, DD_ITEMS, MANDATE_TASKS, MATTER_TASKS, REVIEW_STEPS, SERVICE_DEPT, STAGES, TEMPLATES } from "./catalog";
import { can, canSeeEngagement, canSeeLead, canSeeOpp, canSeeOrg, canSeePerson, PermissionError, reportsOf, type Permission } from "./rbac";
import { activationBlock, bdLoad, conflictHits, dateBlock, deptName, findDuplicates, isClosed, isLive, isOpenLead, isOverdue, mandateBlock, openExceptions, ownersFor, payNet, probabilityFor, serviceFor, triage, userName } from "./rules";
import { createSeed, STATE_VERSION } from "./seed";
import type { Activity, AgentKey, AiRun, Approval, Asset, Audit, Doc, DocExtraction, Engagement, EntityType, Lead, LeadStatus, Leave, Notice, Opp, Org, PipelineConfig, Proposal, Purchase, Role, SavedReport, Service, Settings, Stage, Task, Triage, User, WorkflowRun, Workspace } from "./types";
import { addDays, clockNow, DAY, daysBetween, hash, inr, isoDate, nowIso, setClock } from "./util";

export interface Session {
  userId: string | null;
  tourOpen: boolean;
}
export interface LeadInput {
  company: string;
  contact: string;
  email: string;
  phone: string;
  city: string;
  source: string;
  campaign?: string | null;
  referrer?: string | null;
  requirement: string;
  service?: Service | null;
  value: number;
}
export interface EngagementInput {
  kind: "matter" | "mandate";
  title: string;
  orgId: string;
  oppId: string | null;
  area: string;
  leadId: string;
  team: string[];
  restricted: boolean;
  value: number;
}

interface Actions {
  signIn(userId: string | null): void;
  setTour(open: boolean): void;
  reset(): void;
  log(action: string, entity: string, detail: string): void;
  viewRecord(entity: string, label: string): void;
  readNotices(): void;

  // CRM
  createLead(input: LeadInput, opts?: { allowDuplicate?: boolean; website?: boolean }): string;
  confirmTriage(leadId: string, t: Triage, aiRunId?: string | null): void;
  setLeadStatus(leadId: string, status: LeadStatus, reason?: string): void;
  reassignLead(leadId: string, userId: string): void;
  addActivity(on: EntityType, onId: string, kind: Activity["kind"], text: string): void;
  convertLead(leadId: string, input: { name: string; value: number; closeDate: string }): string;
  updateOrg(orgId: string, p: Partial<Pick<Org, "note" | "rmId" | "segment" | "renewal" | "related">>): void;
  addContact(orgId: string, c: { name: string; title: string; email: string; phone: string; authorised: boolean }): void;

  // Opportunities and proposals
  moveOpp(oppId: string, stage: Stage, reason?: string): void;
  updateOpp(oppId: string, p: Partial<Pick<Opp, "value" | "closeDate" | "probability" | "name">>): void;
  saveProposal(oppId: string, p: { template: string; sections: Proposal["sections"]; fee: number; discount: number; aiRunId?: string | null }): string;
  submitProposal(proposalId: string): void;
  sendProposal(proposalId: string): void;

  // Engagements
  createEngagement(input: EngagementInput): string;
  runConflictCheck(id: string): string[];
  requestWaiver(id: string, reason: string): void;
  setEngagementStatus(id: string, status: string): void;
  toggleCheck(id: string, item: string): void;
  completeDate(id: string, dateId: string): void;
  addDate(id: string, label: string, date: string): void;
  approveReview(id: string, step: string): void;
  addNote(id: string, text: string): void;
  logTime(id: string, hours: number, text: string): void;
  addDocument(engagementId: string, name: string, text: string): string;
  addVersion(docId: string, text: string, note: string): void;
  saveExtraction(docId: string, x: DocExtraction, aiRunId?: string | null): void;

  // Work
  createTask(t: { title: string; ownerId: string; due: string; priority: Task["priority"]; on?: EntityType; onId?: string | null; source?: Task["source"] }): string;
  setTaskStatus(taskId: string, status: Task["status"]): void;
  decide(approvalId: string, approve: boolean, note: string): void;
  updateWorkflow(key: string, p: { enabled?: boolean; value?: number }): void;
  runChecks(): number;
  retryRun(runId: string): void;

  // Performance
  saveSelfReview(reviewId: string, note: string): void;
  managerReview(reviewId: string, note: string): void;
  signOffReview(reviewId: string): void;
  addCoaching(userId: string, text: string): void;
  addPlanItem(userId: string, text: string, due: string): void;
  setPlanItem(userId: string, itemId: string, done: boolean): void;
  setGoal(reviewId: string, index: number, progress: number): void;
  setTarget(userId: string, value: number): void;

  // People and payroll
  requestLeave(l: { kind: Leave["kind"]; from: string; to: string; reason: string }): void;
  decideLeave(leaveId: string, approve: boolean): void;
  resolveException(payrollId: string, userId: string, note: string, change?: { days?: number; allowances?: number }): void;
  submitPayroll(payrollId: string): void;
  releasePayroll(payrollId: string): void;

  // Assets
  assignAsset(assetId: string, userId: string): void;
  returnAsset(assetId: string, note: string, repair: boolean): void;
  setAssetStatus(assetId: string, status: "Available" | "In repair" | "Retired", note: string): void;
  registerAsset(a: { name: string; category: string; serial: string; cost: number; vendor: string; office: string }): string;
  transferAsset(assetId: string, office: string, note: string): void;
  logMaintenance(assetId: string, m: { kind: Asset["maintenance"][number]["kind"]; text: string; cost: number }): void;
  useStock(stockId: string, qty: number): void;
  requestPurchase(p: { item: string; stockId: string | null; qty: number; amount: number; vendor: string; reason: string }): string;
  receivePurchase(id: string): void;

  // Administration
  updateUser(userId: string, p: Partial<Pick<User, "role" | "active" | "mfa" | "managerId">>): void;
  updateSettings(p: Partial<Settings>): void;
  setPipeline(name: PipelineConfig["name"], p: { probs?: Record<string, number>; diligence?: boolean }): void;
  importLeads(source: string, rows: LeadInput[], invalid: number, commit: boolean): { imported: number; duplicates: number };
  saveReport(r: { name: string; tab: string; query: string; schedule: SavedReport["schedule"] }): void;
  deleteReport(id: string): void;

  // AI
  recordAiRun(run: Omit<AiRun, "id" | "createdAt" | "outcome" | "feedback">): string;
  setRunOutcome(runId: string | null | undefined, outcome: NonNullable<AiRun["outcome"]>): void;
  setRunFeedback(runId: string, feedback: "up" | "down"): void;
}
export type Store = Workspace & Session & Actions;

const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
const rec = () => ({ id: newId(), createdAt: nowIso() });
const fresh = (): Workspace & Session => {
  const s = createSeed(new Date());
  setClock(s.clock.anchor, s.clock.startedAt);
  return { ...s, userId: null, tourOpen: false };
};
type Coll = "leads" | "opps" | "orgs" | "proposals" | "engagements" | "docs" | "tasks" | "approvals" | "workflows" | "runs" | "reviews" | "payrolls" | "leaves" | "assets" | "stock" | "purchases" | "users" | "aiRuns" | "notices";

export const useStore = create<Store>()(
  persist(
    (set, get) => {
      const me = (): User | null => {
        const s = get();
        return s.users.find((u) => u.id === s.userId) ?? null;
      };
      const audit = (action: string, entity: string, detail: string, by: string | null = get().userId) => {
        const a: Audit = { ...rec(), by, action, entity, detail };
        set((s) => ({ audit: [a, ...s.audit].slice(0, 800) }));
      };
      const deny = (perm: string) => {
        audit("access.denied", "permission", `${me()?.name ?? "A visitor"} was blocked from ${perm}`);
        return new PermissionError(perm);
      };
      const authorize = (...perms: Permission[]): User => {
        const u = me();
        if (!u || !u.active || !perms.some((p) => can(u, p))) throw deny(perms[0]);
        return u;
      };
      /** A business rule stopped the action: log it, then explain why. */
      const block = (entity: string, reason: string): never => {
        audit("rule.blocked", entity, reason);
        throw new Error(reason);
      };
      const find = <K extends Coll>(key: K, id: string): Workspace[K][number] => {
        const x = (get()[key] as { id: string }[]).find((y) => y.id === id);
        if (!x) throw new Error("Record not found");
        return x as Workspace[K][number];
      };
      const patch = <K extends Coll>(key: K, id: string, p: Partial<Workspace[K][number]>) => set((s) => ({ [key]: (s[key] as { id: string }[]).map((x) => (x.id === id ? { ...x, ...p } : x)) }) as Partial<Store>);
      const nextRef = (prefix: string, list: { ref: string }[]) => `${prefix}-${Math.max(0, ...list.map((x) => Number(x.ref.split("-").pop()) || 0)) + 1}`;
      const note = (on: EntityType, onId: string, kind: Activity["kind"], text: string, by: string | null = get().userId) => set((s) => ({ activities: [...s.activities, { ...rec(), kind, by, on, onId, text }] }));
      const tell = (userId: string | null | undefined, text: string, href: string) => {
        if (!userId || userId === get().userId) return;
        const n: Notice = { ...rec(), userId, text, href, read: false };
        set((s) => ({ notices: [n, ...s.notices].slice(0, 300) }));
      };
      const addTask = (t: Omit<Task, "id" | "createdAt" | "status" | "doneAt" | "escalated" | "source"> & { source?: Task["source"] }): string => {
        const x: Task = { ...rec(), status: "Open", doneAt: null, escalated: false, source: "Workflow", ...t };
        set((s) => ({ tasks: [...s.tasks, x] }));
        return x.id;
      };
      const dueIn = (days: number, hour = 17) => {
        const d = addDays(clockNow(), days);
        d.setHours(hour, 0, 0, 0);
        return d.toISOString();
      };
      const flow = (key: string) => get().workflows.find((w) => w.key === key)!;
      const param = (key: string) => flow(key).param?.value ?? 0;
      /** Records what a workflow did, step by step. A disabled workflow is recorded as skipped. */
      const runFlow = (key: string, subject: string, href: string | null, work: () => string[], dedupe: string | null = null): boolean => {
        const w = flow(key);
        if (!w.enabled) {
          const r: WorkflowRun = { ...rec(), key, subject, href, status: "Skipped", steps: w.steps.map((label) => ({ label, ok: false, detail: "Workflow is switched off" })), dedupe };
          set((s) => ({ runs: [r, ...s.runs].slice(0, 300) }));
          return false;
        }
        const details = work();
        const r: WorkflowRun = { ...rec(), key, subject, href, status: "Completed", steps: w.steps.map((label, i) => ({ label, ok: true, detail: details[i] ?? "Done" })), dedupe };
        set((s) => ({ runs: [r, ...s.runs].slice(0, 300) }));
        return true;
      };
      const askApproval = (a: Omit<Approval, "id" | "createdAt" | "ref" | "status" | "decidedBy" | "decidedAt" | "note">): string => {
        const x: Approval = { ...rec(), ref: nextRef("AP", get().approvals), status: "Pending", decidedBy: null, decidedAt: null, note: null, ...a };
        set((s) => ({ approvals: [...s.approvals, x] }));
        tell(a.approverId, `${a.title} is waiting for your approval`, "/work?tab=approvals");
        audit("approval.requested", "approval", `${x.ref}: ${a.title}`);
        return x.id;
      };
      const partner = () => get().users.find((u) => u.role === "executive" && u.title === "Managing Partner")!;
      const controller = () => get().users.find((u) => u.role === "finance" && u.active)!;
      const headOf = (dept: string) => get().departments.find((d) => d.code === dept)!.headId;

      const seeLead = (id: string, ...perms: Permission[]) => {
        const u = authorize(...perms);
        const l = find("leads", id);
        if (!canSeeLead(u, l)) throw deny(`lead ${l.ref}`);
        return { u, l };
      };
      const seeOpp = (id: string, ...perms: Permission[]) => {
        const u = authorize(...perms);
        const o = find("opps", id);
        if (!canSeeOpp(u, o)) throw deny(`opportunity ${o.ref}`);
        return { u, o };
      };
      const editEng = (id: string) => {
        const e = find("engagements", id);
        const u = authorize(e.kind === "matter" ? "matters.edit" : "mandates.edit");
        if (!canSeeEngagement(u, e, get().orgs)) throw deny(`engagement ${e.ref}`);
        return { u, e };
      };
      const engHref = (e: Engagement) => `/${e.kind === "matter" ? "matters" : "mandates"}/${e.ref}`;
      const touchLead = (id: string) => {
        const l = find("leads", id);
        patch("leads", id, { lastActivityAt: nowIso(), firstResponseAt: l.firstResponseAt ?? nowIso() });
      };
      const pipeOf = (name: Opp["pipeline"]) => get().settings.pipelines.find((p) => p.name === name);
      const setStage = (o: Opp, stage: Stage) => {
        if (o.stage === stage) return;
        const closed = stage === "Won" || stage === "Lost";
        patch("opps", o.id, { stage, probability: probabilityFor(stage, pipeOf(o.pipeline)), history: [...o.history, { stage, at: nowIso(), by: get().userId }], closedAt: closed ? nowIso() : null });
        note("opp", o.id, "System", `Moved to ${stage}`);
        audit("opportunity.stage", "opportunity", `${o.ref}: ${o.stage} to ${stage}`);
      };
      const makeLead = (input: LeadInput, ownerId: string | null): Lead => {
        const s = get();
        const org = s.orgs.find((o) => findDuplicates({ leads: [], orgs: [o] }, { company: input.company }).length) ?? null;
        const l: Lead = { ...rec(), ref: nextRef("LD", s.leads), company: input.company.trim(), orgId: org?.id ?? null, contact: input.contact.trim(), email: input.email.trim(), phone: input.phone.trim(), city: input.city, service: input.service ?? serviceFor(input.requirement), source: input.source, campaign: input.campaign ?? null, referrer: input.referrer ?? null, requirement: input.requirement.trim(), value: input.value, status: "New", ownerId, dept: null, lastActivityAt: nowIso(), firstResponseAt: null, nextFollowUp: null, oppId: null, confirmed: false };
        l.dept = l.service ? SERVICE_DEPT[l.service] : null;
        set((st) => ({ leads: [...st.leads, l] }));
        note("lead", l.id, "System", `Lead received from ${l.source.toLowerCase()}`);
        return l;
      };
      const assignNewLead = (l: Lead, keepOwner: boolean) =>
        runFlow("lead.new", `${l.ref} ${l.company}`, `/leads/${l.ref}`, () => {
          const s = get();
          const dup = findDuplicates(s, l, l.id);
          const t = triage(s, l);
          const ownerId = keepOwner && l.ownerId ? l.ownerId : t.ownerId;
          const due = dueIn(Math.max(1, Math.round(param("lead.new") / 24)), 12);
          patch("leads", l.id, { service: t.service, dept: t.dept, ownerId, nextFollowUp: due.slice(0, 10) });
          addTask({ title: `First contact with ${l.contact || l.company}`, ownerId, due, priority: t.priority, on: "lead", onId: l.id });
          tell(ownerId, `New lead assigned: ${l.company}`, `/leads/${l.ref}`);
          return [dup.length ? `${dup.length} possible match${dup.length === 1 ? "" : "es"}: ${dup.map((d) => d.ref).join(", ")}` : "No duplicates found", t.service, deptName(s, t.dept), userName(s, ownerId), `Due ${due.slice(0, 10)}`, `${userName(s, ownerId)} notified`];
        });

      return {
        ...fresh(),

        signIn(userId) {
          set({ userId });
          const u = me();
          if (u) audit("auth.login", "user", `${u.name} signed in`);
        },
        setTour: (tourOpen) => set({ tourOpen }),
        reset() {
          const { userId } = get();
          set({ ...fresh(), userId });
          audit("workspace.reset", "workspace", "Starting data restored");
        },
        log: (action, entity, detail) => audit(action, entity, detail),
        viewRecord(entity, label) {
          const s = get();
          if (!s.userId) return;
          const recent = s.audit.find((a) => a.action === "record.view" && a.by === s.userId && a.detail === `Opened ${label}`);
          if (recent && clockNow().getTime() - new Date(recent.createdAt).getTime() < 10 * 60_000) return;
          audit("record.view", entity, `Opened ${label}`);
        },
        readNotices: () => set((s) => ({ notices: s.notices.map((n) => (n.userId === s.userId ? { ...n, read: true } : n)) })),

        /* ── CRM ── */
        createLead(input, opts = {}) {
          const u = opts.website ? null : authorize("leads.edit");
          if (!input.company.trim()) throw new Error("Enter the company name");
          if (!input.email.trim() && !input.phone.trim()) throw new Error("Enter an email address or a phone number");
          if (input.email.trim() && !/^\S+@\S+\.\S+$/.test(input.email.trim())) throw new Error("That email address doesn't look right");
          if (!input.requirement.trim()) throw new Error("Describe what they need");
          const dup = findDuplicates(get(), input);
          if (dup.length && !opts.allowDuplicate && !opts.website) block("lead", `${input.company} matches ${dup[0].ref} (${dup[0].reason.toLowerCase()})`);
          const l = makeLead(input, u && (u.role === "rm" || u.role === "sales") ? u.id : null);
          audit("lead.created", "lead", `${l.ref} ${l.company}${dup.length ? " (duplicate reviewed)" : ""}`);
          assignNewLead(l, true);
          return l.ref;
        },
        confirmTriage(leadId, t, aiRunId) {
          const { u, l } = seeLead(leadId, "leads.edit", "leads.assign");
          if (!isOpenLead(l)) block("lead", `${l.ref} is already ${l.status.toLowerCase()}`);
          if (t.ownerId !== l.ownerId && t.ownerId !== u.id && !can(u, "leads.assign")) block("lead", `${u.name} can't assign a lead to someone else. Ask the business development manager`);
          const changed = l.ownerId !== t.ownerId;
          patch("leads", leadId, { service: t.service, dept: t.dept, ownerId: t.ownerId, status: ["New", "Unreviewed", "Contacted", "Nurturing"].includes(l.status) ? "Qualified" : l.status, confirmed: true });
          touchLead(leadId);
          note("lead", leadId, "System", `Qualified for ${t.service}. Next: ${t.nextAction.toLowerCase()}`);
          addTask({ title: `${t.nextAction}: ${l.company}`, ownerId: t.ownerId, due: dueIn(2, 15), priority: t.priority, on: "lead", onId: leadId, source: aiRunId ? "AI" : "Manual" });
          if (changed) tell(t.ownerId, `Lead assigned to you: ${l.company}`, `/leads/${l.ref}`);
          audit("lead.qualified", "lead", `${l.ref} qualified for ${t.service}, owner ${userName(get(), t.ownerId)}`);
          get().setRunOutcome(aiRunId, "accepted");
        },
        setLeadStatus(leadId, status, reason) {
          const { l } = seeLead(leadId, "leads.edit");
          if (l.status === "Converted") block("lead", `${l.ref} has been converted and can't change status`);
          if (status === "Converted") throw new Error("Convert the lead to an opportunity instead");
          if (status === "Disqualified" && !reason?.trim()) throw new Error("Give a reason for disqualifying this lead");
          patch("leads", leadId, { status, ...(status === "Disqualified" ? { nextFollowUp: null } : {}) });
          touchLead(leadId);
          note("lead", leadId, "System", `Status changed to ${status}${reason ? `: ${reason}` : ""}`);
          audit("lead.status", "lead", `${l.ref}: ${l.status} to ${status}`);
        },
        reassignLead(leadId, userId) {
          const { l } = seeLead(leadId, "leads.assign");
          const to = find("users", userId);
          if (!to.active) block("lead", `${to.name}'s account is inactive`);
          patch("leads", leadId, { ownerId: userId });
          set((s) => ({ tasks: s.tasks.map((t) => (t.on === "lead" && t.onId === leadId && t.status !== "Done" ? { ...t, ownerId: userId } : t)) }));
          note("lead", leadId, "System", `Reassigned from ${userName(get(), l.ownerId)} to ${to.name}`);
          tell(userId, `Lead assigned to you: ${l.company}`, `/leads/${l.ref}`);
          audit("lead.reassigned", "lead", `${l.ref}: ${userName(get(), l.ownerId)} to ${to.name}`);
        },
        addActivity(on, onId, kind, text) {
          const s = get();
          const u = me();
          if (!text.trim()) throw new Error("Write a short note first");
          if (on === "lead") seeLead(onId, "leads.edit");
          else if (on === "opp") seeOpp(onId, "opps.edit");
          else if (on === "engagement") editEng(onId);
          else if (on === "org") {
            authorize("clients.edit", "matters.edit", "mandates.edit", "leads.edit");
            if (!canSeeOrg(u!, find("orgs", onId), s.engagements.filter((e) => canSeeEngagement(u!, e, s.orgs)))) throw deny("this client");
          } else throw deny("activities");
          note(on, onId, kind, text.trim());
          if (on === "lead") {
            touchLead(onId);
            const l = find("leads", onId);
            if (kind !== "Note" && (l.status === "New" || l.status === "Unreviewed")) patch("leads", onId, { status: "Contacted" });
          }
          audit("activity.logged", on, `${kind} recorded`);
        },
        convertLead(leadId, input) {
          const { u, l } = seeLead(leadId, "opps.edit");
          if (l.oppId) block("lead", `${l.ref} already has an opportunity`);
          if (l.status !== "Qualified") block("lead", `${l.ref} must be qualified before it becomes an opportunity`);
          if (!(input.value > 0)) throw new Error("Enter the expected fee");
          if (input.closeDate <= isoDate(clockNow())) throw new Error("The expected closing date must be in the future");
          const s = get();
          const service = l.service ?? "Corporate Legal";
          const o: Opp = { ...rec(), ref: nextRef("OP", s.opps), name: input.name.trim() || `${service} for ${l.company}`, company: l.company, orgId: l.orgId, leadId: l.id, service, dept: SERVICE_DEPT[service], pipeline: service === "Merchant Banking" ? "Merchant banking" : "Legal & advisory", value: input.value, stage: "Qualification", probability: probabilityFor("Qualification", pipeOf(service === "Merchant Banking" ? "Merchant banking" : "Legal & advisory")), closeDate: input.closeDate, ownerId: l.ownerId ?? u.id, history: [{ stage: "Qualification", at: nowIso(), by: u.id }], lostReason: null, closedAt: null, requirement: l.requirement };
          set((st) => ({ opps: [...st.opps, o] }));
          patch("leads", leadId, { status: "Converted", oppId: o.id, nextFollowUp: null });
          set((st) => ({ tasks: st.tasks.map((t) => (t.on === "lead" && t.onId === leadId && t.status !== "Done" ? { ...t, status: "Done", doneAt: nowIso() } : t)) }));
          note("lead", leadId, "System", `Converted to ${o.ref}`);
          note("opp", o.id, "System", `Created from ${l.ref}`);
          addTask({ title: `Arrange the first meeting with ${l.contact || l.company}`, ownerId: o.ownerId, due: dueIn(3, 11), priority: "Medium", on: "opp", onId: o.id });
          audit("lead.converted", "lead", `${l.ref} to ${o.ref}, ${inr(o.value)}`);
          return o.ref;
        },
        updateOrg(orgId, p) {
          const u = authorize("clients.edit");
          const s = get();
          const o = find("orgs", orgId);
          if (!canSeeOrg(u, o, s.engagements.filter((e) => canSeeEngagement(u, e, s.orgs)))) throw deny(`client ${o.ref}`);
          if (p.rmId && p.rmId !== o.rmId && !can(u, "leads.assign")) throw deny("leads.assign");
          patch("orgs", orgId, p);
          audit("client.updated", "client", `${o.ref} ${o.name}: ${Object.keys(p).map((k) => ({ rmId: "relationship manager", note: "note", segment: "segment", renewal: "renewal date", related: "related parties" })[k as "note"]).join(", ")}`);
        },
        addContact(orgId, c) {
          authorize("clients.edit");
          if (!c.name.trim()) throw new Error("Enter the contact's name");
          if (c.email.trim() && !/^\S+@\S+\.\S+$/.test(c.email.trim())) throw new Error("That email address doesn't look right");
          const o = find("orgs", orgId);
          set((s) => ({ contacts: [...s.contacts, { ...rec(), orgId, primary: !s.contacts.some((x) => x.orgId === orgId), ...c }] }));
          audit("contact.created", "contact", `${c.name} added to ${o.name}`);
        },

        /* ── Opportunities and proposals ── */
        moveOpp(oppId, stage, reason) {
          const { o } = seeOpp(oppId, "opps.edit");
          if (o.stage === stage) return;
          if (isClosed(o)) block("opportunity", `${o.ref} is closed`);
          const p = [...get().proposals].reverse().find((x) => x.oppId === oppId);
          if (stage === "Proposal Submitted" && !(p && (p.status === "Sent" || p.status === "Accepted"))) block("opportunity", `${o.ref} has no sent proposal. Get it approved and send it first`);
          if (stage === "Won" && !(p && (p.status === "Sent" || p.status === "Accepted"))) block("opportunity", `${o.ref} can't be won before an approved proposal has been sent`);
          if (stage === "Lost" && !reason?.trim()) throw new Error("Choose why this was lost");
          if (stage === "Due Diligence" && pipeOf(o.pipeline)?.diligence === false) block("opportunity", `The ${o.pipeline.toLowerCase()} pipeline doesn't use the due diligence stage`);
          setStage(o, stage);
          if (stage === "Lost") patch("opps", oppId, { lostReason: reason! });
          if (stage === "Won") {
            if (p) patch("proposals", p.id, { status: "Accepted" });
            runFlow("opp.won", `${o.ref} ${o.company}`, `/opportunities/${o.ref}`, () => {
              const s = get();
              const lead = s.leads.find((l) => l.id === o.leadId);
              const existing = s.orgs.find((x) => x.id === o.orgId) ?? null;
              const owner = s.users.find((x) => x.id === o.ownerId)!;
              const rmId = existing?.rmId ?? (owner.role === "rm" ? owner.id : ownersFor(s).filter((x) => x.role === "rm").sort((a, b) => bdLoad(s, a.id) - bdLoad(s, b.id))[0].id);
              let org: Org;
              if (existing) {
                org = existing;
                patch("orgs", existing.id, { status: "Client", since: existing.since ?? isoDate(clockNow()) });
              } else {
                org = { ...rec(), ref: nextRef("CL", s.orgs), name: o.company, industry: "Renewable energy", segment: "Growth company", city: lead?.city ?? "Mumbai", status: "Client", rmId, dept: o.dept, since: isoDate(clockNow()), renewal: null, related: [], note: "" };
                org.industry = /\b(software|data|digital|tech)/i.test(o.company) ? "Technology" : /\b(solar|wind|grid|power|energy|renewable)/i.test(o.company) ? "Renewable energy" : "Manufacturing";
                set((st) => ({ orgs: [...st.orgs, org], contacts: lead?.contact ? [...st.contacts, { ...rec(), orgId: org.id, name: lead.contact, title: "Primary contact", email: lead.email, phone: lead.phone, primary: true, authorised: true }] : st.contacts }));
                patch("opps", oppId, { orgId: org.id });
                if (lead) patch("leads", lead.id, { orgId: org.id });
              }
              note("org", org.id, "System", `${o.ref} won: ${o.name}`);
              tell(rmId, `${o.company} is now a client. You're the relationship manager`, `/clients/${org.ref}`);
              const head = headOf(o.dept);
              addTask({ title: `Open the engagement for ${o.company}`, ownerId: head, due: dueIn(2), priority: "High", on: "org", onId: org.id });
              tell(head, `${o.ref} is won. Please open the engagement for ${o.company}`, `/clients/${org.ref}`);
              return [existing ? `${org.ref} updated` : `${org.ref} created`, userName(get(), rmId), `${userName(get(), head)} asked`];
            });
          }
        },
        updateOpp(oppId, p) {
          const { o } = seeOpp(oppId, "opps.edit");
          if (isClosed(o)) block("opportunity", `${o.ref} is closed`);
          if (p.value !== undefined && !(p.value > 0)) throw new Error("Enter a value above zero");
          if (p.probability !== undefined && (p.probability < 0 || p.probability > 100)) throw new Error("Probability must be between 0 and 100");
          patch("opps", oppId, p);
          audit("opportunity.updated", "opportunity", `${o.ref} updated`);
        },
        saveProposal(oppId, p) {
          const { u, o } = seeOpp(oppId, "opps.edit");
          if (isClosed(o)) block("opportunity", `${o.ref} is closed`);
          if (!(p.fee > 0)) throw new Error("Enter the fee");
          if (p.discount < 0 || p.discount > 50) throw new Error("The discount must be between 0 and 50%");
          const cur = [...get().proposals].reverse().find((x) => x.oppId === oppId);
          if (cur && cur.status === "In review") block("proposal", `${cur.ref} is being reviewed. Wait for the decision before changing it`);
          if (cur && (cur.status === "Draft" || cur.status === "Changes requested")) {
            patch("proposals", cur.id, { ...p, status: "Draft", aiRunId: p.aiRunId ?? cur.aiRunId, version: cur.version + 1 });
            audit("proposal.saved", "proposal", `${cur.ref} version ${cur.version + 1}`);
            return cur.id;
          }
          const x: Proposal = { ...rec(), ref: nextRef("PR", get().proposals), oppId, status: "Draft", authorId: u.id, version: 1, sentAt: null, ...p, aiRunId: p.aiRunId ?? null };
          set((s) => ({ proposals: [...s.proposals, x] }));
          if (["Qualification", "Initial Meeting", "Requirement Review"].includes(o.stage)) setStage(o, "Proposal Preparation");
          audit("proposal.created", "proposal", `${x.ref} for ${o.company}`);
          return x.id;
        },
        submitProposal(id) {
          const p = find("proposals", id);
          const { u, o } = seeOpp(p.oppId, "opps.edit");
          if (p.status !== "Draft" && p.status !== "Changes requested") block("proposal", `${p.ref} is ${p.status.toLowerCase()}`);
          if (p.sections.some((x) => !x.body.trim())) block("proposal", `${p.ref} has an empty section`);
          const limit = param("terms.exception") || get().settings.discountLimit;
          const exceptional = p.discount > limit;
          let approver = headOf(o.dept);
          if (approver === u.id) approver = partner().id;
          patch("proposals", id, { status: "In review" });
          if (exceptional)
            runFlow("terms.exception", `${p.ref} ${o.company}`, `/opportunities/${o.ref}`, () => {
              approver = partner().id;
              return [`${p.discount}% against a limit of ${limit}%`, `${partner().name} asked`];
            });
          askApproval({ kind: exceptional ? "Commercial terms" : "Proposal", title: `${p.ref} for ${o.company}`, detail: exceptional ? `${p.discount}% discount is above the ${limit}% limit` : o.name, amount: Math.round(p.fee * (1 - p.discount / 100)), onId: p.id, href: `/opportunities/${o.ref}`, requestedBy: u.id, approverId: approver });
        },
        sendProposal(id) {
          const p = find("proposals", id);
          const { o } = seeOpp(p.oppId, "opps.edit");
          if (p.status !== "Approved") block("proposal", `${p.ref} must be approved before it's sent`);
          patch("proposals", id, { status: "Sent", sentAt: nowIso() });
          audit("proposal.sent", "proposal", `${p.ref} recorded as sent to ${o.company}`);
          runFlow("proposal.sent", `${p.ref} ${o.company}`, `/opportunities/${o.ref}`, () => {
            setStage(find("opps", o.id), "Proposal Submitted");
            const due = dueIn(param("proposal.sent"), 11);
            addTask({ title: `Follow up on ${p.ref} with ${o.company}`, ownerId: o.ownerId, due, priority: "High", on: "opp", onId: o.id });
            tell(o.ownerId, `${p.ref} sent. Follow-up scheduled`, `/opportunities/${o.ref}`);
            return ["Proposal Submitted", `Due ${due.slice(0, 10)}`, userName(get(), o.ownerId)];
          });
        },

        /* ── Engagements ── */
        createEngagement(x) {
          const u = authorize("engagements.create");
          if (!can(u, x.kind === "matter" ? "matters.edit" : "mandates.edit")) throw deny(x.kind === "matter" ? "matters.edit" : "mandates.edit");
          const s = get();
          const org = s.orgs.find((o) => o.id === x.orgId);
          if (!org) throw new Error("Choose the client");
          if (org.status !== "Client") block("engagement", `${org.name} isn't a client yet`);
          if (!x.title.trim()) throw new Error("Enter a title");
          const lead = s.users.find((y) => y.id === x.leadId);
          if (!lead) throw new Error("Choose the responsible person");
          const yy = String(clockNow().getFullYear()).slice(2);
          const prefix = `${x.kind === "matter" ? "MT" : "MB"}-${yy}`;
          const ref = `${prefix}-${String(Math.max(0, ...s.engagements.filter((e) => e.kind === x.kind).map((e) => Number(e.ref.split("-")[2]))) + 1).padStart(3, "0")}`;
          const labels: [string, number][] = x.kind === "matter" ? [["Kick-off call", 5], ["First drafts issued", 16], ["Client comments due", 26], ["Final documents", 40]] : [["Mandate letter signed", 7], ["Due diligence complete", 35], ["Draft documents ready", 50], ["Internal review", 60], ["Transaction close", 85]];
          let prev: string | null = null;
          const e: Engagement = {
            ...rec(), ref, kind: x.kind, title: x.title.trim(), orgId: x.orgId, oppId: x.oppId, area: x.area, dept: lead.dept, leadId: x.leadId, team: x.team.filter((t) => t !== x.leadId), status: x.kind === "matter" ? "Conflict Check" : "Initial Discussion", restricted: x.restricted, value: x.value, opened: isoDate(clockNow()), closed: null,
            dates: labels.map(([label, d]) => {
              const k = { id: newId(), label, date: isoDate(addDays(clockNow(), d)), done: false, dependsOn: prev };
              prev = k.id;
              return k;
            }),
            conflict: { status: "Not run", note: "", by: null, at: null },
            checklist: (x.kind === "matter" ? CLOSURE_ITEMS : DD_ITEMS).map((item) => ({ item, done: false, by: null, at: null })),
            reviews: x.kind === "mandate" ? REVIEW_STEPS.map((step) => ({ step, status: "Pending" as const, by: null, at: null })) : [],
            notes: [], hours: 0, budget: x.kind === "matter" ? 120 : 260,
          };
          set((st) => ({ engagements: [...st.engagements, e] }));
          note("engagement", e.id, "System", `${x.kind === "matter" ? "Matter" : "Mandate"} opened`);
          audit("engagement.opened", "engagement", e.restricted ? `${ref} opened (restricted)` : `${ref} ${e.title} opened`);
          runFlow("engagement.new", e.restricted ? `${ref} (restricted)` : `${ref} ${e.title}`, engHref(e), () => {
            const list = x.kind === "matter" ? MATTER_TASKS : MANDATE_TASKS;
            list.forEach((title, i) => addTask({ title, ownerId: i === 0 || !e.team.length ? e.leadId : e.team[i % e.team.length], due: dueIn(2 + i * 2), priority: i === 0 ? "High" : "Medium", on: "engagement", onId: e.id }));
            for (const t of [e.leadId, ...e.team]) tell(t, `You've been added to ${ref}`, engHref(e));
            return [ref, lead.name, `${list.length} tasks`, `${e.dates.length} milestones`, `${e.team.length + 1} people`];
          });
          set((st) => ({ tasks: st.tasks.map((t) => (t.on === "org" && t.onId === org.id && t.title.startsWith("Open the engagement") && t.status !== "Done" ? { ...t, status: "Done", doneAt: nowIso() } : t)) }));
          return ref;
        },
        runConflictCheck(id) {
          const { u, e } = editEng(id);
          const hits = conflictHits(get(), e.orgId, e.id);
          patch("engagements", id, { conflict: { status: hits.length ? "Potential conflict" : "Clear", note: hits.length ? hits.join(". ") : "No related parties with open work", by: u.id, at: nowIso() }, ...(!hits.length && e.status === "Conflict Check" ? { status: "Awaiting Engagement" } : {}) });
          note("engagement", id, "System", hits.length ? `Conflict check found ${hits.length} related part${hits.length === 1 ? "y" : "ies"}` : "Conflict check clear");
          audit("engagement.conflict_check", "engagement", `${e.ref}: ${hits.length ? "potential conflict" : "clear"}`);
          return hits;
        },
        requestWaiver(id, reason) {
          const { u, e } = editEng(id);
          if (e.conflict.status !== "Potential conflict") block("engagement", `${e.ref} has no open conflict`);
          if (!reason.trim()) throw new Error("Explain why the firm can act");
          if (get().approvals.some((a) => a.kind === "Conflict waiver" && a.onId === id && a.status === "Pending")) block("engagement", "A waiver request is already waiting");
          askApproval({ kind: "Conflict waiver", title: `${e.ref}: conflict waiver`, detail: reason.trim(), amount: null, onId: id, href: engHref(e), requestedBy: u.id, approverId: partner().id });
        },
        setEngagementStatus(id, status) {
          const { e } = editEng(id);
          if (e.status === status) return;
          if (e.status === "Archived") block("engagement", `${e.ref} is archived`);
          if (e.kind === "matter") {
            if (["Active", "Awaiting Engagement", "Completed"].includes(status) && activationBlock(e)) block("engagement", `${e.ref}: ${activationBlock(e)}`);
            const open = e.checklist.filter((c) => !c.done).length;
            if (status === "Completed" && open) block("engagement", `${e.ref}: ${open} closure item${open === 1 ? " is" : "s are"} still open`);
          } else {
            const why = mandateBlock(e, status);
            if (why) block("engagement", `${e.ref}: ${why}`);
          }
          if (status === "Archived" && e.status !== "Completed") block("engagement", `${e.ref} must be completed before it's archived`);
          patch("engagements", id, { status, closed: status === "Completed" ? isoDate(clockNow()) : status === "Archived" ? e.closed : null });
          note("engagement", id, "System", `Status changed from ${e.status} to ${status}`);
          audit("engagement.status", "engagement", `${e.ref}: ${e.status} to ${status}`);
        },
        toggleCheck(id, item) {
          const { u, e } = editEng(id);
          if (!isLive(e)) block("engagement", `${e.ref} is closed`);
          patch("engagements", id, { checklist: e.checklist.map((c) => (c.item === item ? (c.done ? { item, done: false, by: null, at: null } : { item, done: true, by: u.id, at: nowIso() }) : c)) });
          audit("engagement.checklist", "engagement", `${e.ref}: ${item}`);
        },
        completeDate(id, dateId) {
          const { e } = editEng(id);
          const why = dateBlock(e, dateId);
          if (why) block("engagement", `${e.ref}: ${why}`);
          const d = e.dates.find((x) => x.id === dateId)!;
          patch("engagements", id, { dates: e.dates.map((x) => (x.id === dateId ? { ...x, done: !x.done } : x)) });
          note("engagement", id, "System", d.done ? `Reopened: ${d.label}` : `Completed: ${d.label}`);
          audit("engagement.milestone", "engagement", `${e.ref}: ${d.label} ${d.done ? "reopened" : "completed"}`);
        },
        addDate(id, label, date) {
          const { e } = editEng(id);
          if (!label.trim() || !date) throw new Error("Enter a name and a date");
          patch("engagements", id, { dates: [...e.dates, { id: newId(), label: label.trim(), date, done: false, dependsOn: null }].sort((a, b) => a.date.localeCompare(b.date)) });
          audit("engagement.date", "engagement", `${e.ref}: ${label.trim()} on ${date}`);
        },
        approveReview(id, step) {
          const { u, e } = editEng(id);
          const i = e.reviews.findIndex((r) => r.step === step);
          if (e.reviews.slice(0, i).some((r) => r.status === "Pending")) block("engagement", `${e.ref}: ${e.reviews[i - 1].step.toLowerCase()} comes first`);
          if (i === e.reviews.length - 1 && u.role !== "head") block("engagement", `${e.ref}: only the practice head can give the final sign-off`);
          if (e.reviews.some((r) => r.by === u.id) && u.role !== "head") block("engagement", `${e.ref}: a different person must complete the next review`);
          patch("engagements", id, { reviews: e.reviews.map((r) => (r.step === step ? { step, status: "Approved", by: u.id, at: nowIso() } : r)) });
          note("engagement", id, "System", `${step} approved`);
          audit("engagement.review", "engagement", `${e.ref}: ${step} approved`);
        },
        addNote(id, text) {
          const { u, e } = editEng(id);
          if (!text.trim()) throw new Error("Write the note first");
          patch("engagements", id, { notes: [{ at: nowIso(), by: u.id, text: text.trim() }, ...e.notes] });
          audit("engagement.note", "engagement", `${e.ref}: internal note added`);
        },
        logTime(id, hours, text) {
          const { e } = editEng(id);
          if (!(hours > 0 && hours <= 12)) throw new Error("Enter between 0.25 and 12 hours");
          patch("engagements", id, { hours: Math.round((e.hours + hours) * 100) / 100 });
          note("engagement", id, "Note", `${hours} h: ${text.trim() || "Work on the engagement"}`);
          audit("engagement.time", "engagement", `${e.ref}: ${hours} h recorded`);
        },
        addDocument(engagementId, name, text) {
          const { u, e } = editEng(engagementId);
          if (!name.trim() || !text.trim()) throw new Error("Choose a document with readable text");
          if (text.length > 20_000) throw new Error("The document is too long. Keep it under 20,000 characters");
          const d: Doc = { ...rec(), ref: nextRef("DOC", get().docs), name: name.trim(), engagementId, orgId: e.orgId, type: "Unclassified", text, versions: [{ v: 1, at: nowIso(), by: u.id, note: "First version" }], extraction: null, verifiedBy: null, verifiedAt: null };
          set((s) => ({ docs: [...s.docs, d] }));
          note("engagement", engagementId, "System", `Document added: ${d.name}`);
          audit("document.added", "document", `${d.ref} added to ${e.ref}`);
          return d.id;
        },
        addVersion(docId, text, why) {
          const d = find("docs", docId);
          const { u } = editEng(d.engagementId!);
          if (!text.trim()) throw new Error("The new version has no text");
          patch("docs", docId, { text, versions: [...d.versions, { v: d.versions.length + 1, at: nowIso(), by: u.id, note: why.trim() || "Updated" }], extraction: null, verifiedBy: null, verifiedAt: null });
          audit("document.version", "document", `${d.ref} version ${d.versions.length + 1}`);
        },
        saveExtraction(docId, x, aiRunId) {
          const u = authorize("docs.verify");
          const d = find("docs", docId);
          if (d.engagementId) editEng(d.engagementId);
          patch("docs", docId, { extraction: x, type: x.type, verifiedBy: u.id, verifiedAt: nowIso() });
          audit("document.verified", "document", `${d.ref} checked as ${x.type.toLowerCase()}`);
          get().setRunOutcome(aiRunId, "accepted");
        },

        /* ── Work ── */
        createTask(t) {
          const u = authorize("tasks.view");
          if (!t.title.trim()) throw new Error("Enter a title");
          if (!t.due || Number.isNaN(new Date(t.due).getTime())) throw new Error("Choose a due date");
          if (t.source !== "Workflow" && isoDate(new Date(t.due)) < isoDate(clockNow())) throw new Error("The due date has already passed. Choose today or later");
          if (t.on === "lead" && t.onId && !canSeeLead(u, find("leads", t.onId))) throw deny("this lead");
          if (t.on === "opp" && t.onId && !canSeeOpp(u, find("opps", t.onId))) throw deny("this opportunity");
          if (t.ownerId !== u.id && !reportsOf(get(), u.id).some((x) => x.id === t.ownerId) && t.on !== "engagement") block("task", `${u.name} can only give tasks to themselves or their team`);
          const id = addTask({ title: t.title.trim(), ownerId: t.ownerId, due: t.due, priority: t.priority, on: t.on ?? "none", onId: t.onId ?? null, source: t.source ?? "Manual" });
          tell(t.ownerId, `New task: ${t.title.trim()}`, "/work");
          audit("task.created", "task", t.title.trim());
          return id;
        },
        setTaskStatus(taskId, status) {
          const u = authorize("tasks.view");
          const t = find("tasks", taskId);
          if (t.ownerId !== u.id && !reportsOf(get(), u.id).some((x) => x.id === t.ownerId)) throw deny("this task");
          patch("tasks", taskId, { status, doneAt: status === "Done" ? nowIso() : null });
          if (status === "Done" && t.on === "lead" && t.onId) touchLead(t.onId);
          audit("task.status", "task", `${t.title}: ${status.toLowerCase()}`);
        },
        decide(approvalId, approve, why) {
          const u = authorize("approvals.decide");
          const a = find("approvals", approvalId);
          if (a.status !== "Pending") block("approval", `${a.ref} is already decided`);
          if (a.requestedBy === u.id) block("approval", `${u.name} asked for ${a.ref}, so someone else must decide it`);
          if (a.approverId !== u.id) block("approval", `${a.ref} is waiting for ${userName(get(), a.approverId)}`);
          if (!approve && !why.trim()) throw new Error("Give a reason so it can be corrected");
          patch("approvals", approvalId, { status: approve ? "Approved" : "Rejected", decidedBy: u.id, decidedAt: nowIso(), note: why.trim() || null });
          audit(approve ? "approval.approved" : "approval.rejected", "approval", `${a.ref}: ${a.title}${why.trim() ? ` (${why.trim()})` : ""}`);
          tell(a.requestedBy, `${a.title}: ${approve ? "approved" : "sent back"}`, a.href);
          if (a.kind === "Proposal" || a.kind === "Commercial terms") patch("proposals", a.onId, { status: approve ? "Approved" : "Changes requested" });
          if (a.kind === "Payroll") {
            const p = find("payrolls", a.onId);
            patch("payrolls", a.onId, { status: approve ? "Approved" : "Returned", approvedBy: approve ? u.id : null, log: [...p.log, { at: nowIso(), by: u.id, text: approve ? "Approved" : `Returned: ${why.trim()}` }] });
          }
          if (a.kind === "Purchase") patch("purchases", a.onId, { status: approve ? "Approved" : "Rejected" });
          if (a.kind === "Conflict waiver") {
            const e = find("engagements", a.onId);
            if (approve) patch("engagements", a.onId, { conflict: { ...e.conflict, status: "Waived", note: `${e.conflict.note}. Waived: ${why.trim() || a.detail}`, by: u.id, at: nowIso() }, status: e.status === "Conflict Check" ? "Awaiting Engagement" : e.status });
            note("engagement", a.onId, "System", approve ? "Conflict waived by the managing partner" : "Conflict waiver refused");
          }
        },
        updateWorkflow(key, p) {
          authorize("workflows.manage");
          const w = flow(key);
          if (p.enabled === false && key === "payroll.prepared") block("workflow", "Payroll approval can't be switched off");
          if (p.value !== undefined && !(p.value >= 1 && p.value <= 120)) throw new Error("Enter a number between 1 and 120");
          set((s) => ({ workflows: s.workflows.map((x) => (x.key === key ? { ...x, enabled: p.enabled ?? x.enabled, param: x.param && p.value !== undefined ? { ...x.param, value: p.value } : x.param } : x)) }));
          audit("workflow.updated", "workflow", `${w.name}: ${p.enabled !== undefined ? (p.enabled ? "switched on" : "switched off") : `${w.param?.label.toLowerCase()} set to ${p.value}`}`);
        },
        runChecks() {
          authorize("workflows.manage");
          const now = clockNow();
          let count = 0;
          const once = (key: string, dedupe: string, subject: string, href: string | null, work: () => string[]) => {
            if (!flow(key).enabled || get().runs.some((r) => r.dedupe === dedupe)) return;
            if (runFlow(key, subject, href, work, dedupe)) count++;
          };
          const s = get();
          const quiet = param("lead.inactive");
          for (const l of s.leads.filter((x) => isOpenLead(x) && x.ownerId && daysBetween(x.lastActivityAt, now) >= quiet && new Date(x.createdAt).getTime() > now.getTime() - 60 * DAY).slice(0, 8))
            once("lead.inactive", `quiet:${l.id}:${l.lastActivityAt}`, `${l.ref} ${l.company}`, `/leads/${l.ref}`, () => {
              tell(l.ownerId, `${l.company} has been quiet for ${daysBetween(l.lastActivityAt, now)} days`, `/leads/${l.ref}`);
              addTask({ title: `Re-engage ${l.company}`, ownerId: l.ownerId!, due: dueIn(1, 12), priority: "Medium", on: "lead", onId: l.id });
              return [`No activity for ${daysBetween(l.lastActivityAt, now)} days`, userName(s, l.ownerId), "Due tomorrow"];
            });
          const late = param("task.escalate");
          for (const t of s.tasks.filter((x) => isOverdue(x, now) && x.priority === "High" && !x.escalated && now.getTime() - new Date(x.due).getTime() > late * DAY).slice(0, 8))
            once("task.escalate", `late:${t.id}`, t.title, "/work?tab=team", () => {
              const boss = s.users.find((x) => x.id === t.ownerId)?.managerId;
              tell(boss, `${userName(s, t.ownerId)}'s task is overdue: ${t.title}`, "/work?tab=team");
              patch("tasks", t.id, { escalated: true });
              return [`Due ${t.due.slice(0, 10)}`, userName(s, boss), "Escalated"];
            });
          const ahead = param("deadline.near");
          for (const e of s.engagements.filter((x) => isLive(x) && x.status !== "On Hold"))
            for (const d of e.dates.filter((x) => !x.done && x.date >= isoDate(now) && x.date <= isoDate(addDays(now, ahead))).slice(0, 1))
              once("deadline.near", `date:${d.id}`, e.restricted ? `${e.ref} (restricted)` : `${e.ref}: ${d.label}`, engHref(e), () => {
                tell(e.leadId, `${e.ref}: ${d.label} is due ${d.date}`, engHref(e));
                addTask({ title: `Prepare for: ${d.label}`, ownerId: e.leadId, due: new Date(`${d.date}T10:00:00`).toISOString(), priority: "High", on: "engagement", onId: e.id });
                return [`${d.label} on ${d.date}`, userName(s, e.leadId), "Created"];
              });
          const renew = param("client.renewal");
          for (const o of s.orgs.filter((x) => x.renewal && x.renewal >= isoDate(now) && x.renewal <= isoDate(addDays(now, renew))))
            once("client.renewal", `renew:${o.id}:${o.renewal}`, o.name, `/clients/${o.ref}`, () => {
              addTask({ title: `Discuss renewal with ${o.name}`, ownerId: o.rmId, due: dueIn(5, 11), priority: "High", on: "org", onId: o.id });
              return [`Renews on ${o.renewal}`, userName(s, o.rmId)];
            });
          audit("workflow.checks", "workflow", `Time-based checks run: ${count} action${count === 1 ? "" : "s"}`);
          return count;
        },
        retryRun(runId) {
          authorize("workflows.manage");
          const r = find("runs", runId);
          if (r.status !== "Failed") block("workflow", "Only a failed run can be retried");
          const ref = r.href?.split("/")[2];
          const l = get().leads.find((x) => x.ref === ref);
          if (l?.ownerId) {
            tell(l.ownerId, `${l.company} needs a follow-up`, `/leads/${l.ref}`);
            addTask({ title: `Re-engage ${l.company}`, ownerId: l.ownerId, due: dueIn(1, 12), priority: "Medium", on: "lead", onId: l.id });
          }
          patch("runs", runId, { status: "Completed", steps: r.steps.map((x) => ({ ...x, ok: true, detail: x.ok ? x.detail : "Done on retry" })) });
          audit("workflow.retried", "workflow", `${flow(r.key).name}: ${r.subject}`);
        },

        /* ── Performance ── */
        saveSelfReview(id, text) {
          const u = authorize("performance.self");
          const r = find("reviews", id);
          if (r.userId !== u.id) throw deny("this review");
          if (r.status !== "Self review") block("review", "This review has already been submitted");
          if (text.trim().length < 20) throw new Error("Write a little more about your quarter");
          patch("reviews", id, { selfNote: text.trim(), status: "Manager review" });
          tell(u.managerId, `${u.name} submitted their self review`, `/performance/${u.id}`);
          audit("review.submitted", "review", `${u.name} submitted a self review`);
        },
        managerReview(id, text) {
          const u = authorize("performance.team");
          const r = find("reviews", id);
          if (r.userId === u.id || !reportsOf(get(), u.id).some((x) => x.id === r.userId)) throw deny("this review");
          if (r.status !== "Manager review") block("review", `This review is at ${r.status.toLowerCase()}`);
          if (text.trim().length < 20) throw new Error("Write a little more so the feedback is useful");
          patch("reviews", id, { managerNote: text.trim(), status: "HR sign-off" });
          tell(r.userId, "Your manager has completed your review", `/performance/${r.userId}`);
          audit("review.manager", "review", `Manager review completed for ${userName(get(), r.userId)}`);
        },
        signOffReview(id) {
          const u = authorize("people.manage");
          const r = find("reviews", id);
          if (r.userId === u.id) block("review", "Someone else must sign off your own review");
          if (r.status !== "HR sign-off") block("review", `This review is at ${r.status.toLowerCase()}`);
          patch("reviews", id, { status: "Completed" });
          audit("review.completed", "review", `Review completed for ${userName(get(), r.userId)}`);
        },
        addCoaching(userId, text) {
          const u = authorize("performance.team");
          if (!canSeePerson(get(), u, userId) || userId === u.id) throw deny("this person's record");
          if (!text.trim()) throw new Error("Write the note first");
          const r = get().reviews.find((x) => x.userId === userId)!;
          patch("reviews", r.id, { coaching: [{ at: nowIso(), by: u.id, text: text.trim() }, ...r.coaching] });
          audit("review.coaching", "review", `Coaching note added for ${userName(get(), userId)}`);
        },
        addPlanItem(userId, text, due) {
          const u = authorize("performance.team");
          if (!canSeePerson(get(), u, userId) || userId === u.id) throw deny("this person's record");
          if (!text.trim()) throw new Error("Describe the action");
          if (!due) throw new Error("Choose a due date");
          if (due < isoDate(clockNow())) throw new Error("The due date has already passed");
          const r = get().reviews.find((x) => x.userId === userId)!;
          patch("reviews", r.id, { plan: [...r.plan, { id: newId(), text: text.trim(), due, done: false, by: u.id }] });
          tell(userId, "Your manager added an action to your improvement plan", "/performance?tab=own");
          audit("review.plan", "review", `Improvement action added for ${userName(get(), userId)}`);
        },
        setPlanItem(userId, itemId, done) {
          const u = get().users.find((x) => x.id === get().userId) ?? null;
          if (!u) throw new Error("Sign in first");
          const mine = userId === u.id;
          if (!mine) authorize("performance.team");
          if (!mine && !canSeePerson(get(), u, userId)) throw deny("this person's record");
          const r = get().reviews.find((x) => x.userId === userId)!;
          const item = r.plan.find((x) => x.id === itemId);
          if (!item) throw new Error("That action no longer exists");
          patch("reviews", r.id, { plan: r.plan.map((x) => (x.id === itemId ? { ...x, done } : x)) });
          audit("review.plan", "review", `${done ? "Completed" : "Reopened"}: ${item.text}`);
        },
        setGoal(id, index, progress) {
          const u = authorize("performance.self");
          const r = find("reviews", id);
          if (r.userId !== u.id) throw deny("this goal");
          patch("reviews", id, { goals: r.goals.map((g, i) => (i === index ? { ...g, progress } : g)) });
          audit("goal.updated", "review", `${r.goals[index].text}: ${progress}%`);
        },
        setTarget(userId, value) {
          const u = authorize("performance.team");
          if (!canSeePerson(get(), u, userId) || u.role === "hr") throw deny("sales targets");
          if (!(value > 0)) throw new Error("Enter a target above zero");
          set((s) => ({ targets: { ...s.targets, [userId]: value } }));
          audit("target.updated", "review", `${userName(get(), userId)}: ${inr(value)}`);
        },

        /* ── People and payroll ── */
        requestLeave(l) {
          const u = authorize("tasks.view");
          if (!l.from || !l.to || l.to < l.from) throw new Error("Check the dates");
          if (l.from < isoDate(clockNow()) && l.kind !== "Sick") throw new Error("Leave can't start in the past");
          if (get().leaves.some((x) => x.userId === u.id && x.status !== "Declined" && x.from <= l.to && x.to >= l.from)) block("leave", "You already have leave on those dates");
          const x: Leave = { ...rec(), userId: u.id, ...l, days: daysBetween(l.from, l.to) + 1, status: "Pending", decidedBy: null };
          set((s) => ({ leaves: [x, ...s.leaves] }));
          tell(u.managerId, `${u.name} asked for ${x.days} day${x.days === 1 ? "" : "s"} of leave`, "/people?tab=leave");
          audit("leave.requested", "leave", `${x.days} day(s) from ${x.from}`);
        },
        decideLeave(id, approve) {
          const u = authorize("people.manage", "performance.team");
          const l = find("leaves", id);
          if (l.userId === u.id) block("leave", "Someone else must decide your own leave");
          if (!can(u, "people.manage") && !reportsOf(get(), u.id).some((x) => x.id === l.userId)) throw deny("this leave request");
          if (l.status !== "Pending") block("leave", "This request is already decided");
          patch("leaves", id, { status: approve ? "Approved" : "Declined", decidedBy: u.id });
          tell(l.userId, `Your leave from ${l.from} was ${approve ? "approved" : "declined"}`, "/profile");
          audit("leave.decided", "leave", `${userName(get(), l.userId)}: ${approve ? "approved" : "declined"}`);
        },
        resolveException(payrollId, userId, why, change) {
          const u = authorize("payroll.prepare");
          const p = find("payrolls", payrollId);
          if (!["In preparation", "Returned"].includes(p.status)) block("payroll", `${p.ref} is ${p.status.toLowerCase()} and can't be changed`);
          if (!why.trim()) throw new Error("Record how this was checked");
          patch("payrolls", payrollId, {
            lines: p.lines.map((l) => {
              if (l.userId !== userId) return l;
              const full = Math.round((l.basic / Math.max(1, l.days)) * 30);
              const x = { ...l, ...(change?.days !== undefined ? { days: change.days, basic: Math.round((full * change.days) / 30) } : {}), ...(change?.allowances !== undefined ? { allowances: change.allowances } : {}), resolved: why.trim() };
              return { ...x, net: payNet(x) };
            }),
            log: [...p.log, { at: nowIso(), by: u.id, text: `Exception resolved for ${userName(get(), userId)}` }],
          });
          audit("payroll.exception", "payroll", `${p.ref}: exception resolved`);
        },
        submitPayroll(id) {
          const u = authorize("payroll.prepare");
          const p = find("payrolls", id);
          if (!["In preparation", "Returned"].includes(p.status)) block("payroll", `${p.ref} is already ${p.status.toLowerCase()}`);
          const open = openExceptions(p.lines).length;
          if (open) block("payroll", `${p.ref} has ${open} open exception${open === 1 ? "" : "s"}`);
          patch("payrolls", id, { status: "Awaiting approval", preparedBy: u.id, log: [...p.log, { at: nowIso(), by: u.id, text: "Submitted for approval" }] });
          runFlow("payroll.prepared", p.ref, "/payroll", () => {
            const a = controller();
            addTask({ title: `Review ${p.ref}`, ownerId: a.id, due: dueIn(1), priority: "High", on: "payroll", onId: id });
            askApproval({ kind: "Payroll", title: `${p.ref} payroll`, detail: `${p.lines.length} people`, amount: p.lines.reduce((x, l) => x + l.net, 0), onId: id, href: "/payroll", requestedBy: u.id, approverId: a.id });
            return ["Created", a.name, "Release is locked until approval"];
          });
        },
        releasePayroll(id) {
          const u = authorize("payroll.prepare");
          const p = find("payrolls", id);
          if (p.status !== "Approved") block("payroll", `${p.ref} can't be released before it's approved`);
          patch("payrolls", id, { status: "Released", releasedAt: nowIso(), log: [...p.log, { at: nowIso(), by: u.id, text: "Released" }] });
          set((s) => ({ tasks: s.tasks.map((t) => (t.on === "payroll" && t.onId === id && t.status !== "Done" ? { ...t, status: "Done", doneAt: nowIso() } : t)) }));
          audit("payroll.released", "payroll", `${p.ref} released`);
        },

        /* ── Assets ── */
        assignAsset(id, userId) {
          const u = authorize("assets.manage");
          const a = find("assets", id);
          const to = find("users", userId);
          if (a.status !== "Available") block("asset", `${a.ref} is ${a.status.toLowerCase()}, so it can't be assigned`);
          if (!to.active) block("asset", `${to.name}'s account is inactive`);
          patch("assets", id, { status: "Assigned", userId, office: to.office, history: [...a.history, { at: nowIso(), text: `Assigned to ${to.name}`, by: u.id }] });
          tell(userId, `${a.name} (${a.ref}) has been assigned to you`, "/profile");
          audit("asset.assigned", "asset", `${a.ref} to ${to.name}`);
        },
        returnAsset(id, why, repair) {
          const u = authorize("assets.manage");
          const a = find("assets", id);
          if (a.status !== "Assigned") block("asset", `${a.ref} isn't assigned`);
          patch("assets", id, { status: repair ? "In repair" : "Available", userId: null, history: [...a.history, { at: nowIso(), text: `Returned by ${a.userId ? userName(get(), a.userId) : a.office}${why.trim() ? `: ${why.trim()}` : ""}${repair ? ". Sent for repair" : ""}`, by: u.id }] });
          audit("asset.returned", "asset", a.ref);
        },
        setAssetStatus(id, status, why) {
          const u = authorize("assets.manage");
          const a = find("assets", id);
          if (a.status === "Assigned") block("asset", `${a.ref} must be returned first`);
          if (a.status === "Retired") block("asset", `${a.ref} is retired`);
          patch("assets", id, { status, history: [...a.history, { at: nowIso(), text: `${status === "Available" ? "Repaired and back in stock" : status}${why.trim() ? `: ${why.trim()}` : ""}`, by: u.id }] });
          audit("asset.status", "asset", `${a.ref}: ${status.toLowerCase()}`);
        },
        transferAsset(assetId, office, why) {
          const u = authorize("assets.manage");
          const a = find("assets", assetId);
          if (a.status === "Assigned") block("asset", `${a.ref} is with ${userName(get(), a.userId)}. Return it before moving it`);
          if (a.status === "Retired") block("asset", `${a.ref} is retired`);
          if (a.office === office) block("asset", `${a.ref} is already in ${office}`);
          patch("assets", assetId, { office, history: [...a.history, { at: nowIso(), text: `Moved from ${a.office} to ${office}${why.trim() ? `: ${why.trim()}` : ""}`, by: u.id }] });
          audit("asset.transferred", "asset", `${a.ref}: ${a.office} to ${office}`);
        },
        logMaintenance(assetId, m) {
          const u = authorize("assets.manage");
          const a = find("assets", assetId);
          if (a.status === "Retired") block("asset", `${a.ref} is retired`);
          if (!m.text.trim()) throw new Error("Describe the work done");
          if (!(m.cost >= 0)) throw new Error("Enter a cost of zero or more");
          patch("assets", assetId, { maintenance: [...a.maintenance, { at: nowIso(), kind: m.kind, text: m.text.trim(), cost: m.cost, by: u.id }] });
          audit("asset.maintenance", "asset", `${a.ref}: ${m.kind.toLowerCase()} recorded`);
        },
        registerAsset(x) {
          const u = authorize("assets.manage");
          if (!x.name.trim() || !x.serial.trim()) throw new Error("Enter a name and a serial number");
          const s = get();
          const same = s.assets.find((y) => y.serial.toLowerCase() === x.serial.trim().toLowerCase());
          if (same) block("asset", `Serial number ${x.serial} is already registered as ${same.ref}`);
          const a: Asset = { ...rec(), ref: nextRef("AS", s.assets), name: x.name.trim(), category: x.category, serial: x.serial.trim(), purchased: isoDate(clockNow()), cost: x.cost, vendor: x.vendor, status: "Available", userId: null, office: x.office, maintenance: [], history: [{ at: nowIso(), text: "Purchased and registered", by: u.id }] };
          set((st) => ({ assets: [...st.assets, a] }));
          audit("asset.registered", "asset", `${a.ref} ${a.name}`);
          return a.ref;
        },
        useStock(id, qty) {
          authorize("assets.manage");
          const i = find("stock", id);
          if (!(qty > 0) || qty > i.qty) block("stock", `Only ${i.qty} of ${i.name} in stock`);
          patch("stock", id, { qty: i.qty - qty });
          audit("stock.issued", "stock", `${qty} × ${i.name}`);
          if (i.qty > i.threshold && i.qty - qty <= i.threshold)
            runFlow("stock.low", i.name, "/assets?tab=stock", () => {
              tell(get().users.find((x) => x.role === "inventory")?.id, `${i.name} is low: ${i.qty - qty} left`, "/assets?tab=stock");
              return [`${i.qty - qty} left, threshold ${i.threshold}`, "Notified"];
            });
        },
        requestPurchase(x) {
          const u = authorize("purchases.request");
          if (!x.item.trim() || !(x.qty > 0) || !(x.amount > 0)) throw new Error("Enter the item, quantity and amount");
          const p: Purchase = { ...rec(), ref: nextRef("PO", get().purchases), by: u.id, status: "Awaiting approval", ...x };
          set((s) => ({ purchases: [...s.purchases, p] }));
          const big = x.amount > get().settings.purchaseLimit;
          runFlow("purchase.request", `${p.ref} ${p.item}`, "/assets?tab=purchases", () => {
            const a = big ? partner() : controller();
            askApproval({ kind: "Purchase", title: `${p.ref}: ${p.qty} × ${p.item}`, detail: p.reason || "Purchase request", amount: p.amount, onId: p.id, href: "/assets?tab=purchases", requestedBy: u.id, approverId: a.id });
            return [`${inr(p.amount)}${big ? ", above the limit" : ""}`, a.name];
          });
          return p.ref;
        },
        receivePurchase(id) {
          authorize("assets.manage");
          const p = find("purchases", id);
          if (p.status !== "Approved") block("purchase", `${p.ref} must be approved before it's received`);
          patch("purchases", id, { status: "Received" });
          if (p.stockId) patch("stock", p.stockId, { qty: find("stock", p.stockId).qty + p.qty });
          else
            for (let i = 0; i < p.qty; i++) {
              const ref = nextRef("AS", get().assets);
              set((s) => ({ assets: [...s.assets, { ...rec(), ref, name: p.item, category: /laptop/i.test(p.item) ? "Laptops" : "Office equipment", serial: `VT${hash(ref + p.ref).toString(36).toUpperCase()}`, purchased: isoDate(clockNow()), cost: Math.round(p.amount / p.qty), vendor: p.vendor, status: "Available", userId: null, office: "Mumbai", maintenance: [], history: [{ at: nowIso(), text: `Received on ${p.ref}`, by: get().userId }] }] }));
            }
          audit("purchase.received", "purchase", p.ref);
        },

        /* ── Administration ── */
        updateUser(id, p) {
          const u = authorize("admin.users");
          const t = find("users", id);
          if (id === u.id && (p.active === false || (p.role && p.role !== "admin"))) block("user", "You can't remove your own administrator access");
          if (t.role === "executive" && p.role && p.role !== "executive") block("user", "The managing partner's role can't be changed here");
          patch("users", id, p);
          audit("user.updated", "user", `${t.name}: ${Object.entries(p).map(([k, v]) => (k === "active" ? (v ? "account enabled" : "account disabled") : k === "mfa" ? `sign-in code ${v ? "on" : "off"}` : k === "managerId" ? "manager changed" : `role set to ${v as Role}`)).join(", ")}`);
        },
        updateSettings(p) {
          authorize("admin.settings");
          if (p.purchaseLimit !== undefined && !(p.purchaseLimit > 0)) throw new Error("Enter a purchase limit above zero");
          set((s) => ({ settings: { ...s.settings, ...p } }));
          audit("settings.updated", "settings", Object.keys(p).join(", "));
        },
        setPipeline(name, p) {
          authorize("admin.settings");
          const s = get();
          const cur = s.settings.pipelines.find((x) => x.name === name);
          if (!cur) throw new Error("That pipeline doesn't exist");
          const probs: Record<string, number> = { ...cur.probs, ...(p.probs ?? {}), Won: 100, Lost: 0 };
          const open = STAGES.filter((x) => x !== "Won" && x !== "Lost");
          for (const st of open) if (!Number.isInteger(probs[st]) || probs[st] < 0 || probs[st] > 99) throw new Error(`Enter a whole number from 0 to 99 for ${st}`);
          for (let i = 1; i < open.length; i++) if (probs[open[i]] < probs[open[i - 1]]) throw new Error(`${open[i]} can't be less likely than ${open[i - 1]}`);
          const diligence = p.diligence ?? cur.diligence;
          const stuck = s.opps.filter((o) => o.pipeline === name && o.stage === "Due Diligence").length;
          if (!diligence && stuck) block("settings", `${stuck} ${name.toLowerCase()} ${stuck === 1 ? "opportunity is" : "opportunities are"} at due diligence. Move ${stuck === 1 ? "it" : "them"} first`);
          set((st) => ({
            settings: { ...st.settings, pipelines: st.settings.pipelines.map((x) => (x.name === name ? { ...x, probs, diligence } : x)) },
            opps: st.opps.map((o) => (o.pipeline === name && !isClosed(o) ? { ...o, probability: probs[o.stage] } : o)),
          }));
          audit("settings.pipeline", "settings", `${name} pipeline updated`);
        },
        importLeads(source, rows, invalid, commit) {
          const u = authorize("admin.import");
          let dup = 0;
          const good: LeadInput[] = [];
          for (const r of rows) {
            if (findDuplicates(get(), r).length || good.some((g) => g.company.toLowerCase() === r.company.toLowerCase())) dup++;
            else good.push(r);
          }
          if (commit) {
            for (const r of good) {
              const l = makeLead(r, null);
              const t = triage(get(), l);
              patch("leads", l.id, { service: t.service, dept: t.dept, ownerId: t.ownerId });
            }
          }
          set((s) => ({ imports: [{ ...rec(), by: u.id, source, rows: rows.length + invalid, imported: commit ? good.length : 0, duplicates: dup, invalid, issues: [...(invalid ? [`${invalid} row${invalid === 1 ? " has" : "s have"} no company or no contact details`] : []), ...(dup ? [`${dup} row${dup === 1 ? " matches" : "s match"} existing leads or clients`] : [])], status: commit ? ("Imported" as const) : ("Trial" as const) }, ...s.imports] }));
          audit("data.import", "import", `${source}: ${commit ? `${good.length} imported` : "trial run"}, ${dup} duplicates, ${invalid} invalid`);
          return { imported: commit ? good.length : 0, duplicates: dup };
        },
        saveReport(r) {
          const u = authorize("reports.view");
          if (!r.name.trim()) throw new Error("Name the report");
          set((s) => ({ reports: [{ ...rec(), by: u.id, ...r, name: r.name.trim() }, ...s.reports] }));
          audit("report.saved", "report", r.name.trim());
        },
        deleteReport(id) {
          const u = authorize("reports.view");
          set((s) => ({ reports: s.reports.filter((r) => r.id !== id || r.by !== u.id) }));
        },

        /* ── AI ── */
        recordAiRun(run) {
          const r: AiRun = { ...rec(), ...run, outcome: null, feedback: null };
          set((s) => ({ aiRuns: [r, ...s.aiRuns].slice(0, 300) }));
          audit("ai.run", "assistant", `${run.agent}: ${run.mode === "live" ? run.model : "rules engine"}, ${run.validation}`);
          return r.id;
        },
        setRunOutcome(runId, outcome) {
          const run = runId ? get().aiRuns.find((r) => r.id === runId) : null;
          if (!run || run.outcome === outcome) return;
          patch("aiRuns", run.id, { outcome });
          audit("ai.outcome", "assistant", `${run.agent}: ${outcome}`);
        },
        setRunFeedback(runId, feedback) {
          patch("aiRuns", runId, { feedback });
          audit("ai.feedback", "assistant", feedback === "up" ? "Helpful" : "Not helpful");
        },
      };
    },
    {
      name: "firmsphere-workspace",
      version: STATE_VERSION,
      storage: createJSONStorage(() => ({
        getItem: (k) => {
          try {
            return localStorage.getItem(k);
          } catch {
            return null;
          }
        },
        setItem: (k, v) => {
          try {
            localStorage.setItem(k, v);
          } catch {
            /* storage full or blocked: keep working in memory */
          }
        },
        removeItem: (k) => {
          try {
            localStorage.removeItem(k);
          } catch {
            /* ignore */
          }
        },
      })),
      partialize: (s) => Object.fromEntries(Object.entries(s).filter(([, v]) => typeof v !== "function")) as Partial<Store>,
      onRehydrateStorage: () => (state) => {
        if (state?.clock) setClock(state.clock.anchor, state.clock.startedAt);
      },
      migrate: () => fresh() as unknown as Store,
    },
  ),
);

export function useMe(): User | null {
  return useStore((s) => s.users.find((u) => u.id === s.userId) ?? null);
}

/** Runs a store action and turns permission and rule errors into a message for the person. */
export function attempt<T>(fn: () => T): { ok: true; value: T } | { ok: false; error: string } {
  try {
    return { ok: true, value: fn() };
  } catch (e) {
    if (e instanceof PermissionError) return { ok: false, error: "You don't have permission to do that. The attempt was blocked and logged." };
    return { ok: false, error: e instanceof Error ? e.message : "Something went wrong" };
  }
}
export const templateFor = (service: Service) => TEMPLATES.find((t) => t.services.includes(service))!;
export type { AgentKey };
