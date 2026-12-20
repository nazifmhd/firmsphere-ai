"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowRight, Sparkles } from "lucide-react";
import { SERVICE_DEPT, SERVICES } from "@/lib/catalog";
import { agentAllowed } from "@/lib/ai/agents";
import { can } from "@/lib/rbac";
import { deptName, findDuplicates, isOpenLead, leadScore, missingInfo, ownersFor } from "@/lib/rules";
import { attempt, useStore } from "@/lib/store";
import type { Lead, Service, Triage } from "@/lib/types";
import { addDays, clockNow, fmtDateTime, inr, inrShort, isoDate } from "@/lib/util";
import { AnswerCard, Thinking, useAgent } from "@/components/assistant";
import { byDue, Facts, LogActivity, NewTask, Person, ReasonModal, TaskList, Timeline, useScope } from "@/components/bits";
import { Guard, NoRecord } from "@/components/shell";
import { Button, Callout, Card, CardHeader, done, Field, Input, Modal, PageHeader, Progress, Select, StatusBadge, useNow } from "@/components/ui";

export default function LeadPage() {
  return (
    <Guard perm="leads.view" what="leads">
      <Load />
    </Guard>
  );
}
function Load() {
  const { ref } = useParams<{ ref: string }>();
  const { scope } = useScope();
  const lead = scope.leads.find((l) => l.ref === ref);
  return lead ? <LeadView key={lead.id} l={lead} /> : <NoRecord what="lead" />;
}

function LeadView({ l }: { l: Lead }) {
  const { s, me } = useScope();
  const now = useNow(60_000);
  const router = useRouter();
  const [modal, setModal] = useState<"convert" | "drop" | null>(null);
  const view = useStore((x) => x.viewRecord);
  useEffect(() => { view("lead", `${l.ref} ${l.company}`); }, [view, l.ref, l.company]);
  const score = leadScore(l, now);
  const dup = findDuplicates(s, l, l.id);
  const opp = s.opps.find((o) => o.id === l.oppId);
  const open = isOpenLead(l);
  const edit = can(me, "leads.edit") && open;
  const missing = missingInfo(l);
  return (
    <>
      <PageHeader
        eyebrow={`${l.ref}, received ${fmtDateTime(l.createdAt)}`}
        title={l.company}
        actions={
          <>
            <StatusBadge status={l.status} />
            {edit && (
              <Button variant="ghost" onClick={() => setModal("drop")}>
                Disqualify
              </Button>
            )}
            {edit && l.status === "Qualified" && can(me, "opps.edit") && (
              <Button icon={<ArrowRight className="h-4 w-4" />} onClick={() => setModal("convert")}>
                Convert to opportunity
              </Button>
            )}
            {opp && (
              <Link href={`/opportunities/${opp.ref}`} className="inline-flex h-10 items-center rounded-lg border border-line bg-raised px-4 text-sm font-semibold hover:bg-paper-2">
                Open {opp.ref}
              </Link>
            )}
          </>
        }
      />
      {dup.length > 0 && open && (
        <Callout tone="amber" title="Possible duplicates" className="mb-5">
          {dup.map((d) => (
            <p key={d.kind + d.id}>
              <Link className="font-semibold underline" href={d.kind === "lead" ? `/leads/${d.ref}` : `/clients/${d.ref}`}>
                {d.name} ({d.ref})
              </Link>
              : {d.reason.toLowerCase()}
            </p>
          ))}
        </Callout>
      )}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="space-y-5">
          <Card className="p-5">
            <p className="text-[1rem] leading-relaxed text-ink">{l.requirement}</p>
            <Facts
              className="mt-5 border-t border-line-2 pt-5"
              rows={[
                ["Contact", l.contact],
                ["Email", l.email],
                ["Phone", l.phone],
                ["City", l.city],
                ["Service", l.service],
                ["Department", l.dept ? deptName(s, l.dept) : ""],
                ["Expected fee", l.value ? inr(l.value) : ""],
                ["Source", [l.source, l.campaign, l.referrer && `referred by ${l.referrer}`].filter(Boolean).join(", ")],
                ["Owner", <Owner key="o" l={l} />],
                ["First response", l.firstResponseAt ? fmtDateTime(l.firstResponseAt) : "Not contacted yet"],
              ]}
            />
          </Card>
          {edit && agentAllowed(me, "intake") && <LeadAssist l={l} />}
          <Card>
            <CardHeader title="Activity" />
            <div className="space-y-5 p-5">
              {edit && <LogActivity on="lead" onId={l.id} />}
              <Timeline on="lead" ids={[l.id]} />
            </div>
          </Card>
        </div>
        <div className="space-y-5">
          <Card className="p-5">
            <div className="flex items-baseline justify-between">
              <h2 className="font-semibold">Lead score</h2>
              <span className="font-display text-2xl font-semibold tabular-nums">{score.total}</span>
            </div>
            <ul className="mt-3 space-y-2.5">
              {score.parts.map((p) => (
                <li key={p.label} className="text-[0.83rem] text-ink-2">
                  <div className="mb-1 flex justify-between">
                    <span>{p.label}</span>
                    <span className="tabular-nums">
                      {p.points} of {p.max}
                    </span>
                  </div>
                  <Progress value={(p.points / p.max) * 100} label={p.label} />
                </li>
              ))}
            </ul>
            {missing.length > 0 && (
              <p className="mt-4 text-[0.84rem] text-ink-2">
                <b className="font-semibold text-ink">Missing:</b> {missing.join(", ").toLowerCase()}.
              </p>
            )}
          </Card>
          <Card>
            <CardHeader title="Tasks" action={can(me, "leads.edit") ? <NewTask on="lead" onId={l.id} /> : undefined} />
            <TaskList tasks={s.tasks.filter((t) => t.on === "lead" && t.onId === l.id).sort(byDue)} showOwner />
          </Card>
        </div>
      </div>
      {modal === "convert" && <Convert l={l} onClose={() => setModal(null)} onDone={(ref) => router.push(`/opportunities/${ref}`)} />}
      {modal === "drop" && (
        <ReasonModal
          onClose={() => setModal(null)}
          title={`Disqualify ${l.company}?`}
          label="Reason"
          options={["No budget", "Not a service we offer", "No response after several attempts", "Duplicate enquiry", "Conflict of interest"]}
          confirm="Disqualify"
          danger
          onConfirm={(r) => {
            if (done(attempt(() => s.setLeadStatus(l.id, "Disqualified", r)), "Lead disqualified")) setModal(null);
          }}
        />
      )}
    </>
  );
}

function Owner({ l }: { l: Lead }) {
  const { s, me } = useScope();
  if (!can(me, "leads.assign") || !isOpenLead(l)) return <Person id={l.ownerId} />;
  return (
    <Select aria-label="Owner" value={l.ownerId ?? ""} onChange={(e) => done(attempt(() => s.reassignLead(l.id, e.target.value)), "Owner changed")}>
      {!l.ownerId && <option value="">Not assigned</option>}
      {ownersFor(s).map((u) => (
        <option key={u.id} value={u.id}>
          {u.name}
        </option>
      ))}
    </Select>
  );
}

function LeadAssist({ l }: { l: Lead }) {
  const intake = useAgent("intake");
  const qualify = useAgent("qualify");
  const follow = useAgent("followup");
  const [last, setLast] = useState<"intake" | "qualify" | "followup" | null>(null);
  const busy = intake.busy || qualify.busy || follow.busy;
  const run = (k: "intake" | "qualify" | "followup", q: string) => {
    setLast(k);
    void { intake, qualify, followup: follow }[k].run(q, { leadId: l.id });
  };
  return (
    <Card>
      <CardHeader icon={<Sparkles className="h-4 w-4" />} title="AI help with this lead" subtitle="You confirm or approve everything before a record changes." />
      <div className="space-y-4 p-5">
        <div className="flex flex-wrap gap-2">
          <Button variant={l.confirmed ? "secondary" : "primary"} disabled={busy} onClick={() => run("intake", "Triage this enquiry")}>
            Triage this enquiry
          </Button>
          <Button variant="secondary" disabled={busy} onClick={() => run("qualify", "Prepare me for the first call")}>
            Prepare the first call
          </Button>
          <Button variant="secondary" disabled={busy} onClick={() => run("followup", "Draft a follow-up")}>
            Draft a follow-up
          </Button>
        </div>
        {busy && <Thinking text="Reading the enquiry…" />}
        {!busy && last === "intake" && intake.answer && (
          <AnswerCard a={intake.answer} agent="intake">
            <ConfirmTriage key={intake.answer.runId} l={l} t={intake.answer.response.output.triage!} runId={intake.answer.runId} />
          </AnswerCard>
        )}
        {!busy && last === "qualify" && qualify.answer && <AnswerCard a={qualify.answer} agent="qualify" on="lead" onId={l.id} />}
        {!busy && last === "followup" && follow.answer && <AnswerCard a={follow.answer} agent="followup" on="lead" onId={l.id} />}
      </div>
    </Card>
  );
}

function ConfirmTriage({ l, t, runId }: { l: Lead; t: Triage; runId: string }) {
  const { s, me } = useScope();
  const [f, setF] = useState(t);
  const [ok, setOk] = useState(false);
  if (ok) return <p className="mt-3 text-[0.86rem] font-semibold text-mint">Confirmed. The lead is qualified and the next action is on the task list.</p>;
  const owners = ownersFor(s).filter((u) => can(me, "leads.assign") || [me.id, t.ownerId, l.ownerId].includes(u.id));
  return (
    <div className="mt-4 grid gap-3 rounded-lg bg-paper p-4 sm:grid-cols-2">
      <Field label="Service">
        {(id) => (
          <Select id={id} value={f.service} onChange={(e) => setF({ ...f, service: e.target.value as Service, dept: SERVICE_DEPT[e.target.value as Service] })}>
            {SERVICES.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </Select>
        )}
      </Field>
      <Field label="Owner">
        {(id) => (
          <Select id={id} value={f.ownerId} onChange={(e) => setF({ ...f, ownerId: e.target.value })}>
            {owners.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </Select>
        )}
      </Field>
      <Field label="Priority">
        {(id) => (
          <Select id={id} value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value as Triage["priority"] })}>
            {["High", "Medium", "Low"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </Select>
        )}
      </Field>
      <Field label="Next action">{(id) => <Input id={id} value={f.nextAction} onChange={(e) => setF({ ...f, nextAction: e.target.value })} />}</Field>
      {f.missing.length > 0 && (
        <p className="text-[0.84rem] text-ink-2 sm:col-span-2">
          <b className="font-semibold text-ink">Still missing:</b> {f.missing.join(", ").toLowerCase()}.
        </p>
      )}
      <div className="sm:col-span-2">
        <Button
          onClick={() => {
            if (!done(attempt(() => s.confirmTriage(l.id, f, runId)), "Lead qualified")) return;
            if (f.service !== t.service || f.ownerId !== t.ownerId || f.priority !== t.priority || f.nextAction !== t.nextAction) s.setRunOutcome(runId, "modified");
            setOk(true);
          }}
        >
          Confirm and qualify
        </Button>
      </div>
    </div>
  );
}

function Convert({ l, onClose, onDone }: { l: Lead; onClose: () => void; onDone: (ref: string) => void }) {
  const s = useStore();
  const [f, setF] = useState({ name: `${l.service ?? "Advice"} for ${l.company.split(" ").slice(0, 2).join(" ")}`, value: l.value, closeDate: isoDate(addDays(clockNow(), 45)) });
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal
      open
      onClose={onClose}
      title="Convert to an opportunity"
      description="Contact details, the requirement and the history carry over."
      size="sm"
      footer={
        <Button
          onClick={() => {
            const r = attempt(() => s.convertLead(l.id, f));
            if (!r.ok) return setError(r.error);
            done(r, `${r.value} created`);
            onDone(r.value);
          }}
        >
          Create opportunity
        </Button>
      }
    >
      <div className="space-y-4">
        {error && <Callout tone="rose">{error}</Callout>}
        <Field label="Name">{(id) => <Input id={id} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />}</Field>
        <Field label="Expected fee (₹)" hint={f.value ? inrShort(f.value) : undefined}>
          {(id) => <Input id={id} type="number" value={f.value || ""} onChange={(e) => setF({ ...f, value: Number(e.target.value) })} />}
        </Field>
        <Field label="Expected closing date">{(id) => <Input id={id} type="date" value={f.closeDate} onChange={(e) => setF({ ...f, closeDate: e.target.value })} />}</Field>
      </div>
    </Modal>
  );
}
