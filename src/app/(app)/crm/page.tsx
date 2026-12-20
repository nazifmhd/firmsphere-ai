"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { SOURCES } from "@/lib/catalog";
import { clientHealth, isClosed, isOpenLead, isOverdue, leadScore, quarterOf, salesStats } from "@/lib/rules";
import { addDays, DAY, fmtDate, inrShort, isoDate, sum } from "@/lib/util";
import { Funnel } from "@/components/charts";
import { Figures, Person, REF_LINK, TaskList, useScope } from "@/components/bits";
import { Guard } from "@/components/shell";
import { Button, Card, CardHeader, EmptyState, PageHeader, Select, StatusBadge, Td, Th, useNow } from "@/components/ui";

export default function CrmPage() {
  return (
    <Guard perm="crm.view" what="the CRM">
      <Crm />
    </Guard>
  );
}

function Crm() {
  const { s, me, scope } = useScope();
  const now = useNow(60_000);
  const [days, setDays] = useState(90);
  const v = useMemo(() => {
    const from = new Date(now.getTime() - days * DAY).toISOString();
    const leads = scope.leads.filter((l) => l.createdAt >= from);
    const opps = scope.opps.filter((o) => leads.some((l) => l.oppId === o.id));
    const won = opps.filter((o) => o.stage === "Won");
    const answered = leads.filter((l) => l.firstResponseAt);
    const hours = answered.map((l) => (new Date(l.firstResponseAt!).getTime() - new Date(l.createdAt).getTime()) / 3_600_000).sort((a, b) => a - b);
    return {
      leads, opps, won,
      response: hours.length ? Math.round(hours[Math.floor(hours.length / 2)]) : null,
      proposals: opps.filter((o) => s.proposals.some((p) => p.oppId === o.id && ["Sent", "Accepted", "Approved"].includes(p.status))).length,
      sources: SOURCES.map((x) => {
        const l = leads.filter((y) => y.source === x);
        const c = l.filter((y) => y.status === "Converted");
        return { source: x, count: l.length, converted: c.length, rate: l.length ? Math.round((c.length / l.length) * 100) : 0, value: sum(opps.filter((o) => l.some((y) => y.oppId === o.id)).map((o) => o.value)) };
      }).filter((x) => x.count).sort((a, b) => b.value - a.value),
      campaigns: [...new Set(leads.map((l) => l.campaign).filter((c): c is string => Boolean(c)))].map((c) => ({ c, n: leads.filter((l) => l.campaign === c).length, k: leads.filter((l) => l.campaign === c && l.status === "Converted").length })),
    };
  }, [scope, s.proposals, days, now]);
  const hot = scope.leads.filter((l) => isOpenLead(l) && l.createdAt > addDays(now, -60).toISOString()).map((l) => ({ l, score: leadScore(l, now).total })).sort((a, b) => b.score - a.score).slice(0, 6);
  const late = scope.tasks.filter((t) => isOverdue(t, now) && ["lead", "opp", "org"].includes(t.on)).sort((a, b) => a.due.localeCompare(b.due));
  const renewals = scope.orgs.filter((o) => o.renewal && o.renewal >= isoDate(now) && o.renewal <= isoDate(addDays(now, 60))).sort((a, b) => a.renewal!.localeCompare(b.renewal!)).slice(0, 6);
  const mine = s.targets[me.id] ? salesStats(s, me.id, now) : null;
  const open = scope.opps.filter((o) => !isClosed(o));
  return (
    <>
      <PageHeader
        title="CRM"
        description="Where enquiries come from, how they convert and who needs a call."
        actions={
          <Select className="w-44" aria-label="Period" value={days} onChange={(e) => setDays(Number(e.target.value))}>
            <option value={30}>Last 30 days</option>
            <option value={90}>Last 90 days</option>
            <option value={365}>Last 12 months</option>
          </Select>
        }
      />
      <Figures
        items={[
          { label: "New leads", value: v.leads.length, href: "/leads" },
          { label: "Converted", value: v.leads.filter((l) => l.status === "Converted").length, note: v.leads.length ? `${Math.round((v.leads.filter((l) => l.status === "Converted").length / v.leads.length) * 100)}% of new leads` : undefined },
          { label: "Typical first response", value: v.response === null ? "None" : `${v.response} h`, note: "Half are answered faster" },
          { label: "Open pipeline", value: inrShort(sum(open.map((o) => o.value))), href: "/opportunities" },
          ...(mine ? [{ label: `Won, ${quarterOf(now).label}`, value: inrShort(mine.won), note: `Target ${inrShort(mine.target)}` }] : []),
          { label: "Late follow-ups", value: late.length, alert: late.length > 0, href: "/work" },
        ]}
      />
      <div className="mt-5 grid gap-5 xl:grid-cols-2">
        <Card>
          <CardHeader title="From enquiry to client" subtitle={`Leads received in the last ${days} days`} />
          <div className="p-5">
            <Funnel
              stages={[
                { label: "Leads", value: v.leads.length },
                { label: "Contacted", value: v.leads.filter((l) => l.firstResponseAt).length },
                { label: "Opportunities", value: v.opps.length },
                { label: "Proposals", value: v.proposals },
                { label: "Won", value: v.won.length },
              ]}
            />
          </div>
        </Card>
        <Card>
          <CardHeader title="Sources" subtitle="Ranked by the value of opportunities they led to" />
          <div className="scroll-thin overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr>
                  <Th>Source</Th>
                  <Th className="text-right">Leads</Th>
                  <Th className="text-right">Converted</Th>
                  <Th className="text-right">Value</Th>
                </tr>
              </thead>
              <tbody>
                {v.sources.map((x) => (
                  <tr key={x.source}>
                    <Td className="text-ink">{x.source}</Td>
                    <Td className="text-right tabular-nums">{x.count}</Td>
                    <Td className="text-right tabular-nums">{x.rate}%</Td>
                    <Td className="text-right tabular-nums">{inrShort(x.value)}</Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {v.campaigns.length > 0 && (
            <p className="px-5 py-3 text-[0.82rem] text-ink-2">
              <b className="font-semibold text-ink">Campaigns:</b> {v.campaigns.map((c) => `${c.c} (${c.n} lead${c.n === 1 ? "" : "s"}, ${c.k} converted)`).join(", ")}.
            </p>
          )}
        </Card>
        <Card>
          <CardHeader title="Strongest open leads" subtitle="Highest score, last 60 days" action={<Link href="/leads" className="text-[0.84rem] font-semibold text-brand hover:underline">All leads</Link>} />
          {!hot.length ? (
            <EmptyState title="No open leads" />
          ) : (
            <ul className="divide-y divide-line-2">
              {hot.map(({ l, score }) => (
                <li key={l.id} className="flex items-center gap-3 px-5 py-3">
                  <span className="font-display w-9 text-xl font-semibold text-brand tabular-nums">{score}</span>
                  <span className="min-w-0 flex-1">
                    <Link href={`/leads/${l.ref}`} className={REF_LINK}>
                      {l.company}
                    </Link>
                    <span className="block truncate text-[0.8rem] text-ink-3">
                      {l.service}, {inrShort(l.value)}
                    </span>
                  </span>
                  <StatusBadge status={l.status} />
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardHeader title="Late follow-ups" subtitle="Oldest first" />
          <TaskList tasks={late.slice(0, 6)} showOwner empty="No late follow-ups" />
        </Card>
        {renewals.length > 0 && (
          <Card className="xl:col-span-2">
            <CardHeader title="Renewals in the next 60 days" />
            <ul className="grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
              {renewals.map((o) => (
                <li key={o.id} className="flex items-center justify-between gap-3 px-5 py-3">
                  <span className="min-w-0">
                    <Link href={`/clients/${o.ref}`} className={REF_LINK}>
                      {o.name}
                    </Link>
                    <span className="block text-[0.8rem] text-ink-3">
                      {fmtDate(o.renewal)}, relationship {clientHealth(s, o, now).label.toLowerCase()}
                    </span>
                  </span>
                  <Person id={o.rmId} size={22} />
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
      {me.role === "bdm" && (
        <p className="mt-5 text-[0.86rem] text-ink-2">
          Enquiries from the website arrive here automatically.{" "}
          <Link href="/enquire" target="_blank">
            <Button size="sm" variant="ghost">
              Open the enquiry form
            </Button>
          </Link>
        </p>
      )}
    </>
  );
}
