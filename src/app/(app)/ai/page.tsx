"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Check, ThumbsDown, ThumbsUp } from "lucide-react";
import { AGENT_KEYS, AGENTS, agentAllowed } from "@/lib/ai/agents";
import evals from "@/lib/ai/eval-results.json";
import { can } from "@/lib/rbac";
import { userName } from "@/lib/rules";
import { useStore } from "@/lib/store";
import type { AgentKey, AiRun } from "@/lib/types";
import { fmtDate, fmtDateTime, sum } from "@/lib/util";
import { AiStatus, AnswerText, Assistant } from "@/components/assistant";
import { Facts, Figures, More, useScope, useTab } from "@/components/bits";
import { Guard } from "@/components/shell";
import { Badge, Card, CardHeader, cx, Drawer, EmptyState, PageHeader, Select, Table, Tabs, Td, Th } from "@/components/ui";

const TABS = ["assistants", "oversight", "limits"] as const;
/** Assistants that work on one record open from that record's page. */
const PLACE: Partial<Record<AgentKey, { where: string; href: string; link: string }>> = {
  intake: { where: "Open a lead and choose “Suggest a triage”. You confirm the service, owner and priority.", href: "/leads", link: "Go to leads" },
  qualify: { where: "Open a lead to get questions for the first call, with the gaps it found.", href: "/leads", link: "Go to leads" },
  copilot: { where: "Open a lead, opportunity, client, matter or mandate and ask for a summary.", href: "/clients", link: "Go to clients" },
  followup: { where: "Open a lead, opportunity or client and ask for a follow-up. You edit and approve it.", href: "/opportunities", link: "Go to opportunities" },
  proposal: { where: "Open an opportunity and draft its proposal from the approved template.", href: "/opportunities", link: "Go to opportunities" },
  document: { where: "Open a matter or mandate, choose Documents, then “Read with AI”.", href: "/matters", link: "Go to matters" },
};

export default function AiPage() {
  return (
    <Guard perm={["ai.use", "ai.oversight"]} what="the AI workspace">
      <Ai />
    </Guard>
  );
}

function Ai() {
  const { me } = useScope();
  const watch = can(me, "ai.oversight");
  const use = can(me, "ai.use");
  const [tab, setTab] = useTab(use ? "assistants" : "oversight", TABS);
  const items = [...(use ? [{ value: "assistants" as const, label: "Assistants" }] : []), ...(watch ? [{ value: "oversight" as const, label: "Oversight" }] : []), { value: "limits" as const, label: "What each one may do" }];
  const on = items.some((i) => i.value === tab) ? tab : items[0].value;
  return (
    <>
      <PageHeader title="AI workspace" description="Assistants read only what you can open. They suggest and draft; a person decides." actions={<AiStatus />} />
      <Tabs className="mb-5 w-fit max-w-full" value={on} onChange={setTab} items={items} />
      {on === "assistants" ? <Assistants /> : on === "oversight" ? <Oversight /> : <Limits />}
    </>
  );
}

function Assistants() {
  const { me } = useScope();
  const mine = AGENT_KEYS.filter((k) => agentAllowed(me, k));
  const [agent, setAgent] = useTab<AgentKey>("knowledge", mine, "agent");
  const place = PLACE[agent];
  const def = AGENTS[agent];
  const ready = place && (agent !== "document" || can(me, "matters.view")) ? place.href : agent === "document" ? "/mandates" : "/";
  return (
    <div className="grid gap-5 lg:grid-cols-[19rem_minmax(0,1fr)]">
      <Card className="h-fit p-2">
        <ul className="grid gap-0.5 sm:grid-cols-2 lg:grid-cols-1">
          {[...mine].sort((a, b) => Number(Boolean(PLACE[a])) - Number(Boolean(PLACE[b]))).map((k) => (
            <li key={k}>
              <button onClick={() => setAgent(k)} aria-current={k === agent} className={cx("w-full rounded-lg px-3 py-2.5 text-left", k === agent ? "bg-brand-soft" : "hover:bg-paper")}>
                <span className={cx("block text-[0.88rem] font-semibold", k === agent ? "text-brand" : "text-ink")}>{AGENTS[k].name}</span>
                <span className="block text-[0.8rem] text-ink-3">{AGENTS[k].short}</span>
              </button>
            </li>
          ))}
        </ul>
      </Card>
      <Card className="min-w-0 overflow-hidden">
        {place ? (
          <div className="p-6 sm:p-8">
            <h2 className="font-display text-2xl font-semibold text-ink">{def.name}</h2>
            <p className="mt-2 max-w-xl text-[0.95rem] text-ink-2">{def.purpose}</p>
            <p className="mt-5 max-w-xl text-[0.95rem] text-ink">{place.where}</p>
            <Link href={ready} className="mt-4 inline-flex items-center gap-1.5 font-semibold text-brand hover:underline">
              {agent === "document" && ready === "/mandates" ? "Go to mandates" : place.link} <ArrowRight className="h-4 w-4" />
            </Link>
          </div>
        ) : (
          <Assistant key={agent} agent={agent} className="h-[min(44rem,calc(100dvh-16rem))] min-h-[28rem]" />
        )}
      </Card>
    </div>
  );
}

function Oversight() {
  const { s, scope } = useScope();
  const log = useStore((x) => x.log);
  useEffect(() => { log("ai.oversight_view", "assistant", "AI activity reviewed"); }, [log]);
  const [f, setF] = useState({ agent: "", result: "" });
  const [max, setMax] = useState(20);
  const [sel, setSel] = useState<AiRun | null>(null);
  const open = useMemo(() => new Set(scope.engagements.map((e) => e.ref)), [scope]);
  const hidden = (r: AiRun) => s.engagements.some((e) => e.restricted && !open.has(e.ref) && (r.sources.includes(e.ref) || r.answer.includes(e.ref) || r.prompt.includes(e.title)));
  const runs = s.aiRuns;
  const rows = runs.filter((r) => (!f.agent || r.agent === f.agent) && (!f.result || (f.result === "repaired" ? r.validation === "repaired" : f.result === "down" ? r.feedback === "down" : r.outcome === f.result)));
  const decided = runs.filter((r) => r.outcome);
  const kept = decided.filter((r) => r.outcome !== "dismissed");
  const cases = sum(evals.agents.map((a) => a.cases));
  const passed = sum(evals.agents.map((a) => a.passed));
  return (
    <div className="space-y-5">
      <Figures
        items={[
          { label: "Answers", value: runs.length },
          { label: "Accepted by people", value: `${decided.length ? Math.round((kept.length / decided.length) * 100) : 0}%`, note: `${decided.filter((r) => r.outcome === "modified").length} after edits` },
          { label: "Corrected by checks", value: runs.filter((r) => r.validation === "repaired").length },
          { label: "Answered by the AI model", value: runs.filter((r) => r.mode === "live").length, note: "The rest came from rules" },
          { label: "Estimated model cost", value: `$${sum(runs.map((r) => r.costUsd)).toFixed(2)}` },
        ]}
      />
      <Card>
        <div className="flex flex-wrap gap-2 px-4 py-3">
          <Select className="w-60" aria-label="Assistant" value={f.agent} onChange={(e) => setF({ ...f, agent: e.target.value })}>
            <option value="">All assistants</option>
            {AGENT_KEYS.map((k) => (
              <option key={k} value={k}>
                {AGENTS[k].name}
              </option>
            ))}
          </Select>
          <Select className="w-48" aria-label="Result" value={f.result} onChange={(e) => setF({ ...f, result: e.target.value })}>
            <option value="">Any result</option>
            <option value="accepted">Accepted</option>
            <option value="modified">Accepted with edits</option>
            <option value="dismissed">Dismissed</option>
            <option value="repaired">Corrected by checks</option>
            <option value="down">Marked not helpful</option>
          </Select>
        </div>
        {!rows.length ? (
          <EmptyState title="No answers match" />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Question</Th>
                <Th>Assistant</Th>
                <Th>Asked by</Th>
                <Th>Result</Th>
                <Th>When</Th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, max).map((r) => (
                <tr key={r.id} className="hover:bg-paper/60">
                  <Td className="max-w-sm">
                    {hidden(r) ? (
                      <span className="text-ink-3">About a restricted record</span>
                    ) : (
                      <button className="line-clamp-2 text-left font-semibold text-ink hover:text-brand" onClick={() => setSel(r)}>
                        {r.prompt}
                      </button>
                    )}
                  </Td>
                  <Td>{AGENTS[r.agent].name.replace(" Agent", "")}</Td>
                  <Td>{userName(s, r.by)}</Td>
                  <Td>
                    <span className="flex flex-wrap gap-1">
                      {r.outcome ? <Badge tone={r.outcome === "dismissed" ? "neutral" : "mint"}>{r.outcome === "modified" ? "Accepted with edits" : r.outcome === "accepted" ? "Accepted" : "Dismissed"}</Badge> : <span className="text-ink-3">Read only</span>}
                      {r.validation === "repaired" && <Badge tone="amber">Corrected</Badge>}
                      {r.feedback === "up" && <ThumbsUp className="h-4 w-4 text-mint" aria-label="Helpful" />}
                      {r.feedback === "down" && <ThumbsDown className="h-4 w-4 text-rose" aria-label="Not helpful" />}
                    </span>
                  </Td>
                  <Td className="whitespace-nowrap">{fmtDateTime(r.createdAt)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
        <More shown={max} total={rows.length} onMore={() => setMax(max + 40)} />
      </Card>
      <Card>
        <CardHeader title="Evaluation results" subtitle={`${passed} of ${cases} cases passed, ${fmtDate(evals.generatedAt)}. They cover the rules engine and the output checks, not the live model.`} />
        <Table>
          <thead>
            <tr>
              <Th>Assistant</Th>
              <Th>Passed</Th>
              <Th>What was checked</Th>
            </tr>
          </thead>
          <tbody>
            {evals.agents.map((a) => (
              <tr key={a.agent}>
                <Td className="font-semibold text-ink">{AGENTS[a.agent as AgentKey].name}</Td>
                <Td className="whitespace-nowrap tabular-nums">
                  {a.passed} of {a.cases}
                </Td>
                <Td>{a.checks.join("; ")}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      </Card>
      <Drawer open={Boolean(sel)} onClose={() => setSel(null)} title={<p className="font-semibold">{sel && AGENTS[sel.agent].name}</p>}>
        {sel && (
          <div className="space-y-5 p-5">
            <div>
              <p className="text-[0.8rem] text-ink-3">Question</p>
              <p className="mt-1 text-[0.92rem] font-medium text-ink">{sel.prompt}</p>
            </div>
            <div>
              <p className="mb-1 text-[0.8rem] text-ink-3">Answer</p>
              <AnswerText text={sel.answer} />
            </div>
            <Facts
              rows={[
                ["Asked by", userName(s, sel.by)],
                ["When", fmtDateTime(sel.createdAt)],
                ["Answered by", sel.mode === "live" ? sel.model : "Rules engine"],
                ["Time taken", sel.latencyMs < 1000 ? `${sel.latencyMs} ms` : `${(sel.latencyMs / 1000).toFixed(1)} s`],
                ["Tokens", `${sel.tokensIn} in, ${sel.tokensOut} out`],
                ["Estimated cost", `$${sel.costUsd.toFixed(4)}`],
                ["Data used", sel.tools.map((t) => t.replace(/_/g, " ")).join(", ")],
                ["Sources", sel.sources.join(", ") || "None"],
                ["Output check", sel.validation === "repaired" ? "Corrected before it was shown" : "Passed"],
                ["Prompt version", sel.promptVersion],
                ["Run", sel.traceId],
                ...(sel.note ? ([["Note", sel.note]] as [string, string][]) : []),
              ]}
            />
          </div>
        )}
      </Drawer>
    </div>
  );
}

function Limits() {
  return (
    <Card>
      <ul className="divide-y divide-line-2">
        {AGENT_KEYS.map((k) => {
          const a = AGENTS[k];
          return (
            <li key={k} className="grid gap-x-8 gap-y-4 px-5 py-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,2fr)_minmax(0,2fr)]">
              <div>
                <h2 className="text-[1rem] font-semibold text-ink">{a.name}</h2>
                <p className="mt-1 text-[0.88rem] text-ink-2">{a.purpose}</p>
              </div>
              <div className="text-[0.86rem]">
                <p className="font-semibold text-ink">Reads</p>
                <ul className="mt-1.5 space-y-1 text-ink-2">
                  {a.data.map((x) => (
                    <li key={x} className="flex gap-2">
                      <Check className="mt-0.5 h-4 w-4 shrink-0 text-mint" /> {x}
                    </li>
                  ))}
                </ul>
                <p className="mt-3 text-ink-3">If it fails: {a.failure.charAt(0).toLowerCase() + a.failure.slice(1)}</p>
              </div>
              <div className="text-[0.86rem]">
                <p className="font-semibold text-ink">Never</p>
                <ul className="mt-1.5 list-disc space-y-1 pl-5 text-ink-2">
                  {a.never.map((x) => (
                    <li key={x}>{x}</li>
                  ))}
                </ul>
                <p className="mt-3 text-ink-3">Hands over to: {a.handoff.toLowerCase()}</p>
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
