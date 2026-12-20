"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { CheckCircle2, ChevronRight, Circle, Compass, RotateCcw } from "lucide-react";
import { ENQUIRY_EXAMPLE } from "@/lib/catalog";
import { useStore } from "@/lib/store";
import type { Workspace } from "@/lib/types";
import { Button, cx, Drawer, Modal, Progress, toast } from "./ui";

type St = Workspace & { userId: string | null };
interface Step {
  title: string;
  who: string;
  detail: string;
  href: (s: St) => string;
  done: (s: St) => boolean;
}
const uid = (s: St, name: string) => s.users.find((u) => u.name === name)?.id;
const logged = (s: St, action: string, who: string, detail?: RegExp) => s.audit.some((a) => a.action === action && a.createdAt > s.seededAt && a.by === uid(s, who) && (!detail || detail.test(a.detail)));
const ran = (s: St, agent: string, who: string) => s.aiRuns.some((r) => r.agent === agent && r.createdAt > s.seededAt && r.by === uid(s, who));
/* The Halcyon enquiry and everything that grows from it. */
const lead = (s: St) => s.leads.find((l) => l.company === ENQUIRY_EXAMPLE.company && l.createdAt > s.seededAt);
const opp = (s: St) => s.opps.find((o) => o.leadId === lead(s)?.id && Boolean(lead(s)));
const proposal = (s: St) => [...s.proposals].reverse().find((p) => p.oppId === opp(s)?.id && Boolean(opp(s)));
const client = (s: St) => s.orgs.find((o) => o.name === ENQUIRY_EXAMPLE.company && o.status === "Client");
const matter = (s: St) => s.engagements.find((e) => e.orgId === client(s)?.id && Boolean(client(s)));
const leadHref = (s: St) => (lead(s) ? `/leads/${lead(s)!.ref}` : "/leads");
const oppHref = (s: St) => (opp(s) ? `/opportunities/${opp(s)!.ref}` : leadHref(s));
const eng = (s: St, title: string) => s.engagements.find((e) => e.title === title);

export const TOURS: { key: string; title: string; blurb: string; steps: Step[] }[] = [
  {
    key: "primary",
    title: "Enquiry to engagement",
    blurb: "One enquiry becomes a client and a live matter, then the same workspace runs payroll, equipment and the partner's dashboard.",
    steps: [
      { title: "See the day", who: "Sanjana Iyer", detail: "The overview shows follow-ups, new leads and open opportunities for a business development executive.", href: () => "/", done: (s) => logged(s, "auth.login", "Sanjana Iyer") },
      { title: "Record an enquiry", who: "Sanjana Iyer", detail: "The form is filled in for Halcyon Grid Storage. Duplicates are checked when you save.", href: () => "/leads?new=1&example=1", done: (s) => Boolean(lead(s)) },
      { title: "Triage and qualify", who: "Sanjana Iyer", detail: "Ask for a triage, check the suggested service, owner and next action, then confirm.", href: leadHref, done: (s) => Boolean(lead(s)?.confirmed) },
      { title: "Convert to an opportunity", who: "Sanjana Iyer", detail: "Add the expected fee and closing date. Contact details and history carry over.", href: leadHref, done: (s) => Boolean(opp(s)) },
      { title: "Draft the proposal", who: "Sanjana Iyer", detail: "Draft it with AI from the approved template, edit it, then submit it for review.", href: oppHref, done: (s) => Boolean(proposal(s) && proposal(s)!.status !== "Draft") },
      { title: "Review the proposal", who: "Meera Krishnan", detail: "The practice head reads it and approves. The author can't approve their own work.", href: () => "/work?tab=approvals", done: (s) => ["Approved", "Sent", "Accepted"].includes(proposal(s)?.status ?? "") },
      { title: "Win the client", who: "Sanjana Iyer", detail: "Record the proposal as sent, then mark the opportunity won. The client record and handover are created.", href: oppHref, done: (s) => Boolean(client(s)) },
      { title: "Open the matter", who: "Meera Krishnan", detail: "Create the matter for Ishaan Deshmukh. Tasks, dates and the checklist follow from the template.", href: (s) => `/matters?new=1${client(s) ? `&client=${client(s)!.ref}` : ""}`, done: (s) => Boolean(matter(s)) },
      { title: "Read a document", who: "Ishaan Deshmukh", detail: "Run the conflict check, add the sample term sheet, let AI read it, check each finding against its source line and confirm.", href: (s) => (matter(s) ? `/matters/${matter(s)!.ref}?tab=documents` : "/matters"), done: (s) => s.docs.some((d) => d.engagementId === matter(s)?.id && d.verifiedAt) },
      { title: "Check the team", who: "Neha Kulkarni", detail: "Targets, conversion, follow-ups and workload for the business development team.", href: () => "/performance", done: (s) => logged(s, "performance.view", "Neha Kulkarni") },
      { title: "Prepare payroll", who: "Gopal Pillai", detail: "Resolve three exceptions, then submit. Nothing can be released yet.", href: () => "/payroll", done: (s) => s.runs.some((r) => r.key === "payroll.prepared" && r.createdAt > s.seededAt) },
      { title: "Approve payroll", who: "Lakshmi Subramanian", detail: "A different person approves. Gopal can then release the payslips.", href: () => "/work?tab=approvals", done: (s) => s.approvals.some((a) => a.kind === "Payroll" && a.status === "Approved" && a.decidedAt! > s.seededAt) },
      { title: "Allocate a laptop", who: "Dev Chauhan", detail: "Tara Joshi's laptop is in repair. Assign one that is available.", href: () => "/assets", done: (s) => logged(s, "asset.assigned", "Dev Chauhan") },
      { title: "Brief the managing partner", who: "Arvind Khanna", detail: "Open the firm overview and ask for a management summary.", href: () => "/", done: (s) => ran(s, "management", "Arvind Khanna") },
    ],
  },
  {
    key: "exceptions",
    title: "When things go wrong",
    blurb: "Duplicates, restricted work, unusual terms, conflicts, failed automations and people opening pages they shouldn't.",
    steps: [
      { title: "Enter a duplicate", who: "Sanjana Iyer", detail: "Add a lead for “BluePeak Technologies”. It's already a client, so saving stops and shows the match.", href: () => "/leads?new=1&company=BluePeak%20Technologies", done: (s) => logged(s, "rule.blocked", "Sanjana Iyer", /matches/) },
      { title: "Open a restricted mandate", who: "Meera Krishnan", detail: "Even a practice head can't open a mandate limited to its deal team.", href: (s) => `/mandates/${eng(s, "Project Osprey")?.ref ?? ""}`, done: (s) => logged(s, "access.denied", "Meera Krishnan", /mandates/) },
      { title: "Offer an unusual discount", who: "Sanjana Iyer", detail: "Prepare the Pebblebrook proposal with an 18% discount and submit it. It goes to the managing partner instead.", href: (s) => `/opportunities/${s.opps.find((o) => o.company.startsWith("Pebblebrook") && o.ownerId === uid(s, "Sanjana Iyer"))?.ref ?? ""}`, done: (s) => s.approvals.some((a) => a.kind === "Commercial terms" && a.createdAt > s.seededAt) },
      { title: "Submit payroll too early", who: "Gopal Pillai", detail: "Try to submit while an exception is open. It's blocked.", href: () => "/payroll", done: (s) => logged(s, "rule.blocked", "Gopal Pillai") },
      { title: "Find a conflict", who: "Ishaan Deshmukh", detail: "Run the conflict check on the Arclight matter, then ask for a waiver.", href: (s) => `/matters/${eng(s, "Concession agreement advice")?.ref ?? ""}`, done: (s) => s.approvals.some((a) => a.kind === "Conflict waiver") },
      { title: "Decide the conflict", who: "Arvind Khanna", detail: "Only the managing partner can waive a conflict. The reason is kept on the matter.", href: () => "/work?tab=approvals", done: (s) => s.approvals.some((a) => a.kind === "Conflict waiver" && a.status !== "Pending") },
      { title: "Retry a failed workflow", who: "Neha Kulkarni", detail: "One reminder failed this morning. See why, and run it again.", href: () => "/work?tab=runs", done: (s) => logged(s, "workflow.retried", "Neha Kulkarni") },
      { title: "Try to open payroll", who: "Sanjana Iyer", detail: "Payroll is closed to business development. The attempt is recorded.", href: () => "/payroll", done: (s) => logged(s, "access.denied", "Sanjana Iyer", /payroll/) },
    ],
  },
  {
    key: "oversight",
    title: "Reports and control",
    blurb: "Export a report, ask a question across records, test a data migration, and see what the AI and people did.",
    steps: [
      { title: "Export a report", who: "Arvind Khanna", detail: "Filter the sales report and export it to Excel, CSV or PDF.", href: () => "/reports", done: (s) => logged(s, "report.export", "Arvind Khanna") },
      { title: "Ask across records", who: "Neha Kulkarni", detail: "Ask “Which opportunities are awaiting proposals?” and open a source.", href: () => "/ai?agent=knowledge", done: (s) => ran(s, "knowledge", "Neha Kulkarni") },
      { title: "Leave a coaching note", who: "Neha Kulkarni", detail: "Open Pranav Rao's record, review the measures and add a note.", href: (s) => `/performance/${uid(s, "Pranav Rao")}`, done: (s) => logged(s, "review.coaching", "Neha Kulkarni") },
      { title: "Test a data import", who: "Devika Menon", detail: "Run the sample sheet as a trial. Duplicates and incomplete rows are counted before anything is added.", href: () => "/admin?tab=import", done: (s) => logged(s, "data.import", "Devika Menon") },
      { title: "Review AI activity", who: "Arvind Khanna", detail: "Every answer with its data, checks, cost and what the person did with it.", href: () => "/ai?tab=oversight", done: (s) => logged(s, "ai.oversight_view", "Arvind Khanna") },
      { title: "Read the audit history", who: "Cyrus Daruwala", detail: "The auditor sees every change, approval and blocked attempt, and can change nothing.", href: () => "/admin?tab=audit", done: (s) => logged(s, "audit.view", "Cyrus Daruwala") },
    ],
  },
];

export function GuidedTour() {
  const state = useStore();
  const router = useRouter();
  const open = state.tourOpen;
  const [tab, setTab] = useState("primary");
  const [confirm, setConfirm] = useState(false);
  const progress = useMemo(() => (open ? TOURS.map((t) => t.steps.map((x) => x.done(state))) : null), [open, state]);
  const tour = TOURS.find((t) => t.key === tab)!;
  const marks = progress?.[TOURS.indexOf(tour)] ?? [];
  const next = marks.indexOf(false);
  const go = (step: Step) => {
    const u = state.users.find((x) => x.name === step.who)!;
    if (u.id !== state.userId) state.signIn(u.id);
    state.setTour(false);
    router.push(step.href(useStore.getState()));
    toast.info(`Signed in as ${step.who}`);
  };
  return (
    <>
      <button onClick={() => state.setTour(true)} className="no-print fixed right-4 bottom-4 z-[65] inline-flex items-center gap-2 rounded-full bg-nav px-4 py-2.5 text-sm font-semibold text-white shadow-pop hover:bg-nav-2">
        <Compass className="h-4 w-4 text-[#5cc3b6]" /> Guided tour
      </button>
      <Drawer open={open} onClose={() => state.setTour(false)} title={<p className="font-display text-lg font-semibold text-ink">Guided tour</p>}>
        <div className="border-b border-line-2 px-5 py-3" role="tablist">
          {TOURS.map((t, i) => {
            const n = progress?.[i].filter(Boolean).length ?? 0;
            return (
              <button key={t.key} role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)} className={cx("flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-[0.86rem]", tab === t.key ? "bg-brand-soft font-semibold text-brand" : "text-ink-2 hover:bg-paper")}>
                <span className="flex-1">{t.title}</span>
                <span className="w-16"><Progress value={(n / t.steps.length) * 100} label={`${t.title} progress`} /></span>
                <span className="w-10 text-right text-[0.76rem] tabular-nums">{n}/{t.steps.length}</span>
              </button>
            );
          })}
        </div>
        <div className="px-5 py-4">
          <p className="text-[0.88rem] text-ink-2">{tour.blurb}</p>
          <ol className="mt-4 divide-y divide-line-2">
            {tour.steps.map((x, i) => {
              const ok = marks[i];
              const now = i === next;
              return (
                <li key={x.title} className={cx("flex gap-3 py-3", now && "-mx-3 rounded-lg bg-paper px-3")}>
                  {ok ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-mint" /> : <Circle className={cx("mt-0.5 h-5 w-5 shrink-0", now ? "text-brand" : "text-line")} />}
                  <div className="min-w-0 flex-1">
                    <p className={cx("text-[0.9rem] font-semibold", ok ? "text-ink-3" : "text-ink")}>{x.title}</p>
                    <p className="mt-0.5 text-[0.82rem] text-ink-2">{x.detail}</p>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="text-[0.78rem] text-ink-3">{x.who}</span>
                      <Button size="sm" variant={now ? "primary" : "ghost"} onClick={() => go(x)}>
                        {ok ? "Open again" : "Go"} <ChevronRight className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
          <div className="mt-4 flex items-center justify-between gap-3 border-t border-line-2 pt-4">
            <p className="text-[0.8rem] text-ink-3">Steps tick off as the real records change.</p>
            <Button variant="secondary" size="sm" icon={<RotateCcw className="h-3.5 w-3.5" />} onClick={() => setConfirm(true)}>Restore data</Button>
          </div>
        </div>
      </Drawer>
      <Modal open={confirm} onClose={() => setConfirm(false)} size="sm" title="Restore the starting data?"
        footer={<>
          <Button variant="secondary" onClick={() => setConfirm(false)}>Keep my changes</Button>
          <Button variant="danger" onClick={() => { state.reset(); setConfirm(false); state.setTour(false); router.push("/"); toast.success("Starting data restored"); }}>Restore</Button>
        </>}
      >
        <p className="text-sm text-ink-2">Everything changed in this browser is replaced and the clock goes back to 10:00 this morning. Other people&apos;s browsers aren&apos;t affected.</p>
      </Modal>
    </>
  );
}
