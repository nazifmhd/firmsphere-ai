"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Check, Printer, Send, Sparkles, Trophy } from "lucide-react";
import { LOST_REASONS, ORG, STAGES, TEMPLATES } from "@/lib/catalog";
import { can } from "@/lib/rbac";
import { deptName, isClosed, userName } from "@/lib/rules";
import { attempt, useStore } from "@/lib/store";
import type { Opp, Proposal } from "@/lib/types";
import { fmtDate, fmtDateTime, inr, inrShort } from "@/lib/util";
import { AnswerCard, AnswerMeta, AnswerText, Bullets, Thinking, useAgent } from "@/components/assistant";
import { byDue, Facts, LogActivity, NewTask, Person, ReasonModal, TaskList, Timeline, useScope } from "@/components/bits";
import { Guard, NoRecord } from "@/components/shell";
import { Button, Callout, Card, CardHeader, cx, done, Field, Input, PageHeader, Select, StatusBadge, Textarea } from "@/components/ui";

export default function OppPage() {
  return (
    <Guard perm="opps.view" what="opportunities">
      <Load />
    </Guard>
  );
}
function Load() {
  const { ref } = useParams<{ ref: string }>();
  const { scope } = useScope();
  const o = scope.opps.find((x) => x.ref === ref);
  return o ? <View key={o.id} o={o} /> : <NoRecord what="opportunity" />;
}

function View({ o }: { o: Opp }) {
  const { s, me, scope } = useScope();
  const [lose, setLose] = useState(false);
  const view = useStore((x) => x.viewRecord);
  useEffect(() => { view("opportunity", `${o.ref} ${o.company}`); }, [view, o.ref, o.company]);
  const org = scope.orgs.find((x) => x.id === o.orgId);
  const lead = scope.leads.find((x) => x.id === o.leadId);
  const closed = isClosed(o);
  const edit = can(me, "opps.edit");
  const p = [...s.proposals].reverse().find((x) => x.oppId === o.id) ?? null;
  const sent = p && (p.status === "Sent" || p.status === "Accepted");
  const at = STAGES.indexOf(o.stage);
  const move = (stage: Opp["stage"]) => done(attempt(() => s.moveOpp(o.id, stage)), stage === "Won" ? "Won. The client record and handover are ready" : `Moved to ${stage}`);
  return (
    <>
      <PageHeader
        eyebrow={`${o.ref}, ${o.pipeline}`}
        title={o.name}
        description={o.company}
        actions={
          edit && !closed ? (
            <>
              <Button variant="ghost" onClick={() => setLose(true)}>
                Mark as lost
              </Button>
              <Button variant={sent ? "primary" : "secondary"} icon={<Trophy className="h-4 w-4" />} onClick={() => move("Won")}>
                Mark as won
              </Button>
            </>
          ) : (
            <StatusBadge status={o.stage} />
          )
        }
      />
      <nav aria-label="Stage" className="no-scrollbar mb-5 flex overflow-x-auto rounded-xl border border-line bg-card">
        {STAGES.slice(0, 7).map((x, i) => {
          if (x === "Due Diligence" && s.settings.pipelines.find((p) => p.name === o.pipeline)?.diligence === false) return null;
          const on = x === o.stage;
          const past = o.stage === "Won" || (o.stage !== "Lost" && i < at);
          return (
            <button key={x} disabled={!edit || closed || on} onClick={() => move(x)} aria-current={on ? "step" : undefined} className={cx("flex min-w-32 flex-1 items-center justify-center gap-1.5 border-r border-line-2 px-3 py-2.5 text-[0.8rem] font-medium whitespace-nowrap last:border-r-0", on ? "bg-brand text-white" : past ? "bg-brand-tint text-brand" : "text-ink-3", !closed && edit && !on && "hover:bg-brand-soft")}>
              {past && <Check className="h-3.5 w-3.5" />} {x}
            </button>
          );
        })}
      </nav>
      {o.stage === "Won" && org && (
        <Callout tone="mint" title="Won" className="mb-5">
          {org.name} is a client, managed by {userName(s, org.rmId)}. The head of {deptName(s, o.dept)} has been asked to open the engagement.{" "}
          <Link href={`/clients/${org.ref}`} className="font-semibold underline">
            Open the client record
          </Link>
        </Callout>
      )}
      {o.stage === "Lost" && (
        <Callout tone="rose" title="Lost" className="mb-5">
          {o.lostReason}
        </Callout>
      )}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="space-y-5">
          <ProposalCard o={o} p={p} edit={edit && !closed} />
          <Card>
            <CardHeader title="Activity" />
            <div className="space-y-5 p-5">
              {edit && <LogActivity on="opp" onId={o.id} />}
              <Timeline on="opp" ids={[o.id]} />
            </div>
          </Card>
        </div>
        <div className="space-y-5">
          <Card className="p-5">
            <p className="mb-4 text-[0.92rem] text-ink">{o.requirement}</p>
            <Facts
              rows={[
                ["Value", edit && !closed ? <Amount key="v" o={o} /> : inr(o.value)],
                ["Probability", `${o.probability}%`],
                [closed ? "Closed" : "Expected close", edit && !closed ? <Input key="d" type="date" aria-label="Expected close" value={o.closeDate} onChange={(e) => e.target.value && done(attempt(() => s.updateOpp(o.id, { closeDate: e.target.value })))} /> : fmtDate(o.closedAt ?? o.closeDate)],
                ["Service", o.service],
                ["Owner", <Person key="o" id={o.ownerId} />],
                ["Client record", org ? <Link key="c" className="font-semibold text-brand hover:underline" href={`/clients/${org.ref}`}>{org.name}</Link> : "Created when won"],
                ["Came from", lead ? <Link key="l" className="font-semibold text-brand hover:underline" href={`/leads/${lead.ref}`}>{lead.ref}</Link> : "Added directly"],
              ]}
            />
          </Card>
          <Copilot o={o} edit={edit} />
          <Card>
            <CardHeader title="Tasks" action={edit ? <NewTask on="opp" onId={o.id} /> : undefined} />
            <TaskList tasks={s.tasks.filter((t) => t.on === "opp" && t.onId === o.id).sort(byDue)} showOwner />
          </Card>
        </div>
      </div>
      {lose && (
        <ReasonModal
          onClose={() => setLose(false)}
          title={`Mark ${o.company} as lost?`}
          label="Reason"
          options={LOST_REASONS}
          confirm="Mark as lost"
          danger
          onConfirm={(r) => {
            if (done(attempt(() => s.moveOpp(o.id, "Lost", r)), "Marked as lost")) setLose(false);
          }}
        />
      )}
    </>
  );
}

function Amount({ o }: { o: Opp }) {
  const s = useStore();
  const [v, setV] = useState(String(o.value));
  useEffect(() => { setV(String(o.value)); }, [o.value]);
  return <Input type="number" aria-label="Value in rupees" value={v} onChange={(e) => setV(e.target.value)} onBlur={() => Number(v) !== o.value && done(attempt(() => s.updateOpp(o.id, { value: Number(v) })), "Value updated")} />;
}

function Copilot({ o, edit }: { o: Opp; edit: boolean }) {
  const { me } = useScope();
  const copilot = useAgent("copilot");
  const follow = useAgent("followup");
  const [last, setLast] = useState<"copilot" | "followup">("copilot");
  if (me.role === "auditor") return null;
  const busy = copilot.busy || follow.busy;
  const a = last === "copilot" ? copilot.answer : follow.answer;
  return (
    <Card>
      <CardHeader icon={<Sparkles className="h-4 w-4" />} title="AI help" />
      <div className="space-y-4 p-5">
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="secondary" disabled={busy} onClick={() => { setLast("copilot"); void copilot.run("Summarise this opportunity", { oppId: o.id }); }}>
            Summarise
          </Button>
          {edit && (
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => { setLast("followup"); void follow.run("Draft a follow-up", { oppId: o.id }); }}>
              Draft a follow-up
            </Button>
          )}
        </div>
        {busy ? <Thinking text="Reading the history…" /> : a && <AnswerCard a={a} agent={last} on="opp" onId={o.id} />}
      </div>
    </Card>
  );
}

/* ── Proposal: template or AI draft, terms, review, send ── */
function ProposalCard({ o, p, edit }: { o: Opp; p: Proposal | null; edit: boolean }) {
  const { s, me } = useScope();
  const agent = useAgent("proposal");
  const template = TEMPLATES.find((t) => t.services.includes(o.service))!;
  const draftable = edit && (!p || p.status === "Draft" || p.status === "Changes requested");
  const [terms, setTerms] = useState({ fee: p?.fee ?? o.value, discount: p?.discount ?? 0 });
  const [sections, setSections] = useState<Proposal["sections"]>(p?.sections ?? []);
  const [dirty, setDirty] = useState(false);
  const [runId, setRunId] = useState<string | null>(p?.aiRunId ?? null);
  const limit = s.workflows.find((w) => w.key === "terms.exception")?.param?.value ?? s.settings.discountLimit;
  const final = Math.round(terms.fee * (1 - terms.discount / 100));
  const approval = p ? [...s.approvals].reverse().find((a) => a.onId === p.id) : undefined;
  const ask = async () => {
    const a = await agent.run("Draft the proposal", { oppId: o.id, fee: terms.fee, discount: terms.discount });
    if (!a) return;
    setSections(a.response.output.sections!);
    setRunId(a.runId);
    setDirty(true);
  };
  const save = () => {
    const r = attempt(() => s.saveProposal(o.id, { template: template.key, sections, fee: terms.fee, discount: terms.discount, aiRunId: runId }));
    if (!done(r, "Draft saved")) return null;
    setDirty(false);
    return r.value;
  };
  const submit = () => {
    const id = save();
    if (!id || !done(attempt(() => s.submitProposal(id)), terms.discount > limit ? "Sent to the managing partner" : "Submitted for review")) return;
    const drafted = agent.answer?.response.output.sections;
    s.setRunOutcome(runId, drafted && drafted.some((d, i) => d.body !== sections[i]?.body) ? "modified" : "accepted");
  };
  return (
    <Card className="proposal">
      <CardHeader title="Proposal" subtitle={p ? `${p.ref}, version ${p.version}, ${template.name.toLowerCase()}` : template.name} action={p ? <StatusBadge status={p.status} /> : undefined} />
      <div className="space-y-4 p-5">
        {approval && p && p.status === "In review" && (
          <Callout tone="amber" title={`Waiting for ${userName(s, approval.approverId)}`}>
            {approval.detail}
          </Callout>
        )}
        {approval?.status === "Rejected" && p?.status === "Changes requested" && (
          <Callout tone="rose" title={`${userName(s, approval.decidedBy)} asked for changes`}>
            {approval.note}
          </Callout>
        )}
        {draftable && (
          <div className="grid items-end gap-3 sm:grid-cols-3">
            <Field label="Fee (₹)">{(id) => <Input id={id} type="number" value={terms.fee || ""} onChange={(e) => { setTerms({ ...terms, fee: Number(e.target.value) }); setDirty(true); }} />}</Field>
            <Field label="Discount (%)">{(id) => <Input id={id} type="number" min={0} max={50} value={terms.discount} onChange={(e) => { setTerms({ ...terms, discount: Number(e.target.value) }); setDirty(true); }} />}</Field>
            <p className="pb-2 text-[0.88rem] text-ink-2">
              Final fee <b className="font-semibold text-ink">{inr(final)}</b>
            </p>
            {terms.discount > limit && (
              <Callout tone="amber" className="sm:col-span-3">
                Discounts above {limit}% go to the managing partner for approval.
              </Callout>
            )}
          </div>
        )}
        {draftable && (
          <div className="flex flex-wrap gap-2">
            <Button icon={<Sparkles className="h-4 w-4" />} loading={agent.busy} variant={sections.length ? "secondary" : "primary"} onClick={() => void ask()}>
              {sections.length ? "Draft again with AI" : "Draft with AI"}
            </Button>
            {!sections.length && (
              <Button
                variant="secondary"
                onClick={() => {
                  const fill = (g: string) => g.replace(/\{company\}/g, o.company).replace("{requirement}", o.requirement.charAt(0).toLowerCase() + o.requirement.slice(1)).replace("{service}", o.service.toLowerCase()).replace("{owner}", userName(s, o.ownerId)).replace("{department}", deptName(s, o.dept)).replace("{fee}", inr(final));
                  setSections(template.sections.map((x) => ({ heading: x.heading, body: fill(x.guide) })));
                  setDirty(true);
                }}
              >
                Start from the template
              </Button>
            )}
          </div>
        )}
        {agent.busy && <Thinking text="Drafting from the approved template…" />}
        {agent.answer && !agent.busy && draftable && (
          <div className="rounded-lg border border-line bg-raised p-4">
            <AnswerText text={agent.answer.response.output.answer} />
            <Bullets title="Still missing" items={agent.answer.response.output.missing} />
            <AnswerMeta a={agent.answer} />
          </div>
        )}
        {sections.map((x, i) =>
          draftable ? (
            <Field key={x.heading} label={x.heading}>
              {(id) => (
                <Textarea
                  id={id}
                  rows={Math.max(3, Math.ceil(x.body.length / 85))}
                  value={x.body}
                  onChange={(e) => {
                    setSections(sections.map((y, j) => (j === i ? { ...y, body: e.target.value } : y)));
                    setDirty(true);
                  }}
                />
              )}
            </Field>
          ) : (
            <section key={x.heading}>
              <h3 className="font-display text-[1.05rem] font-semibold">{x.heading}</h3>
              <p className="mt-1 text-[0.92rem] leading-relaxed whitespace-pre-line text-ink-2">{x.body}</p>
            </section>
          ),
        )}
        {!sections.length && !draftable && <p className="text-sm text-ink-3">No proposal was prepared.</p>}
        {draftable && sections.length > 0 && terms.fee > 0 && !sections.some((x) => x.body.includes(inr(final))) && (
          <Callout tone="amber">The text doesn&apos;t mention the final fee of {inr(final)}. Update the fees section before submitting.</Callout>
        )}
        {sections.length > 0 && (
          <div className="no-print flex flex-wrap items-center gap-2 border-t border-line-2 pt-4">
            {draftable && (
              <>
                <Button onClick={submit}>Submit for review</Button>
                <Button variant="secondary" disabled={!dirty} onClick={save}>
                  Save draft
                </Button>
              </>
            )}
            {edit && p?.status === "Approved" && (
              <Button icon={<Send className="h-4 w-4" />} onClick={() => done(attempt(() => s.sendProposal(p.id)), "Recorded as sent. A follow-up is scheduled")}>
                Record as sent
              </Button>
            )}
            {!draftable && (
              <Button variant="secondary" icon={<Printer className="h-4 w-4" />} onClick={() => window.print()}>
                Print or save as PDF
              </Button>
            )}
            <p className="text-[0.8rem] text-ink-3">{p?.sentAt ? `Sent ${fmtDateTime(p.sentAt)}, ${inrShort(p.fee * (1 - p.discount / 100))}` : p?.status === "Approved" ? `Approved. Email isn't connected, so send it from your mail app first.` : `Prepared for ${ORG.name} by ${userName(s, p?.authorId ?? me.id)}`}</p>
          </div>
        )}
      </div>
    </Card>
  );
}
