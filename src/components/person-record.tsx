"use client";

import { useEffect, useState } from "react";
import { Sparkles } from "lucide-react";
import { KPI_DEFS } from "@/lib/catalog";
import { agentAllowed } from "@/lib/ai/agents";
import { can, reportsOf } from "@/lib/rbac";
import { band, deptName, isLive, quarterOf, reviewScore, salesStats, userName, workload } from "@/lib/rules";
import { attempt, useStore } from "@/lib/store";
import type { User } from "@/lib/types";
import { addDays, addMonths, fmtDate, inrShort, isoDate, monthKey, monthLabel } from "@/lib/util";
import { AnswerCard, Thinking, useAgent } from "./assistant";
import { byDue, Facts, Figures, Person, TaskList, useScope } from "./bits";
import { Trend } from "./charts";
import { Badge, Button, Callout, Card, CardHeader, done, EmptyState, Input, PageHeader, Progress, StatusBadge, Textarea, useNow } from "./ui";

export const scoreTone = (n: number) => (n >= 90 ? "mint" : n >= 78 ? "amber" : "rose");

/** One person's measures, goals, review and coaching. The person sees their own; managers see their team. */
export function PersonRecord({ u }: { u: User }) {
  const { s, me, scope } = useScope();
  const now = useNow(60_000);
  const view = useStore((x) => x.viewRecord);
  const self = u.id === me.id;
  useEffect(() => {
    if (!self) view("review", `Performance record of ${u.name}`);
  }, [view, self, u.name]);
  const r = s.reviews.find((x) => x.userId === u.id)!;
  const score = reviewScore(r, KPI_DEFS);
  const w = workload(s, u.id, now);
  const sales = s.targets[u.id] ? salesStats(s, u.id, now) : null;
  const manager = !self && can(me, "performance.team") && reportsOf(s, me.id).some((x) => x.id === u.id);
  const months = Array.from({ length: 6 }, (_, i) => monthLabel(monthKey(addMonths(now, i - 6))));
  const tasks = scope.tasks.filter((t) => t.ownerId === u.id && t.status !== "Done").sort(byDue);
  const [coach, setCoach] = useState("");
  const { answer, busy, run } = useAgent("performance");
  return (
    <>
      <PageHeader eyebrow={`${u.title}, ${deptName(s, u.dept)}`} title={self ? "Your performance" : u.name} description={`${r.cycle} review`} actions={<StatusBadge status={r.status} />} />
      <Figures
        items={[
          { label: "Overall score", value: score, note: band(score) },
          { label: "Open tasks", value: w.open },
          { label: "Late tasks", value: w.overdue, alert: w.overdue > 0 },
          ...(w.engagements ? [{ label: "Live engagements", value: w.engagements }] : []),
          ...(sales ? [{ label: "Won this quarter", value: inrShort(sales.won), note: `Target ${inrShort(sales.target)}` }, { label: "Follow-ups kept", value: `${sales.followUpPct}%` }] : []),
        ]}
      />
      <div className="mt-5 grid gap-5 xl:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="space-y-5">
          <Card>
            <CardHeader title="Measures" subtitle="Each one counts towards the overall score by its weight" />
            <ul className="space-y-4 p-5">
              {KPI_DEFS.filter((k) => r.kpis[k.key]).map((k) => {
                const v = r.kpis[k.key];
                const pct = (v.actual / v.target) * 100;
                return (
                  <li key={k.key} className="grid gap-1 sm:grid-cols-[12rem_minmax(0,1fr)_7rem] sm:items-center sm:gap-4">
                    <span className="text-[0.88rem] text-ink">
                      {k.label} <span className="text-[0.78rem] text-ink-3">{k.weight}%</span>
                    </span>
                    <Progress value={pct} tone={scoreTone(pct)} label={k.label} />
                    <span className="text-[0.84rem] text-ink-2 tabular-nums sm:text-right">
                      <b className="font-semibold text-ink">{v.actual}</b> of {v.target}
                    </span>
                  </li>
                );
              })}
            </ul>
          </Card>
          <Card>
            <CardHeader title="Last six months" subtitle="Overall score" />
            <div className="p-5 pb-10">
              <Trend points={r.history} labels={months} min={50} max={110} />
            </div>
          </Card>
          <ReviewCard u={u} self={self} manager={manager} />
          {(manager || self) && (
            <Card>
              <CardHeader title="Open tasks" />
              <TaskList tasks={tasks.slice(0, 6)} empty="No open tasks" />
            </Card>
          )}
        </div>
        <div className="space-y-5">
          {agentAllowed(me, "performance") && (
            <Card>
              <CardHeader icon={<Sparkles className="h-4 w-4" />} title="What the measures show" action={<Button size="sm" loading={busy} onClick={() => void run(self ? "Explain my measures and suggest what to work on" : `Explain ${u.name}'s measures and suggest coaching topics`, { personId: u.id })}>Explain</Button>} />
              <div className="p-5">
                {busy ? <Thinking text="Reading the measures…" /> : answer ? <AnswerCard a={answer} agent="performance" className="border-0 p-0" /> : <p className="text-[0.86rem] text-ink-2">The assistant explains figures and suggests coaching topics. It never recommends decisions about employment or pay.</p>}
              </div>
            </Card>
          )}
          {sales && (
            <Card>
              <CardHeader title={`Sales, ${quarterOf(now).label}`} />
              <div className="p-5">
                <Progress value={(sales.won / sales.target) * 100} label="Target reached" />
                <Facts
                  className="mt-4"
                  rows={[
                    ["Won", `${inrShort(sales.won)} from ${sales.wonCount}`],
                    ["Lost", String(sales.lostCount)],
                    ["Open pipeline", inrShort(sales.pipeline)],
                    ["Expected from it", inrShort(sales.expected)],
                    ["Leads contacted", `${sales.contacted} of ${sales.leads}`],
                    ["Leads qualified", `${sales.qualified} of ${sales.leads}`],
                  ]}
                />
                {manager && me.role !== "hr" && <TargetForm u={u} value={sales.target} />}
              </div>
            </Card>
          )}
          <Card>
            <CardHeader title="Goals" />
            <ul className="space-y-4 p-5">
              {r.goals.map((g, i) => (
                <li key={g.text}>
                  <div className="flex justify-between gap-3 text-[0.88rem]">
                    <span className="text-ink">{g.text}</span>
                    <span className="font-semibold tabular-nums">{g.progress}%</span>
                  </div>
                  {self && r.status !== "Completed" ? (
                    <input type="range" min={0} max={100} step={10} value={g.progress} aria-label={`Progress on ${g.text}`} className="mt-2 w-full accent-[var(--color-brand)]" onChange={(e) => done(attempt(() => s.setGoal(r.id, i, Number(e.target.value))))} />
                  ) : (
                    <Progress className="mt-2" value={g.progress} label={g.text} />
                  )}
                </li>
              ))}
            </ul>
          </Card>
          {(manager || self || me.role === "executive") && (
            <Card>
              <CardHeader title="Coaching notes" subtitle={manager ? `${u.name.split(" ")[0]} can read these` : undefined} />
              <div className="space-y-4 p-5">
                {manager && (
                  <form
                    noValidate
                    onSubmit={(e) => {
                      e.preventDefault();
                      if (done(attempt(() => s.addCoaching(u.id, coach)), "Coaching note added")) setCoach("");
                    }}
                  >
                    <Textarea value={coach} onChange={(e) => setCoach(e.target.value)} placeholder="What did you agree?" aria-label="Coaching note" maxLength={600} />
                    <Button type="submit" size="sm" className="mt-2" disabled={!coach.trim()}>
                      Add note
                    </Button>
                  </form>
                )}
                {r.coaching.map((c) => (
                  <div key={c.at} className="border-t border-line-2 pt-3 text-[0.88rem] first:border-0 first:pt-0">
                    <p className="text-ink">{c.text}</p>
                    <p className="mt-1 text-[0.78rem] text-ink-3">
                      {userName(s, c.by)}, {fmtDate(c.at)}
                    </p>
                  </div>
                ))}
                {!r.coaching.length && <p className="text-sm text-ink-3">No notes yet.</p>}
              </div>
            </Card>
          )}
          {(manager || self || me.role === "executive") && <PlanCard u={u} manager={manager} self={self} />}
          {w.engagements > 0 && (
            <Card className="p-5">
              <p className="text-[0.95rem] font-bold">Current work</p>
              <ul className="mt-2 space-y-1.5 text-[0.86rem] text-ink-2">
                {scope.engagements.filter((e) => isLive(e) && (e.leadId === u.id || e.team.includes(u.id))).slice(0, 6).map((e) => (
                  <li key={e.id}>
                    {e.title} <Badge>{e.status}</Badge>
                  </li>
                ))}
              </ul>
            </Card>
          )}
        </div>
      </div>
    </>
  );
}

/** Agreed improvement actions with due dates. The manager adds them; the person or the manager ticks them off. */
function PlanCard({ u, manager, self }: { u: User; manager: boolean; self: boolean }) {
  const { s } = useScope();
  const now = useNow(60_000);
  const r = s.reviews.find((x) => x.userId === u.id)!;
  const [text, setText] = useState("");
  const [due, setDue] = useState(isoDate(addDays(now, 14)));
  const today = isoDate(now);
  const left = r.plan.filter((x) => !x.done).length;
  return (
    <Card>
      <CardHeader title="Improvement plan" subtitle={r.plan.length ? `${r.plan.length - left} of ${r.plan.length} done` : "Actions agreed with the manager"} />
      <div className="space-y-3 p-5">
        {r.plan.map((x) => {
          const late = !x.done && x.due < today;
          return (
            <label key={x.id} className="flex items-start gap-3 text-[0.88rem]">
              <input
                type="checkbox"
                className="mt-1 h-4 w-4 accent-[var(--color-brand)]"
                checked={x.done}
                disabled={!(manager || self)}
                onChange={(e) => done(attempt(() => s.setPlanItem(u.id, x.id, e.target.checked)), e.target.checked ? "Action completed" : "Action reopened")}
              />
              <span className="min-w-0 flex-1">
                <span className={x.done ? "text-ink-3 line-through" : "text-ink"}>{x.text}</span>
                <span className={late ? "block text-[0.78rem] font-semibold text-rose" : "block text-[0.78rem] text-ink-3"}>
                  {late ? "Overdue, was due" : "Due"} {fmtDate(x.due)}, agreed with {userName(s, x.by)}
                </span>
              </span>
            </label>
          );
        })}
        {!r.plan.length && <p className="text-sm text-ink-3">No actions agreed.</p>}
        {manager && (
          <form
            noValidate
            className="grid gap-2 border-t border-line-2 pt-4 sm:grid-cols-[minmax(0,1fr)_10rem_auto]"
            onSubmit={(e) => {
              e.preventDefault();
              if (done(attempt(() => s.addPlanItem(u.id, text, due)), "Action added")) setText("");
            }}
          >
            <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Agreed action" aria-label="Agreed action" maxLength={200} />
            <Input type="date" value={due} min={today} onChange={(e) => setDue(e.target.value)} aria-label="Due date" />
            <Button type="submit" size="sm" variant="secondary" disabled={!text.trim()}>
              Add
            </Button>
          </form>
        )}
      </div>
    </Card>
  );
}

function TargetForm({ u, value }: { u: User; value: number }) {
  const s = useStore();
  const [v, setV] = useState(String(value / 100000));
  return (
    <form
      noValidate
      className="mt-4 flex items-end gap-2 border-t border-line-2 pt-4"
      onSubmit={(e) => {
        e.preventDefault();
        done(attempt(() => s.setTarget(u.id, Math.round(Number(v) * 100000))), "Target saved");
      }}
    >
      <div className="flex-1">
        <label htmlFor="target" className="text-[0.8rem] text-ink-3">
          Quarterly target (₹ lakh)
        </label>
        <Input id="target" type="number" value={v} onChange={(e) => setV(e.target.value)} />
      </div>
      <Button type="submit" variant="secondary" disabled={Number(v) * 100000 === value}>
        Save
      </Button>
    </form>
  );
}

const STEPS = ["Self review", "Manager review", "HR sign-off", "Completed"] as const;
function ReviewCard({ u, self, manager }: { u: User; self: boolean; manager: boolean }) {
  const { s, me } = useScope();
  const r = s.reviews.find((x) => x.userId === u.id)!;
  const [text, setText] = useState("");
  const write = (self && r.status === "Self review") || (manager && r.status === "Manager review");
  const at = STEPS.indexOf(r.status);
  return (
    <Card>
      <CardHeader title="Quarterly review" />
      <div className="space-y-5 p-5">
        <ol className="grid grid-cols-4 gap-2 text-[0.78rem]">
          {STEPS.map((x, i) => (
            <li key={x} className={i <= at ? "font-semibold text-brand" : "text-ink-3"}>
              <span className={`mb-1.5 block h-1 rounded-full ${i <= at ? "bg-brand" : "bg-line-2"}`} />
              {x}
            </li>
          ))}
        </ol>
        <Quote title={self ? "Your self review" : "Self review"} text={r.selfNote} empty="Not written yet" />
        {(r.managerNote || at > 1) && <Quote title={`Feedback from ${userName(s, u.managerId)}`} text={r.managerNote} empty="No written feedback" />}
        {write && (
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              const ok = self ? done(attempt(() => s.saveSelfReview(r.id, text)), "Sent to your manager") : done(attempt(() => s.managerReview(r.id, text)), "Review sent to HR");
              if (ok) setText("");
            }}
          >
            <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={4} maxLength={1500} placeholder={self ? "What went well, what was hard, and what support would help?" : "What went well, and what should change next quarter?"} aria-label={self ? "Your review" : "Manager feedback"} />
            <Button type="submit" className="mt-2" disabled={!text.trim()}>
              {self ? "Send to your manager" : "Send to HR"}
            </Button>
          </form>
        )}
        {r.status === "HR sign-off" && can(me, "people.manage") && !self && (
          <Button onClick={() => done(attempt(() => s.signOffReview(r.id)), "Review completed")}>Complete the review</Button>
        )}
        {!write && r.status === "Manager review" && self && <Callout>Your manager is writing their feedback.</Callout>}
      </div>
    </Card>
  );
}
const Quote = ({ title, text, empty }: { title: string; text: string; empty: string }) => (
  <div>
    <p className="text-[0.82rem] font-semibold text-ink-2">{title}</p>
    <p className={text ? "mt-1 text-[0.9rem] text-ink" : "mt-1 text-[0.88rem] text-ink-3"}>{text || empty}</p>
  </div>
);

/** Sales ranking. Who sees it is a firm setting. */
export function Leaderboard({ ids }: { ids: string[] }) {
  const { s, me } = useScope();
  const now = useNow(60_000);
  const rows = ids.map((id) => salesStats(s, id, now)).sort((a, b) => b.won / Math.max(1, b.target) - a.won / Math.max(1, a.target));
  return (
    <Card className="h-fit">
      <CardHeader title={`Leaderboard, ${quarterOf(now).label}`} subtitle="Share of target reached" />
      {!rows.length ? (
        <EmptyState title="No targets set" />
      ) : (
        <ol className="divide-y divide-line-2">
          {rows.slice(0, 8).map((x, i) => (
            <li key={x.userId} className={`flex items-center gap-3 px-5 py-2.5 ${x.userId === me.id ? "bg-brand-tint" : ""}`}>
              <span className="w-5 text-[0.86rem] font-semibold text-ink-3 tabular-nums">{i + 1}</span>
              <span className="min-w-0 flex-1 text-[0.88rem]">
                <Person id={x.userId} />
              </span>
              <span className="text-[0.88rem] font-semibold tabular-nums">{Math.round((x.won / Math.max(1, x.target)) * 100)}%</span>
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
