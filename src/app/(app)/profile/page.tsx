"use client";

import Link from "next/link";
import { useState } from "react";
import { can, ROLE_LABEL } from "@/lib/rbac";
import { deptName } from "@/lib/rules";
import { attempt } from "@/lib/store";
import type { Leave, Payroll } from "@/lib/types";
import { addDays, fmtDate, inr, isoDate, monthLabel } from "@/lib/util";
import { Facts, Person, useScope } from "@/components/bits";
import { Payslip } from "@/components/payslip";
import { Avatar, Button, Card, CardHeader, done, EmptyState, Field, Input, Select, StatusBadge, useNow } from "@/components/ui";

export default function ProfilePage() {
  const { s, me } = useScope();
  const [slip, setSlip] = useState<Payroll | null>(null);
  const assets = s.assets.filter((a) => a.userId === me.id);
  const leaves = s.leaves.filter((l) => l.userId === me.id).sort((a, b) => b.from.localeCompare(a.from));
  const slips = [...s.payrolls].reverse().filter((p) => p.status === "Released" && p.lines.some((l) => l.userId === me.id));
  return (
    <>
      <header className="animate-rise mb-6 flex items-center gap-5">
        <Avatar name={me.name} hue={me.hue} size={68} />
        <div>
          <h1 className="font-display text-[1.9rem] leading-tight font-semibold text-ink">{me.name}</h1>
          <p className="text-ink-2">
            {me.title}, {deptName(s, me.dept)}
          </p>
        </div>
      </header>
      <div className="grid gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader title="Your details" />
          <div className="p-5">
            <Facts
              rows={[
                ["Email", me.email],
                ["Phone", me.phone],
                ["Office", me.office],
                ["Reports to", me.managerId ? <Person key="m" id={me.managerId} /> : "No one"],
                ["Joined", fmtDate(me.joined)],
                ["Role in FirmSphere", ROLE_LABEL[me.role]],
                ["Sign-in code", me.mfa ? "On" : "Off"],
              ]}
            />
            {can(me, "performance.self") && (
              <Link href="/performance?tab=own" className="mt-5 inline-block text-[0.88rem] font-semibold text-brand hover:underline">
                Your performance record
              </Link>
            )}
          </div>
        </Card>
        {can(me, "tasks.view") && (
          <Card>
            <CardHeader title="Leave" />
            <LeaveForm />
            {leaves.length > 0 && (
              <ul className="divide-y divide-line-2 border-t border-line-2">
                {leaves.slice(0, 5).map((l) => (
                  <li key={l.id} className="flex items-center justify-between gap-3 px-5 py-3 text-[0.88rem]">
                    <span>
                      <span className="text-ink">
                        {fmtDate(l.from, { day: "numeric", month: "short" })}
                        {l.days > 1 && ` to ${fmtDate(l.to, { day: "numeric", month: "short" })}`}
                      </span>
                      <span className="block text-[0.8rem] text-ink-3">
                        {l.kind}, {l.days} day{l.days === 1 ? "" : "s"}
                      </span>
                    </span>
                    <StatusBadge status={l.status} />
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}
        <Card>
          <CardHeader title="Payslips" subtitle="Only you and payroll can see these" />
          {!slips.length ? (
            <EmptyState title="No payslips yet" />
          ) : (
            <ul className="divide-y divide-line-2">
              {slips.map((p) => (
                <li key={p.id} className="flex items-center justify-between gap-3 px-5 py-3 text-[0.9rem]">
                  <span className="text-ink">{monthLabel(p.period, true)}</span>
                  <span className="ml-auto tabular-nums">{inr(p.lines.find((l) => l.userId === me.id)!.net)}</span>
                  <Button size="sm" variant="secondary" onClick={() => setSlip(p)}>
                    Open
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardHeader title="Equipment assigned to you" />
          {!assets.length ? (
            <EmptyState title="Nothing is assigned to you" />
          ) : (
            <ul className="divide-y divide-line-2">
              {assets.map((a) => (
                <li key={a.id} className="px-5 py-3 text-[0.9rem]">
                  <span className="font-semibold text-ink">{a.name}</span>
                  <span className="block text-[0.8rem] text-ink-3">
                    {a.ref}, serial {a.serial}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
      {slip && <Payslip p={slip} line={slip.lines.find((l) => l.userId === me.id)!} onClose={() => setSlip(null)} />}
    </>
  );
}

function LeaveForm() {
  const { s } = useScope();
  const now = useNow(60_000);
  const start = isoDate(addDays(now, 7));
  const [f, setF] = useState({ kind: "Annual" as Leave["kind"], from: start, to: start, reason: "" });
  return (
    <form
      noValidate
      className="grid gap-3 p-5 sm:grid-cols-3"
      onSubmit={(e) => {
        e.preventDefault();
        if (done(attempt(() => s.requestLeave(f)), "Request sent to your manager")) setF({ ...f, reason: "" });
      }}
    >
      <Field label="Type">
        {(id) => (
          <Select id={id} value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as Leave["kind"] })}>
            {["Annual", "Casual", "Sick"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </Select>
        )}
      </Field>
      <Field label="First day">{(id) => <Input id={id} type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value, to: e.target.value > f.to ? e.target.value : f.to })} />}</Field>
      <Field label="Last day">{(id) => <Input id={id} type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} />}</Field>
      <Field label="Reason" className="sm:col-span-2">
        {(id) => <Input id={id} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} maxLength={200} />}
      </Field>
      <div className="flex items-end">
        <Button type="submit" variant="secondary" className="w-full">
          Ask for leave
        </Button>
      </div>
    </form>
  );
}
