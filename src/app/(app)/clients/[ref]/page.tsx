"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Plus, Sparkles } from "lucide-react";
import { SEGMENTS } from "@/lib/catalog";
import { agentAllowed } from "@/lib/ai/agents";
import { can } from "@/lib/rbac";
import { clientHealth, deptName, isLive, similarity } from "@/lib/rules";
import { attempt, useStore } from "@/lib/store";
import type { Org } from "@/lib/types";
import { fmtDate, inrShort, sum } from "@/lib/util";
import { AnswerCard, Thinking, useAgent } from "@/components/assistant";
import { byDue, Facts, LogActivity, NewTask, Person, REF_LINK, TaskList, Timeline, useScope } from "@/components/bits";
import { Guard, NoRecord } from "@/components/shell";
import { Badge, Button, Card, CardHeader, done, EmptyState, Field, Input, Modal, PageHeader, Select, StatusBadge, Textarea, useNow } from "@/components/ui";

export default function ClientPage() {
  return (
    <Guard perm="clients.view" what="clients">
      <Load />
    </Guard>
  );
}
function Load() {
  const { ref } = useParams<{ ref: string }>();
  const { scope } = useScope();
  const o = scope.orgs.find((x) => x.ref === ref);
  return o ? <View key={o.id} o={o} /> : <NoRecord what="client" />;
}

function View({ o }: { o: Org }) {
  const { s, me, scope } = useScope();
  const now = useNow(60_000);
  const [modal, setModal] = useState<"contact" | "edit" | null>(null);
  const view = useStore((x) => x.viewRecord);
  useEffect(() => { view("client", `${o.ref} ${o.name}`); }, [view, o.ref, o.name]);
  const h = clientHealth({ ...s, engagements: scope.engagements, opps: scope.opps }, o, now);
  const contacts = s.contacts.filter((c) => c.orgId === o.id);
  const engagements = scope.engagements.filter((e) => e.orgId === o.id).sort((a, b) => Number(isLive(b)) - Number(isLive(a)) || b.opened.localeCompare(a.opened));
  const opps = scope.opps.filter((x) => x.orgId === o.id).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const edit = can(me, "clients.edit");
  const kinds = { matter: can(me, "matters.edit") && ["LEG", "CMP"].includes(me.dept), mandate: can(me, "mandates.edit") && ["MBK", "TAX"].includes(me.dept) };
  return (
    <>
      <PageHeader
        eyebrow={`${o.ref}, ${o.industry}, ${o.city}`}
        title={o.name}
        actions={
          <>
            <StatusBadge status={o.status} />
            {edit && (
              <Button variant="secondary" onClick={() => setModal("edit")}>
                Edit details
              </Button>
            )}
            {o.status === "Client" && can(me, "engagements.create") && (
              <>
                {kinds.matter && <Open href={`/matters?new=1&client=${o.ref}`}>Open a matter</Open>}
                {kinds.mandate && <Open href={`/mandates?new=1&client=${o.ref}`}>Open a mandate</Open>}
              </>
            )}
          </>
        }
      />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="space-y-5">
          <Card className="p-5">
            <div className="flex flex-wrap items-center gap-4 border-b border-line-2 pb-4">
              <span className="font-display text-4xl font-semibold tabular-nums">{h.score}</span>
              <div>
                <StatusBadge status={h.label} />
                <p className="mt-1 text-[0.86rem] text-ink-2">{h.reasons.join(". ")}.</p>
              </div>
            </div>
            <Facts
              className="mt-4"
              rows={[
                ["Relationship manager", <Person key="p" id={o.rmId} />],
                ["Lead department", deptName(s, o.dept)],
                ["Segment", o.segment],
                ["Client since", o.since ? fmtDate(o.since) : ""],
                ["Renewal", o.renewal ? fmtDate(o.renewal) : "No fixed date"],
                ["Won work", inrShort(sum(opps.filter((x) => x.stage === "Won").map((x) => x.value)))],
                ["Related parties", o.related.length ? <Related key="r" names={o.related} /> : "None recorded"],
                ["Note", o.note],
              ]}
            />
          </Card>
          <Card>
            <CardHeader title="Matters and mandates" />
            {!engagements.length ? (
              <EmptyState title="Nothing you can open" />
            ) : (
              <ul className="divide-y divide-line-2">
                {engagements.map((e) => (
                  <li key={e.id} className="flex items-center gap-3 px-5 py-3">
                    <span className="min-w-0 flex-1">
                      <Link href={`/${e.kind === "matter" ? "matters" : "mandates"}/${e.ref}`} className={REF_LINK}>
                        {e.title}
                      </Link>
                      <span className="block text-[0.8rem] text-ink-3">
                        {e.ref}, {e.area}
                      </span>
                    </span>
                    {e.restricted && <Badge tone="rose">Restricted</Badge>}
                    <StatusBadge status={e.status} />
                  </li>
                ))}
              </ul>
            )}
          </Card>
          {can(me, "opps.view") && (
            <Card>
              <CardHeader title="Opportunities" />
              {!opps.length ? (
                <EmptyState title="No opportunities" />
              ) : (
                <ul className="divide-y divide-line-2">
                  {opps.map((x) => (
                    <li key={x.id} className="flex items-center gap-3 px-5 py-3">
                      <span className="min-w-0 flex-1">
                        <Link href={`/opportunities/${x.ref}`} className={REF_LINK}>
                          {x.name}
                        </Link>
                        <span className="block text-[0.8rem] text-ink-3">
                          {x.ref}, {inrShort(x.value)}
                        </span>
                      </span>
                      <StatusBadge status={x.stage} />
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}
          <Card>
            <CardHeader title="Communication" />
            <div className="space-y-5 p-5">
              {(edit || me.role === "legal" || me.role === "banking") && <LogActivity on="org" onId={o.id} />}
              <Timeline on="org" ids={[o.id]} />
            </div>
          </Card>
        </div>
        <div className="space-y-5">
          {agentAllowed(me, "copilot") && <Assist o={o} edit={edit} />}
          <Card>
            <CardHeader
              title="Contacts"
              action={
                edit ? (
                  <Button size="sm" variant="secondary" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => setModal("contact")}>
                    Add
                  </Button>
                ) : undefined
              }
            />
            <ul className="divide-y divide-line-2">
              {contacts.map((c) => (
                <li key={c.id} className="px-5 py-3 text-[0.87rem]">
                  <p className="flex flex-wrap items-center gap-2 font-semibold">
                    {c.name} {c.authorised && <Badge tone="brand">Can give instructions</Badge>}
                  </p>
                  <p className="text-ink-2">{c.title}</p>
                  <p className="text-[0.82rem] break-words text-ink-3">
                    {c.email} {c.phone}
                  </p>
                </li>
              ))}
              {!contacts.length && <li className="px-5 py-4 text-sm text-ink-3">No contacts yet.</li>}
            </ul>
          </Card>
          <Card>
            <CardHeader title="Follow-ups" action={edit ? <NewTask on="org" onId={o.id} /> : undefined} />
            <TaskList tasks={s.tasks.filter((t) => t.on === "org" && t.onId === o.id).sort(byDue).slice(0, 8)} showOwner />
          </Card>
        </div>
      </div>
      {modal === "contact" && <AddContact o={o} onClose={() => setModal(null)} />}
      {modal === "edit" && <Edit o={o} onClose={() => setModal(null)} />}
    </>
  );
}
const Open = ({ href, children }: { href: string; children: string }) => (
  <Link href={href} className="inline-flex h-10 items-center rounded-lg bg-brand px-4 text-sm font-semibold text-white hover:bg-brand-600">
    {children}
  </Link>
);

function Related({ names }: { names: string[] }) {
  const { scope } = useScope();
  return (
    <>
      {names.map((n, i) => {
        const o = scope.orgs.find((x) => similarity(x.name, n) >= 0.86);
        return (
          <span key={n}>
            {i > 0 && ", "}
            {o ? (
              <Link href={`/clients/${o.ref}`} className="font-semibold text-brand hover:underline">
                {n}
              </Link>
            ) : (
              n
            )}
          </span>
        );
      })}
    </>
  );
}

function Assist({ o, edit }: { o: Org; edit: boolean }) {
  const copilot = useAgent("copilot");
  const follow = useAgent("followup");
  const [last, setLast] = useState<"copilot" | "followup">("copilot");
  const busy = copilot.busy || follow.busy;
  const a = last === "copilot" ? copilot.answer : follow.answer;
  return (
    <Card>
      <CardHeader icon={<Sparkles className="h-4 w-4" />} title="Relationship summary" />
      <div className="space-y-4 p-5">
        <div className="flex flex-wrap gap-2">
          <Button size="sm" disabled={busy} onClick={() => { setLast("copilot"); void copilot.run("Summarise this relationship", { orgId: o.id }); }}>
            Summarise
          </Button>
          {edit && (
            <Button size="sm" variant="secondary" disabled={busy} onClick={() => { setLast("followup"); void follow.run("Draft a check-in message", { orgId: o.id }); }}>
              Draft a check-in
            </Button>
          )}
        </div>
        {busy ? <Thinking text="Reading the history…" /> : a && <AnswerCard a={a} agent={last} on="org" onId={o.id} />}
      </div>
    </Card>
  );
}

function AddContact({ o, onClose }: { o: Org; onClose: () => void }) {
  const s = useStore();
  const [f, setF] = useState({ name: "", title: "", email: "", phone: "", authorised: false });
  return (
    <Modal open onClose={onClose} title="Add a contact" size="sm" footer={<Button onClick={() => done(attempt(() => s.addContact(o.id, f)), "Contact added") && onClose()}>Add contact</Button>}>
      <div className="space-y-4">
        <Field label="Name" required>
          {(id) => <Input id={id} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />}
        </Field>
        <Field label="Job title">{(id) => <Input id={id} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />}</Field>
        <Field label="Email">{(id) => <Input id={id} type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} />}</Field>
        <Field label="Phone">{(id) => <Input id={id} value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} />}</Field>
        <label className="flex items-center gap-2 text-sm text-ink-2">
          <input type="checkbox" checked={f.authorised} onChange={(e) => setF({ ...f, authorised: e.target.checked })} /> Can give the firm instructions
        </label>
      </div>
    </Modal>
  );
}

function Edit({ o, onClose }: { o: Org; onClose: () => void }) {
  const { s, me } = useScope();
  const [f, setF] = useState({ segment: o.segment, renewal: o.renewal ?? "", related: o.related.join(", "), note: o.note, rmId: o.rmId });
  const save = () => {
    const p = { segment: f.segment, renewal: f.renewal || null, related: f.related.split(",").map((x) => x.trim()).filter(Boolean), note: f.note, ...(f.rmId !== o.rmId ? { rmId: f.rmId } : {}) };
    if (done(attempt(() => s.updateOrg(o.id, p)), "Client updated")) onClose();
  };
  return (
    <Modal open onClose={onClose} title={`Edit ${o.name}`} size="sm" footer={<Button onClick={save}>Save</Button>}>
      <div className="space-y-4">
        {can(me, "leads.assign") && (
          <Field label="Relationship manager">
            {(id) => (
              <Select id={id} value={f.rmId} onChange={(e) => setF({ ...f, rmId: e.target.value })}>
                {s.users.filter((u) => u.active && (u.role === "rm" || u.id === o.rmId)).map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
        )}
        <Field label="Segment">
          {(id) => (
            <Select id={id} value={f.segment} onChange={(e) => setF({ ...f, segment: e.target.value })}>
              {SEGMENTS.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Renewal date">{(id) => <Input id={id} type="date" value={f.renewal} onChange={(e) => setF({ ...f, renewal: e.target.value })} />}</Field>
        <Field label="Related parties" hint="Separate names with commas. Conflict checks use this list.">
          {(id) => <Input id={id} value={f.related} onChange={(e) => setF({ ...f, related: e.target.value })} />}
        </Field>
        <Field label="Note">{(id) => <Textarea id={id} value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} />}</Field>
      </div>
    </Modal>
  );
}
