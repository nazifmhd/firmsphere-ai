"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { KPI_DEFS } from "@/lib/catalog";
import { can, reportsOf } from "@/lib/rbac";
import { band, inRange, quarterOf, reviewScore, salesStats, workload } from "@/lib/rules";
import { useStore } from "@/lib/store";
import { addDays, avg, inrShort, sum } from "@/lib/util";
import { Assistant } from "@/components/assistant";
import { Figures, More, Person, REF_LINK, useScope, useTab } from "@/components/bits";
import { Spark } from "@/components/charts";
import { Leaderboard, PersonRecord, scoreTone } from "@/components/person-record";
import { Guard } from "@/components/shell";
import { Badge, Card, cx, EmptyState, PageHeader, Progress, SearchInput, Select, StatusBadge, Table, Tabs, Td, Th, useNow } from "@/components/ui";

const TABS = ["team", "sales", "own"] as const;

export default function PerformancePage() {
  return (
    <Guard perm="performance.self" what="performance records">
      <Performance />
    </Guard>
  );
}

function Performance() {
  const { s, me } = useScope();
  const log = useStore((x) => x.log);
  const manager = can(me, "performance.team");
  useEffect(() => { log("performance.view", "review", manager ? "Team performance opened" : "Own performance opened"); }, [log, manager]);
  const people = useMemo(() => (can(me, "performance.all") ? s.users.filter((u) => u.id !== me.id && u.role !== "auditor" && u.active) : reportsOf(s, me.id).filter((u) => u.active)), [s, me]);
  const sellers = people.filter((u) => s.targets[u.id]);
  const [tab, setTab] = useTab("team", TABS);
  const board = s.settings.leaderboards === "Sales team" && ["sales", "rm"].includes(me.role);
  if (!manager)
    return (
      <>
        <PersonRecord u={me} />
        {board && (
          <div className="mt-5 max-w-xl">
            <Leaderboard ids={s.users.filter((u) => s.targets[u.id]).map((u) => u.id)} />
          </div>
        )}
      </>
    );
  const items = [{ value: "team" as const, label: can(me, "performance.all") ? "Everyone" : "Your team" }, ...(sellers.length ? [{ value: "sales" as const, label: "Sales" }] : []), { value: "own" as const, label: "Your own" }];
  const on = items.some((i) => i.value === tab) ? tab : "team";
  const tabs = <Tabs className="mb-5 w-fit max-w-full" value={on} onChange={setTab} items={items} />;
  if (on === "own")
    return (
      <>
        {tabs}
        <PersonRecord u={me} />
      </>
    );
  return (
    <>
      <PageHeader title="Performance" description={on === "sales" ? "Targets, conversion and follow-ups this quarter." : "Review scores and workload for the people you can see."} />
      {tabs}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,7fr)_minmax(0,3fr)]">
        {on === "sales" ? <Sales ids={sellers.map((u) => u.id)} /> : <Team ids={people.map((u) => u.id)} />}
        <div className="space-y-5">
          {on === "sales" && s.settings.leaderboards !== "Off" && <Leaderboard ids={sellers.map((u) => u.id)} />}
          <Card className="overflow-hidden">
            <Assistant agent="performance" className="h-[34rem]" />
          </Card>
        </div>
      </div>
    </>
  );
}

function Team({ ids }: { ids: string[] }) {
  const { s } = useScope();
  const now = useNow(60_000);
  const [f, setF] = useState({ q: "", dept: "", status: "", sort: "score" });
  const [max, setMax] = useState(20);
  const rows = useMemo(() => ids.map((id) => {
    const u = s.users.find((x) => x.id === id)!;
    const r = s.reviews.find((x) => x.userId === id)!;
    return { u, r, score: reviewScore(r, KPI_DEFS), w: workload(s, id, now) };
  }), [ids, s, now]);
  const shown = rows
    .filter((x) => (!f.q || `${x.u.name} ${x.u.title}`.toLowerCase().includes(f.q.toLowerCase())) && (!f.dept || x.u.dept === f.dept) && (!f.status || x.r.status === f.status))
    .sort((a, b) => (f.sort === "score" ? a.score - b.score : f.sort === "late" ? b.w.overdue - a.w.overdue : f.sort === "load" ? b.w.open - a.w.open : a.u.name.localeCompare(b.u.name)));
  const depts = s.departments.filter((d) => rows.some((x) => x.u.dept === d.code));
  return (
    <div className="space-y-5">
      <Figures
        items={[
          { label: "People", value: rows.length },
          { label: "Average score", value: Math.round(avg(rows.map((x) => x.score))) },
          { label: "Need support", value: rows.filter((x) => band(x.score) === "Needs support").length },
          { label: "Late tasks", value: sum(rows.map((x) => x.w.overdue)), alert: rows.some((x) => x.w.overdue > 0) },
          { label: "Reviews completed", value: `${rows.filter((x) => x.r.status === "Completed").length} of ${rows.length}` },
        ]}
      />
      <Card>
        <div className="flex flex-wrap gap-2 px-4 py-3">
          <SearchInput value={f.q} onChange={(q) => setF({ ...f, q })} placeholder="Name or title" />
          {depts.length > 1 && (
            <Select className="w-48" aria-label="Department" value={f.dept} onChange={(e) => setF({ ...f, dept: e.target.value })}>
              <option value="">All departments</option>
              {depts.map((d) => (
                <option key={d.code} value={d.code}>
                  {d.name}
                </option>
              ))}
            </Select>
          )}
          <Select className="w-44" aria-label="Review stage" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
            <option value="">Any review stage</option>
            {["Self review", "Manager review", "HR sign-off", "Completed"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </Select>
          <Select className="w-44" aria-label="Order" value={f.sort} onChange={(e) => setF({ ...f, sort: e.target.value })}>
            <option value="score">Lowest score first</option>
            <option value="late">Most late tasks</option>
            <option value="load">Most open tasks</option>
            <option value="name">Name</option>
          </Select>
        </div>
        {!shown.length ? (
          <EmptyState title="Nobody matches" />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Person</Th>
                <Th>Score</Th>
                <Th>Six months</Th>
                <Th className="text-right">Open tasks</Th>
                <Th className="text-right">Late</Th>
                <Th>Review</Th>
              </tr>
            </thead>
            <tbody>
              {shown.slice(0, max).map((x) => (
                <tr key={x.u.id} className="hover:bg-paper/60">
                  <Td>
                    <Link href={`/performance/${x.u.id}`} className={REF_LINK}>
                      {x.u.name}
                    </Link>
                    <p className="text-[0.78rem] text-ink-3">{x.u.title}</p>
                  </Td>
                  <Td>
                    <Badge tone={scoreTone(x.score)}>
                      {x.score}, {band(x.score).toLowerCase()}
                    </Badge>
                  </Td>
                  <Td>
                    <Spark points={x.r.history} />
                  </Td>
                  <Td className="text-right tabular-nums">{x.w.open}</Td>
                  <Td className={cx("text-right tabular-nums", x.w.overdue > 0 && "font-semibold text-rose")}>{x.w.overdue}</Td>
                  <Td>
                    <StatusBadge status={x.r.status} />
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
        <More shown={max} total={shown.length} onMore={() => setMax(max + 40)} />
      </Card>
    </div>
  );
}

function Sales({ ids }: { ids: string[] }) {
  const { s } = useScope();
  const now = useNow(60_000);
  const [by, setBy] = useState<"quarter" | "month">("quarter");
  const q = quarterOf(now);
  const before = quarterOf(addDays(q.from, -1));
  const wonIn = (id: string, from: Date, to: Date) => sum(s.opps.filter((o) => o.ownerId === id && o.stage === "Won" && inRange(o.closedAt, from, to)).map((o) => o.value));
  const month = new Date(now.getFullYear(), now.getMonth(), 1);
  const last = new Date(now.getFullYear(), now.getMonth() - 1, 1);
  const next = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const rows = ids.map((id) => ({ st: salesStats(s, id, now), cur: by === "quarter" ? wonIn(id, q.from, q.to) : wonIn(id, month, next), prev: by === "quarter" ? wonIn(id, before.from, before.to) : wonIn(id, last, month) })).sort((a, b) => b.st.won / Math.max(1, b.st.target) - a.st.won / Math.max(1, a.st.target));
  const t = { target: sum(rows.map((r) => r.st.target)), won: sum(rows.map((r) => r.st.won)), leads: sum(rows.map((r) => r.st.leads)), qualified: sum(rows.map((r) => r.st.qualified)), expected: sum(rows.map((r) => r.st.expected)) };
  return (
    <div className="space-y-5">
      <Figures
        items={[
          { label: `Won, ${q.label}`, value: inrShort(t.won), note: `${Math.round((t.won / Math.max(1, t.target)) * 100)}% of ${inrShort(t.target)}` },
          { label: "Expected from open work", value: inrShort(t.expected), note: "Weighted by stage" },
          { label: "Leads qualified", value: `${Math.round((t.qualified / Math.max(1, t.leads)) * 100)}%`, note: `${t.qualified} of ${t.leads}` },
          { label: "Follow-ups kept", value: `${Math.round(avg(rows.map((r) => r.st.followUpPct)))}%` },
        ]}
      />
      <Card>
        <div className="flex items-center justify-end gap-2 px-4 py-3">
          <Select className="w-64" aria-label="Compare" value={by} onChange={(e) => setBy(e.target.value as "quarter")}>
            <option value="quarter">This quarter against last quarter</option>
            <option value="month">This month against last month</option>
          </Select>
        </div>
        <Table>
          <thead>
            <tr>
              <Th>Person</Th>
              <Th className="w-44">Quarterly target</Th>
              <Th className="text-right">{by === "quarter" ? "This quarter" : "This month"}</Th>
              <Th className="text-right">{by === "quarter" ? "Last quarter" : "Last month"}</Th>
              <Th className="text-right">Qualified</Th>
              <Th className="text-right">Follow-ups kept</Th>
              <Th className="text-right">Expected</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ st, cur, prev }) => {
              const pct = Math.round((st.won / Math.max(1, st.target)) * 100);
              return (
                <tr key={st.userId} className="hover:bg-paper/60">
                  <Td>
                    <Link href={`/performance/${st.userId}`} className="hover:text-brand">
                      <Person id={st.userId} />
                    </Link>
                  </Td>
                  <Td>
                    <Progress value={pct} tone={pct >= 80 ? "mint" : pct >= 40 ? "amber" : "rose"} label="Target reached" />
                    <span className="mt-1 block text-[0.76rem] text-ink-3 tabular-nums">
                      {pct}% of {inrShort(st.target)}
                    </span>
                  </Td>
                  <Td className="text-right font-semibold text-ink tabular-nums">{inrShort(cur)}</Td>
                  <Td className="text-right tabular-nums">{inrShort(prev)}</Td>
                  <Td className="text-right tabular-nums">{st.leads ? Math.round((st.qualified / st.leads) * 100) : 0}%</Td>
                  <Td className={cx("text-right tabular-nums", st.followUpPct < 70 && "font-semibold text-rose")}>{st.followUpPct}%</Td>
                  <Td className="text-right tabular-nums">{inrShort(st.expected)}</Td>
                </tr>
              );
            })}
          </tbody>
        </Table>
      </Card>
    </div>
  );
}
