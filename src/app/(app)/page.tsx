"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { ArrowRight, Sparkles } from "lucide-react";
import { SERVICES, STAGES } from "@/lib/catalog";
import { agentAllowed } from "@/lib/ai/agents";
import { can, reportsOf } from "@/lib/rbac";
import { clientHealth, deptName, headline, isClosed, isLive, isOpenLead, isOverdue, openExceptions, quarterOf, salesStats, upcomingDates, weighted, workload } from "@/lib/rules";
import { addDays, addMonths, fmtDate, fmtDateTime, groupBy, inr, inrShort, isoDate, monthKey, monthLabel, relTime, sum } from "@/lib/util";
import { AnswerCard, Thinking, useAgent } from "@/components/assistant";
import { byDue, Figures, Freshness, hrefFor, NewTask, Person, REF_LINK, TaskList, useScope } from "@/components/bits";
import { Bars } from "@/components/charts";
import { Guard } from "@/components/shell";
import { Button, Card, CardHeader, cx, EmptyState, PageHeader, Progress, StatusBadge, Td, Th, useNow } from "@/components/ui";

export default function OverviewPage() {
  return (
    <Guard perm={["tasks.view", "audit.view"]} what="the overview">
      <Overview />
    </Guard>
  );
}

function Overview() {
  const { me } = useScope();
  const now = useNow(60_000);
  const firm = can(me, "overview.firm");
  const hour = now.getHours();
  return (
    <>
      <PageHeader
        eyebrow={fmtDate(isoDate(now), { weekday: "long", day: "numeric", month: "long" })}
        title={firm ? "The firm today" : `Good ${hour < 12 ? "morning" : hour < 17 ? "afternoon" : "evening"}, ${me.name.split(" ")[0]}`}
        actions={can(me, "tasks.view") ? <NewTask /> : undefined}
      />
      {firm ? <Firm /> : <MyDay />}
    </>
  );
}

const More = ({ href, children }: { href: string; children: ReactNode }) => (
  <Link href={href} className="inline-flex items-center gap-1 text-[0.84rem] font-semibold text-brand hover:underline">
    {children} <ArrowRight className="h-3.5 w-3.5" />
  </Link>
);

/** Approvals waiting for the signed-in person. */
function Waiting() {
  const { s, me } = useScope();
  const list = s.approvals.filter((a) => a.status === "Pending" && a.approverId === me.id);
  if (!can(me, "approvals.decide")) return null;
  return (
    <Card>
      <CardHeader title="Waiting for your decision" action={<More href="/work?tab=approvals">Approvals</More>} />
      {!list.length ? (
        <EmptyState title="Nothing is waiting for you" />
      ) : (
        <ul className="divide-y divide-line-2">
          {list.slice(0, 5).map((a) => (
            <li key={a.id}>
              <Link href={`/work?tab=approvals&id=${a.ref}`} className="flex items-center justify-between gap-4 px-5 py-3 hover:bg-paper/60">
                <span className="min-w-0">
                  <span className="block truncate text-[0.9rem] font-semibold text-ink">{a.title}</span>
                  <span className="text-[0.8rem] text-ink-3">
                    {a.kind}, {fmtDateTime(a.createdAt)}
                  </span>
                </span>
                {a.amount !== null && <span className="text-[0.9rem] font-semibold tabular-nums">{inrShort(a.amount)}</span>}
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function Firm() {
  const { s, me, scope } = useScope();
  const now = useNow(60_000);
  const h = headline(scope, now);
  const q = quarterOf(now);
  const target = sum(Object.values(s.targets));
  const open = scope.opps.filter((o) => !isClosed(o));
  const stages = STAGES.filter((x) => x !== "Won" && x !== "Lost").map((x) => ({ x, list: open.filter((o) => o.stage === x) }));
  const top = Math.max(1, ...stages.map((x) => sum(x.list.map((o) => o.value))));
  const months = Array.from({ length: 6 }, (_, i) => monthKey(addMonths(now, i - 5)));
  const dates = upcomingDates(scope.engagements, now, 14);
  const pending = s.approvals.filter((a) => a.status === "Pending");
  const atRisk = scope.orgs.filter((o) => o.status === "Client").map((o) => ({ o, h: clientHealth(s, o, now) })).filter((x) => x.h.label === "At risk").sort((a, b) => a.h.score - b.h.score);
  const failed = s.runs.filter((r) => r.status === "Failed");
  const load = s.departments.filter((d) => d.practice || d.code === "BDV").map((d) => {
    const people = s.users.filter((u) => u.dept === d.code && u.active);
    const w = people.map((u) => workload(s, u.id, now));
    return { d, people: people.length, open: sum(w.map((x) => x.open)), overdue: sum(w.map((x) => x.overdue)), live: scope.engagements.filter((e) => e.dept === d.code && isLive(e)).length };
  });
  /* Engagements without a linked opportunity count under their department's main service. */
  const DEPT_SERVICE: Partial<Record<string, string>> = { LEG: "Corporate Legal", MBK: "Merchant Banking", TAX: "Transaction Advisory", CMP: "Compliance Advisory" };
  const yearAgo = addDays(now, -365);
  const lines = SERVICES.map((service) => {
    const opps = scope.opps.filter((o) => o.service === service);
    const live = open.filter((o) => o.service === service);
    return {
      service,
      leads: scope.leads.filter((l) => l.service === service && isOpenLead(l)).length,
      pipeline: sum(live.map((o) => o.value)),
      expected: Math.round(sum(live.map(weighted))),
      won: sum(opps.filter((o) => o.stage === "Won" && o.closedAt && new Date(o.closedAt) >= yearAgo).map((o) => o.value)),
      live: scope.engagements.filter((e) => isLive(e) && (scope.opps.find((o) => o.id === e.oppId)?.service ?? DEPT_SERVICE[e.dept]) === service).length,
    };
  });
  return (
    <div className="space-y-5">
      <Figures
        cols={4}
        items={[
          { label: "Open leads", value: h.openLeads.toLocaleString("en-IN"), note: `${h.leads} in total, ${h.leadConversion}% converted`, href: "/leads" },
          { label: "Clients", value: h.clients, note: `${atRisk.length} need attention`, href: "/clients" },
          { label: "Open pipeline", value: inrShort(h.pipeline), note: `${h.open} opportunities, ${inrShort(h.expected)} expected`, href: "/opportunities?tab=forecast" },
          { label: `Won, ${q.label}`, value: inrShort(h.wonQuarter), note: `Target ${inrShort(target)}`, href: "/performance?tab=sales" },
          { label: "Win rate, 12 months", value: `${h.winRate}%`, note: `${h.won} won, average ${inrShort(h.avgDeal)}`, href: "/reports?tab=sales" },
          { label: "Live engagements", value: h.engagements, note: `${scope.engagements.filter((e) => isLive(e) && e.kind === "mandate").length} of them mandates`, href: "/matters" },
          { label: "Waiting for approval", value: pending.length, note: pending.length ? `Oldest ${relTime(pending[pending.length - 1].createdAt)}` : "Nothing waiting", href: can(me, "tasks.view") ? "/work?tab=approvals" : undefined },
          { label: "Late tasks", value: h.overdue, alert: h.overdue > 0, note: "Past their due date", href: can(me, "tasks.view") ? "/work?tab=team" : undefined },
        ]}
      />
      <Freshness className="-mt-2" />
      {agentAllowed(me, "management") && <Briefing />}
      <div className="grid gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card>
          <CardHeader title="Pipeline by stage" subtitle="Value of open opportunities" action={<More href="/opportunities">Opportunities</More>} />
          <ul className="space-y-3 p-5">
            {stages.map(({ x, list }) => {
              const v = sum(list.map((o) => o.value));
              return (
                <li key={x} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 text-[0.87rem] sm:grid-cols-[9.5rem_minmax(0,1fr)_auto]">
                  <span className="text-ink-2">{x}</span>
                  <span className="col-span-2 row-start-2 h-4 rounded bg-paper-2 sm:col-span-1 sm:row-start-auto sm:h-5">
                    <span className="block h-full rounded bg-brand" style={{ width: `${Math.max(v ? 2 : 0, (v / top) * 100)}%` }} />
                  </span>
                  <span className="text-right tabular-nums sm:w-28">
                    <b className="font-semibold text-ink">{inrShort(v)}</b> <span className="text-ink-3">({list.length})</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </Card>
        <Card>
          <CardHeader title="Won by month" subtitle="Value of opportunities won" />
          <div className="p-5 pt-8">
            <Bars height={190} format={inrShort} data={months.map((m) => ({ label: monthLabel(m), value: sum(scope.opps.filter((o) => o.stage === "Won" && o.closedAt && monthKey(new Date(o.closedAt)) === m).map((o) => o.value)) }))} />
          </div>
        </Card>
        <Card className="xl:col-span-2">
          <CardHeader title="By service line" subtitle="Open pipeline, wins in the last 12 months and live work" action={<More href="/reports?tab=sales">Sales report</More>} />
          <div className="scroll-thin overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead>
                <tr>
                  <Th>Service line</Th>
                  <Th className="text-right">Open leads</Th>
                  <Th className="text-right">Open pipeline</Th>
                  <Th className="text-right">Expected</Th>
                  <Th className="text-right">Won, 12 months</Th>
                  <Th className="text-right">Live work</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line-2">
                {lines.map((x) => (
                  <tr key={x.service}>
                    <Td className="font-medium text-ink">{x.service}</Td>
                    <Td className="text-right tabular-nums">{x.leads}</Td>
                    <Td className="text-right tabular-nums">{inrShort(x.pipeline)}</Td>
                    <Td className="text-right tabular-nums">{inrShort(x.expected)}</Td>
                    <Td className="text-right tabular-nums">{inrShort(x.won)}</Td>
                    <Td className="text-right tabular-nums">{x.live}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        <Card>
          <CardHeader title="Work by department" />
          <div className="scroll-thin overflow-x-auto">
            <table className="w-full min-w-[480px] text-left text-sm">
              <thead>
                <tr>
                  <Th>Department</Th>
                  <Th className="text-right">People</Th>
                  <Th className="text-right">Live work</Th>
                  <Th className="text-right">Open tasks</Th>
                  <Th className="text-right">Late</Th>
                </tr>
              </thead>
              <tbody>
                {load.map((x) => (
                  <tr key={x.d.code}>
                    <Td className="text-ink">{x.d.name}</Td>
                    <Td className="text-right tabular-nums">{x.people}</Td>
                    <Td className="text-right tabular-nums">{x.live}</Td>
                    <Td className="text-right tabular-nums">{x.open}</Td>
                    <Td className={cx("text-right tabular-nums", x.overdue > 0 && "font-semibold text-rose")}>{x.overdue}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
        {me.role === "executive" ? (
          <Waiting />
        ) : (
          <Card>
            <CardHeader title="Approvals waiting" subtitle={`${pending.length} in total`} />
            <ul className="divide-y divide-line-2">
              {pending.slice(0, 5).map((a) => (
                <li key={a.id} className="flex items-center justify-between gap-3 px-5 py-3 text-[0.88rem]">
                  <span className="min-w-0 truncate text-ink">{a.title}</span>
                  <Person id={a.approverId} size={22} />
                </li>
              ))}
            </ul>
          </Card>
        )}
        <Card>
          <CardHeader title="Key dates" subtitle="Passed, and the next 14 days" />
          {!dates.length ? (
            <EmptyState title="No dates coming up" />
          ) : (
            <ul className="divide-y divide-line-2">
              {dates.slice(0, 7).map(({ e, d, late }) => (
                <li key={d.id} className="flex items-center gap-4 px-5 py-3 text-[0.88rem]">
                  <span className={cx("w-14 shrink-0 font-semibold tabular-nums", late ? "text-rose" : "text-ink")}>{fmtDate(d.date, { day: "numeric", month: "short" })}</span>
                  <span className="min-w-0 flex-1">
                    <Link href={hrefFor(s, "engagement", e.id)!} className={REF_LINK}>
                      {d.label}
                    </Link>
                    <span className="block truncate text-[0.8rem] text-ink-3">{e.title}</span>
                  </span>
                  <span className="hidden sm:block">
                    <Person id={e.leadId} size={22} />
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card className="h-fit">
          <CardHeader title="Needs attention" />
          <ul className="divide-y divide-line-2 text-[0.88rem]">
            {atRisk.slice(0, 4).map(({ o, h: x }) => (
              <li key={o.id} className="px-5 py-3">
                <Link href={`/clients/${o.ref}`} className={REF_LINK}>
                  {o.name}
                </Link>
                <span className="block text-[0.8rem] text-ink-3">{x.reasons.slice(0, 2).join(". ")}</span>
              </li>
            ))}
            {failed.map((r) => (
              <li key={r.id} className="px-5 py-3">
                <Link href="/work?tab=runs" className={REF_LINK}>
                  A workflow failed
                </Link>
                <span className="block text-[0.8rem] text-ink-3">{r.subject}</span>
              </li>
            ))}
            {!atRisk.length && !failed.length && <li className="px-5 py-6 text-ink-3">Nothing stands out today.</li>}
          </ul>
        </Card>
      </div>
      {me.role === "auditor" && <p className="text-[0.86rem] text-ink-3">Your access is read-only. Opening a record adds it to the audit history.</p>}
    </div>
  );
}

function Briefing() {
  const { answer, busy, run } = useAgent("management");
  return (
    <Card>
      <CardHeader
        icon={<Sparkles className="h-4 w-4" />}
        title="Management summary"
        subtitle="Written from the figures on this page"
        action={
          <Button size="sm" loading={busy} variant={answer ? "secondary" : "primary"} onClick={() => void run("Write this month's management summary. What needs attention?")}>
            {answer ? "Write again" : "Write the summary"}
          </Button>
        }
      />
      {(busy || answer) && <div className="p-5">{busy ? <Thinking text="Reading the figures…" /> : answer && <AnswerCard a={answer} agent="management" className="border-0 p-0" />}</div>}
    </Card>
  );
}

function MyDay() {
  const { s, me, scope } = useScope();
  const now = useNow(60_000);
  const mine = s.tasks.filter((t) => t.ownerId === me.id && t.status !== "Done").sort(byDue);
  const late = mine.filter((t) => isOverdue(t, now));
  const soon = isoDate(addDays(now, 1));
  const bd = can(me, "leads.edit");
  const work = can(me, "matters.edit") || can(me, "mandates.edit");
  const fresh = scope.leads.filter((l) => (l.status === "New" || l.status === "Unreviewed") && (me.role === "bdm" || me.role === "head" || l.ownerId === me.id)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const open = scope.opps.filter((o) => !isClosed(o));
  const dates = upcomingDates(scope.engagements.filter((e) => me.role === "head" || e.leadId === me.id || e.team.includes(me.id)), now, 14);
  const stat = s.targets[me.id] ? salesStats(s, me.id, now) : null;
  const team = can(me, "performance.team") ? reportsOf(s, me.id) : [];
  const teamLate = team.length ? scope.tasks.filter((t) => t.ownerId !== me.id && isOverdue(t, now)) : [];
  const pay = s.payrolls[s.payrolls.length - 1];
  const low = s.stock.filter((i) => i.qty <= i.threshold);
  const leave = s.leaves.filter((l) => l.status === "Pending" && (can(me, "people.manage") || team.some((u) => u.id === l.userId)));
  return (
    <div className="space-y-5">
      <Figures
        items={[
          { label: "Open tasks", value: mine.length, href: "/work" },
          { label: "Late", value: late.length, alert: late.length > 0, href: "/work" },
          ...(bd ? [{ label: "New leads", value: fresh.length, href: "/leads" }, { label: "Open opportunities", value: open.length, note: `Expected ${inrShort(sum(open.map(weighted)))}`, href: "/opportunities" }] : []),
          ...(work ? [{ label: "Live engagements", value: scope.engagements.filter(isLive).length, href: can(me, "matters.edit") && me.dept !== "MBK" && me.dept !== "TAX" ? "/matters" : "/mandates" }, { label: "Dates in 14 days", value: dates.length, alert: dates.some((d) => d.late) }] : []),
          ...(team.length && !stat ? [{ label: "Late in your team", value: teamLate.length, alert: teamLate.length > 0, href: "/work?tab=team" }] : []),
          ...(can(me, "payroll.view") ? [{ label: "Payroll", value: pay.status, href: "/payroll" }] : []),
          ...(can(me, "assets.view") ? [{ label: "Low stock items", value: low.length, alert: low.length > 0, href: "/assets?tab=stock" }] : []),
          ...(leave.length || can(me, "people.manage") ? [{ label: "Leave to decide", value: leave.length, href: "/people?tab=leave" }] : []),
        ].slice(0, 6)}
      />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card className="h-fit">
          <CardHeader title="Your tasks" subtitle={late.length ? `${late.length} late` : mine.some((t) => t.due.slice(0, 10) <= soon) ? "Due soonest first" : undefined} action={<More href="/work">All tasks</More>} />
          <TaskList tasks={mine.slice(0, 8)} empty="You have no open tasks" />
        </Card>
        <div className="space-y-5">
          {stat && (
            <Card className="p-5">
              <div className="flex items-baseline justify-between gap-3">
                <h2 className="text-[0.95rem] font-bold">Your {quarterOf(now).label} target</h2>
                <span className="text-sm font-semibold tabular-nums">{Math.round((stat.won / stat.target) * 100)}%</span>
              </div>
              <Progress className="mt-3" value={(stat.won / stat.target) * 100} label="Target reached" />
              <p className="mt-2 text-[0.84rem] text-ink-2">
                {inrShort(stat.won)} won of {inrShort(stat.target)}. Open work is expected to add {inrShort(stat.expected)}.
              </p>
            </Card>
          )}
          <Waiting />
          {bd && (
            <Card>
              <CardHeader title="New leads" action={<More href="/leads">Leads</More>} />
              {!fresh.length ? (
                <EmptyState title="Every lead has been answered" />
              ) : (
                <ul className="divide-y divide-line-2">
                  {fresh.slice(0, 5).map((l) => (
                    <li key={l.id} className="flex items-center justify-between gap-3 px-5 py-3">
                      <span className="min-w-0">
                        <Link href={`/leads/${l.ref}`} className={REF_LINK}>
                          {l.company}
                        </Link>
                        <span className="block truncate text-[0.8rem] text-ink-3">
                          {l.service ?? "Service not set"}, {l.source.toLowerCase()}
                        </span>
                      </span>
                      <StatusBadge status={l.status} />
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}
          {work && (
            <Card>
              <CardHeader title="Key dates" subtitle="Passed, and the next 14 days" />
              {!dates.length ? (
                <EmptyState title="No dates coming up" />
              ) : (
                <ul className="divide-y divide-line-2">
                  {dates.slice(0, 6).map(({ e, d, late: gone }) => (
                    <li key={d.id} className="flex gap-4 px-5 py-3 text-[0.88rem]">
                      <span className={cx("w-14 shrink-0 font-semibold tabular-nums", gone ? "text-rose" : "text-ink")}>{fmtDate(d.date, { day: "numeric", month: "short" })}</span>
                      <span className="min-w-0">
                        <Link href={hrefFor(s, "engagement", e.id)!} className={REF_LINK}>
                          {d.label}
                        </Link>
                        <span className="block truncate text-[0.8rem] text-ink-3">{e.title}</span>
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </Card>
          )}
          {can(me, "payroll.view") && (
            <Card className="p-5">
              <div className="flex items-center justify-between gap-3">
                <h2 className="text-[0.95rem] font-bold">{monthLabel(pay.period, true)} payroll</h2>
                <StatusBadge status={pay.status} />
              </div>
              <p className="mt-2 text-[0.88rem] text-ink-2">
                {pay.lines.length} people, {inr(sum(pay.lines.map((l) => l.net)))} net. {openExceptions(pay.lines).length ? `${openExceptions(pay.lines).length} exceptions are open.` : "No open exceptions."}
              </p>
              <div className="mt-3">
                <More href="/payroll">Open payroll</More>
              </div>
            </Card>
          )}
          {can(me, "assets.manage") && low.length > 0 && (
            <Card>
              <CardHeader title="Low stock" action={<More href="/assets?tab=stock">Stock</More>} />
              <ul className="divide-y divide-line-2 text-[0.88rem]">
                {low.map((i) => (
                  <li key={i.id} className="flex justify-between gap-3 px-5 py-3">
                    <span className="text-ink">{i.name}</span>
                    <span className="text-rose tabular-nums">
                      {i.qty} left, reorder at {i.threshold}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {leave.length > 0 && (
            <Card>
              <CardHeader title="Leave requests" action={<More href="/people?tab=leave">Decide</More>} />
              <ul className="divide-y divide-line-2">
                {leave.slice(0, 4).map((l) => (
                  <li key={l.id} className="flex items-center justify-between gap-3 px-5 py-3 text-[0.86rem]">
                    <Person id={l.userId} sub={deptName(s, s.users.find((u) => u.id === l.userId)?.dept)} />
                    <span className="text-ink-2">
                      {fmtDate(l.from, { day: "numeric", month: "short" })}, {l.days} day{l.days === 1 ? "" : "s"}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {can(me, "admin.users") && (
            <Card>
              <CardHeader title="Recent account changes and blocks" action={<More href="/admin?tab=audit">Audit history</More>} />
              <ul className="divide-y divide-line-2 text-[0.86rem]">
                {s.audit.filter((a) => /^(user|access|rule|settings)\./.test(a.action)).slice(0, 5).map((a) => (
                  <li key={a.id} className="px-5 py-3">
                    <span className="text-ink">{a.detail}</span>
                    <span className="block text-[0.78rem] text-ink-3">{fmtDateTime(a.createdAt)}</span>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          {!bd && !work && me.role === "employee" && <Own />}
        </div>
      </div>
    </div>
  );
}

function Own() {
  const { s, me } = useScope();
  const assets = s.assets.filter((a) => a.userId === me.id);
  const by = groupBy(s.leaves.filter((l) => l.userId === me.id), (l) => l.status);
  return (
    <Card className="p-5">
      <h2 className="text-[0.95rem] font-bold">Your equipment and leave</h2>
      <p className="mt-2 text-[0.88rem] text-ink-2">{assets.length ? assets.map((a) => `${a.name} (${a.ref})`).join(", ") : "No equipment is assigned to you."}</p>
      <p className="mt-1 text-[0.88rem] text-ink-2">
        {(by.Pending ?? []).length} leave request{(by.Pending ?? []).length === 1 ? "" : "s"} waiting, {(by.Approved ?? []).length} approved.
      </p>
      <div className="mt-3">
        <More href="/profile">Open your profile</More>
      </div>
    </Card>
  );
}
