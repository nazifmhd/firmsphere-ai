"use client";

import Link from "next/link";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowUp, BookOpen, Check, ChevronDown, Copy, Hand, ListPlus, Sparkles, ThumbsDown, ThumbsUp } from "lucide-react";
import { create } from "zustand";
import { AGENTS } from "@/lib/ai/agents";
import { runAgent, type AgentOpts } from "@/lib/ai/client";
import type { AgentResponse } from "@/lib/ai/shared";
import { attempt, useMe, useStore } from "@/lib/store";
import type { AgentKey, AgentOutput, EntityType } from "@/lib/types";
import { addDays, clockNow } from "@/lib/util";
import { Badge, Button, cx, done, Input, Textarea, toast } from "./ui";

const useStatus = create<{ live: boolean | null; load: () => void }>((set, get) => ({
  live: null,
  load: () => {
    if (get().live !== null) return;
    set({ live: false });
    fetch("/api/ai").then((r) => r.json()).then((d: { live: boolean }) => set({ live: d.live })).catch(() => set({ live: false }));
  },
}));
export function AiStatus() {
  const { live, load } = useStatus();
  useEffect(load, [load]);
  return <Badge tone={live ? "mint" : "slate"} dot>{live ? "AI model online" : "Rules engine"}</Badge>;
}

export interface Answer {
  response: AgentResponse;
  runId: string;
}
/** Runs one assistant and keeps its latest answer. Used by record pages. */
export function useAgent(agent: AgentKey) {
  const [answer, setAnswer] = useState<Answer | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (question: string, opts: AgentOpts = {}): Promise<Answer | null> => {
    setBusy(true);
    try {
      const a = await runAgent(agent, question, opts);
      setAnswer(a);
      return a;
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "The assistant couldn't answer");
      return null;
    } finally {
      setBusy(false);
    }
  };
  return { answer, busy, run, clear: () => setAnswer(null) };
}

export function Thinking({ text }: { text: string }) {
  return (
    <div className="animate-fade space-y-2 rounded-lg border border-line-2 bg-raised p-4" role="status">
      <p className="text-[0.82rem] font-medium text-ink-2">{text}</p>
      <div className="skeleton h-2.5 w-4/5" />
      <div className="skeleton h-2.5 w-3/5" />
    </div>
  );
}

export function AnswerText({ text }: { text: string }) {
  const bullet = /^\s*[-•*]\s+/;
  return (
    <div className="prose-answer text-[0.9rem] leading-relaxed text-ink">
      {text.split(/\n{2,}/).map((para, i) => {
        const lines = para.split("\n").filter((l) => l.trim());
        const items = lines.filter((l) => bullet.test(l));
        if (!items.length) return <p key={i} className="whitespace-pre-line">{para}</p>;
        const head = lines.filter((l) => !bullet.test(l)).join(" ");
        return (
          <div key={i} className="mt-2 first:mt-0">
            {head && <p>{head}</p>}
            <ul className="mt-1 list-disc space-y-1 pl-5">{items.map((b, j) => <li key={j}>{b.replace(bullet, "")}</li>)}</ul>
          </div>
        );
      })}
    </div>
  );
}

/** Confidence, sources, hand-off, feedback and the run details. Shown under every AI answer. */
export function AnswerMeta({ a }: { a: Answer }) {
  const [open, setOpen] = useState(false);
  const run = useStore((s) => s.aiRuns.find((r) => r.id === a.runId));
  const feedback = useStore((s) => s.setRunFeedback);
  const { output: o, meta: m } = a.response;
  return (
    <>
      {o.handoff.needed && (
        <p className="mt-3 flex items-start gap-2 rounded-lg bg-amber-soft px-3 py-2 text-[0.82rem] text-ink-2">
          <Hand className="mt-0.5 h-4 w-4 shrink-0 text-amber" />
          <span>
            <b className="font-semibold text-ink">Best handled by: {o.handoff.to?.toLowerCase()}.</b> {o.handoff.reason}
          </span>
        </p>
      )}
      {o.citations.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1.5" aria-label="Sources">
          {o.citations.map((c) =>
            c.href ? (
              <Link key={c.id} href={c.href} className="inline-flex max-w-full items-center gap-1 rounded-md bg-paper-2 px-2 py-1 text-[0.76rem] font-medium text-ink-2 hover:text-brand">
                <BookOpen className="h-3 w-3 shrink-0" /> <span className="truncate">{c.title}</span>
              </Link>
            ) : (
              <span key={c.id} className="rounded-md bg-paper-2 px-2 py-1 text-[0.76rem] text-ink-2">{c.title}</span>
            ),
          )}
        </div>
      )}
      <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-line-2 pt-2.5 text-[0.76rem] text-ink-3">
        <span className="capitalize">{o.confidence} confidence</span>
        <span aria-hidden>·</span>
        <span>{m.mode === "live" ? `AI model, ${(m.latencyMs / 1000).toFixed(1)} s` : "Rules engine"}</span>
        {m.validation === "repaired" && <Badge tone="amber">Corrected by checks</Badge>}
        {run?.outcome && <Badge tone={run.outcome === "dismissed" ? "neutral" : "mint"}>{run.outcome === "accepted" ? "Accepted" : run.outcome === "modified" ? "Accepted with edits" : "Dismissed"}</Badge>}
        <span className="ml-auto flex items-center">
          <button onClick={() => feedback(a.runId, "up")} aria-label="Helpful" className={cx("rounded p-1.5 hover:bg-paper-2", run?.feedback === "up" && "text-mint")}><ThumbsUp className="h-3.5 w-3.5" /></button>
          <button onClick={() => feedback(a.runId, "down")} aria-label="Not helpful" className={cx("rounded p-1.5 hover:bg-paper-2", run?.feedback === "down" && "text-rose")}><ThumbsDown className="h-3.5 w-3.5" /></button>
          <button onClick={() => setOpen(!open)} aria-expanded={open} className="inline-flex items-center gap-0.5 rounded px-1.5 py-1 font-medium hover:bg-paper-2">
            Details <ChevronDown className={cx("h-3 w-3 transition", open && "rotate-180")} />
          </button>
        </span>
      </div>
      {open && (
        <dl className="animate-fade mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 rounded-lg bg-paper p-3 text-[0.76rem]">
          {[["Run", m.traceId], ["Model", m.model], ["Data used", run?.tools.map((t) => t.replace(/_/g, " ")).join(", ")], ["Tokens", `${m.tokensIn} in, ${m.tokensOut} out`], ["Estimated cost", `$${m.costUsd.toFixed(4)}`], ["Output check", m.validation === "repaired" ? "Corrected" : "Passed"], ["Prompt version", run?.promptVersion], ...(m.reason ? [["Note", m.reason]] : [])].map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-ink-3">{k}</dt>
              <dd className="break-words text-ink-2">{v || "—"}</dd>
            </div>
          ))}
        </dl>
      )}
    </>
  );
}

/** Suggested next steps. Each becomes a task only when the person clicks. */
export function Actions({ output, runId, on, onId }: { output: AgentOutput; runId: string; on?: EntityType; onId?: string }) {
  const me = useMe()!;
  const [added, setAdded] = useState<string[]>([]);
  if (!output.actions?.length) return null;
  return (
    <div className="mt-3">
      <p className="text-[0.8rem] font-semibold text-ink-2">Suggested next steps</p>
      <ul className="mt-1.5 space-y-1.5">
        {output.actions.map((a) => (
          <li key={a} className="flex items-center gap-2 rounded-lg border border-line-2 bg-raised py-1.5 pr-1.5 pl-3 text-[0.84rem] text-ink-2">
            <span className="min-w-0 flex-1">{a}</span>
            {added.includes(a) ? (
              <span className="flex items-center gap-1 px-2 text-[0.78rem] font-semibold text-mint"><Check className="h-3.5 w-3.5" /> Added</span>
            ) : (
              <Button
                size="sm"
                variant="ghost"
                icon={<ListPlus className="h-3.5 w-3.5" />}
                onClick={() => {
                  const st = useStore.getState();
                  if (done(attempt(() => st.createTask({ title: a, ownerId: me.id, due: addDays(clockNow(), 2).toISOString(), priority: "Medium", on: on ?? "none", onId: onId ?? null, source: "AI" })), "Task added to your list")) {
                    st.setRunOutcome(runId, "accepted");
                    setAdded((x) => [...x, a]);
                  }
                }}
              >
                Add task
              </Button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
export function Bullets({ title, items }: { title: string; items?: string[] }) {
  if (!items?.length) return null;
  return (
    <div className="mt-3">
      <p className="text-[0.8rem] font-semibold text-ink-2">{title}</p>
      <ul className="mt-1 list-disc space-y-1 pl-5 text-[0.86rem] text-ink-2">{items.map((x) => <li key={x}>{x}</li>)}</ul>
    </div>
  );
}

/** Editable follow-up. Approving records it on the timeline; nothing is emailed. */
export function DraftEditor({ a, on, onId, onDone }: { a: Answer; on: EntityType; onId: string; onDone?: () => void }) {
  const d = a.response.output.draft!;
  const [subject, setSubject] = useState(d.subject);
  const [body, setBody] = useState(d.body);
  const [state, setState] = useState<"edit" | "approved">("edit");
  useEffect(() => {
    setSubject(d.subject);
    setBody(d.body);
    setState("edit");
  }, [d]);
  return (
    <div className="mt-3 space-y-2 rounded-lg border border-line bg-raised p-3">
      <p className="text-[0.8rem] text-ink-3">To: {d.to || "no email address on file"}</p>
      <Input value={subject} onChange={(e) => setSubject(e.target.value)} aria-label="Subject" disabled={state !== "edit"} />
      <Textarea value={body} onChange={(e) => setBody(e.target.value)} rows={11} aria-label="Message" disabled={state !== "edit"} />
      <div className="flex flex-wrap items-center gap-2">
        {state === "edit" ? (
          <>
            <Button
              size="sm"
              icon={<Check className="h-3.5 w-3.5" />}
              onClick={() => {
                const st = useStore.getState();
                if (done(attempt(() => st.addActivity(on, onId, "Email", `Follow-up approved: ${subject}`)), "Approved and recorded on the timeline")) {
                  st.setRunOutcome(a.runId, subject === d.subject && body === d.body ? "accepted" : "modified");
                  setState("approved");
                  onDone?.();
                }
              }}
            >
              Approve
            </Button>
            <Button size="sm" variant="ghost" onClick={() => { useStore.getState().setRunOutcome(a.runId, "dismissed"); onDone?.(); }}>Dismiss</Button>
          </>
        ) : (
          <Button size="sm" variant="secondary" icon={<Copy className="h-3.5 w-3.5" />} onClick={() => navigator.clipboard.writeText(`${subject}\n\n${body}`).then(() => toast.success("Copied"), () => toast.error("Copying was blocked by the browser"))}>
            Copy the email
          </Button>
        )}
        <p className="text-[0.76rem] text-ink-3">{state === "edit" ? "Edit it first if you like." : "Email isn't connected yet, so copy it into your mail app to send."}</p>
      </div>
    </div>
  );
}

/** A complete answer card with the parts that don't need a page-specific form. */
export function AnswerCard({ a, agent, on, onId, children, className }: { a: Answer; agent: AgentKey; on?: EntityType; onId?: string; children?: ReactNode; className?: string }) {
  const o = a.response.output;
  return (
    <div className={cx("animate-rise rounded-lg border border-line bg-card p-4", className)} data-answer={agent}>
      <AnswerText text={o.answer} />
      <Bullets title="What the figures show" items={o.insights} />
      <Bullets title="Questions to ask" items={o.questions} />
      <Bullets title="Still missing" items={agent === "qualify" ? o.missing : undefined} />
      {o.draft && on && onId && <DraftEditor a={a} on={on} onId={onId} />}
      {children}
      <Actions output={o} runId={a.runId} on={on} onId={onId} />
      <AnswerMeta a={a} />
    </div>
  );
}

/** Chat with one assistant. */
export function Assistant({ agent, opts, className, bare, starters, on, onId }: { agent: AgentKey; opts?: Omit<AgentOpts, "history">; className?: string; bare?: boolean; starters?: string[]; on?: EntityType; onId?: string }) {
  const def = AGENTS[agent];
  const me = useMe();
  const [turns, setTurns] = useState<{ q: string; a: Answer | null }[]>([]);
  const [q, setQ] = useState("");
  const { busy, run } = useAgent(agent);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { setTurns([]); }, [me?.id, agent]);
  useEffect(() => { box.current?.scrollTo({ top: box.current.scrollHeight, behavior: "smooth" }); }, [turns, busy]);
  const ask = async (text: string) => {
    const question = text.trim();
    if (!question || busy) return;
    setQ("");
    setTurns((t) => [...t, { q: question, a: null }]);
    const history = turns.filter((t) => t.a).slice(-3).flatMap((t) => [{ role: "user" as const, content: t.q }, { role: "assistant" as const, content: t.a!.response.output.answer.slice(0, 2000) }]);
    const a = await run(question, { ...opts, history });
    setTurns((t) => (a ? t.map((x, i) => (i === t.length - 1 ? { ...x, a } : x)) : t.slice(0, -1)));
  };
  return (
    <div className={cx("flex min-h-0 flex-col", className)} data-agent={agent}>
      {!bare && (
        <div className="flex items-center justify-between gap-3 border-b border-line-2 px-4 py-3">
          <div className="min-w-0">
            <p className="flex items-center gap-2 text-sm font-semibold text-ink"><Sparkles className="h-4 w-4 text-brand" /> {def.name}</p>
            <p className="text-[0.8rem] text-ink-3">{def.short}</p>
          </div>
          <AiStatus />
        </div>
      )}
      <div ref={box} className="scroll-thin min-h-0 flex-1 space-y-4 overflow-y-auto p-4">
        {!turns.length && (
          <div className="space-y-2">
            <p className="text-[0.86rem] text-ink-2">{def.purpose}</p>
            <div className="flex flex-col items-start gap-1.5 pt-1">
              {(starters ?? def.starters).map((x) => (
                <button key={x} onClick={() => void ask(x)} className="rounded-lg border border-line bg-card px-3 py-2 text-left text-[0.84rem] font-medium text-ink-2 hover:border-brand hover:text-brand">{x}</button>
              ))}
            </div>
          </div>
        )}
        {turns.map((t, i) => (
          <div key={i} className="space-y-3">
            <p className="ml-auto w-fit max-w-[85%] rounded-xl rounded-br-sm bg-nav px-3.5 py-2 text-[0.88rem] text-white">{t.q}</p>
            {t.a && <AnswerCard a={t.a} agent={agent} on={on} onId={onId} />}
          </div>
        ))}
        {busy && <Thinking text={def.busy} />}
      </div>
      <form
        noValidate
        className="border-t border-line-2 p-3"
        onSubmit={(e) => {
          e.preventDefault();
          void ask(q);
        }}
      >
        <div className="relative">
          <Textarea value={q} rows={2} maxLength={1000} onChange={(e) => setQ(e.target.value)} className="min-h-0 resize-none pr-12" placeholder="Ask a question" aria-label={`Ask the ${def.name}`}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.shiftKey) {
                e.preventDefault();
                void ask(q);
              }
            }}
          />
          <Button type="submit" size="icon" className="absolute right-2 bottom-2 h-8 w-8" disabled={!q.trim() || busy} aria-label="Send"><ArrowUp className="h-4 w-4" /></Button>
        </div>
        <p className="mt-1.5 text-[0.74rem] text-ink-3">Answers use only records you can open. Check important details before acting.</p>
      </form>
    </div>
  );
}
