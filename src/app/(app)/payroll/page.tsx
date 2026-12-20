"use client";

import Link from "next/link";
import { useState } from "react";
import { AlertTriangle, CheckCircle2, Download, Send } from "lucide-react";
import { can } from "@/lib/rbac";
import { deptName, openExceptions, userName } from "@/lib/rules";
import { attempt } from "@/lib/store";
import type { Payroll, PayLine } from "@/lib/types";
import { fmtDateTime, inr, inrShort, monthLabel, sum, toCsv, toXlsx, download } from "@/lib/util";
import { Figures, More, Person, useScope, useTab } from "@/components/bits";
import { Payslip } from "@/components/payslip";
import { Guard } from "@/components/shell";
import { Badge, Button, Callout, Card, CardHeader, cx, done, Field, Input, Modal, PageHeader, SearchInput, Select, StatusBadge, Table, Td, Textarea, Th } from "@/components/ui";

export default function PayrollPage() {
  return (
    <Guard perm="payroll.view" what="payroll">
      <PayrollView />
    </Guard>
  );
}

function PayrollView() {
  const { s, me } = useScope();
  const periods = [...s.payrolls].reverse();
  const [ref, setRef] = useTab(periods[0].ref, periods.map((p) => p.ref), "period");
  const p = s.payrolls.find((x) => x.ref === ref)!;
  const prev = s.payrolls[s.payrolls.indexOf(p) - 1];
  const [f, setF] = useState({ q: "", dept: "", only: "" });
  const [max, setMax] = useState(20);
  const [fix, setFix] = useState<PayLine | null>(null);
  const [slip, setSlip] = useState<PayLine | null>(null);
  const prepare = can(me, "payroll.prepare");
  const editable = prepare && ["In preparation", "Returned"].includes(p.status);
  const open = openExceptions(p.lines);
  const net = sum(p.lines.map((l) => l.net));
  const before = prev ? sum(prev.lines.map((l) => l.net)) : null;
  const person = (id: string) => s.users.find((u) => u.id === id)!;
  const approval = s.approvals.find((a) => a.kind === "Payroll" && a.onId === p.id && a.status === "Pending");
  const returned = p.status === "Returned" ? p.log[p.log.length - 1] : null;
  const rows = p.lines.filter((l) => {
    const u = person(l.userId);
    return (!f.q || u.name.toLowerCase().includes(f.q.toLowerCase())) && (!f.dept || u.dept === f.dept) && (!f.only || l.exception);
  }).sort((a, b) => Number(Boolean(b.exception && !b.resolved)) - Number(Boolean(a.exception && !a.resolved)) || person(a.userId).name.localeCompare(person(b.userId).name));
  const out = (kind: "csv" | "xlsx") => {
    const data = p.lines.map((l) => ({ Name: person(l.userId).name, Department: deptName(s, person(l.userId).dept), "Paid days": l.days, "Basic (₹)": l.basic, "Allowances (₹)": l.allowances, "Deductions (₹)": l.deductions, "Net (₹)": l.net }));
    s.log("payroll.export", "payroll", `${p.ref} exported, ${data.length} rows`);
    if (kind === "csv") download(`${p.ref}.csv`, `\uFEFF${toCsv(data)}`);
    else download(`${p.ref}.xlsx`, toXlsx(data, p.ref), "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  };
  return (
    <>
      <PageHeader
        title="Payroll"
        description="One person prepares, another approves, and only then can payslips be released."
        actions={
          <>
            <Select className="w-44" aria-label="Month" value={ref} onChange={(e) => setRef(e.target.value)}>
              {periods.map((x) => (
                <option key={x.id} value={x.ref}>
                  {monthLabel(x.period, true)}
                </option>
              ))}
            </Select>
            {editable && (
              <Button icon={<Send className="h-4 w-4" />} onClick={() => done(attempt(() => s.submitPayroll(p.id)), "Submitted for approval")}>
                Submit for approval
              </Button>
            )}
            {prepare && p.status === "Approved" && (
              <Button icon={<CheckCircle2 className="h-4 w-4" />} onClick={() => done(attempt(() => s.releasePayroll(p.id)), "Payslips released")}>
                Release payslips
              </Button>
            )}
          </>
        }
      />
      <Figures
        items={[
          { label: "Status", value: <StatusBadge status={p.status} className="text-[0.82rem]" /> },
          { label: "People", value: p.lines.length },
          { label: "Net pay", value: inrShort(net), note: before === null ? undefined : `${inrShort(before)} last month` },
          { label: "Deductions", value: inrShort(sum(p.lines.map((l) => l.deductions))) },
          { label: "Open exceptions", value: open.length, alert: open.length > 0 },
        ]}
      />
      {returned && <Callout tone="rose" className="mt-5" title="Sent back by the approver">{returned.text}</Callout>}
      {approval && (
        <Callout tone="amber" className="mt-5" title={`Waiting for ${userName(s, approval.approverId)}`}>
          {approval.approverId === me.id ? (
            <Link href={`/work?tab=approvals&id=${approval.ref}`} className="font-semibold text-brand hover:underline">
              Review and decide
            </Link>
          ) : (
            "Payslips can't be released until payroll is approved."
          )}
        </Callout>
      )}
      {p.lines.some((l) => l.exception) && (
        <Card className="mt-5">
          <CardHeader title="Exceptions" subtitle={open.length ? "Each one needs a check before payroll can be submitted" : "All checked"} />
          <ul className="divide-y divide-line-2">
            {p.lines.filter((l) => l.exception).map((l) => (
              <li key={l.userId} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-5 py-3.5">
                {l.resolved ? <CheckCircle2 className="h-5 w-5 shrink-0 text-mint" /> : <AlertTriangle className="h-5 w-5 shrink-0 text-amber" />}
                <span className="min-w-0 flex-1 text-[0.89rem]">
                  <b className="font-semibold text-ink">{person(l.userId).name}</b>
                  <span className="block text-ink-2">{l.exception}</span>
                  {l.resolved && <span className="block text-[0.82rem] text-ink-3">Checked: {l.resolved}</span>}
                </span>
                <span className="text-[0.88rem] tabular-nums">{inr(l.net)}</span>
                {editable && !l.resolved && (
                  <Button size="sm" variant="secondary" onClick={() => setFix(l)}>
                    Resolve
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Card className="mt-5">
        <div className="flex flex-wrap items-center gap-2 px-4 py-3">
          <SearchInput value={f.q} onChange={(q) => setF({ ...f, q })} placeholder="Name" />
          <Select className="w-52" aria-label="Department" value={f.dept} onChange={(e) => setF({ ...f, dept: e.target.value })}>
            <option value="">All departments</option>
            {s.departments.map((d) => (
              <option key={d.code} value={d.code}>
                {d.name}
              </option>
            ))}
          </Select>
          <div className="ml-auto flex gap-1">
            <Button size="sm" variant="ghost" icon={<Download className="h-3.5 w-3.5" />} onClick={() => out("csv")}>
              CSV
            </Button>
            <Button size="sm" variant="ghost" icon={<Download className="h-3.5 w-3.5" />} onClick={() => out("xlsx")}>
              Excel
            </Button>
          </div>
        </div>
        <Table>
          <thead>
            <tr>
              <Th>Person</Th>
              <Th className="text-right">Days</Th>
              <Th className="text-right">Basic</Th>
              <Th className="text-right">Allowances</Th>
              <Th className="text-right">Deductions</Th>
              <Th className="text-right">Net</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, max).map((l) => (
              <tr key={l.userId} className="hover:bg-paper/60">
                <Td>
                  <Person id={l.userId} sub={deptName(s, person(l.userId).dept)} />
                </Td>
                <Td className={cx("text-right tabular-nums", l.days < 30 && "font-semibold text-amber")}>{l.days}</Td>
                <Td className="text-right tabular-nums">{inr(l.basic)}</Td>
                <Td className="text-right tabular-nums">{inr(l.allowances)}</Td>
                <Td className="text-right tabular-nums">{inr(l.deductions)}</Td>
                <Td className="text-right font-semibold text-ink tabular-nums">{inr(l.net)}</Td>
                <Td className="text-right">
                  {l.exception && !l.resolved ? <Badge tone="amber">Exception</Badge> : <Button size="sm" variant="ghost" onClick={() => setSlip(l)}>Payslip</Button>}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
        <More shown={max} total={rows.length} onMore={() => setMax(max + 50)} />
      </Card>
      <div className="mt-5 grid gap-5 lg:grid-cols-2">
        <Card className="h-fit">
          <CardHeader title="History" />
          <ul className="divide-y divide-line-2">
            {p.log.map((x) => (
              <li key={x.at + x.text} className="px-5 py-3 text-[0.87rem]">
                <span className="text-ink">{x.text}</span>
                <span className="block text-[0.78rem] text-ink-3">
                  {userName(s, x.by)}, {fmtDateTime(x.at)}
                </span>
              </li>
            ))}
            {!p.log.length && <li className="px-5 py-5 text-sm text-ink-3">Nothing has happened yet.</li>}
          </ul>
        </Card>
        <Callout title="Before using these figures to pay people">Tax, provident fund and other statutory rules aren&apos;t calculated here. The deductions are a flat working figure until a payroll provider is connected.</Callout>
      </div>
      {fix && <Resolve p={p} line={fix} onClose={() => setFix(null)} />}
      {slip && <Payslip p={p} line={slip} onClose={() => setSlip(null)} />}
    </>
  );
}

function Resolve({ p, line, onClose }: { p: Payroll; line: PayLine; onClose: () => void }) {
  const { s } = useScope();
  const kind = /attendance/i.test(line.exception!) ? "days" : /allowance/i.test(line.exception!) ? "allowances" : null;
  const prev = s.payrolls[s.payrolls.indexOf(p) - 1]?.lines.find((l) => l.userId === line.userId);
  const [value, setValue] = useState(kind === "days" ? "30" : kind === "allowances" ? String(line.allowances) : "");
  const [note, setNote] = useState("");
  const save = () => {
    const n = Number(value);
    if (kind === "days" && !(n >= 0 && n <= 30)) return done({ ok: false, error: "Paid days must be between 0 and 30" });
    if (kind === "allowances" && !(n >= 0)) return done({ ok: false, error: "Enter the allowance amount" });
    if (done(attempt(() => s.resolveException(p.id, line.userId, note, kind ? { [kind]: n } : undefined)), "Exception resolved")) onClose();
  };
  return (
    <Modal open onClose={onClose} size="sm" title={userName(s, line.userId)} description={line.exception} footer={<Button onClick={save}>Resolve</Button>}>
      <div className="space-y-4">
        {kind && (
          <Field label={kind === "days" ? "Paid days" : "Allowances (₹)"} hint={kind === "allowances" && prev ? `Last month: ${inr(prev.allowances)}` : undefined}>
            {(id) => <Input id={id} type="number" value={value} onChange={(e) => setValue(e.target.value)} />}
          </Field>
        )}
        <Field label="How was this checked?" required>
          {(id) => <Textarea id={id} rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder={kind === "days" ? "Attendance confirmed with the manager" : kind === "allowances" ? "Travel claim checked against receipts" : "Confirmed by phone with the employee"} maxLength={300} />}
        </Field>
      </div>
    </Modal>
  );
}
