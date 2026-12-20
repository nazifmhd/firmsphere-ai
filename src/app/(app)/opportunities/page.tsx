"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { LOST_REASONS, STAGES } from "@/lib/catalog";
import { can } from "@/lib/rbac";
import { isClosed, isOverdue, quarterOf, weighted } from "@/lib/rules";
import { attempt } from "@/lib/store";
import type { Opp, Stage } from "@/lib/types";
import { addMonths, fmtDate, inrShort, isoDate, monthKey, monthLabel, sum } from "@/lib/util";
import { Bars } from "@/components/charts";
import { Figures, More, Person, ReasonModal, REF_LINK, useScope, useTab } from "@/components/bits";
import { Guard } from "@/components/shell";
import { Card, CardHeader, cx, done, EmptyState, PageHeader, SearchInput, Select, StatusBadge, Table, Tabs, Td, Th, useNow } from "@/components/ui";

const OPEN = STAGES.filter((s) => s !== "Won" && s !== "Lost");

export default function OpportunitiesPage() {
  return (
    <Guard perm="opps.view" what="opportunities">
      <Opportunities />
    </Guard>
  );
}

function Opportunities() {
  const { s, me, scope } = useScope();
  const now = useNow(60_000);
  const [tab, setTab] = useTab("board", ["board", "list", "forecast"] as const);
  const [f, setF] = useState({ q: "", pipeline: "", owner: "" });
  const list = useMemo(() => scope.opps.filter((o) => (!f.q || `${o.company} ${o.name} ${o.ref}`.toLowerCase().includes(f.q.toLowerCase())) && (!f.pipeline || o.pipeline === f.pipeline) && (!f.owner || o.ownerId === f.owner)), [scope.opps, f]);
  const open = list.filter((o) => !isClosed(o));
  const q = quarterOf(now);
  const won = list.filter((o) => o.stage === "Won" && o.closedAt && new Date(o.closedAt) >= q.from);
  const owners = s.users.filter((u) => scope.opps.some((o) => o.ownerId === u.id));
  const yearAgo = addMonths(now, -12);
  const year = { won: list.filter((o) => o.stage === "Won" && o.closedAt && new Date(o.closedAt) >= yearAgo), lost: list.filter((o) => o.stage === "Lost" && o.closedAt && new Date(o.closedAt) >= yearAgo).length };
  return (
    <>
      <PageHeader title="Opportunities" description="Work we hope to win, by stage." />
      <Figures
        items={[
          { label: "Open", value: open.length },
          { label: "Pipeline", value: inrShort(sum(open.map((o) => o.value))) },
          { label: "Expected", value: inrShort(sum(open.map(weighted))), note: "Value times probability" },
          { label: `Won in ${q.label}`, value: inrShort(sum(won.map((o) => o.value))), note: `${won.length} won` },
          { label: "Average deal, 12 months", value: inrShort(year.won.length ? sum(year.won.map((o) => o.value)) / year.won.length : 0), note: `Win rate ${year.won.length + year.lost ? Math.round((year.won.length / (year.won.length + year.lost)) * 100) : 0}%` },
        ]}
      />
      <div className="my-4 flex flex-wrap items-center gap-2">
        <Tabs value={tab} onChange={setTab} items={[{ value: "board", label: "Board" }, { value: "list", label: "List" }, { value: "forecast", label: "Forecast" }]} />
        <SearchInput value={f.q} onChange={(v) => setF({ ...f, q: v })} placeholder="Company, name or reference" />
        <Select className="w-48" aria-label="Pipeline" value={f.pipeline} onChange={(e) => setF({ ...f, pipeline: e.target.value })}>
          <option value="">All pipelines</option>
          <option>Legal &amp; advisory</option>
          <option>Merchant banking</option>
        </Select>
        {owners.length > 1 && (
          <Select className="w-48" aria-label="Owner" value={f.owner} onChange={(e) => setF({ ...f, owner: e.target.value })}>
            <option value="">Any owner</option>
            {owners.map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </Select>
        )}
      </div>
      {tab === "board" ? <Board list={open} edit={can(me, "opps.edit")} /> : tab === "list" ? <List list={list} /> : <Forecast list={open} all={list} />}
    </>
  );
}

function Board({ list, edit }: { list: Opp[]; edit: boolean }) {
  const { s } = useScope();
  const now = useNow(60_000);
  const [drag, setDrag] = useState<Opp | null>(null);
  const [over, setOver] = useState<Stage | null>(null);
  const [lose, setLose] = useState<Opp | null>(null);
  const move = (o: Opp, stage: Stage) => {
    if (stage === "Lost") return setLose(o);
    done(attempt(() => s.moveOpp(o.id, stage)), `Moved to ${stage}`);
  };
  const late = new Set(s.tasks.filter((t) => t.on === "opp" && isOverdue(t, now)).map((t) => t.onId));
  return (
    <>
      <div className="scroll-thin flex gap-3 overflow-x-auto pb-4">
        {OPEN.map((stage) => {
          const cards = list.filter((o) => o.stage === stage).sort((a, b) => b.value - a.value);
          return (
            <section
              key={stage}
              aria-label={stage}
              className={cx("flex w-64 shrink-0 flex-col rounded-xl p-2 transition-colors", over === stage ? "bg-brand-soft" : "bg-paper-2/70")}
              onDragOver={(e) => {
                if (!drag) return;
                e.preventDefault();
                setOver(stage);
              }}
              onDragLeave={() => setOver(null)}
              onDrop={() => {
                if (drag) move(drag, stage);
                setDrag(null);
                setOver(null);
              }}
            >
              <header className="flex items-baseline justify-between px-1.5 pt-1 pb-2">
                <h2 className="text-[0.84rem] font-semibold">{stage}</h2>
                <span className="text-[0.76rem] text-ink-3 tabular-nums">
                  {cards.length}, {inrShort(sum(cards.map((o) => o.value)))}
                </span>
              </header>
              <div className="space-y-2">
                {cards.map((o) => (
                  <article key={o.id} draggable={edit} onDragStart={() => setDrag(o)} onDragEnd={() => setDrag(null)} className={cx("rounded-lg border border-line bg-card p-3 shadow-card", edit && "cursor-grab active:cursor-grabbing")}>
                    <Link href={`/opportunities/${o.ref}`} className="text-[0.87rem] font-semibold text-ink hover:text-brand">
                      {o.company}
                    </Link>
                    <p className="mt-0.5 text-[0.8rem] text-ink-2">{o.name}</p>
                    <div className="mt-2 flex items-center justify-between text-[0.8rem]">
                      <span className="font-semibold tabular-nums">{inrShort(o.value)}</span>
                      <span className={cx("text-ink-3", o.closeDate < isoDate(now) && "font-semibold text-rose")}>{fmtDate(o.closeDate, { day: "numeric", month: "short" })}</span>
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2 border-t border-line-2 pt-2 text-[0.78rem]">
                      <Person id={o.ownerId} size={20} />
                      {late.has(o.id) && <span className="shrink-0 font-semibold text-rose">Late task</span>}
                    </div>
                    {edit && (
                      <select aria-label={`Move ${o.company} to`} value="" onChange={(e) => move(o, e.target.value as Stage)} className="mt-2 w-full rounded-md border border-line-2 bg-paper px-2 py-1 text-[0.78rem] text-ink-2">
                        <option value="">Move to…</option>
                        {STAGES.filter((x) => x !== o.stage && (x !== "Due Diligence" || s.settings.pipelines.find((p) => p.name === o.pipeline)?.diligence !== false)).map((x) => (
                          <option key={x}>{x}</option>
                        ))}
                      </select>
                    )}
                  </article>
                ))}
                {!cards.length && <p className="rounded-lg border border-dashed border-line px-3 py-5 text-center text-[0.8rem] text-ink-3">Nothing here</p>}
              </div>
            </section>
          );
        })}
      </div>
      {lose && (
        <ReasonModal
          onClose={() => setLose(null)}
          title={`Mark ${lose.company} as lost?`}
          label="Reason"
          options={LOST_REASONS}
          confirm="Mark as lost"
          danger
          onConfirm={(r) => {
            if (done(attempt(() => s.moveOpp(lose.id, "Lost", r)), "Marked as lost")) setLose(null);
          }}
        />
      )}
    </>
  );
}

function List({ list }: { list: Opp[] }) {
  const [max, setMax] = useState(25);
  const [stage, setStage] = useState("");
  const rows = list.filter((o) => !stage || o.stage === stage).sort((a, b) => Number(isClosed(a)) - Number(isClosed(b)) || a.closeDate.localeCompare(b.closeDate));
  return (
    <Card>
      <div className="px-4 py-3">
        <Select className="w-52" aria-label="Stage" value={stage} onChange={(e) => setStage(e.target.value)}>
          <option value="">Any stage</option>
          {STAGES.map((x) => (
            <option key={x}>{x}</option>
          ))}
        </Select>
      </div>
      {!rows.length ? (
        <EmptyState title="No opportunities match" />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Opportunity</Th>
              <Th>Stage</Th>
              <Th className="text-right">Value</Th>
              <Th className="text-right">Probability</Th>
              <Th>Owner</Th>
              <Th>Close date</Th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, max).map((o) => (
              <tr key={o.id} className="hover:bg-paper/60">
                <Td>
                  <Link href={`/opportunities/${o.ref}`} className={REF_LINK}>
                    {o.company}
                  </Link>
                  <p className="text-[0.78rem] text-ink-3">
                    {o.ref}, {o.name}
                  </p>
                </Td>
                <Td>
                  <StatusBadge status={o.stage} />
                </Td>
                <Td className="text-right tabular-nums">{inrShort(o.value)}</Td>
                <Td className="text-right tabular-nums">{o.probability}%</Td>
                <Td>
                  <Person id={o.ownerId} />
                </Td>
                <Td className="whitespace-nowrap">{fmtDate(o.closedAt ?? o.closeDate)}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <More shown={max} total={rows.length} onMore={() => setMax(max + 50)} />
    </Card>
  );
}

function Forecast({ list, all }: { list: Opp[]; all: Opp[] }) {
  const now = useNow(60_000);
  const yearAgo = addMonths(now, -12);
  const byOwner = [...new Set(all.map((o) => o.ownerId))]
    .map((id) => {
      const mine = all.filter((o) => o.ownerId === id);
      const live = mine.filter((o) => !isClosed(o));
      const won = mine.filter((o) => o.stage === "Won" && o.closedAt && new Date(o.closedAt) >= yearAgo);
      const lost = mine.filter((o) => o.stage === "Lost" && o.closedAt && new Date(o.closedAt) >= yearAgo).length;
      return { id, open: live.length, pipeline: sum(live.map((o) => o.value)), expected: Math.round(sum(live.map(weighted))), won: won.length, wonValue: sum(won.map((o) => o.value)), lost, avg: won.length ? sum(won.map((o) => o.value)) / won.length : 0 };
    })
    .sort((a, b) => b.pipeline - a.pipeline);
  const months = Array.from({ length: 4 }, (_, i) => monthKey(addMonths(new Date(now.getFullYear(), now.getMonth(), 1), i)));
  const rows = months.map((m, i) => {
    const x = list.filter((o) => (i === 0 ? monthKey(o.closeDate) <= m : monthKey(o.closeDate) === m));
    return { m, count: x.length, value: sum(x.map((o) => o.value)), expected: Math.round(sum(x.map(weighted))) };
  });
  return (
    <div className="grid gap-5 lg:grid-cols-2">
      <Card>
        <CardHeader title="Expected revenue by closing month" subtitle="Value multiplied by the probability of each stage" />
        <div className="p-5">
          <Bars data={rows.map((r) => ({ label: monthLabel(r.m), value: r.expected }))} format={inrShort} height={200} />
        </div>
      </Card>
      <Card>
        <CardHeader title="Detail" subtitle="Dates already passed are counted in the current month" />
        <table className="w-full text-left text-sm">
          <thead>
            <tr>
              <Th>Month</Th>
              <Th className="text-right">Count</Th>
              <Th className="text-right">Pipeline</Th>
              <Th className="text-right">Expected</Th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.m}>
                <Td>{monthLabel(r.m, true)}</Td>
                <Td className="text-right tabular-nums">{r.count}</Td>
                <Td className="text-right tabular-nums">{inrShort(r.value)}</Td>
                <Td className="text-right font-semibold text-ink tabular-nums">{inrShort(r.expected)}</Td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
      <Card className="lg:col-span-2">
        <CardHeader title="By owner" subtitle="Open work now, and results over the last 12 months" />
        <div className="scroll-thin overflow-x-auto">
          <table className="w-full min-w-[720px] text-left text-sm">
            <thead>
              <tr>
                <Th>Owner</Th>
                <Th className="text-right">Open</Th>
                <Th className="text-right">Pipeline</Th>
                <Th className="text-right">Expected</Th>
                <Th className="text-right">Won</Th>
                <Th className="text-right">Lost</Th>
                <Th className="text-right">Won value</Th>
                <Th className="text-right">Average deal</Th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line-2">
              {byOwner.map((r) => (
                <tr key={r.id}>
                  <Td>
                    <Person id={r.id} size={24} />
                  </Td>
                  <Td className="text-right tabular-nums">{r.open}</Td>
                  <Td className="text-right tabular-nums">{inrShort(r.pipeline)}</Td>
                  <Td className="text-right tabular-nums">{inrShort(r.expected)}</Td>
                  <Td className="text-right tabular-nums">{r.won}</Td>
                  <Td className="text-right tabular-nums">{r.lost}</Td>
                  <Td className="text-right tabular-nums">{inrShort(r.wonValue)}</Td>
                  <Td className="text-right font-semibold text-ink tabular-nums">{r.avg ? inrShort(r.avg) : "–"}</Td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {!byOwner.length && <EmptyState title="No opportunities match these filters" />}
      </Card>
    </div>
  );
}
