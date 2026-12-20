"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { BookmarkPlus, Plus, Upload } from "lucide-react";
import { CAMPAIGNS, ENQUIRY_EXAMPLE, LEAD_STATUSES, SERVICES, SOURCES } from "@/lib/catalog";
import { can } from "@/lib/rbac";
import { findDuplicates, isOpenLead, leadScore, ownersFor, type DuplicateHit } from "@/lib/rules";
import { attempt, useStore, type LeadInput } from "@/lib/store";
import type { Service } from "@/lib/types";
import { fmtDate, inrShort, isoDate, relTime } from "@/lib/util";
import { More, Person, REF_LINK, useScope } from "@/components/bits";
import { Guard } from "@/components/shell";
import { Button, Callout, Card, cx, done, EmptyState, Field, Input, Modal, PageHeader, SearchInput, Select, StatusBadge, Table, Td, Textarea, Th, toast, useNow } from "@/components/ui";

const VIEWS = { mine: "My open leads", review: "Needs review", due: "Follow-up due", high: "High value", all: "All leads" } as const;
type View = keyof typeof VIEWS;
const NONE = { q: "", status: "", source: "", service: "", owner: "" };
type Filter = typeof NONE;

export default function LeadsPage() {
  return (
    <Guard perm="leads.view" what="leads">
      <Leads />
    </Guard>
  );
}

function Leads() {
  const { s, me, scope } = useScope();
  const now = useNow(60_000);
  const params = useSearchParams();
  const router = useRouter();
  const owns = me.role === "rm" || me.role === "sales";
  const [view, setView] = useState<View>(owns ? "mine" : "all");
  const [f, setF] = useState<Filter>(NONE);
  const [max, setMax] = useState(25);
  const [saved, setSaved] = useState<(Filter & { name: string })[]>([]);
  const key = `firmsphere-views-${me.id}`;
  const today = isoDate(now);
  useEffect(() => {
    try {
      setSaved(JSON.parse(localStorage.getItem(key) ?? "[]"));
    } catch {
      setSaved([]);
    }
  }, [key]);
  const keep = (next: (Filter & { name: string })[]) => {
    setSaved(next);
    try {
      localStorage.setItem(key, JSON.stringify(next));
    } catch {
      /* the view lasts for this visit */
    }
  };
  const list = useMemo(
    () =>
      scope.leads
        .filter((l) => (view === "mine" ? l.ownerId === me.id && isOpenLead(l) : view === "review" ? l.status === "New" || l.status === "Unreviewed" : view === "due" ? isOpenLead(l) && l.nextFollowUp !== null && l.nextFollowUp <= today : view === "high" ? isOpenLead(l) && l.value >= 4_000_000 : true))
        .filter((l) => (!f.q || `${l.company} ${l.ref} ${l.contact} ${l.email}`.toLowerCase().includes(f.q.toLowerCase())) && (!f.status || l.status === f.status) && (!f.source || l.source === f.source) && (!f.service || l.service === f.service) && (!f.owner || l.ownerId === f.owner))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [scope.leads, view, f, me.id, today],
  );
  const filtered = Object.values(f).some(Boolean);
  const creating = params.get("new") === "1" && can(me, "leads.edit");
  return (
    <>
      <PageHeader
        title="Leads"
        description="Every enquiry, its owner and the next follow-up."
        actions={
          <>
            {can(me, "admin.import") && (
              <Link href="/admin?tab=import" className="inline-flex h-10 items-center gap-2 rounded-lg border border-line bg-raised px-4 text-sm font-semibold hover:bg-paper-2">
                <Upload className="h-4 w-4" /> Import
              </Link>
            )}
            {can(me, "leads.edit") && (
              <Button icon={<Plus className="h-4 w-4" />} onClick={() => router.replace("/leads?new=1")}>
                New lead
              </Button>
            )}
          </>
        }
      />
      <Card>
        <div className="no-scrollbar flex gap-1 overflow-x-auto border-b border-line-2 px-4 pt-3" role="tablist">
          {(Object.keys(VIEWS) as View[])
            .filter((v) => v !== "mine" || owns)
            .map((v) => (
              <button
                key={v}
                role="tab"
                aria-selected={view === v}
                onClick={() => {
                  setView(v);
                  setMax(25);
                }}
                className={cx("border-b-2 px-3 pb-2.5 text-[0.87rem] font-medium whitespace-nowrap", view === v ? "border-brand text-ink" : "border-transparent text-ink-3 hover:text-ink")}
              >
                {VIEWS[v]}
              </button>
            ))}
        </div>
        <div className="flex flex-wrap items-center gap-2 px-4 py-3">
          <SearchInput value={f.q} onChange={(q) => setF({ ...f, q })} placeholder="Company, contact or reference" />
          <Pick label="Status" value={f.status} options={LEAD_STATUSES} onChange={(status) => setF({ ...f, status })} />
          <Pick label="Source" value={f.source} options={SOURCES} onChange={(source) => setF({ ...f, source })} />
          <Pick label="Service" value={f.service} options={SERVICES} onChange={(service) => setF({ ...f, service })} />
          {!owns && (
            <Select className="w-44" aria-label="Owner" value={f.owner} onChange={(e) => setF({ ...f, owner: e.target.value })}>
              <option value="">Any owner</option>
              {ownersFor(s).map((u) => (
                <option key={u.id} value={u.id}>
                  {u.name}
                </option>
              ))}
            </Select>
          )}
          {filtered && (
            <>
              <Button
                size="sm"
                variant="ghost"
                icon={<BookmarkPlus className="h-3.5 w-3.5" />}
                onClick={() => {
                  keep([...saved, { ...f, name: [f.q, f.status, f.source, f.service].filter(Boolean).join(", ") || "Owner view" }].slice(-6));
                  toast.success("View saved");
                }}
              >
                Save view
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setF(NONE)}>
                Clear
              </Button>
            </>
          )}
        </div>
        {saved.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 px-4 pb-3 text-[0.8rem]">
            <span className="text-ink-3">Saved views</span>
            {saved.map((v, i) => (
              <span key={i} className="inline-flex items-center rounded-md bg-paper-2">
                <button className="px-2 py-1 font-medium text-ink-2 hover:text-brand" onClick={() => setF({ q: v.q, status: v.status, source: v.source, service: v.service, owner: v.owner })}>
                  {v.name}
                </button>
                <button className="px-1.5 py-1 text-ink-3 hover:text-rose" aria-label={`Remove ${v.name}`} onClick={() => keep(saved.filter((_, j) => j !== i))}>
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
        {!list.length ? (
          <EmptyState title="No leads match" body="Change the view or clear a filter." />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Company</Th>
                <Th>Service</Th>
                <Th>Status</Th>
                <Th className="text-right">Expected fee</Th>
                <Th className="text-right">Score</Th>
                <Th>Owner</Th>
                <Th>Follow-up</Th>
              </tr>
            </thead>
            <tbody>
              {list.slice(0, max).map((l) => (
                <tr key={l.id} className="hover:bg-paper/60">
                  <Td>
                    <Link href={`/leads/${l.ref}`} className={REF_LINK}>
                      {l.company}
                    </Link>
                    <p className="text-[0.78rem] text-ink-3">
                      {l.ref}, {l.source.toLowerCase()}, {relTime(l.createdAt)}
                    </p>
                  </Td>
                  <Td>{l.service ?? "Not set"}</Td>
                  <Td>
                    <StatusBadge status={l.status} />
                  </Td>
                  <Td className="text-right tabular-nums">{l.value ? inrShort(l.value) : "Not set"}</Td>
                  <Td className="text-right tabular-nums">{leadScore(l, now).total}</Td>
                  <Td>
                    <Person id={l.ownerId} />
                  </Td>
                  <Td className={cx("whitespace-nowrap", l.nextFollowUp && l.nextFollowUp < today && "font-semibold text-rose")}>{l.nextFollowUp ? fmtDate(l.nextFollowUp, { day: "numeric", month: "short" }) : "None"}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
        <More shown={max} total={list.length} onMore={() => setMax(max + 50)} />
      </Card>
      {creating && <NewLead example={params.get("example") === "1"} company={params.get("company") ?? ""} onClose={() => router.replace("/leads")} />}
    </>
  );
}

function Pick({ label, value, options, onChange }: { label: string; value: string; options: readonly string[]; onChange: (v: string) => void }) {
  return (
    <Select className="w-40" aria-label={label} value={value} onChange={(e) => onChange(e.target.value)}>
      <option value="">Any {label.toLowerCase()}</option>
      {options.map((x) => (
        <option key={x}>{x}</option>
      ))}
    </Select>
  );
}

function NewLead({ example, company, onClose }: { example: boolean; company: string; onClose: () => void }) {
  const s = useStore();
  const router = useRouter();
  const [f, setF] = useState(() => ({ company, contact: "", email: "", phone: "", city: "Mumbai", source: "Website" as string, requirement: "", value: 0, campaign: "", referrer: "", service: "", ...(example ? ENQUIRY_EXAMPLE : {}) }));
  const [error, setError] = useState<string | null>(null);
  const [hits, setHits] = useState<DuplicateHit[]>([]);
  const set = (p: Partial<typeof f>) => {
    setF((x) => ({ ...x, ...p }));
    setHits([]);
    setError(null);
  };
  const save = (allowDuplicate: boolean) => {
    const input: LeadInput = { ...f, campaign: f.campaign || null, referrer: f.referrer || null, service: (f.service || null) as Service | null };
    const r = attempt(() => s.createLead(input, { allowDuplicate }));
    if (done(r, r.ok ? `${r.value} created and assigned` : undefined)) {
      router.push(`/leads/${r.value}`);
      return;
    }
    if (!r.ok) {
      setHits(/matches/.test(r.error) ? findDuplicates(s, input) : []);
      setError(r.error);
    }
  };
  return (
    <Modal
      open
      onClose={onClose}
      title="New lead"
      description="Duplicates are checked before anything is saved."
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          {hits.length > 0 && (
            <Button variant="danger" onClick={() => save(true)}>
              Save as a separate enquiry
            </Button>
          )}
          <Button onClick={() => save(false)}>Save lead</Button>
        </>
      }
    >
      {error && (
        <Callout tone={hits.length ? "amber" : "rose"} title={hits.length ? "You may already have this one" : undefined} className="mb-4">
          {hits.length
            ? hits.map((h) => (
                <p key={h.kind + h.id}>
                  <Link className="font-semibold underline" href={h.kind === "lead" ? `/leads/${h.ref}` : `/clients/${h.ref}`}>
                    {h.name} ({h.ref})
                  </Link>
                  : {h.reason.toLowerCase()}
                </p>
              ))
            : error}
        </Callout>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Company" required>
          {(id) => <Input id={id} value={f.company} onChange={(e) => set({ company: e.target.value })} />}
        </Field>
        <Field label="Contact person">{(id) => <Input id={id} value={f.contact} onChange={(e) => set({ contact: e.target.value })} />}</Field>
        <Field label="Email" hint="An email address or a phone number is needed">
          {(id) => <Input id={id} type="email" value={f.email} onChange={(e) => set({ email: e.target.value })} />}
        </Field>
        <Field label="Phone">{(id) => <Input id={id} value={f.phone} onChange={(e) => set({ phone: e.target.value })} />}</Field>
        <Field label="Source">
          {(id) => (
            <Select id={id} value={f.source} onChange={(e) => set({ source: e.target.value })}>
              {SOURCES.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </Select>
          )}
        </Field>
        {f.source === "Campaign" ? (
          <Field label="Campaign">
            {(id) => (
              <Select id={id} value={f.campaign} onChange={(e) => set({ campaign: e.target.value })}>
                <option value="">Choose</option>
                {CAMPAIGNS.map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </Select>
            )}
          </Field>
        ) : f.source === "Referral" ? (
          <Field label="Referred by">{(id) => <Input id={id} value={f.referrer} onChange={(e) => set({ referrer: e.target.value })} />}</Field>
        ) : (
          <Field label="City">{(id) => <Input id={id} value={f.city} onChange={(e) => set({ city: e.target.value })} />}</Field>
        )}
        <Field label="Service interest">
          {(id) => (
            <Select id={id} value={f.service} onChange={(e) => set({ service: e.target.value })}>
              <option value="">Work it out from the requirement</option>
              {SERVICES.map((x) => (
                <option key={x}>{x}</option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Expected fee (₹)">{(id) => <Input id={id} type="number" min={0} step={50000} value={f.value || ""} onChange={(e) => set({ value: Number(e.target.value) })} />}</Field>
        <Field label="Requirement" required className="sm:col-span-2">
          {(id) => <Textarea id={id} rows={4} value={f.requirement} onChange={(e) => set({ requirement: e.target.value })} maxLength={1200} />}
        </Field>
      </div>
    </Modal>
  );
}
