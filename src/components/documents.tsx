"use client";

import { useMemo, useRef, useState } from "react";
import { Check, FileText, FileUp, Sparkles, X } from "lucide-react";
import { sampleDocs } from "@/lib/catalog";
import { agentAllowed } from "@/lib/ai/agents";
import { userName } from "@/lib/rules";
import { attempt, useMe, useStore } from "@/lib/store";
import type { Doc, DocExtraction, Engagement } from "@/lib/types";
import { clockNow, download, fmtDateTime } from "@/lib/util";
import { AnswerMeta, Thinking, useAgent } from "./assistant";
import { Badge, Button, Callout, Card, CardHeader, cx, done, EmptyState, Input, Modal, Textarea, toast } from "./ui";

/** Documents on a matter or mandate: versions, reading with AI and the person's check. */
export function Documents({ e, docs, edit }: { e: Engagement; docs: Doc[]; edit: boolean }) {
  const [sel, setSel] = useState<string | null>(null);
  const [add, setAdd] = useState(false);
  const list = [...docs].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const doc = list.find((d) => d.id === sel) ?? list[0];
  return (
    <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,3fr)]">
      <Card className="h-fit">
        <CardHeader
          title="Files"
          action={
            edit ? (
              <Button size="sm" icon={<FileUp className="h-3.5 w-3.5" />} onClick={() => setAdd(true)}>
                Add
              </Button>
            ) : undefined
          }
        />
        {!list.length && <p className="px-5 py-6 text-sm text-ink-3">No documents yet.</p>}
        <ul className="p-2">
          {list.map((d) => (
            <li key={d.id}>
              <button onClick={() => setSel(d.id)} aria-current={doc?.id === d.id} className={cx("flex w-full gap-2.5 rounded-lg px-3 py-2.5 text-left", doc?.id === d.id ? "bg-brand-soft" : "hover:bg-paper")}>
                <FileText className="mt-0.5 h-4 w-4 shrink-0 text-ink-3" />
                <span className="min-w-0">
                  <span className="block text-[0.86rem] font-medium break-words text-ink">{d.name}</span>
                  <span className="text-[0.77rem] text-ink-3">
                    {d.type}, version {d.versions.length}
                    {d.verifiedAt ? ", checked" : ""}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </Card>
      {doc ? <Viewer key={`${doc.id}-${doc.versions.length}`} d={doc} edit={edit} /> : <Card><EmptyState icon={<FileText className="h-5 w-5" />} title="Add a document to begin" body="Plain text files can be read here. Scans and Word files need a document service first." /></Card>}
      {add && <AddDoc e={e} onClose={() => setAdd(false)} onAdded={(id) => { setSel(id); setAdd(false); }} />}
    </div>
  );
}

function AddDoc({ e, onClose, onAdded }: { e: Engagement; onClose: () => void; onAdded: (id: string) => void }) {
  const s = useStore();
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const samples = useMemo(() => sampleDocs(clockNow()), []);
  const read = async (f: File | undefined) => {
    if (!f) return;
    if (!/\.(txt|md|csv)$/i.test(f.name) && !f.type.startsWith("text/")) return toast.error("Choose a plain text file. PDF and Word files need a document service");
    if (f.size > 60_000) return toast.error("Choose a file under 60 KB");
    setName(f.name);
    setText(await f.text());
  };
  return (
    <Modal open onClose={onClose} title="Add a document" size="lg" footer={<Button disabled={!name.trim() || !text.trim()} onClick={() => { const r = attempt(() => s.addDocument(e.id, name, text)); if (done(r, "Document added")) onAdded(r.value); }}>Add document</Button>}>
      <div className="space-y-4">
        <div className="flex flex-wrap items-center gap-2">
          <input ref={input} type="file" accept=".txt,.md,.csv,text/plain" className="hidden" onChange={(x) => void read(x.target.files?.[0])} />
          <Button variant="secondary" icon={<FileUp className="h-4 w-4" />} onClick={() => input.current?.click()}>
            Choose a text file
          </Button>
          <span className="text-[0.84rem] text-ink-3">or use a sample:</span>
          {samples.map((d) => (
            <Button key={d.key} size="sm" variant="ghost" onClick={() => { setName(d.name); setText(d.text); }}>
              {d.key === "spa" ? "Term sheet" : d.key === "nda" ? "NDA" : "Board resolution"}
            </Button>
          ))}
        </div>
        <Input value={name} onChange={(x) => setName(x.target.value)} placeholder="File name" aria-label="File name" />
        <Textarea value={text} onChange={(x) => setText(x.target.value)} rows={12} placeholder="Or paste the text here" aria-label="Document text" maxLength={20000} />
      </div>
    </Modal>
  );
}

function Viewer({ d, edit }: { d: Doc; edit: boolean }) {
  const s = useStore();
  const me = useMe();
  const agent = useAgent("document");
  const [quote, setQuote] = useState<string | null>(null);
  const [x, setX] = useState<DocExtraction | null>(d.extraction);
  const [removed, setRemoved] = useState(0);
  const [version, setVersion] = useState(false);
  const checking = agent.answer !== null && !agent.busy;
  const canRead = edit && agentAllowed(me, "document");
  const read = async () => {
    setQuote(null);
    const a = await agent.run("Read this document", { docName: d.name, docText: d.text });
    if (a) {
      setX(a.response.output.doc!);
      setRemoved(0);
    }
  };
  const drop = (key: "parties" | "dates" | "points", i: number) => {
    setX((v) => (v ? { ...v, [key]: (v[key] as unknown[]).filter((_, j) => j !== i) } : v));
    setRemoved(removed + 1);
  };
  const confirm = () => {
    if (!x) return;
    if (done(attempt(() => s.saveExtraction(d.id, x, agent.answer?.runId)), "Findings checked and saved")) {
      if (removed || x.type !== agent.answer?.response.output.doc?.type) s.setRunOutcome(agent.answer?.runId, "modified");
      agent.clear();
    }
  };
  return (
    <div className="grid gap-5 xl:grid-cols-2">
      <Card className="h-fit">
        <CardHeader title={d.name} subtitle={`${d.ref}, added by ${userName(s, d.versions[d.versions.length - 1].by)}, ${fmtDateTime(d.versions[d.versions.length - 1].at)}`} />
        <Text text={d.text} quote={quote} />
        <div className="border-t border-line-2 px-5 py-3">
          <p className="text-[0.8rem] font-semibold text-ink-2">Versions</p>
          <ul className="mt-1 space-y-0.5 text-[0.82rem] text-ink-3">
            {[...d.versions].reverse().map((v) => (
              <li key={v.v}>
                {v.v}. {v.note}, {userName(s, v.by)}, {fmtDateTime(v.at)}
              </li>
            ))}
          </ul>
          <div className="mt-3 flex gap-2">
            {edit && (
              <Button size="sm" variant="secondary" onClick={() => setVersion(true)}>
                Add a version
              </Button>
            )}
            <Button size="sm" variant="ghost" onClick={() => { download(d.name, d.text, "text/plain;charset=utf-8"); s.log("document.download", "document", `${d.ref} downloaded`); }}>
              Download
            </Button>
          </div>
        </div>
      </Card>
      <Card className="h-fit">
        <CardHeader
          icon={<Sparkles className="h-4 w-4" />}
          title="What's in it"
          subtitle={d.verifiedAt && !checking ? `Checked by ${userName(s, d.verifiedBy)}, ${fmtDateTime(d.verifiedAt)}` : "Select a finding to see its source line"}
          action={canRead ? <Button size="sm" variant={x ? "secondary" : "primary"} loading={agent.busy} onClick={() => void read()}>{x ? "Read again" : "Read with AI"}</Button> : undefined}
        />
        <div className="p-5">
          {agent.busy ? (
            <Thinking text="Reading the document…" />
          ) : !x ? (
            <p className="text-sm text-ink-3">{canRead ? "AI can list the parties, dates and key terms, each with the line it came from." : "This document hasn't been read yet."}</p>
          ) : (
            <div className="space-y-5">
              {checking && <Callout tone="amber">These are suggestions. Remove anything wrong, then confirm. This isn&apos;t a legal opinion.</Callout>}
              <div>
                {checking ? <Input value={x.type} onChange={(e) => setX({ ...x, type: e.target.value })} aria-label="Document type" className="font-semibold" /> : <p className="font-semibold">{x.type}</p>}
                <p className="mt-1.5 text-[0.88rem] text-ink-2">{x.summary}</p>
              </div>
              <Findings title="Parties" items={x.parties.map((p) => ({ main: p.name, quote: p.quote }))} active={quote} onPick={setQuote} onDrop={checking ? (i) => drop("parties", i) : undefined} />
              <Findings title="Dates" items={x.dates.map((p) => ({ main: p.date, sub: p.label, quote: p.quote }))} active={quote} onPick={setQuote} onDrop={checking ? (i) => drop("dates", i) : undefined} />
              <Findings title="Key terms" items={x.points.map((p) => ({ main: p.text, quote: p.quote }))} active={quote} onPick={setQuote} onDrop={checking ? (i) => drop("points", i) : undefined} />
              {x.missing.length > 0 && (
                <div>
                  <p className="text-[0.84rem] font-semibold text-ink">Missing</p>
                  <div className="mt-1.5 flex flex-wrap gap-1.5">{x.missing.map((m) => <Badge key={m} tone="amber">{m}</Badge>)}</div>
                </div>
              )}
              {checking && (
                <Button icon={<Check className="h-4 w-4" />} onClick={confirm}>
                  I&apos;ve checked these findings
                </Button>
              )}
              {agent.answer && <AnswerMeta a={agent.answer} />}
            </div>
          )}
        </div>
      </Card>
      {version && <NewVersion d={d} onClose={() => setVersion(false)} />}
    </div>
  );
}

const norm = (t: string) => t.replace(/\s+/g, " ").trim().toLowerCase();
function Text({ text, quote }: { text: string; quote: string | null }) {
  return (
    <div className="scroll-thin max-h-[32rem] overflow-y-auto bg-raised p-5 text-[0.88rem] leading-relaxed">
      {text.split("\n").map((line, i) => {
        const hit = quote && line.trim() && (norm(line).includes(norm(quote)) || norm(quote).includes(norm(line)));
        return (
          <p key={i} className={cx("min-h-[1em] rounded px-1.5 py-0.5 break-words transition-colors", hit ? "bg-amber-soft text-ink ring-1 ring-amber/30" : "text-ink-2", i === 0 && "font-semibold text-ink")}>
            {line}
          </p>
        );
      })}
    </div>
  );
}
function Findings({ title, items, active, onPick, onDrop }: { title: string; items: { main: string; sub?: string; quote: string }[]; active: string | null; onPick: (q: string) => void; onDrop?: (i: number) => void }) {
  if (!items.length) return null;
  return (
    <div>
      <p className="text-[0.84rem] font-semibold text-ink">{title}</p>
      <ul className="mt-1.5 space-y-1">
        {items.map((x, i) => (
          <li key={`${x.main}${i}`} className={cx("flex items-start rounded-lg border", active === x.quote ? "border-amber/40 bg-amber-soft/50" : "border-line-2")}>
            <button className="min-w-0 flex-1 px-3 py-2 text-left text-[0.86rem]" onClick={() => onPick(x.quote)}>
              {x.sub && <span className="block text-[0.77rem] text-ink-3">{x.sub}</span>}
              <span className="text-ink">{x.main}</span>
            </button>
            {onDrop && (
              <button className="p-2.5 text-ink-3 hover:text-rose" aria-label={`Remove ${x.main}`} onClick={() => onDrop(i)}>
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function NewVersion({ d, onClose }: { d: Doc; onClose: () => void }) {
  const s = useStore();
  const [text, setText] = useState(d.text);
  const [note, setNote] = useState("");
  return (
    <Modal open onClose={onClose} title="Add a version" description="Earlier findings are cleared, because the text has changed." size="lg" footer={<Button disabled={text === d.text} onClick={() => done(attempt(() => s.addVersion(d.id, text, note)), "Version added") && onClose()}>Save version</Button>}>
      <div className="space-y-3">
        <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="What changed?" aria-label="What changed?" />
        <Textarea rows={14} value={text} onChange={(e) => setText(e.target.value)} aria-label="Document text" />
      </div>
    </Modal>
  );
}
