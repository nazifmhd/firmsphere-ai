"use client";

import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useMemo, useState, type ReactNode } from "react";
import { Cog, Mail, MessageSquare, Phone, Plus, Users } from "lucide-react";
import { reportsOf, scopeFor } from "@/lib/rbac";
import { isOverdue, userName } from "@/lib/rules";
import { attempt, useMe, useStore } from "@/lib/store";
import type { Activity, EntityType, Task, Workspace } from "@/lib/types";
import { addDays, clockNow, fmtDate, isoDate, relTime } from "@/lib/util";
import { Avatar, Badge, Button, Callout, cx, done, EmptyState, Field, Input, Modal, Select, Textarea, useNow } from "./ui";

/** The records the signed-in person may open. */
export function useScope() {
  const s = useStore();
  const me = useMe()!;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const scope = useMemo(() => scopeFor(s, me), [s.leads, s.opps, s.orgs, s.engagements, s.tasks, s.users, me]);
  return { s, me, scope };
}

/** A tab kept in the address bar, so links and the back button work. */
export function useTab<T extends string>(fallback: T, allowed: readonly T[], key = "tab"): [T, (t: T) => void] {
  const params = useSearchParams();
  const router = useRouter();
  const path = usePathname();
  const raw = params.get(key) as T | null;
  const set = useCallback((t: T) => router.replace(t === fallback ? path : `${path}?${key}=${t}`, { scroll: false }), [router, path, fallback, key]);
  return [raw && allowed.includes(raw) ? raw : fallback, set];
}

export function Person({ id, size = 24, sub }: { id: string | null | undefined; size?: number; sub?: ReactNode }) {
  const u = useStore((s) => s.users.find((x) => x.id === id));
  if (!u) return <span className="text-ink-3">Not assigned</span>;
  return (
    <span className="inline-flex min-w-0 items-center gap-2">
      <Avatar name={u.name} hue={u.hue} size={size} />
      <span className="min-w-0">
        <span className="block truncate text-ink">{u.name}</span>
        {sub && <span className="block truncate text-[0.78rem] text-ink-3">{sub}</span>}
      </span>
    </span>
  );
}

export function Facts({ rows, className }: { rows: [string, ReactNode][]; className?: string }) {
  return (
    <dl className={cx("grid gap-x-6 gap-y-3 sm:grid-cols-2", className)}>
      {rows.map(([k, v]) => (
        <div key={k}>
          <dt className="text-[0.78rem] text-ink-3">{k}</dt>
          <dd className="mt-0.5 text-[0.9rem] break-words text-ink">{v || <span className="text-ink-3">Not recorded</span>}</dd>
        </div>
      ))}
    </dl>
  );
}

const ICON: Record<Activity["kind"], typeof Mail> = { Call: Phone, Email: Mail, Meeting: Users, Note: MessageSquare, System: Cog };
export function Timeline({ on, ids, limit = 10 }: { on: EntityType; ids: string[]; limit?: number }) {
  const s = useStore();
  const [max, setMax] = useState(limit);
  const list = s.activities.filter((a) => a.on === on && ids.includes(a.onId)).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  if (!list.length) return <p className="py-2 text-sm text-ink-3">Nothing recorded yet.</p>;
  return (
    <>
      <ol className="space-y-4">
        {list.slice(0, max).map((a) => {
          const I = ICON[a.kind];
          return (
            <li key={a.id} className="flex gap-3">
              <span className={cx("grid h-7 w-7 shrink-0 place-items-center rounded-full", a.kind === "System" ? "bg-paper-2 text-ink-3" : "bg-brand-soft text-brand")}>
                <I className="h-3.5 w-3.5" />
              </span>
              <div className="min-w-0">
                <p className={cx("text-[0.87rem]", a.kind === "System" ? "text-ink-2" : "text-ink")}>{a.text}</p>
                <p className="text-[0.77rem] text-ink-3">
                  {a.kind === "System" ? "" : `${a.kind}, `}
                  {a.by ? userName(s, a.by) : "System"}, {relTime(a.createdAt)}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
      {list.length > max && (
        <Button variant="ghost" size="sm" className="mt-3" onClick={() => setMax(max + 20)}>
          Show older
        </Button>
      )}
    </>
  );
}

export function LogActivity({ on, onId }: { on: EntityType; onId: string }) {
  const [kind, setKind] = useState<Activity["kind"]>("Call");
  const [text, setText] = useState("");
  const add = useStore((s) => s.addActivity);
  return (
    <form
      noValidate
      className="flex flex-wrap gap-2 sm:flex-nowrap"
      onSubmit={(e) => {
        e.preventDefault();
        if (done(attempt(() => add(on, onId, kind, text)), `${kind} recorded`)) setText("");
      }}
    >
      <Select value={kind} onChange={(e) => setKind(e.target.value as Activity["kind"])} className="w-32 shrink-0" aria-label="Activity type">
        {["Call", "Email", "Meeting", "Note"].map((k) => (
          <option key={k}>{k}</option>
        ))}
      </Select>
      <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="What happened?" aria-label="What happened?" maxLength={400} />
      <Button type="submit" variant="secondary" disabled={!text.trim()}>
        Record
      </Button>
    </form>
  );
}

export function hrefFor(s: Workspace, on: EntityType, id: string | null): string | null {
  const ref = (list: { id: string; ref: string }[]) => list.find((x) => x.id === id)?.ref;
  if (on === "payroll") return "/payroll";
  if (on === "lead" && ref(s.leads)) return `/leads/${ref(s.leads)}`;
  if (on === "opp" && ref(s.opps)) return `/opportunities/${ref(s.opps)}`;
  if (on === "org" && ref(s.orgs)) return `/clients/${ref(s.orgs)}`;
  if (on === "engagement") {
    const e = s.engagements.find((x) => x.id === id);
    return e ? `/${e.kind === "matter" ? "matters" : "mandates"}/${e.ref}` : null;
  }
  return null;
}

export function TaskList({ tasks, showOwner, empty = "No tasks here" }: { tasks: Task[]; showOwner?: boolean; empty?: string }) {
  const s = useStore();
  const me = useMe()!;
  const now = useNow(60_000);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const mine = useMemo(() => new Set([me.id, ...reportsOf(s, me.id).map((u) => u.id)]), [s.users, me.id]);
  if (!tasks.length) return <EmptyState title={empty} />;
  return (
    <ul className="divide-y divide-line-2">
      {tasks.map((t) => {
        const late = isOverdue(t, now);
        const href = hrefFor(s, t.on, t.onId);
        const isDone = t.status === "Done";
        return (
          <li key={t.id} className="flex items-start gap-3 px-5 py-3">
            <input type="checkbox" className="mt-1 h-4 w-4 shrink-0" checked={isDone} disabled={!mine.has(t.ownerId)} aria-label={`Mark “${t.title}” ${isDone ? "open" : "done"}`} onChange={() => done(attempt(() => s.setTaskStatus(t.id, isDone ? "Open" : "Done")), isDone ? "Task reopened" : "Task completed")} />
            <div className="min-w-0 flex-1">
              <p className={cx("text-[0.89rem]", isDone ? "text-ink-3 line-through" : "text-ink")}>
                {href ? (
                  <Link href={href} className="hover:text-brand hover:underline">
                    {t.title}
                  </Link>
                ) : (
                  t.title
                )}
              </p>
              <p className="mt-0.5 flex flex-wrap gap-x-3 text-[0.78rem] text-ink-3">
                <span className={late ? "font-semibold text-rose" : ""}>
                  {late ? "Was due" : "Due"} {fmtDate(t.due, { day: "numeric", month: "short" })}
                </span>
                {showOwner && <span>{userName(s, t.ownerId)}</span>}
                {t.source !== "Manual" && <span>{t.source === "AI" ? "Suggested by AI" : "Created by a workflow"}</span>}
                {t.escalated && <span className="text-amber">Escalated</span>}
              </p>
            </div>
            {!isDone && t.priority === "High" && <Badge tone="rose">High</Badge>}
            {t.status === "In progress" && <Badge tone="violet">In progress</Badge>}
          </li>
        );
      })}
    </ul>
  );
}
export const byDue = (a: Task, b: Task) => Number(a.status === "Done") - Number(b.status === "Done") || a.due.localeCompare(b.due);

export function NewTask({ on = "none", onId = null, people, label = "New task" }: { on?: EntityType; onId?: string | null; people?: string[]; label?: string }) {
  const s = useStore();
  const me = useMe()!;
  const [open, setOpen] = useState(false);
  const blank = () => ({ title: "", ownerId: me.id, due: isoDate(addDays(clockNow(), 2)), priority: "Medium" as Task["priority"] });
  const [f, setF] = useState(blank);
  const [error, setError] = useState<string | null>(null);
  const options = people ? s.users.filter((u) => people.includes(u.id) || u.id === me.id) : [me, ...reportsOf(s, me.id)];
  const today = isoDate(clockNow());
  const close = () => {
    setOpen(false);
    setError(null);
  };
  const save = () => {
    const r = attempt(() => s.createTask({ ...f, due: f.due ? new Date(`${f.due}T17:00:00`).toISOString() : "", on, onId }));
    if (!r.ok) return setError(r.error);
    done(r, "Task created");
    setF(blank());
    close();
  };
  return (
    <>
      <Button size="sm" variant="secondary" icon={<Plus className="h-3.5 w-3.5" />} onClick={() => setOpen(true)}>
        {label}
      </Button>
      <Modal
        open={open}
        onClose={close}
        title="New task"
        size="sm"
        footer={
          <>
            <Button variant="secondary" onClick={close}>
              Cancel
            </Button>
            <Button onClick={save}>Create task</Button>
          </>
        }
      >
        <form
          noValidate
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          {error && <Callout tone="rose">{error}</Callout>}
          <Field label="Title" required>
            {(id) => <Input id={id} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} maxLength={140} aria-invalid={error === "Enter a title"} />}
          </Field>
          <Field label="Owner">
            {(id) => (
              <Select id={id} value={f.ownerId} onChange={(e) => setF({ ...f, ownerId: e.target.value })}>
                {options.map((u) => (
                  <option key={u.id} value={u.id}>
                    {u.name}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Due">{(id) => <Input id={id} type="date" min={today} value={f.due} onChange={(e) => setF({ ...f, due: e.target.value })} />}</Field>
            <Field label="Priority">
              {(id) => (
                <Select id={id} value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value as Task["priority"] })}>
                  {["High", "Medium", "Low"].map((p) => (
                    <option key={p}>{p}</option>
                  ))}
                </Select>
              )}
            </Field>
          </div>
        </form>
      </Modal>
    </>
  );
}

/** Asks for a reason before an action that needs one. Mount it only while open. */
export function ReasonModal({ onClose, title, label, confirm, options, onConfirm, danger, note }: { onClose: () => void; title: string; label: string; confirm: string; options?: readonly string[]; onConfirm: (reason: string) => void; danger?: boolean; note?: string }) {
  const [text, setText] = useState(options?.[0] ?? "");
  return (
    <Modal
      open
      onClose={onClose}
      title={title}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button variant={danger ? "danger" : "primary"} disabled={!text.trim()} onClick={() => onConfirm(text.trim())}>
            {confirm}
          </Button>
        </>
      }
    >
      {note && <Callout className="mb-4">{note}</Callout>}
      <Field label={label}>
        {(id) =>
          options ? (
            <Select id={id} value={text} onChange={(e) => setText(e.target.value)}>
              {options.map((o) => (
                <option key={o}>{o}</option>
              ))}
            </Select>
          ) : (
            <Textarea id={id} value={text} onChange={(e) => setText(e.target.value)} rows={3} maxLength={400} />
          )
        }
      </Field>
    </Modal>
  );
}

export function More({ shown, total, onMore }: { shown: number; total: number; onMore: () => void }) {
  return (
    <div className="flex items-center justify-between gap-3 px-5 py-3 text-[0.82rem] text-ink-3">
      <span>
        Showing {Math.min(shown, total)} of {total}
      </span>
      {shown < total && (
        <Button size="sm" variant="ghost" onClick={onMore}>
          Show more
        </Button>
      )}
    </div>
  );
}

/** A strip of figures in one frame, for summaries that don't need separate cards. */
export function Figures({ items, cols }: { items: { label: string; value: ReactNode; note?: ReactNode; href?: string; alert?: boolean }[]; cols?: 4 }) {
  return (
    <dl className={cx("grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-line bg-line", cols === 4 ? "lg:grid-cols-4" : "sm:grid-cols-3 lg:grid-cols-[repeat(auto-fit,minmax(9.5rem,1fr))]")}>
      {items.map((i) => {
        const body = (
          <>
            <dt className="text-[0.8rem] text-ink-3">{i.label}</dt>
            <dd className={cx("font-display mt-1 text-[1.6rem] leading-tight font-semibold tabular-nums", i.alert ? "text-rose" : "text-ink")}>{i.value}</dd>
            {i.note && <dd className="mt-0.5 text-[0.78rem] text-ink-3">{i.note}</dd>}
          </>
        );
        return i.href ? (
          <Link key={i.label} href={i.href} className="bg-card px-4 py-3.5 transition-colors hover:bg-brand-tint">
            {body}
          </Link>
        ) : (
          <div key={i.label} className="bg-card px-4 py-3.5">
            {body}
          </div>
        );
      })}
    </dl>
  );
}
/** When the figures on a page were calculated, and when the data last changed. */
export function Freshness({ className }: { className?: string }) {
  const now = useNow(30_000);
  const last = useStore((s) => s.audit[0]);
  return (
    <p className={cx("flex flex-wrap items-center gap-x-2 text-[0.78rem] text-ink-3", className)}>
      <span className="inline-flex items-center gap-1.5">
        <span className="h-1.5 w-1.5 rounded-full bg-brand" aria-hidden />
        Figures calculated at {now.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}
      </span>
      {last && <span>Last change {relTime(last.createdAt)}</span>}
    </p>
  );
}
export const REF_LINK = "font-semibold text-ink hover:text-brand hover:underline";
