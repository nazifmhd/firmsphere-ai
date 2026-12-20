"use client";

import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Check, FileText, Lock, Plus, ShieldCheck, Sparkles } from "lucide-react";
import { MANDATE_STAGES, MATTER_STATUSES, PRACTICE_AREAS, TRANSACTION_TYPES } from "@/lib/catalog";
import { agentAllowed } from "@/lib/ai/agents";
import { can, type Permission } from "@/lib/rbac";
import { activationBlock, dateBlock, isLive, upcomingDates, userName } from "@/lib/rules";
import { attempt, useStore } from "@/lib/store";
import type { Engagement, Opp } from "@/lib/types";
import { fmtDate, fmtDateTime, inr, inrShort, isoDate } from "@/lib/util";
import { AnswerCard, Thinking, useAgent } from "./assistant";
import { byDue, Facts, Figures, LogActivity, More, NewTask, Person, ReasonModal, REF_LINK, TaskList, Timeline, useScope, useTab } from "./bits";
import { Documents } from "./documents";
import { NoRecord } from "./shell";
import { Badge, Button, Callout, Card, CardHeader, cx, done, EmptyState, Field, Input, Modal, PageHeader, Progress, SearchInput, Select, StatusBadge, Table, Tabs, Td, Textarea, Th, useNow } from "./ui";

type Kind = Engagement["kind"];
const COPY = {
  matter: { path: "/matters", title: "Matters & engagements", blurb: "Legal and advisory work, from conflict check to archive.", one: "matter", add: "New matter", statuses: MATTER_STATUSES as readonly string[], areas: PRACTICE_AREAS as readonly string[], areaLabel: "Practice area", lead: "Responsible partner" },
  mandate: { path: "/mandates", title: "Merchant banking", blurb: "Transactions and mandates, with due diligence and internal reviews.", one: "mandate", add: "New mandate", statuses: MANDATE_STAGES as readonly string[], areas: TRANSACTION_TYPES as readonly string[], areaLabel: "Transaction type", lead: "Deal owner" },
};
export const editPerm = (k: Kind): Permission => (k === "matter" ? "matters.edit" : "mandates.edit");

export function EngagementList({ kind }: { kind: Kind }) {
  const { s, me, scope } = useScope();
  const c = COPY[kind];
  const now = useNow(60_000);
  const params = useSearchParams();
  const router = useRouter();
  const [f, setF] = useState({ q: "", status: "live", area: "" });
  const [max, setMax] = useState(25);
  const all = scope.engagements.filter((e) => e.kind === kind);
  const live = all.filter(isLive);
  const dates = upcomingDates(all, now, 14);
  const rows = all
    .filter((e) => (f.status === "live" ? isLive(e) : !f.status || e.status === f.status) && (!f.area || e.area === f.area) && (!f.q || `${e.title} ${e.ref} ${s.orgs.find((o) => o.id === e.orgId)?.name}`.toLowerCase().includes(f.q.toLowerCase())))
    .sort((a, b) => b.opened.localeCompare(a.opened));
  const creating = params.get("new") === "1" && can(me, "engagements.create") && can(me, editPerm(kind));
  const checks = live.filter((e) => e.conflict.status === "Not run" || e.conflict.status === "Potential conflict").length;
  return (
    <>
      <PageHeader
        title={c.title}
        description={c.blurb}
        actions={
          can(me, "engagements.create") && can(me, editPerm(kind)) ? (
            <Button icon={<Plus className="h-4 w-4" />} onClick={() => router.replace(`${c.path}?new=1`)}>
              {c.add}
            </Button>
          ) : undefined
        }
      />
      <Figures
        items={[
          { label: "Live", value: live.length },
          { label: "Conflict checks open", value: checks, alert: live.some((e) => e.conflict.status === "Potential conflict") },
          { label: "Dates in 14 days", value: dates.filter((d) => !d.late).length },
          { label: "Dates passed", value: dates.filter((d) => d.late).length, alert: dates.some((d) => d.late) },
          { label: "Fee value, live", value: inrShort(live.reduce((a, e) => a + e.value, 0)) },
        ]}
      />
      <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,7fr)_minmax(0,3fr)]">
        <Card>
          <div className="flex flex-wrap gap-2 px-4 py-3">
            <SearchInput value={f.q} onChange={(q) => setF({ ...f, q })} placeholder="Title, client or reference" />
            <Select className="w-48" aria-label="Status" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
              <option value="live">All live</option>
              <option value="">Everything</option>
              {c.statuses.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </Select>
            <Select className="w-52" aria-label={c.areaLabel} value={f.area} onChange={(e) => setF({ ...f, area: e.target.value })}>
              <option value="">Any {c.areaLabel.toLowerCase()}</option>
              {c.areas.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </Select>
          </div>
          {!rows.length ? (
            <EmptyState title={`No ${c.one === "matter" ? "matters" : "mandates"} match`} body="Only work you're part of, or that your role covers, is listed." />
          ) : (
            <Table>
              <thead>
                <tr>
                  <Th>{kind === "matter" ? "Matter" : "Mandate"}</Th>
                  <Th>Status</Th>
                  <Th>{c.lead}</Th>
                  <Th>Next date</Th>
                  <Th className="w-32">{kind === "matter" ? "Hours" : "Due diligence"}</Th>
                </tr>
              </thead>
              <tbody>
                {rows.slice(0, max).map((e) => {
                  const next = e.dates.find((d) => !d.done);
                  const late = next && isLive(e) && next.date < isoDate(now);
                  const pct = kind === "matter" ? (e.hours / Math.max(1, e.budget)) * 100 : (e.checklist.filter((x) => x.done).length / e.checklist.length) * 100;
                  return (
                    <tr key={e.id} className="hover:bg-paper/60">
                      <Td>
                        <Link href={`${c.path}/${e.ref}`} className={REF_LINK}>
                          {e.title}
                        </Link>
                        {e.restricted && <Lock className="ml-1.5 inline h-3.5 w-3.5 text-rose" aria-label="Restricted" />}
                        <p className="text-[0.78rem] text-ink-3">
                          {e.ref}, {s.orgs.find((o) => o.id === e.orgId)?.name}
                        </p>
                      </Td>
                      <Td>
                        <StatusBadge status={e.status} />
                      </Td>
                      <Td>
                        <Person id={e.leadId} />
                      </Td>
                      <Td className={cx("text-[0.84rem]", late && "font-semibold text-rose")}>{next && isLive(e) ? `${next.label}, ${fmtDate(next.date, { day: "numeric", month: "short" })}` : "None"}</Td>
                      <Td>
                        <Progress value={pct} tone={kind === "matter" && pct > 90 ? "amber" : "brand"} label="Progress" />
                        <span className="mt-1 block text-[0.76rem] text-ink-3 tabular-nums">{kind === "matter" ? `${e.hours} of ${e.budget} h` : `${e.checklist.filter((x) => x.done).length} of ${e.checklist.length}`}</span>
                      </Td>
                    </tr>
                  );
                })}
              </tbody>
            </Table>
          )}
          <More shown={max} total={rows.length} onMore={() => setMax(max + 50)} />
        </Card>
        <Card className="h-fit">
          <CardHeader title="Key dates" subtitle="Passed, and the next 14 days" />
          {!dates.length ? (
            <EmptyState title="No dates coming up" />
          ) : (
            <ul className="divide-y divide-line-2">
              {dates.slice(0, 9).map(({ e, d, late }) => (
                <li key={d.id} className="flex gap-3 px-5 py-3">
                  <span className={cx("w-12 shrink-0 text-[0.84rem] font-semibold tabular-nums", late ? "text-rose" : "text-ink")}>{fmtDate(d.date, { day: "numeric", month: "short" })}</span>
                  <span className="min-w-0 text-[0.85rem]">
                    <Link href={`${c.path}/${e.ref}`} className="font-medium text-ink hover:text-brand">
                      {d.label}
                    </Link>
                    <span className="block truncate text-[0.78rem] text-ink-3">{e.title}</span>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      {creating && <NewEngagement kind={kind} clientRef={params.get("client")} onClose={() => router.replace(c.path)} />}
    </>
  );
}

function NewEngagement({ kind, clientRef, onClose }: { kind: Kind; clientRef: string | null; onClose: () => void }) {
  const { s, me, scope } = useScope();
  const c = COPY[kind];
  const router = useRouter();
  const clients = scope.orgs.filter((o) => o.status === "Client").sort((a, b) => a.name.localeCompare(b.name));
  const start = clients.find((o) => o.ref === clientRef);
  const role = kind === "matter" ? "legal" : "banking";
  const people = s.users.filter((u) => u.active && (u.role === role || u.role === "head") && (me.role !== "head" || u.dept === me.dept));
  const leads = people.filter((u) => /partner|president|director|secretary|head/i.test(u.title));
  /** The most recent won opportunity of a client that has no engagement yet. */
  const openWin = (orgId: string) => s.opps.filter((o) => o.orgId === orgId && o.stage === "Won" && !s.engagements.some((e) => e.oppId === o.id)).sort((a, b) => (b.closedAt ?? "").localeCompare(a.closedAt ?? ""))[0];
  const fromOpp = (opp: Opp | undefined) => ({ oppId: opp?.id ?? "", title: opp?.name ?? "", value: opp?.value ?? 0, area: opp && /investor|share/i.test(opp.requirement) && kind === "matter" ? "Private equity & venture" : c.areas[0] });
  const [f, setF] = useState(() => {
    const lead = leads.find((u) => u.featured && u.role === role) ?? leads[0];
    return { orgId: start?.id ?? "", ...fromOpp(start && openWin(start.id)), leadId: lead?.id ?? "", team: people.filter((u) => u.managerId === lead?.id).slice(0, 2).map((u) => u.id), restricted: false };
  });
  /** Prefill from an opportunity, keeping a title the user has typed. */
  const pick = (orgId: string, opp: Opp | undefined) => {
    const typed = f.title.trim() && f.title !== s.opps.find((o) => o.id === f.oppId)?.name;
    const next = fromOpp(opp);
    setF({ ...f, orgId, ...next, title: typed ? f.title : next.title, value: opp ? next.value : f.value, area: opp ? next.area : f.area });
  };
  const [error, setError] = useState<string | null>(null);
  const opps = s.opps.filter((o) => o.orgId === f.orgId && o.stage === "Won");
  return (
    <Modal
      open
      onClose={onClose}
      title={c.add}
      description="Tasks, dates and the checklist are created from the template."
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            onClick={() => {
              const r = attempt(() => s.createEngagement({ ...f, kind, oppId: f.oppId || null }));
              if (!r.ok) return setError(r.error);
              done(r, `${r.value} opened`);
              router.push(`${c.path}/${r.value}`);
            }}
          >
            Open {c.one}
          </Button>
        </>
      }
    >
      {error && (
        <Callout tone="rose" className="mb-4">
          {error}
        </Callout>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Client" required>
          {(id) => (
            <Select id={id} value={f.orgId} onChange={(e) => pick(e.target.value, openWin(e.target.value))}>
              <option value="">Choose</option>
              {clients.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Won opportunity">
          {(id) => (
            <Select id={id} value={f.oppId} onChange={(e) => pick(f.orgId, opps.find((o) => o.id === e.target.value))}>
              <option value="">None</option>
              {opps.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.ref} {o.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Title" required>
          {(id) => <Input id={id} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />}
        </Field>
        <Field label={c.areaLabel}>
          {(id) => (
            <Select id={id} value={f.area} onChange={(e) => setF({ ...f, area: e.target.value })}>
              {c.areas.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={c.lead}>
          {(id) => (
            <Select id={id} value={f.leadId} onChange={(e) => setF({ ...f, leadId: e.target.value })}>
              {leads.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}, {u.title}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Fee (₹)">{(id) => <Input id={id} type="number" value={f.value || ""} onChange={(e) => setF({ ...f, value: Number(e.target.value) })} />}</Field>
        <fieldset className="sm:col-span-2">
          <legend className="text-[0.8rem] font-semibold text-ink-2">Team</legend>
          <div className="scroll-thin mt-1.5 grid max-h-40 gap-1 overflow-y-auto rounded-lg border border-line p-2 sm:grid-cols-2">
            {people.filter((u) => u.id !== f.leadId && u.role !== "head").map((u) => (
              <label key={u.id} className="flex items-center gap-2 rounded px-1.5 py-1 text-[0.85rem] hover:bg-paper">
                <input type="checkbox" checked={f.team.includes(u.id)} onChange={() => setF({ ...f, team: f.team.includes(u.id) ? f.team.filter((x) => x !== u.id) : [...f.team, u.id] })} /> {u.name} <span className="truncate text-ink-3">{u.title}</span>
              </label>
            ))}
          </div>
        </fieldset>
        <label className="flex items-start gap-2 text-[0.88rem] text-ink-2 sm:col-span-2">
          <input type="checkbox" className="mt-1" checked={f.restricted} onChange={(e) => setF({ ...f, restricted: e.target.checked })} />
          Restrict to the team. Only the people above and the managing partner will be able to open it or see that it exists.
        </label>
      </div>
    </Modal>
  );
}

/* ── One matter or mandate ── */
export function EngagementPage({ kind }: { kind: Kind }) {
  const { ref } = useParams<{ ref: string }>();
  const { scope } = useScope();
  const e = scope.engagements.find((x) => x.ref === ref && x.kind === kind);
  return e ? <Detail key={e.id} e={e} /> : <NoRecord what={COPY[kind].one} />;
}

const TABS = ["overview", "documents", "time"] as const;
function Detail({ e }: { e: Engagement }) {
  const { s, me, scope } = useScope();
  const c = COPY[e.kind];
  const now = useNow(60_000);
  const [tab, setTab] = useTab("overview", TABS);
  const [waive, setWaive] = useState(false);
  const view = useStore((x) => x.viewRecord);
  const label = e.restricted ? `${e.ref} (restricted)` : `${e.ref} ${e.title}`;
  useEffect(() => { view("engagement", label); }, [view, label]);
  const org = s.orgs.find((o) => o.id === e.orgId)!;
  const visibleOrg = scope.orgs.some((o) => o.id === org.id);
  const edit = can(me, editPerm(e.kind)) && e.status !== "Archived";
  const docs = s.docs.filter((d) => d.engagementId === e.id);
  const pendingWaiver = s.approvals.find((a) => a.kind === "Conflict waiver" && a.onId === e.id && a.status === "Pending");
  const people = [e.leadId, ...e.team];
  const conflictTone = { "Not run": "amber", Clear: "mint", "Potential conflict": "rose", Waived: "amber" } as const;
  const check = () => {
    const r = attempt(() => s.runConflictCheck(e.id));
    if (r.ok) done(r, r.value.length ? `${r.value.length} related part${r.value.length === 1 ? "y" : "ies"} found` : "No conflict found");
    else done(r);
  };
  return (
    <>
      <PageHeader
        eyebrow={`${e.ref}, ${e.area}`}
        title={e.title}
        description={
          <>
            {visibleOrg ? (
              <Link href={`/clients/${org.ref}`} className="font-semibold text-brand hover:underline">
                {org.name}
              </Link>
            ) : (
              org.name
            )}
            , opened {fmtDate(e.opened)}
          </>
        }
        actions={
          <>
            {e.restricted && (
              <Badge tone="rose">
                <Lock className="h-3 w-3" /> Restricted
              </Badge>
            )}
            {edit ? (
              <Select aria-label="Status" className="w-52" value={e.status} onChange={(x) => done(attempt(() => s.setEngagementStatus(e.id, x.target.value)), `Status changed to ${x.target.value}`)}>
                {[...c.statuses, ...(e.kind === "mandate" ? ["Archived"] : [])].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </Select>
            ) : (
              <StatusBadge status={e.status} />
            )}
          </>
        }
      />
      {e.conflict.status !== "Clear" && (
        <Callout tone={conflictTone[e.conflict.status]} icon={<ShieldCheck className="h-4 w-4" />} title={e.conflict.status === "Not run" ? "The conflict check hasn't been run" : e.conflict.status === "Waived" ? "Conflict waived" : "Potential conflict"} className="mb-5">
          <p>{e.conflict.note || "Work can't start until the firm has checked for related parties."}</p>
          {pendingWaiver && <p className="mt-1">A waiver request is with {userName(s, pendingWaiver.approverId)}.</p>}
          {edit && (e.conflict.status === "Not run" || (e.conflict.status === "Potential conflict" && !pendingWaiver)) && (
            <div className="mt-2 flex gap-2">
              <Button size="sm" variant={e.conflict.status === "Not run" ? "primary" : "secondary"} onClick={check}>
                {e.conflict.status === "Not run" ? "Run the conflict check" : "Run again"}
              </Button>
              {e.conflict.status === "Potential conflict" && (
                <Button size="sm" onClick={() => setWaive(true)}>
                  Ask for a waiver
                </Button>
              )}
            </div>
          )}
        </Callout>
      )}
      <Tabs className="mb-5 w-fit max-w-full" value={tab} onChange={setTab} items={[{ value: "overview", label: "Overview" }, { value: "documents", label: "Documents", count: docs.length }, { value: "time", label: "Notes and time" }]} />
      {tab === "documents" ? (
        <Documents e={e} docs={docs} edit={edit} />
      ) : tab === "time" ? (
        <NotesTime e={e} edit={edit} />
      ) : (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
          <div className="space-y-5">
            <Dates e={e} edit={edit} today={isoDate(now)} />
            <Checklist e={e} edit={edit} />
            {e.reviews.length > 0 && <Reviews e={e} edit={edit} />}
            <Card>
              <CardHeader title="Activity" />
              <div className="space-y-5 p-5">
                {edit && <LogActivity on="engagement" onId={e.id} />}
                <Timeline on="engagement" ids={[e.id]} limit={6} />
              </div>
            </Card>
          </div>
          <div className="space-y-5">
            {agentAllowed(me, "copilot") && <Summary e={e} />}
            <Card className="p-5">
              <Facts
                rows={[
                  [c.lead, <Person key="l" id={e.leadId} />],
                  ["Fee", inr(e.value)],
                  ["Conflict check", e.conflict.status === "Not run" ? "Not run" : `${e.conflict.status}, ${fmtDate(e.conflict.at)}`],
                  ["Ready to start", activationBlock(e) ?? "Yes"],
                ]}
              />
              <p className="mt-4 text-[0.78rem] text-ink-3">Team</p>
              <ul className="mt-1.5 space-y-2">
                {e.team.map((t) => (
                  <li key={t}>
                    <Person id={t} sub={s.users.find((u) => u.id === t)?.title} />
                  </li>
                ))}
                {!e.team.length && <li className="text-sm text-ink-3">No one else yet</li>}
              </ul>
            </Card>
            <Card>
              <CardHeader title="Tasks" action={edit ? <NewTask on="engagement" onId={e.id} people={people} /> : undefined} />
              <TaskList tasks={s.tasks.filter((t) => t.on === "engagement" && t.onId === e.id).sort(byDue).slice(0, 10)} showOwner />
            </Card>
          </div>
        </div>
      )}
      {waive && (
        <ReasonModal
          onClose={() => setWaive(false)}
          title="Ask for a conflict waiver"
          label="Why can the firm act for both?"
          note={e.conflict.note}
          confirm="Send to the managing partner"
          onConfirm={(r) => {
            if (done(attempt(() => s.requestWaiver(e.id, r)), "Sent to the managing partner")) setWaive(false);
          }}
        />
      )}
    </>
  );
}

function Summary({ e }: { e: Engagement }) {
  const { answer, busy, run } = useAgent("copilot");
  return (
    <Card>
      <CardHeader icon={<Sparkles className="h-4 w-4" />} title="Where this stands" action={<Button size="sm" disabled={busy} onClick={() => void run(`Summarise this ${e.kind}`, { engagementId: e.id })}>Summarise</Button>} />
      {(busy || answer) && <div className="p-5">{busy ? <Thinking text="Reading the record…" /> : answer && <AnswerCard a={answer} agent="copilot" on="engagement" onId={e.id} />}</div>}
    </Card>
  );
}

function Dates({ e, edit, today }: { e: Engagement; edit: boolean; today: string }) {
  const s = useStore();
  const [f, setF] = useState({ label: "", date: "" });
  return (
    <Card>
      <CardHeader title={e.kind === "matter" ? "Key dates" : "Milestones"} subtitle={e.kind === "mandate" ? "Each one depends on the one before it" : undefined} />
      <ol className="p-5">
        {e.dates.map((d, i) => {
          const late = !d.done && d.date < today && isLive(e);
          const why = dateBlock(e, d.id);
          return (
            <li key={d.id} className="relative flex gap-4 pb-5 last:pb-0">
              {i < e.dates.length - 1 && <span className={cx("absolute top-6 left-[11px] h-full w-px", d.done ? "bg-brand" : "bg-line")} />}
              <button disabled={!edit} aria-label={`${d.done ? "Reopen" : "Complete"} ${d.label}`} onClick={() => done(attempt(() => s.completeDate(e.id, d.id)), d.done ? "Reopened" : "Completed")} className={cx("relative grid h-6 w-6 shrink-0 place-items-center rounded-full border-2", d.done ? "border-brand bg-brand text-white" : late ? "border-rose bg-card" : "border-line bg-card", edit && "hover:border-brand")}>
                {d.done && <Check className="h-3.5 w-3.5" />}
              </button>
              <div className="min-w-0 text-[0.9rem]">
                <p className={d.done ? "text-ink-2" : "font-semibold text-ink"}>{d.label}</p>
                <p className={cx("text-[0.8rem]", late ? "font-semibold text-rose" : "text-ink-3")}>
                  {fmtDate(d.date)}
                  {late && ", passed"}
                  {!d.done && why && `. ${why}`}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
      {edit && isLive(e) && (
        <form
          noValidate
          className="flex flex-wrap gap-2 border-t border-line-2 px-5 py-3 sm:flex-nowrap"
          onSubmit={(x) => {
            x.preventDefault();
            if (done(attempt(() => s.addDate(e.id, f.label, f.date)), "Date added")) setF({ label: "", date: "" });
          }}
        >
          <Input value={f.label} onChange={(x) => setF({ ...f, label: x.target.value })} placeholder="Add a date, such as a hearing" aria-label="Date name" />
          <Input type="date" className="w-44 shrink-0" value={f.date} onChange={(x) => setF({ ...f, date: x.target.value })} aria-label="Date" />
          <Button type="submit" variant="secondary" disabled={!f.label.trim() || !f.date}>
            Add
          </Button>
        </form>
      )}
    </Card>
  );
}

function Checklist({ e, edit }: { e: Engagement; edit: boolean }) {
  const s = useStore();
  const n = e.checklist.filter((c) => c.done).length;
  return (
    <Card>
      <CardHeader title={e.kind === "matter" ? "Closure checklist" : "Due diligence"} subtitle={e.kind === "matter" ? "All items are needed before the matter can be completed" : "All items are needed before internal review"} action={<span className="text-sm font-semibold tabular-nums">{n} of {e.checklist.length}</span>} />
      <ul className="grid gap-x-6 gap-y-1 p-5 sm:grid-cols-2">
        {e.checklist.map((x) => (
          <li key={x.item}>
            <label className="flex items-start gap-2.5 py-1 text-[0.88rem]">
              <input type="checkbox" className="mt-1" checked={x.done} disabled={!edit || !isLive(e)} onChange={() => done(attempt(() => s.toggleCheck(e.id, x.item)))} />
              <span>
                <span className={x.done ? "text-ink-2" : "text-ink"}>{x.item}</span>
                {x.done && (
                  <span className="block text-[0.77rem] text-ink-3">
                    {userName(s, x.by)}, {fmtDate(x.at)}
                  </span>
                )}
              </span>
            </label>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Reviews({ e, edit }: { e: Engagement; edit: boolean }) {
  const s = useStore();
  return (
    <Card>
      <CardHeader title="Internal reviews" subtitle="In order, by different people. A person signs off each step." />
      <ul className="divide-y divide-line-2">
        {e.reviews.map((r, i) => (
          <li key={r.step} className="flex items-center gap-3 px-5 py-3 text-[0.89rem]">
            <span className="min-w-0 flex-1">
              {r.step}
              {r.by && (
                <span className="block text-[0.78rem] text-ink-3">
                  {userName(s, r.by)}, {fmtDateTime(r.at)}
                </span>
              )}
            </span>
            {r.status === "Approved" ? (
              <StatusBadge status="Approved" />
            ) : edit && (i === 0 || e.reviews[i - 1].status === "Approved") ? (
              <Button size="sm" variant="secondary" onClick={() => done(attempt(() => s.approveReview(e.id, r.step)), `${r.step} approved`)}>
                Approve
              </Button>
            ) : (
              <StatusBadge status="Pending" />
            )}
          </li>
        ))}
      </ul>
    </Card>
  );
}

function NotesTime({ e, edit }: { e: Engagement; edit: boolean }) {
  const s = useStore();
  const [note, setNote] = useState("");
  const [t, setT] = useState({ hours: "", text: "" });
  const pct = Math.round((e.hours / Math.max(1, e.budget)) * 100);
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card>
        <CardHeader icon={<FileText className="h-4 w-4" />} title="Internal notes" subtitle="Seen only by people who can open this record" />
        <div className="space-y-4 p-5">
          {edit && (
            <form
              noValidate
              onSubmit={(x) => {
                x.preventDefault();
                if (done(attempt(() => s.addNote(e.id, note)), "Note added")) setNote("");
              }}
            >
              <Textarea value={note} onChange={(x) => setNote(x.target.value)} aria-label="Note" placeholder="Add a note for the team" maxLength={1000} />
              <Button type="submit" size="sm" className="mt-2" disabled={!note.trim()}>
                Add note
              </Button>
            </form>
          )}
          {e.notes.map((x) => (
            <div key={x.at} className="border-t border-line-2 pt-3 text-[0.89rem]">
              <p className="whitespace-pre-line">{x.text}</p>
              <p className="mt-1 text-[0.78rem] text-ink-3">
                {userName(s, x.by)}, {fmtDateTime(x.at)}
              </p>
            </div>
          ))}
          {!e.notes.length && <p className="text-sm text-ink-3">No notes yet.</p>}
        </div>
      </Card>
      <Card className="h-fit">
        <CardHeader title="Time recorded" />
        <div className="space-y-4 p-5">
          <p className="text-[0.9rem]">
            <span className="font-display text-3xl font-semibold tabular-nums">{e.hours}</span> of {e.budget} budgeted hours
          </p>
          <Progress value={pct} tone={pct > 100 ? "rose" : pct > 85 ? "amber" : "brand"} label="Hours used" />
          {edit && isLive(e) && (
            <form
              noValidate
              className="flex flex-wrap gap-2 sm:flex-nowrap"
              onSubmit={(x) => {
                x.preventDefault();
                if (done(attempt(() => s.logTime(e.id, Number(t.hours), t.text)), "Time recorded")) setT({ hours: "", text: "" });
              }}
            >
              <Input type="number" step={0.25} className="w-24 shrink-0" value={t.hours} onChange={(x) => setT({ ...t, hours: x.target.value })} placeholder="Hours" aria-label="Hours" />
              <Input value={t.text} onChange={(x) => setT({ ...t, text: x.target.value })} placeholder="What did you work on?" aria-label="Work done" />
              <Button type="submit" variant="secondary" disabled={!t.hours}>
                Record
              </Button>
            </form>
          )}
        </div>
      </Card>
    </div>
  );
}
