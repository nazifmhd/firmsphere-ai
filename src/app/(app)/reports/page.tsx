"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { Download, FileSpreadsheet, Printer, Save, Trash2 } from "lucide-react";
import { PRACTICE_AREAS, SERVICES, TRANSACTION_TYPES } from "@/lib/catalog";
import { buildReport, reportsFor, showCell, type Filters, type ReportKey } from "@/lib/reports";
import { userName } from "@/lib/rules";
import { attempt } from "@/lib/store";
import type { SavedReport } from "@/lib/types";
import { download, fmtDateTime, isoDate, toCsv, toXlsx } from "@/lib/util";
import { Figures, Freshness, More, REF_LINK, useScope } from "@/components/bits";
import { Guard } from "@/components/shell";
import { Badge, Button, Card, CardHeader, cx, done, EmptyState, Field, Input, Modal, PageHeader, Select, Table, Tabs, Td, Th, toast, useNow } from "@/components/ui";

export default function ReportsPage() {
  return (
    <Guard perm="reports.view" what="reports">
      <Reports />
    </Guard>
  );
}

const RANGES = [["30", "Last 30 days"], ["90", "Last 90 days"], ["365", "Last 12 months"], ["all", "All time"]];
const BLANK: Filters = { range: "90", dept: "", owner: "", service: "", status: "" };

function Reports() {
  const { s, me, scope } = useScope();
  const now = useNow(60_000);
  const router = useRouter();
  const params = useSearchParams();
  const defs = reportsFor(me);
  const def = defs.find((d) => d.key === params.get("tab")) ?? defs.find((d) => d.key === "sales") ?? defs[0];
  const f: Filters = { range: params.get("range") ?? BLANK.range, dept: params.get("dept") ?? "", owner: params.get("owner") ?? "", service: params.get("service") ?? "", status: params.get("status") ?? "" };
  const go = (tab: ReportKey, next: Filters) => {
    const q = new URLSearchParams({ tab, ...Object.fromEntries(Object.entries(next).filter(([k, v]) => v && v !== BLANK[k as keyof Filters])) });
    router.replace(`/reports?${q}`, { scroll: false });
  };
  const set = (p: Partial<Filters>) => go(def.key, { ...f, ...p });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const r = useMemo(() => buildReport(s, me, scope, def.key, f, now), [s, me, scope, def.key, params, now]);
  const [max, setMax] = useState(25);
  const [save, setSave] = useState(false);
  const heads = Object.keys(r.rows[0]?.row ?? {});
  const top = Math.max(1, ...r.breakdown.items.map((i) => i.value));
  const fmt = r.breakdown.format ?? String;
  const owners = def.key === "leads" || def.key === "sales" ? s.users.filter((u) => ["rm", "sales"].includes(u.role) && (scope.opps.some((o) => o.ownerId === u.id) || scope.leads.some((l) => l.ownerId === u.id))) : s.users.filter((u) => scope.engagements.some((e) => e.leadId === u.id));
  const services = def.key === "legal" ? PRACTICE_AREAS : def.key === "banking" ? TRANSACTION_TYPES : SERVICES;
  const saved = s.reports.filter((x) => x.by === me.id && defs.some((d) => d.key === x.tab));

  const out = (kind: "CSV" | "Excel" | "PDF") => {
    if (!r.rows.length) return toast.error("There's nothing to export with these filters");
    const name = `${def.label.toLowerCase().replace(/\s+/g, "-")}-${isoDate(now)}`;
    s.log("report.export", "report", `${def.label} report, ${r.rows.length} rows, ${kind}`);
    if (kind === "CSV") download(`${name}.csv`, `\uFEFF${toCsv(r.rows.map((x) => x.row))}`);
    else if (kind === "Excel") download(`${name}.xlsx`, toXlsx(r.rows.map((x) => x.row), def.label), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    else {
      setMax(r.rows.length);
      setTimeout(() => window.print(), 250);
      return;
    }
    toast.success(`${r.rows.length} rows exported`);
  };
  return (
    <>
      <PageHeader
        title="Reports & analytics"
        description="Live from the workspace. You see only records your role can open."
        actions={
          <div className="no-print flex flex-wrap gap-2">
            <Button variant="secondary" icon={<Save className="h-4 w-4" />} onClick={() => setSave(true)}>
              Save
            </Button>
            <Button variant="secondary" icon={<Printer className="h-4 w-4" />} onClick={() => out("PDF")}>
              PDF
            </Button>
            <Button variant="secondary" icon={<Download className="h-4 w-4" />} onClick={() => out("CSV")}>
              CSV
            </Button>
            <Button icon={<FileSpreadsheet className="h-4 w-4" />} onClick={() => out("Excel")}>
              Excel
            </Button>
          </div>
        }
      />
      <Freshness className="no-print -mt-3 mb-4" />
      <Tabs className="no-print mb-4 w-fit max-w-full" value={def.key} onChange={(t) => { setMax(25); go(t, { ...BLANK, range: f.range }); }} items={defs.map((d) => ({ value: d.key, label: d.label }))} />
      <div className="no-print mb-5 flex flex-wrap gap-2">
        {def.uses.includes("range") && (
          <Select className="w-44" aria-label="Period" value={f.range} onChange={(e) => set({ range: e.target.value })}>
            {RANGES.map(([v, l]) => (
              <option key={v} value={v}>
                {l}
              </option>
            ))}
          </Select>
        )}
        {def.uses.includes("dept") && (
          <Select className="w-52" aria-label="Department" value={f.dept} onChange={(e) => set({ dept: e.target.value })}>
            <option value="">All departments</option>
            {s.departments.filter((d) => !["leads", "sales"].includes(def.key) || d.practice).map((d) => (
              <option key={d.code} value={d.code}>
                {d.name}
              </option>
            ))}
          </Select>
        )}
        {def.uses.includes("owner") && (
          <Select className="w-48" aria-label="Person" value={f.owner} onChange={(e) => set({ owner: e.target.value })}>
            <option value="">Everyone</option>
            {owners.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </Select>
        )}
        {def.uses.includes("service") && (
          <Select className="w-52" aria-label="Service" value={f.service} onChange={(e) => set({ service: e.target.value })}>
            <option value="">All services</option>
            {services.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </Select>
        )}
        {def.uses.includes("status") && (
          <Select className="w-48" aria-label="Status" value={f.status} onChange={(e) => set({ status: e.target.value })}>
            <option value="">Any status</option>
            {r.statuses.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </Select>
        )}
        {JSON.stringify(f) !== JSON.stringify(BLANK) && (
          <Button variant="ghost" onClick={() => go(def.key, BLANK)}>
            Clear filters
          </Button>
        )}
      </div>
      <h2 className="print-only mb-3 text-lg font-semibold">{def.label} report</h2>
      <Figures items={r.figures} />
      <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,3fr)]">
        <div className="space-y-5">
          <Card>
            <CardHeader title={r.breakdown.title} />
            {!r.breakdown.items.length ? (
              <EmptyState title="Nothing to show" />
            ) : (
              <ul className="space-y-3 p-5">
                {r.breakdown.items.slice(0, 10).map((i) => (
                  <li key={i.label}>
                    <div className="flex justify-between gap-3 text-[0.85rem]">
                      <span className="text-ink-2">{i.label}</span>
                      <span className="font-semibold text-ink tabular-nums">{fmt(i.value)}</span>
                    </div>
                    <span className="mt-1 block h-2 rounded-full bg-paper-2">
                      <span className="block h-full rounded-full bg-brand" style={{ width: `${(i.value / top) * 100}%` }} />
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </Card>
          <Saved list={saved} />
        </div>
        <Card className="min-w-0">
          {!r.rows.length ? (
            <EmptyState title="No records match these filters" />
          ) : (
            <Table>
              <thead>
                <tr>
                  {heads.map((h) => (
                    <Th key={h} className={typeof r.rows[0].row[h] === "number" ? "text-right" : ""}>
                      {h}
                    </Th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {r.rows.slice(0, max).map((x, i) => (
                  <tr key={i} className="hover:bg-paper/60">
                    {heads.map((h, j) => (
                      <Td key={h} className={cx("text-[0.85rem]", typeof x.row[h] === "number" && "text-right whitespace-nowrap tabular-nums")}>
                        {j === 0 && x.href ? (
                          <Link href={x.href} className={cx(REF_LINK, "whitespace-nowrap")}>
                            {x.row[h]}
                          </Link>
                        ) : (
                          showCell(h, x.row[h])
                        )}
                      </Td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </Table>
          )}
          <div className="no-print">
            <More shown={max} total={r.rows.length} onMore={() => setMax(max + 50)} />
          </div>
          <p className="print-only p-4 text-xs">
            {s.settings.orgName}. Prepared by {userName(s, me.id)}, {fmtDateTime(now.toISOString())}.
          </p>
        </Card>
      </div>
      {save && <SaveReport tab={def.key} query={params.toString().replace(/^tab=[^&]*&?/, "")} onClose={() => setSave(false)} />}
    </>
  );
}

function Saved({ list }: { list: SavedReport[] }) {
  const { s } = useScope();
  return (
    <Card className="no-print">
      <CardHeader title="Saved reports" subtitle="Reports open with current data" />
      {!list.length ? (
        <p className="px-5 py-5 text-sm text-ink-3">Save a set of filters to open it again later.</p>
      ) : (
        <ul className="divide-y divide-line-2">
          {list.map((x) => (
            <li key={x.id} className="flex items-center gap-2 px-5 py-3">
              <Link href={`/reports?tab=${x.tab}&${x.query}`} className={cx(REF_LINK, "min-w-0 flex-1 text-[0.88rem]")}>
                {x.name}
              </Link>
              {x.schedule !== "None" && <Badge>{x.schedule}</Badge>}
              <button className="rounded p-1.5 text-ink-3 hover:text-rose" aria-label={`Delete ${x.name}`} onClick={() => done(attempt(() => s.deleteReport(x.id)), "Saved report deleted")}>
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function SaveReport({ tab, query, onClose }: { tab: string; query: string; onClose: () => void }) {
  const { s } = useScope();
  const [name, setName] = useState("");
  const [schedule, setSchedule] = useState<SavedReport["schedule"]>("None");
  return (
    <Modal open onClose={onClose} size="sm" title="Save this report" footer={<Button onClick={() => done(attempt(() => s.saveReport({ name, tab, query, schedule })), "Report saved") && onClose()}>Save</Button>}>
      <div className="space-y-4">
        <Field label="Name" required>
          {(id) => <Input id={id} value={name} onChange={(e) => setName(e.target.value)} maxLength={60} />}
        </Field>
        <Field label="Schedule" hint="Scheduled delivery by email starts once the firm's mail service is connected.">
          {(id) => (
            <Select id={id} value={schedule} onChange={(e) => setSchedule(e.target.value as SavedReport["schedule"])}>
              {["None", "Weekly", "Monthly"].map((x) => (
                <option key={x}>{x}</option>
              ))}
            </Select>
          )}
        </Field>
      </div>
    </Modal>
  );
}
