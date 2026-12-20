"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import { Check, ChevronDown, Play, RotateCcw, X } from "lucide-react";
import { can, reportsOf } from "@/lib/rbac";
import { isOverdue, userName } from "@/lib/rules";
import { attempt } from "@/lib/store";
import type { Approval, Workflow, WorkflowRun } from "@/lib/types";
import { DAY, fmtDateTime, inr, isoDate, sum } from "@/lib/util";
import { byDue, Facts, More, NewTask, Person, ReasonModal, TaskList, useScope, useTab } from "@/components/bits";
import { Guard } from "@/components/shell";
import { Badge, Button, Callout, Card, CardHeader, cx, done, EmptyState, Input, PageHeader, Progress, SearchInput, Select, StatusBadge, Tabs, Td, Th, useNow } from "@/components/ui";

const TABS = ["tasks", "team", "approvals", "workflows", "runs", "sla"] as const;

export default function WorkPage() {
  return (
    <Guard perm={["tasks.view", "workflows.view"]} what="tasks and workflows">
      <Work />
    </Guard>
  );
}

function Work() {
  const { s, me } = useScope();
  const own = can(me, "tasks.view");
  const flows = can(me, "workflows.view");
  const team = can(me, "performance.team") && me.role !== "hr";
  const [tab, setTab] = useTab(own ? "tasks" : "workflows", TABS);
  const waiting = s.approvals.filter((a) => a.status === "Pending" && a.approverId === me.id).length;
  const failed = s.runs.filter((r) => r.status === "Failed").length;
  const asked = s.approvals.some((a) => a.requestedBy === me.id);
  const items = [
    ...(own ? [{ value: "tasks" as const, label: "My tasks" }] : []),
    ...(team ? [{ value: "team" as const, label: "Team tasks" }] : []),
    ...(can(me, "approvals.decide") || asked ? [{ value: "approvals" as const, label: "Approvals", count: waiting || undefined }] : []),
    ...(flows ? [{ value: "workflows" as const, label: "Workflows" }, { value: "runs" as const, label: "Run history", count: failed || undefined }, { value: "sla" as const, label: "Service levels" }] : []),
  ];
  const on = items.some((i) => i.value === tab) ? tab : items[0].value;
  return (
    <>
      <PageHeader title="Tasks & workflows" description={on === "workflows" || on === "runs" ? "Rules that create the routine work, with a record of every run." : on === "sla" ? "How often the firm meets its response and turnaround targets, over the last 30 days." : undefined} actions={on === "tasks" || on === "team" ? <NewTask /> : undefined} />
      <Tabs className="mb-5 w-fit max-w-full" value={on} onChange={setTab} items={items} />
      {on === "tasks" ? <Tasks /> : on === "team" ? <Tasks team /> : on === "approvals" ? <Approvals /> : on === "workflows" ? <Workflows /> : on === "sla" ? <ServiceLevels /> : <Runs />}
    </>
  );
}

function Tasks({ team }: { team?: boolean }) {
  const { s, me, scope } = useScope();
  const now = useNow(60_000);
  const [show, setShow] = useState("open");
  const [who, setWho] = useState("");
  const [q, setQ] = useState("");
  const [max, setMax] = useState(25);
  const people = reportsOf(s, me.id);
  const base = team ? scope.tasks.filter((t) => t.ownerId !== me.id) : s.tasks.filter((t) => t.ownerId === me.id);
  const today = isoDate(now);
  const rows = base
    .filter((t) => (show === "done" ? t.status === "Done" : t.status !== "Done") && (show !== "late" || isOverdue(t, now)) && (show !== "today" || isoDate(new Date(t.due)) === today) && (show !== "escalated" || t.escalated) && (!who || t.ownerId === who) && (!q || t.title.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => (show === "done" ? b.due.localeCompare(a.due) : byDue(a, b)));
  return (
    <Card>
      <div className="flex flex-wrap gap-2 border-b border-line-2 px-4 py-3">
        <SearchInput value={q} onChange={setQ} placeholder="Search tasks" />
        <Select className="w-40" aria-label="Show" value={show} onChange={(e) => setShow(e.target.value)}>
          <option value="open">Open</option>
          <option value="late">Late</option>
          <option value="today">Due today</option>
          {team && <option value="escalated">Escalated</option>}
          <option value="done">Done</option>
        </Select>
        {team && (
          <Select className="w-52" aria-label="Person" value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="">Everyone in your team</option>
            {people.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </Select>
        )}
      </div>
      <TaskList tasks={rows.slice(0, max)} showOwner={team} empty={show === "late" ? "Nothing is late" : "No tasks here"} />
      {rows.length > 0 && <More shown={max} total={rows.length} onMore={() => setMax(max + 50)} />}
    </Card>
  );
}

function Approvals() {
  const { s, me } = useScope();
  const params = useSearchParams();
  const [sel, setSel] = useState<string | null>(params.get("id"));
  const [show, setShow] = useState("pending");
  const mine = s.approvals.filter((a) => a.approverId === me.id || a.requestedBy === me.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const list = mine.filter((a) => (show === "pending" ? a.status === "Pending" : a.status !== "Pending"));
  const a = mine.find((x) => x.ref === sel) ?? list[0];
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
      <Card className="h-fit">
        <div className="border-b border-line-2 px-4 py-3">
          <Select className="w-44" aria-label="Show" value={show} onChange={(e) => { setShow(e.target.value); setSel(null); }}>
            <option value="pending">Waiting</option>
            <option value="decided">Decided</option>
          </Select>
        </div>
        {!list.length ? (
          <EmptyState title={show === "pending" ? "Nothing is waiting" : "Nothing decided yet"} />
        ) : (
          <ul className="p-2">
            {list.slice(0, 30).map((x) => (
              <li key={x.id}>
                <button onClick={() => setSel(x.ref)} aria-current={a?.id === x.id} className={cx("flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left", a?.id === x.id ? "bg-brand-soft" : "hover:bg-paper")}>
                  <span className="min-w-0">
                    <span className="block truncate text-[0.88rem] font-semibold text-ink">{x.title}</span>
                    <span className="text-[0.78rem] text-ink-3">
                      {x.kind}, {x.approverId === me.id ? `from ${userName(s, x.requestedBy)}` : `with ${userName(s, x.approverId)}`}
                    </span>
                  </span>
                  {x.status !== "Pending" && <StatusBadge status={x.status} />}
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>
      {a ? <ApprovalDetail key={a.id} a={a} /> : <Card className="h-fit"><EmptyState title="Choose an approval to see its detail" /></Card>}
    </div>
  );
}

function ApprovalDetail({ a }: { a: Approval }) {
  const { s, me } = useScope();
  const [back, setBack] = useState(false);
  const [note, setNote] = useState("");
  const p = s.proposals.find((x) => x.id === a.onId);
  const pay = s.payrolls.find((x) => x.id === a.onId);
  const buy = s.purchases.find((x) => x.id === a.onId);
  const e = s.engagements.find((x) => x.id === a.onId);
  const mine = a.status === "Pending" && a.approverId === me.id;
  return (
    <Card className="h-fit">
      <CardHeader title={a.title} subtitle={`${a.ref}, ${a.kind.toLowerCase()}`} action={<StatusBadge status={a.status} />} />
      <div className="space-y-5 p-5">
        <Facts
          rows={[
            ["Asked by", <Person key="r" id={a.requestedBy} />],
            ["Decided by", <Person key="d" id={a.approverId} />],
            ["Amount", a.amount === null ? "Not applicable" : inr(a.amount)],
            ["Asked", fmtDateTime(a.createdAt)],
            ...(p ? ([["Discount", p.discount ? `${p.discount}%` : "None"], ["Version", String(p.version)]] as [string, string][]) : []),
            ...(buy ? ([["Vendor", buy.vendor], ["Quantity", String(buy.qty)]] as [string, string][]) : []),
          ]}
        />
        {a.kind === "Commercial terms" && <Callout tone="amber">The discount is above the {s.workflows.find((w) => w.key === "terms.exception")?.param?.value ?? s.settings.discountLimit}% limit, so it needs the managing partner.</Callout>}
        {a.detail && !p && !pay && <p className="text-[0.9rem] text-ink-2">{a.detail}</p>}
        {e && e.conflict.note && <Callout tone="rose" title="What the check found">{e.conflict.note}</Callout>}
        {pay && (
          <div className="rounded-lg border border-line-2 p-4 text-[0.88rem]">
            <p className="font-semibold text-ink">
              {pay.lines.length} people, {inr(sum(pay.lines.map((l) => l.net)))} net pay
            </p>
            <ul className="mt-2 space-y-1.5 text-ink-2">
              {pay.lines.filter((l) => l.exception).map((l) => (
                <li key={l.userId}>
                  <b className="font-semibold text-ink">{userName(s, l.userId)}:</b> {l.exception}. {l.resolved && `Checked: ${l.resolved}`}
                </li>
              ))}
            </ul>
          </div>
        )}
        {p && (
          <div className="scroll-thin max-h-[26rem] space-y-4 overflow-y-auto rounded-lg border border-line-2 bg-raised p-5">
            {p.sections.map((x) => (
              <section key={x.heading}>
                <h3 className="text-[0.88rem] font-semibold text-ink">{x.heading}</h3>
                <p className="mt-1 text-[0.88rem] whitespace-pre-line text-ink-2">{x.body}</p>
              </section>
            ))}
          </div>
        )}
        {a.note && (
          <p className="text-[0.88rem] text-ink-2">
            <b className="font-semibold text-ink">Note:</b> {a.note}
          </p>
        )}
        {a.kind !== "Payroll" || can(me, "payroll.view") ? (
          <Link href={a.href} className="inline-block text-[0.86rem] font-semibold text-brand hover:underline">
            Open the record
          </Link>
        ) : null}
        {mine && (
          <div className="border-t border-line-2 pt-4">
            <Input value={note} onChange={(x) => setNote(x.target.value)} placeholder="Add a note (optional)" aria-label="Note" maxLength={300} />
            <div className="mt-3 flex gap-2">
              <Button icon={<Check className="h-4 w-4" />} onClick={() => done(attempt(() => s.decide(a.id, true, note)), "Approved")}>
                Approve
              </Button>
              <Button variant="secondary" icon={<X className="h-4 w-4" />} onClick={() => setBack(true)}>
                Send back
              </Button>
            </div>
          </div>
        )}
        {a.status === "Pending" && !mine && <p className="text-[0.84rem] text-ink-3">Waiting for {userName(s, a.approverId)}.</p>}
      </div>
      {back && (
        <ReasonModal
          onClose={() => setBack(false)}
          title="Send back"
          label="What needs to change?"
          confirm="Send back"
          onConfirm={(r) => {
            if (done(attempt(() => s.decide(a.id, false, r)), "Sent back with your reason")) setBack(false);
          }}
        />
      )}
    </Card>
  );
}

function Workflows() {
  const { s, me } = useScope();
  const manage = can(me, "workflows.manage");
  return (
    <div className="space-y-4">
      {manage && (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-[0.88rem] text-ink-2">Rules that depend on time run when you start the checks. Events such as a new lead run at once.</p>
          <Button
            icon={<Play className="h-4 w-4" />}
            onClick={() => {
              const r = attempt(() => s.runChecks());
              done(r, r.ok ? (r.value ? `${r.value} action${r.value === 1 ? "" : "s"} taken. See the run history` : "Everything is up to date") : undefined);
            }}
          >
            Run time-based checks
          </Button>
        </div>
      )}
      <div className="grid gap-4 lg:grid-cols-2">
        {s.workflows.map((w) => (
          <FlowCard key={w.key} w={w} manage={manage} />
        ))}
      </div>
    </div>
  );
}

function FlowCard({ w, manage }: { w: Workflow; manage: boolean }) {
  const { s } = useScope();
  const [v, setV] = useState(String(w.param?.value ?? ""));
  const runs = s.runs.filter((r) => r.key === w.key);
  return (
    <Card className="p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-[0.98rem] font-semibold text-ink">{w.name}</h2>
          <p className="mt-0.5 text-[0.82rem] text-ink-3">
            {w.trigger}. {w.condition}.
          </p>
        </div>
        {manage ? (
          <button role="switch" aria-checked={w.enabled} aria-label={`${w.name} on`} onClick={() => done(attempt(() => s.updateWorkflow(w.key, { enabled: !w.enabled })), w.enabled ? "Switched off" : "Switched on")} className={cx("relative h-6 w-11 shrink-0 rounded-full transition", w.enabled ? "bg-brand" : "bg-line")}>
            <span className={cx("absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform", w.enabled && "translate-x-5")} />
          </button>
        ) : (
          <Badge tone={w.enabled ? "mint" : "neutral"}>{w.enabled ? "On" : "Off"}</Badge>
        )}
      </div>
      <ol className="mt-3 list-decimal space-y-0.5 pl-5 text-[0.85rem] text-ink-2">
        {w.steps.map((x) => (
          <li key={x}>{x}</li>
        ))}
      </ol>
      <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-line-2 pt-3 text-[0.82rem] text-ink-3">
        {w.param &&
          (manage ? (
            <form
              noValidate
              className="flex items-center gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                done(attempt(() => s.updateWorkflow(w.key, { value: Number(v) })), "Setting saved");
              }}
            >
              <label htmlFor={w.key}>{w.param.label}</label>
              <Input id={w.key} type="number" className="h-8 w-20" value={v} onChange={(e) => setV(e.target.value)} />
              {v !== String(w.param.value) && (
                <Button size="sm" type="submit">
                  Save
                </Button>
              )}
            </form>
          ) : (
            <span>
              {w.param.label}: {w.param.value}
            </span>
          ))}
        <span className="ml-auto">
          {runs.length} run{runs.length === 1 ? "" : "s"}
        </span>
      </div>
    </Card>
  );
}

function Runs() {
  const { s, me, scope } = useScope();
  const [key, setKey] = useState("");
  const [status, setStatus] = useState("");
  const [open, setOpen] = useState<string | null>(s.runs.find((r) => r.status === "Failed")?.id ?? null);
  const [max, setMax] = useState(20);
  const links = new Set([...scope.leads.map((x) => `/leads/${x.ref}`), ...scope.opps.map((x) => `/opportunities/${x.ref}`), ...scope.orgs.map((x) => `/clients/${x.ref}`), ...scope.engagements.map((x) => `/${x.kind === "matter" ? "matters" : "mandates"}/${x.ref}`)]);
  const rows = s.runs.filter((r) => (!key || r.key === key) && (!status || r.status === status)).sort((a, b) => Number(b.status === "Failed") - Number(a.status === "Failed") || b.createdAt.localeCompare(a.createdAt));
  const name = (r: WorkflowRun) => s.workflows.find((w) => w.key === r.key)?.name ?? r.key;
  return (
    <Card>
      <div className="flex flex-wrap gap-2 border-b border-line-2 px-4 py-3">
        <Select className="w-60" aria-label="Workflow" value={key} onChange={(e) => setKey(e.target.value)}>
          <option value="">All workflows</option>
          {s.workflows.map((w) => (
            <option key={w.key} value={w.key}>
              {w.name}
            </option>
          ))}
        </Select>
        <Select className="w-40" aria-label="Result" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="">Any result</option>
          {["Completed", "Failed", "Skipped"].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </Select>
      </div>
      {!rows.length && <EmptyState title="No runs match" />}
      <ul className="divide-y divide-line-2">
        {rows.slice(0, max).map((r) => (
          <li key={r.id}>
            <button className="flex w-full items-center gap-4 px-5 py-3 text-left hover:bg-paper/60" aria-expanded={open === r.id} onClick={() => setOpen(open === r.id ? null : r.id)}>
              <span className="min-w-0 flex-1">
                <span className="block text-[0.89rem] font-semibold text-ink">{name(r)}</span>
                <span className="block truncate text-[0.8rem] text-ink-3">
                  {r.subject}, {fmtDateTime(r.createdAt)}
                </span>
              </span>
              <StatusBadge status={r.status} />
              <ChevronDown className={cx("h-4 w-4 text-ink-3 transition", open === r.id && "rotate-180")} />
            </button>
            {open === r.id && (
              <div className="animate-fade bg-paper/60 px-5 py-4">
                <ol className="space-y-1.5 text-[0.86rem]">
                  {r.steps.map((x) => (
                    <li key={x.label} className="flex gap-2.5">
                      {x.ok ? <Check className="mt-0.5 h-4 w-4 shrink-0 text-mint" /> : <X className="mt-0.5 h-4 w-4 shrink-0 text-rose" />}
                      <span>
                        <span className="text-ink">{x.label}</span> <span className="text-ink-3">{x.detail}</span>
                      </span>
                    </li>
                  ))}
                </ol>
                <div className="mt-3 flex items-center gap-3">
                  {r.status === "Failed" && can(me, "workflows.manage") && (
                    <Button size="sm" icon={<RotateCcw className="h-3.5 w-3.5" />} onClick={() => done(attempt(() => s.retryRun(r.id)), "The workflow has run again")}>
                      Run again
                    </Button>
                  )}
                  {r.href && links.has(r.href) && (
                    <Link href={r.href} className="text-[0.84rem] font-semibold text-brand hover:underline">
                      Open the record
                    </Link>
                  )}
                </div>
              </div>
            )}
          </li>
        ))}
      </ul>
      <More shown={max} total={rows.length} onMore={() => setMax(max + 40)} />
    </Card>
  );
}

/** Service levels over the last 30 days, and how each workflow has performed. */
function ServiceLevels() {
  const { s, scope } = useScope();
  const now = useNow(60_000);
  const from = now.getTime() - 30 * DAY;
  const hours = s.workflows.find((w) => w.key === "lead.new")?.param?.value ?? 24;
  type Miss = { label: string; detail: string; href: string; at: string };
  const misses: Miss[] = [];
  const measure = (items: { met: boolean | null; miss?: Miss }[]) => {
    const met = items.filter((x) => x.met === true).length;
    const missed = items.filter((x) => x.met === false);
    missed.forEach((x) => x.miss && misses.push(x.miss));
    return { met, missed: missed.length, open: items.filter((x) => x.met === null).length, rate: met + missed.length ? Math.round((met / (met + missed.length)) * 100) : 100 };
  };
  const leads = measure(
    scope.leads
      .filter((l) => new Date(l.createdAt).getTime() >= from)
      .map((l) => {
        const limit = new Date(l.createdAt).getTime() + hours * 3_600_000;
        const at = l.firstResponseAt ? new Date(l.firstResponseAt).getTime() : null;
        const met = at !== null ? at <= limit : now.getTime() > limit ? false : null;
        return { met, miss: { label: `${l.ref} ${l.company}`, detail: at ? "First response was late" : "No response yet", href: `/leads/${l.ref}`, at: l.createdAt } };
      }),
  );
  const tasks = measure(
    scope.tasks
      .filter((t) => t.priority === "High" && new Date(t.due).getTime() >= from && new Date(t.due).getTime() <= now.getTime() + 30 * DAY)
      .map((t) => {
        const due = new Date(t.due).getTime();
        const met = t.status === "Done" ? new Date(t.doneAt ?? t.due).getTime() <= due + DAY : due < now.getTime() ? false : null;
        return { met, miss: { label: t.title, detail: `${userName(s, t.ownerId)}, due ${fmtDateTime(t.due)}`, href: "/work?tab=team", at: t.due } };
      }),
  );
  const approvals = measure(
    s.approvals
      .filter((a) => new Date(a.createdAt).getTime() >= from)
      .map((a) => {
        const limit = new Date(a.createdAt).getTime() + 2 * DAY;
        const met = a.decidedAt ? new Date(a.decidedAt).getTime() <= limit : now.getTime() > limit ? false : null;
        return { met, miss: { label: a.title, detail: a.decidedAt ? "Decided after two days" : `Waiting for ${userName(s, a.approverId)}`, href: `/work?tab=approvals&id=${a.id}`, at: a.createdAt } };
      }),
  );
  const rows = [
    { name: "First response to a new lead", target: `Within ${hours} hours`, ...leads },
    { name: "High-priority tasks finished on time", target: "By the due date", ...tasks },
    { name: "Approvals decided", target: "Within 2 days", ...approvals },
  ];
  const perf = s.workflows.map((w) => {
    const runs = s.runs.filter((r) => r.key === w.key && new Date(r.createdAt).getTime() >= from);
    const ok = runs.filter((r) => r.status === "Completed").length;
    const bad = runs.filter((r) => r.status === "Failed").length;
    return { w, runs: runs.length, ok, bad, skipped: runs.length - ok - bad, last: runs.reduce<string | null>((m, r) => (!m || r.createdAt > m ? r.createdAt : m), null) };
  });
  return (
    <div className="space-y-5">
      <Card>
        <CardHeader title="Service levels" subtitle="Last 30 days. Items still inside their time limit aren't counted yet." />
        <div className="scroll-thin overflow-x-auto">
          <table className="w-full min-w-[680px] text-left text-sm">
            <thead>
              <tr>
                <Th>Service level</Th>
                <Th>Target</Th>
                <Th className="text-right">Met</Th>
                <Th className="text-right">Missed</Th>
                <Th className="text-right">In time so far</Th>
                <Th className="w-48">Rate</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-2">
              {rows.map((x) => (
                <tr key={x.name}>
                  <Td className="font-medium text-ink">{x.name}</Td>
                  <Td>{x.target}</Td>
                  <Td className="text-right tabular-nums">{x.met}</Td>
                  <Td className={cx("text-right tabular-nums", x.missed ? "font-semibold text-rose" : "")}>{x.missed}</Td>
                  <Td className="text-right tabular-nums">{x.open}</Td>
                  <Td>
                    <div className="flex items-center gap-2">
                      <Progress className="flex-1" value={x.rate} tone={x.rate >= 90 ? "mint" : x.rate >= 75 ? "amber" : "rose"} label={`${x.name} rate`} />
                      <span className="w-10 text-right font-semibold text-ink tabular-nums">{x.rate}%</span>
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <Card className="h-fit">
          <CardHeader title="Missed recently" subtitle={`${misses.length} in the last 30 days`} />
          {!misses.length ? (
            <EmptyState title="Nothing missed" />
          ) : (
            <ul className="divide-y divide-line-2 text-[0.88rem]">
              {misses
                .sort((a, b) => b.at.localeCompare(a.at))
                .slice(0, 8)
                .map((m) => (
                  <li key={m.href + m.label} className="px-5 py-3">
                    <Link href={m.href} className="font-semibold text-ink hover:text-brand hover:underline">
                      {m.label}
                    </Link>
                    <span className="block text-[0.8rem] text-ink-3">{m.detail}</span>
                  </li>
                ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardHeader title="Workflow performance" subtitle="Runs in the last 30 days" />
          <div className="scroll-thin overflow-x-auto">
            <table className="w-full min-w-[620px] text-left text-sm">
              <thead>
                <tr>
                  <Th>Workflow</Th>
                  <Th className="text-right">Runs</Th>
                  <Th className="text-right">Completed</Th>
                  <Th className="text-right">Failed</Th>
                  <Th className="text-right">Skipped</Th>
                  <Th className="text-right">Success</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-2">
                {perf.map((x) => (
                  <tr key={x.w.key}>
                    <Td>
                      <span className="font-medium text-ink">{x.w.name}</span>
                      <span className="block text-[0.78rem] text-ink-3">{!x.w.enabled ? "Switched off" : x.last ? `Last run ${fmtDateTime(x.last)}` : "No runs yet"}</span>
                    </Td>
                    <Td className="text-right tabular-nums">{x.runs}</Td>
                    <Td className="text-right tabular-nums">{x.ok}</Td>
                    <Td className={cx("text-right tabular-nums", x.bad ? "font-semibold text-rose" : "")}>{x.bad}</Td>
                    <Td className="text-right tabular-nums">{x.skipped}</Td>
                    <Td className="text-right font-semibold text-ink tabular-nums">{x.ok + x.bad ? `${Math.round((x.ok / (x.ok + x.bad)) * 100)}%` : "–"}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </div>
  );
}
