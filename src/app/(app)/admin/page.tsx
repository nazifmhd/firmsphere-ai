"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { Check, Download, FileUp, Upload } from "lucide-react";
import { INTEGRATIONS, SOURCES, STAGES } from "@/lib/catalog";
import { can, MATRIX, PERM_GROUPS, PERM_LABEL, ROLE_LABEL, ROLES } from "@/lib/rbac";
import { deptName, userName } from "@/lib/rules";
import { attempt, useStore, type LeadInput } from "@/lib/store";
import type { PipelineConfig, Role, Settings, User } from "@/lib/types";
import { download, fmtDateTime, isoDate, parseTable, toCsv } from "@/lib/util";
import { More, Person, useScope, useTab } from "@/components/bits";
import { Departments } from "@/components/departments";
import { Guard } from "@/components/shell";

const OPEN_STAGES = STAGES.filter((x) => x !== "Won" && x !== "Lost");
import { Badge, Button, Callout, Card, CardHeader, cx, done, EmptyState, Field, Input, Modal, PageHeader, SearchInput, Select, StatusBadge, Table, Tabs, Td, Textarea, Th, toast, useNow } from "@/components/ui";

const TABS = ["users", "roles", "departments", "integrations", "settings", "import", "audit"] as const;

export default function AdminPage() {
  return (
    <Guard perm={["admin.users", "audit.view"]} what="administration">
      <Admin />
    </Guard>
  );
}

function Admin() {
  const { me } = useScope();
  const admin = can(me, "admin.users");
  const [tab, setTab] = useTab(admin ? "users" : "audit", TABS);
  const items = [
    ...(admin ? [{ value: "users" as const, label: "Users" }] : []),
    { value: "roles" as const, label: "Roles" },
    ...(admin ? [{ value: "departments" as const, label: "Departments" }, { value: "integrations" as const, label: "Integrations" }, { value: "settings" as const, label: "Settings" }, { value: "import" as const, label: "Data import" }] : []),
    { value: "audit" as const, label: "Audit history" },
  ];
  const on = items.some((i) => i.value === tab) ? tab : items[0].value;
  return (
    <>
      <PageHeader title="Administration" actions={admin ? <Link href="/work?tab=workflows" className="text-sm font-semibold text-brand hover:underline">Workflow rules</Link> : undefined} />
      <Tabs className="mb-5 w-fit max-w-full" value={on} onChange={setTab} items={items} />
      {on === "users" ? <Users /> : on === "roles" ? <Roles /> : on === "departments" ? <Departments /> : on === "integrations" ? <Integrations /> : on === "settings" ? (
        <div className="space-y-5">
          <SettingsForm />
          <Pipelines />
        </div>
      ) : on === "import" ? <Import /> : <AuditList />}
    </>
  );
}

function Users() {
  const { s } = useScope();
  const [f, setF] = useState({ q: "", role: "", state: "" });
  const [max, setMax] = useState(25);
  const [edit, setEdit] = useState<User | null>(null);
  const rows = s.users.filter((u) => (!f.q || `${u.name} ${u.email}`.toLowerCase().includes(f.q.toLowerCase())) && (!f.role || u.role === f.role) && (!f.state || (f.state === "off" ? !u.active : f.state === "nomfa" ? !u.mfa : u.active))).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2 px-4 py-3">
        <SearchInput value={f.q} onChange={(q) => setF({ ...f, q })} placeholder="Name or email" />
        <Select className="w-60" aria-label="Role" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>
          <option value="">All roles</option>
          {ROLES.map((r) => (
            <option key={r} value={r}>
              {ROLE_LABEL[r]}
            </option>
          ))}
        </Select>
        <Select className="w-44" aria-label="Account" value={f.state} onChange={(e) => setF({ ...f, state: e.target.value })}>
          <option value="">Any account</option>
          <option value="on">Active</option>
          <option value="off">Inactive</option>
          <option value="nomfa">No sign-in code</option>
        </Select>
      </div>
      <Table>
        <thead>
          <tr>
            <Th>User</Th>
            <Th>Role</Th>
            <Th>Department</Th>
            <Th>Sign-in code</Th>
            <Th>Account</Th>
            <Th />
          </tr>
        </thead>
        <tbody>
          {rows.slice(0, max).map((u) => (
            <tr key={u.id} className="hover:bg-paper/60">
              <Td>
                <Person id={u.id} size={28} sub={u.email} />
              </Td>
              <Td>{ROLE_LABEL[u.role]}</Td>
              <Td>{deptName(s, u.dept)}</Td>
              <Td>{u.mfa ? "On" : "Off"}</Td>
              <Td>
                <Badge tone={u.active ? "mint" : "neutral"}>{u.active ? "Active" : "Inactive"}</Badge>
              </Td>
              <Td className="text-right">
                <Button size="sm" variant="ghost" onClick={() => setEdit(u)}>
                  Edit
                </Button>
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
      <More shown={max} total={rows.length} onMore={() => setMax(max + 50)} />
      {edit && <EditUser u={edit} onClose={() => setEdit(null)} />}
    </Card>
  );
}

function EditUser({ u, onClose }: { u: User; onClose: () => void }) {
  const { s } = useScope();
  const [f, setF] = useState({ role: u.role, active: u.active, mfa: u.mfa, managerId: u.managerId });
  const managers = s.users.filter((x) => x.active && x.id !== u.id && (x.id === u.managerId || s.users.some((y) => y.managerId === x.id)));
  const save = () => {
    const changed = Object.fromEntries(Object.entries(f).filter(([k, v]) => u[k as keyof typeof f] !== v));
    if (!Object.keys(changed).length) return onClose();
    if (done(attempt(() => s.updateUser(u.id, changed)), "User updated")) onClose();
  };
  return (
    <Modal open onClose={onClose} title={u.name} description={u.title} size="sm" footer={<Button onClick={save}>Save</Button>}>
      <div className="space-y-4">
        <Field label="Role" hint={`${Object.values(MATRIX).filter((r) => r.includes(f.role)).length} permissions`}>
          {(id) => (
            <Select id={id} value={f.role} onChange={(e) => setF({ ...f, role: e.target.value as Role })}>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABEL[r]}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Reports to">
          {(id) => (
            <Select id={id} value={f.managerId ?? ""} onChange={(e) => setF({ ...f, managerId: e.target.value || null })}>
              <option value="">No one</option>
              {managers.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <label className="flex items-center gap-2.5 text-[0.9rem]">
          <input type="checkbox" checked={f.mfa} onChange={(e) => setF({ ...f, mfa: e.target.checked })} /> Ask for a sign-in code
        </label>
        <label className="flex items-center gap-2.5 text-[0.9rem]">
          <input type="checkbox" checked={f.active} onChange={(e) => setF({ ...f, active: e.target.checked })} /> Account is active
        </label>
      </div>
    </Modal>
  );
}

function Roles() {
  const [role, setRole] = useState<Role>("rm");
  const { s } = useScope();
  return (
    <div className="grid gap-5 lg:grid-cols-[17rem_minmax(0,1fr)]">
      <Card className="h-fit p-2">
        <ul className="grid sm:grid-cols-2 lg:grid-cols-1">
          {ROLES.map((r) => (
            <li key={r}>
              <button onClick={() => setRole(r)} aria-current={r === role} className={cx("flex w-full justify-between gap-3 rounded-lg px-3 py-2 text-left text-[0.88rem]", r === role ? "bg-brand-soft font-semibold text-brand" : "text-ink-2 hover:bg-paper")}>
                {ROLE_LABEL[r]}
                <span className="text-ink-3 tabular-nums">{s.users.filter((u) => u.role === r && u.active).length}</span>
              </button>
            </li>
          ))}
        </ul>
      </Card>
      <Card>
        <CardHeader title={ROLE_LABEL[role]} subtitle="Department, ownership and team membership narrow this further. Restricted engagements open only for their team and the managing partner." />
        <div className="grid gap-x-8 gap-y-6 p-5 md:grid-cols-2">
          {PERM_GROUPS.map((g) => (
            <div key={g.label}>
              <p className="text-[0.88rem] font-semibold text-ink">{g.label}</p>
              <ul className="mt-2 space-y-1.5 text-[0.87rem]">
                {g.perms.map((p) => {
                  const yes = MATRIX[p].includes(role);
                  return (
                    <li key={p} className={cx("flex items-center gap-2", yes ? "text-ink" : "text-ink-3")}>
                      {yes ? <Check className="h-4 w-4 text-mint" aria-label="Allowed" /> : <span className="w-4 text-center" aria-label="Not allowed">–</span>}
                      {PERM_LABEL[p]}
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      </Card>
    </div>
  );
}

function Integrations() {
  return (
    <Card>
      <CardHeader title="Connections to other systems" subtitle="None is connected yet. Each one needs access from the provider and the firm's agreement." />
      <ul className="divide-y divide-line-2">
        {INTEGRATIONS.map((i) => (
          <li key={i.key} className="grid gap-1 px-5 py-4 sm:grid-cols-[13rem_minmax(0,1fr)_auto] sm:items-center sm:gap-5">
            <span className="font-semibold text-ink">{i.name}</span>
            <span className="text-[0.88rem] text-ink-2">
              {i.use}. <span className="text-ink-3">Needs: {i.needs.charAt(0).toLowerCase() + i.needs.slice(1)}.</span>
            </span>
            <Badge>Not connected</Badge>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/** Each sales pipeline: probability per stage, and whether it uses due diligence. */
function Pipelines() {
  const { s } = useScope();
  const [name, setName] = useState<PipelineConfig["name"]>(s.settings.pipelines[0].name);
  const load = (n: PipelineConfig["name"]) => s.settings.pipelines.find((x) => x.name === n)!;
  const [probs, setProbs] = useState<Record<string, string>>(() => Object.fromEntries(OPEN_STAGES.map((st) => [st, String(load(name).probs[st])])));
  const [diligence, setDiligence] = useState(load(name).diligence);
  const [error, setError] = useState<string | null>(null);
  const pick = (n: PipelineConfig["name"]) => {
    const p = load(n);
    setName(n);
    setProbs(Object.fromEntries(OPEN_STAGES.map((st) => [st, String(p.probs[st])])));
    setDiligence(p.diligence);
    setError(null);
  };
  const live = s.opps.filter((o) => o.pipeline === name && o.stage !== "Won" && o.stage !== "Lost").length;
  return (
    <Card className="max-w-3xl">
      <CardHeader title="Sales pipelines" subtitle="Stage probabilities drive the expected value on every forecast" />
      <div className="space-y-5 p-6">
        <Tabs value={name} onChange={pick} items={s.settings.pipelines.map((p) => ({ value: p.name, label: p.name }))} />
        {error && <Callout tone="rose">{error}</Callout>}
        <div className="grid gap-3 sm:grid-cols-2">
          {OPEN_STAGES.map((st) => {
            const off = st === "Due Diligence" && !diligence;
            return (
              <div key={st} className={cx("flex items-center justify-between gap-3 rounded-lg border border-line px-3 py-2", off && "opacity-50")}>
                <label htmlFor={`p-${st}`} className="text-[0.88rem] text-ink">
                  {st}
                </label>
                <span className="flex items-center gap-1.5">
                  <Input id={`p-${st}`} className="w-20 text-right" type="number" min={0} max={99} inputMode="numeric" disabled={off} value={probs[st]} onChange={(e) => setProbs({ ...probs, [st]: e.target.value })} />
                  <span className="text-[0.85rem] text-ink-3">%</span>
                </span>
              </div>
            );
          })}
        </div>
        <label className="flex items-start gap-3">
          <input type="checkbox" className="mt-1" checked={diligence} onChange={(e) => setDiligence(e.target.checked)} />
          <span>
            <span className="block text-[0.9rem] font-medium text-ink">Use the due diligence stage</span>
            <span className="text-[0.82rem] text-ink-3">When it&apos;s off, opportunities go from negotiation straight to won or lost.</span>
          </span>
        </label>
        <div className="flex flex-wrap items-center gap-3">
          <Button
            onClick={() => {
              const r = attempt(() => s.setPipeline(name, { probs: Object.fromEntries(OPEN_STAGES.map((st) => [st, Number(probs[st])])), diligence }));
              if (!r.ok) return setError(r.error);
              setError(null);
              done(r, `${name} pipeline saved`);
            }}
          >
            Save pipeline
          </Button>
          <span className="text-[0.82rem] text-ink-3">
            Saving updates the probability of {live} open {live === 1 ? "opportunity" : "opportunities"}.
          </span>
        </div>
      </div>
    </Card>
  );
}

function SettingsForm() {
  const { s } = useScope();
  const [f, setF] = useState<Settings>(s.settings);
  const discount = s.workflows.find((w) => w.key === "terms.exception")?.param?.value ?? s.settings.discountLimit;
  const check = (k: "requireMfa" | "aiEnabled" | "tourEnabled", label: string, hint: string) => (
    <label className="flex items-start gap-3">
      <input type="checkbox" className="mt-1" checked={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.checked })} />
      <span>
        <span className="block text-[0.9rem] font-medium text-ink">{label}</span>
        <span className="text-[0.82rem] text-ink-3">{hint}</span>
      </span>
    </label>
  );
  const save = () => {
    const changed = Object.fromEntries(Object.entries(f).filter(([k, v]) => s.settings[k as keyof Settings] !== v));
    if (!Object.keys(changed).length) return toast.info("Nothing has changed");
    done(attempt(() => s.updateSettings(changed)), "Settings saved");
  };
  return (
    <Card className="max-w-3xl">
      <div className="space-y-7 p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Firm name">{(id) => <Input id={id} value={f.orgName} onChange={(e) => setF({ ...f, orgName: e.target.value })} maxLength={60} />}</Field>
          <Field label="Main colour">{(id) => <input id={id} type="color" className="h-10 w-20 rounded-lg border border-line bg-field p-1" value={f.primary} onChange={(e) => setF({ ...f, primary: e.target.value })} />}</Field>
          <Field label="Purchase limit for finance (₹)" hint="Anything above goes to the managing partner">
            {(id) => <Input id={id} type="number" value={f.purchaseLimit} onChange={(e) => setF({ ...f, purchaseLimit: Number(e.target.value) })} />}
          </Field>
          <Field label="Sales leaderboard">
            {(id) => (
              <Select id={id} value={f.leaderboards} onChange={(e) => setF({ ...f, leaderboards: e.target.value as Settings["leaderboards"] })}>
                {["Managers only", "Sales team", "Off"].map((x) => (
                  <option key={x}>{x}</option>
                ))}
              </Select>
            )}
          </Field>
        </div>
        <p className="text-[0.86rem] text-ink-2">
          The proposal discount limit is {discount}%. Change it with the{" "}
          <Link href="/work?tab=workflows" className="font-semibold text-brand hover:underline">
            exceptional terms workflow
          </Link>
          .
        </p>
        <div className="space-y-4">
          {check("requireMfa", "Ask for a sign-in code", "Applies to people whose account has codes switched on")}
          {check("aiEnabled", "AI assistants", "Turning this off stops every assistant at once")}
          {check("tourEnabled", "Guided tour", "Shows the tour button at the bottom right")}
        </div>
        <Button onClick={save}>Save settings</Button>
      </div>
    </Card>
  );
}

const COLUMNS = ["Company", "Contact", "Email", "Phone", "City", "Source", "Requirement", "Expected fee"];
const SAMPLE = `Company,Contact,Email,Phone,City,Source,Requirement,Expected fee
Larkmere Foods Ltd.,Ishani Rao,ishani.rao@larkmere.example,+91 22 5550 0211,Mumbai,Partner,"We need a secretarial team for annual filings and board meeting support from April",900000
Corrib Solar Parks,Devesh Anand,devesh@corribsolar.example,+91 80 5550 0212,Bengaluru,Event,"Looking for advice on a rights issue and valuation report before the end of March",6500000
BluePeak Technologies,Nitin Shah,nitin.shah@bluepeak.example,+91 80 5550 0213,Bengaluru,Referral,"Contract review for a new licensing agreement",700000
Ostara Health Labs,Maya Pinto,maya.pinto@ostara.example,+91 11 5550 0214,New Delhi,Campaign,"Data protection policy and employment agreements for 80 people by June",1200000
,Rohit Sen,,,Mumbai,Website,"Please call me",
Fenwick Auto Components,Sarita Iyer,sarita@fenwickauto.example,+91 22 5550 0216,Mumbai,Referral,"Due diligence on an acquisition of a supplier within two months",4800000`;

function Import() {
  const { s } = useScope();
  const [text, setText] = useState("");
  const [name, setName] = useState("Pasted sheet");
  const [result, setResult] = useState<{ key: string; duplicates: number } | null>(null);
  const table = useMemo(() => (text.trim() ? parseTable(text) : []), [text]);
  const heads = table[0] ?? [];
  const [map, setMap] = useState<Record<string, number>>({});
  const auto = (c: string) => heads.findIndex((h) => h.toLowerCase().replace(/[^a-z]/g, "").startsWith(c.toLowerCase().replace(/[^a-z]/g, "").slice(0, 6)));
  const col = (c: string) => map[c] ?? auto(c);
  const read = (): { rows: LeadInput[]; invalid: number } => {
    const rows: LeadInput[] = [];
    let invalid = 0;
    for (const r of table.slice(1)) {
      const v = (c: string) => (col(c) >= 0 ? (r[col(c)] ?? "") : "");
      if (!v("Company") || (!v("Email") && !v("Phone"))) {
        invalid++;
        continue;
      }
      const src = SOURCES.find((x) => x.toLowerCase() === v("Source").toLowerCase()) ?? "Partner";
      rows.push({ company: v("Company"), contact: v("Contact"), email: v("Email"), phone: v("Phone"), city: v("City"), source: src, requirement: v("Requirement") || "No requirement recorded in the imported file.", value: Number(v("Expected fee").replace(/[^\d.]/g, "")) || 0 });
    }
    return { rows, invalid };
  };
  const key = `${text}|${JSON.stringify(map)}`;
  const run = (commit: boolean) => {
    const { rows, invalid } = read();
    if (!rows.length) return toast.error("No complete rows were found. Check the column matching");
    const r = attempt(() => s.importLeads(name, rows, invalid, commit));
    if (done(r, r.ok ? (commit ? `${r.value.imported} leads added` : "Trial finished. Nothing was added") : undefined)) {
      setResult(commit ? null : { key, duplicates: r.value.duplicates });
      if (commit) setText("");
    }
  };
  const p = read();
  const tried = result?.key === key;
  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
      <Card>
        <CardHeader
          title="Import leads"
          subtitle="Run a trial first. It counts duplicates and incomplete rows without adding anything."
          action={
            <Button size="sm" variant="secondary" onClick={() => { setText(SAMPLE); setName("Legacy contact sheet"); setMap({}); }}>
              Use the sample sheet
            </Button>
          }
        />
        <div className="space-y-5 p-5">
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex h-10 cursor-pointer items-center gap-2 rounded-lg border border-line bg-raised px-4 text-sm font-semibold hover:bg-paper-2">
              <FileUp className="h-4 w-4" /> Choose a CSV file
              <input
                type="file"
                accept=".csv,.txt,text/csv"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  if (file.size > 500_000) return toast.error("Choose a file under 500 KB");
                  void file.text().then((t) => { setText(t.replace(/^\uFEFF/, "")); setName(file.name); setMap({}); });
                }}
              />
            </label>
            <span className="text-[0.84rem] text-ink-3">or paste rows from a spreadsheet</span>
          </div>
          <Textarea rows={7} value={text} onChange={(e) => setText(e.target.value)} aria-label="Rows to import" placeholder={COLUMNS.join(", ")} className="font-mono text-[0.8rem]" />
          {table.length > 1 && (
            <>
              <div>
                <p className="text-[0.86rem] font-semibold text-ink">Match the columns</p>
                <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {COLUMNS.map((c) => (
                    <Field key={c} label={c}>
                      {(id) => (
                        <Select id={id} value={col(c)} onChange={(e) => setMap({ ...map, [c]: Number(e.target.value) })}>
                          <option value={-1}>Not in the file</option>
                          {heads.map((h, i) => (
                            <option key={i} value={i}>
                              {h || `Column ${i + 1}`}
                            </option>
                          ))}
                        </Select>
                      )}
                    </Field>
                  ))}
                </div>
              </div>
              <Callout tone={tried ? "mint" : "brand"} title={`${table.length - 1} rows read`}>
                {p.rows.length} complete, {p.invalid} without a company or contact details.{tried && ` ${result!.duplicates} already exist. ${p.rows.length - result!.duplicates} can be added.`}
              </Callout>
              <div className="flex gap-2">
                <Button variant={tried ? "secondary" : "primary"} onClick={() => run(false)}>
                  Run a trial
                </Button>
                <Button icon={<Upload className="h-4 w-4" />} disabled={!tried || p.rows.length === result!.duplicates} onClick={() => run(true)}>
                  Add {tried ? p.rows.length - result!.duplicates : ""} leads
                </Button>
              </div>
            </>
          )}
        </div>
      </Card>
      <Card className="h-fit">
        <CardHeader title="Earlier imports" />
        {!s.imports.length ? (
          <EmptyState title="No imports yet" />
        ) : (
          <ul className="divide-y divide-line-2">
            {s.imports.slice(0, 10).map((b) => (
              <li key={b.id} className="px-5 py-3.5 text-[0.87rem]">
                <span className="flex items-center justify-between gap-3">
                  <b className="font-semibold text-ink">{b.source}</b>
                  <StatusBadge status={b.status} />
                </span>
                <span className="block text-ink-2">
                  {b.rows} rows, {b.status === "Imported" ? `${b.imported} added, ` : ""}
                  {b.duplicates} duplicates, {b.invalid} incomplete
                </span>
                <span className="text-[0.78rem] text-ink-3">
                  {userName(s, b.by)}, {fmtDateTime(b.createdAt)}
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

const ACTION: Record<string, string> = { "access.denied": "Blocked access", "rule.blocked": "Blocked by a rule", "auth.login": "Signed in", "ai.run": "AI answer", "ai.outcome": "AI suggestion decided", "record.viewed": "Record opened" };
const label = (a: string) => ACTION[a] ?? a.replace(/[._]/g, " ").replace(/^./, (x) => x.toUpperCase());

function AuditList() {
  const { s, me } = useScope();
  const now = useNow(60_000);
  const log = useStore((x) => x.log);
  useEffect(() => { log("audit.view", "audit", "Audit history opened"); }, [log]);
  const [f, setF] = useState({ q: "", kind: "", who: "" });
  const [max, setMax] = useState(40);
  const kinds = [...new Set(s.audit.map((a) => a.action.split(".")[0]))].sort();
  const people = useMemo(() => [...new Set(s.audit.map((a) => a.by).filter((x): x is string => Boolean(x)))].map((id) => ({ id, name: userName(s, id) })).sort((a, b) => a.name.localeCompare(b.name)), [s]);
  const rows = s.audit.filter((a) => (!f.kind || (f.kind === "blocked" ? ["access.denied", "rule.blocked"].includes(a.action) : a.action.startsWith(`${f.kind}.`))) && (!f.who || a.by === f.who) && (!f.q || `${a.detail} ${label(a.action)}`.toLowerCase().includes(f.q.toLowerCase())));
  const out = () => {
    download(`audit-${isoDate(now)}.csv`, `\uFEFF${toCsv(rows.map((a) => ({ When: a.createdAt, Who: a.by ? userName(s, a.by) : "System", Action: a.action, Detail: a.detail })))}`);
    s.log("audit.export", "audit", `${rows.length} entries exported by ${me.name}`);
  };
  return (
    <Card>
      <div className="flex flex-wrap items-center gap-2 px-4 py-3">
        <SearchInput value={f.q} onChange={(q) => setF({ ...f, q })} placeholder="Search the history" />
        <Select className="w-48" aria-label="Kind" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>
          <option value="">Everything</option>
          <option value="blocked">Blocked attempts</option>
          {kinds.map((k) => (
            <option key={k} value={k}>
              {{ ai: "AI", auth: "Sign-in", opp: "Opportunities", org: "Clients", data: "Data import", rule: "Rules", doc: "Documents" }[k] ?? k.charAt(0).toUpperCase() + k.slice(1)}
            </option>
          ))}
        </Select>
        <Select className="w-48" aria-label="Person" value={f.who} onChange={(e) => setF({ ...f, who: e.target.value })}>
          <option value="">Everyone</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
        <Button size="sm" variant="ghost" className="ml-auto" icon={<Download className="h-3.5 w-3.5" />} onClick={out}>
          Export
        </Button>
      </div>
      {!rows.length ? (
        <EmptyState title="Nothing matches" />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>When</Th>
              <Th>Who</Th>
              <Th>What happened</Th>
              <Th>Detail</Th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, max).map((a) => (
              <tr key={a.id}>
                <Td className="whitespace-nowrap tabular-nums">{fmtDateTime(a.createdAt)}</Td>
                <Td>{a.by ? userName(s, a.by) : "System"}</Td>
                <Td className={cx("whitespace-nowrap", /denied|blocked/.test(a.action) ? "font-semibold text-rose" : "text-ink")}>{label(a.action)}</Td>
                <Td>{a.detail}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <More shown={max} total={rows.length} onMore={() => setMax(max + 100)} />
    </Card>
  );
}
