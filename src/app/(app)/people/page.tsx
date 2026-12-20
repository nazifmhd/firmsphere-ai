"use client";

import Link from "next/link";
import { useState } from "react";
import { Check, X } from "lucide-react";
import { can, canSeePerson, reportsOf, ROLE_LABEL } from "@/lib/rbac";
import { deptName } from "@/lib/rules";
import { attempt } from "@/lib/store";
import type { User } from "@/lib/types";
import { fmtDate, isoDate, sum } from "@/lib/util";
import { Facts, Figures, More, Person, useScope, useTab } from "@/components/bits";
import { Departments } from "@/components/departments";
import { Guard } from "@/components/shell";
import { Avatar, Badge, Button, Card, done, Drawer, EmptyState, PageHeader, SearchInput, Select, StatusBadge, Table, Tabs, Td, Th, useNow } from "@/components/ui";

const TABS = ["directory", "leave", "departments"] as const;

export default function PeoplePage() {
  return (
    <Guard perm="people.view" what="employee records">
      <People />
    </Guard>
  );
}

function People() {
  const { s, me } = useScope();
  const now = useNow(60_000);
  const [tab, setTab] = useTab("directory", TABS);
  const hr = can(me, "people.manage");
  const team = can(me, "performance.team");
  const leaves = s.leaves.filter((l) => hr || me.role === "executive" || reportsOf(s, me.id).some((u) => u.id === l.userId));
  const pending = leaves.filter((l) => l.status === "Pending");
  const today = isoDate(now);
  const items = [{ value: "directory" as const, label: "Directory" }, ...(team ? [{ value: "leave" as const, label: "Leave", count: pending.length || undefined }] : []), { value: "departments" as const, label: "Departments" }];
  const on = items.some((i) => i.value === tab) ? tab : "directory";
  const active = s.users.filter((u) => u.active);
  return (
    <>
      <PageHeader title="HR" />
      <Figures
        items={[
          { label: "People", value: active.length },
          { label: "Joined in 12 months", value: active.filter((u) => u.joined > isoDate(new Date(now.getTime() - 365 * 86_400_000))).length },
          ...(team ? [{ label: "On leave today", value: leaves.filter((l) => l.status === "Approved" && l.from <= today && l.to >= today).length }, { label: "Leave to decide", value: pending.length, alert: pending.length > 0 }, { label: "Reviews completed", value: s.reviews.filter((r) => r.status === "Completed" && canSeePerson(s, me, r.userId)).length }] : []),
        ]}
      />
      <Tabs className="my-5 w-fit max-w-full" value={on} onChange={setTab} items={items} />
      {on === "directory" ? <Directory /> : on === "leave" ? <LeaveList ids={leaves.map((l) => l.id)} /> : <Departments />}
    </>
  );
}

function Directory() {
  const { s, me } = useScope();
  const [f, setF] = useState({ q: "", dept: "", office: "" });
  const [max, setMax] = useState(25);
  const [who, setWho] = useState<User | null>(null);
  const rows = s.users.filter((u) => (!f.q || `${u.name} ${u.title} ${u.email}`.toLowerCase().includes(f.q.toLowerCase())) && (!f.dept || u.dept === f.dept) && (!f.office || u.office === f.office)).sort((a, b) => a.name.localeCompare(b.name));
  return (
    <Card>
      <div className="flex flex-wrap gap-2 px-4 py-3">
        <SearchInput value={f.q} onChange={(q) => setF({ ...f, q })} placeholder="Name, title or email" />
        <Select className="w-52" aria-label="Department" value={f.dept} onChange={(e) => setF({ ...f, dept: e.target.value })}>
          <option value="">All departments</option>
          {s.departments.map((d) => (
            <option key={d.code} value={d.code}>
              {d.name}
            </option>
          ))}
        </Select>
        <Select className="w-40" aria-label="Office" value={f.office} onChange={(e) => setF({ ...f, office: e.target.value })}>
          <option value="">All offices</option>
          {[...new Set(s.users.map((u) => u.office))].map((o) => (
            <option key={o}>{o}</option>
          ))}
        </Select>
      </div>
      {!rows.length ? (
        <EmptyState title="Nobody matches" />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Person</Th>
              <Th>Department</Th>
              <Th>Reports to</Th>
              <Th>Office</Th>
              <Th>Joined</Th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, max).map((u) => (
              <tr key={u.id} className="hover:bg-paper/60">
                <Td>
                  <button className="text-left hover:text-brand" onClick={() => setWho(u)}>
                    <Person id={u.id} size={30} sub={u.title} />
                  </button>
                </Td>
                <Td>{deptName(s, u.dept)}</Td>
                <Td>{u.managerId ? <Person id={u.managerId} /> : "No one"}</Td>
                <Td>{u.office}</Td>
                <Td>{fmtDate(u.joined)}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <More shown={max} total={rows.length} onMore={() => setMax(max + 50)} />
      <Drawer open={Boolean(who)} onClose={() => setWho(null)} title={<p className="font-semibold">Employee</p>}>
        {who && (
          <div className="p-5">
            <div className="flex items-center gap-4">
              <Avatar name={who.name} hue={who.hue} size={56} />
              <div>
                <p className="font-display text-xl font-semibold text-ink">{who.name}</p>
                <p className="text-[0.88rem] text-ink-2">{who.title}</p>
              </div>
            </div>
            <Facts
              className="mt-6"
              rows={[
                ["Email", who.email],
                ["Phone", who.phone],
                ["Department", deptName(s, who.dept)],
                ["Office", who.office],
                ["Reports to", <Person key="m" id={who.managerId} />],
                ["Joined", fmtDate(who.joined)],
                ["Role in FirmSphere", ROLE_LABEL[who.role]],
                ["Account", <Badge key="a" tone={who.active ? "mint" : "neutral"}>{who.active ? "Active" : "Inactive"}</Badge>],
              ]}
            />
            {can(me, "people.manage") && (
              <div className="mt-6">
                <p className="text-[0.82rem] font-semibold text-ink-2">Leave this year</p>
                <p className="mt-1 text-[0.9rem]">{sum(s.leaves.filter((l) => l.userId === who.id && l.status === "Approved").map((l) => l.days))} days approved</p>
                <p className="mt-4 text-[0.82rem] font-semibold text-ink-2">Equipment</p>
                <p className="mt-1 text-[0.9rem]">{s.assets.filter((a) => a.userId === who.id).map((a) => `${a.name} (${a.ref})`).join(", ") || "None assigned"}</p>
              </div>
            )}
            {canSeePerson(s, me, who.id) && who.id !== me.id && who.role !== "auditor" && (
              <Link href={`/performance/${who.id}`} className="mt-6 inline-block text-[0.88rem] font-semibold text-brand hover:underline">
                Performance record
              </Link>
            )}
          </div>
        )}
      </Drawer>
    </Card>
  );
}

function LeaveList({ ids }: { ids: string[] }) {
  const { s, me } = useScope();
  const [show, setShow] = useState("");
  const list = s.leaves.filter((l) => ids.includes(l.id) && (!show || l.status === show)).sort((a, b) => Number(b.status === "Pending") - Number(a.status === "Pending") || b.from.localeCompare(a.from));
  const under = new Set(reportsOf(s, me.id).map((u) => u.id));
  return (
    <Card>
      <div className="px-4 py-3">
        <Select className="w-44" aria-label="Status" value={show} onChange={(e) => setShow(e.target.value)}>
          <option value="">All requests</option>
          {["Pending", "Approved", "Declined"].map((x) => (
            <option key={x}>{x}</option>
          ))}
        </Select>
      </div>
      {!list.length ? (
        <EmptyState title="No leave requests" />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Person</Th>
              <Th>Dates</Th>
              <Th>Type</Th>
              <Th>Reason</Th>
              <Th>Status</Th>
              <Th />
            </tr>
          </thead>
          <tbody>
            {list.map((l) => (
              <tr key={l.id}>
                <Td>
                  <Person id={l.userId} />
                </Td>
                <Td className="whitespace-nowrap">
                  {fmtDate(l.from, { day: "numeric", month: "short" })}
                  {l.days > 1 && ` to ${fmtDate(l.to, { day: "numeric", month: "short" })}`}, {l.days} day{l.days === 1 ? "" : "s"}
                </Td>
                <Td>{l.kind}</Td>
                <Td>{l.reason}</Td>
                <Td>
                  <StatusBadge status={l.status} />
                </Td>
                <Td>
                  {l.status === "Pending" && l.userId !== me.id && (can(me, "people.manage") || under.has(l.userId)) && (
                    <div className="flex justify-end gap-1.5">
                      <Button size="sm" icon={<Check className="h-3.5 w-3.5" />} onClick={() => done(attempt(() => s.decideLeave(l.id, true)), "Leave approved")}>
                        Approve
                      </Button>
                      <Button size="sm" variant="secondary" icon={<X className="h-3.5 w-3.5" />} onClick={() => done(attempt(() => s.decideLeave(l.id, false)), "Leave declined")}>
                        Decline
                      </Button>
                    </div>
                  )}
                </Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
    </Card>
  );
}
