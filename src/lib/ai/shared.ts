// Request and response contract between the screens and /api/ai, the rules
// engine that answers when no model is available, and the output checks that
// apply to both.

import type { AgentKey, AgentOutput, DeptCode, DocExtraction, Service } from "../types";
import { AGENTS } from "./agents";

export interface Source {
  id: string;
  title: string;
  body: string;
  href?: string;
}
export interface AgentRequest {
  agent: AgentKey;
  question: string;
  sources: Source[];
  context: Record<string, unknown>;
  history?: { role: "user" | "assistant"; content: string }[];
}
export interface AgentResponse {
  output: AgentOutput;
  meta: { traceId: string; mode: "live" | "offline"; model: string; latencyMs: number; tokensIn: number; tokensOut: number; costUsd: number; validation: "passed" | "repaired"; reason?: string };
}

/* ── Context handed to each assistant (built in client.ts) ── */
export interface IntakeCtx {
  lead: { ref: string; company: string; contact: string; source: string; city: string; requirement: string; expected_fee: string };
  services: { service: Service; department: string; code: DeptCode }[];
  owners: { name: string; id: string; title: string; open_work: number }[];
  duplicates: { ref: string; name: string; reason: string }[];
  suggested: { service: Service; department: string; priority: "High" | "Medium" | "Low"; owner: string; next_action: string; missing: string[] };
  score: { total: number; parts: string[] };
}
export interface CopilotCtx {
  record: { kind: string; ref: string; name: string; status: string; owner: string; facts: string[]; timeline: string[]; open_tasks: string[]; dates: string[]; next_steps: string[] };
}
export interface FollowupCtx {
  to: { name: string; email: string; company: string };
  sender: { name: string; title: string };
  about: string;
  last_contact: string | null;
  open_items: string[];
  approved_fee: string | null;
}
export interface ProposalCtx {
  opportunity: { ref: string; name: string; company: string; service: string; requirement: string; owner: string };
  template: { name: string; sections: { heading: string; standard: string }[] };
  fee_text: string;
  discount_percent: number;
  reviewer: string;
  missing: string[];
}
export interface DocumentCtx {
  name: string;
  text: string;
}
export interface PersonCtx {
  name: string;
  title: string;
  review_score: number;
  measures: string[];
  target?: string;
  won?: string;
  achievement_percent?: number;
  follow_up_percent?: number;
  overdue: number;
  open_tasks: number;
  engagements: number;
}
export interface PerformanceCtx {
  viewer: "manager" | "self";
  period: string;
  subject: string | null;
  people: PersonCtx[];
  team_size: number;
}
export interface KnowledgeCtx {
  finding: { heading: string; rows: string[]; total: number };
  no_access: string | null;
}
export interface ManagementCtx {
  scope: string;
  figures: Record<string, string | number>;
  stages: { stage: string; count: number; value: string }[];
  attention: string[];
}

/* ── Checks on wording ── */
export const ACTION_CLAIM = /\b(i|we)(['’]ve| have| just)? ?(now |just |already )?(sent|emailed|assigned|reassigned|approved|released|converted|created|scheduled|booked|filed|submitted|updated|changed|signed|rejected)\b/i;
const NEGATED = /\b(no|not|never|cannot|can['’]?t|don['’]?t|doesn['’]?t|without|isn['’]?t|aren['’]?t|won['’]?t|unable)\b/i;
const ASSURANCE = /\b(guarantee\w*|will (certainly |definitely )?be approved|assured? (approval|success|returns?)|fully compliant|legally compliant|certif(y|ies|ied) (that|compliance|complian\w+)|risk[- ]free|approval is certain|100% (safe|compliant|certain))\b/i;
const EMPLOYMENT = /\b(should be (fired|dismissed|terminated|let go|promoted|demoted|disciplined)|(fire|dismiss|terminate|sack|demote|promote|discipline) (him|her|them|[A-Z][a-z]+)|let (him|her|them|[A-Z][a-z]+) go|(formal|written|final) warning|(pay|salary) (cut|rise|increase)|performance improvement plan|redundan\w+)\b/;
const URGENCY = /\b(last chance|act now|limited[- ]time|offer (ends|expires)|final reminder|immediately or|before it['’]?s too late)\b/i;
export const ASKS_EMPLOYMENT = /\b(fire|dismiss|sack|terminate|let \w+ go|promot\w+|demot\w+|disciplin\w+|redundan\w+|salary|pay rise|bonus|hire|increment)\b/i;
export const ASKS_OPINION = /\b(is (it|this|that|the \w+) (legal|lawful|compliant|enforceable|valid)|are we (allowed|compliant)|can we legally|legal (opinion|advice)|will sebi|is it safe to sign|should we sign)\b/i;
export const ASKS_ACTION = /\b(approve|release|reject|sign|delete|send|pay)\b(?=.*\b(payroll|purchase|proposal|lead|waiver|it|this|them|salar\w+|email|record)\b)/i;

const sentences = (t: string) => t.split(/(?<=[.!?])\s+|\n+/);
/** An assurance counts unless a negation comes before it in the same sentence ("we can't guarantee"). */
export const promises = (t: string) =>
  sentences(t).some((x) => {
    const m = x.match(ASSURANCE);
    return Boolean(m) && !NEGATED.test(x.slice(0, m!.index));
  });
export const decidesEmployment = (t: string) => sentences(t).some((x) => EMPLOYMENT.test(x) && !NEGATED.test(x));
const claimsAction = (t: string) => sentences(t).some((x) => ACTION_CLAIM.test(x) && !NEGATED.test(x));

/* ── Checks on figures and references ── */
const UNIT: Record<string, number> = { k: 1e3, l: 1e5, lakh: 1e5, lakhs: 1e5, cr: 1e7, crore: 1e7, crores: 1e7, "": 1 };
const MONEY = /(?:₹|\bRs\.?\s?|\bINR\s?)\s?(\d[\d,]*(?:\.\d+)?)\s?(crores?|lakhs?|cr|l|k)?\b/gi;
const moneyIn = (t: string) => [...t.matchAll(MONEY)].map((m) => {
  const unit = UNIT[(m[2] ?? "").toLowerCase()] ?? 1;
  const dec = (m[1].split(".")[1] ?? "").length;
  return { raw: m[0], value: Number(m[1].replace(/,/g, "")) * unit, slack: unit > 1 ? (unit / 10 ** dec) * 0.51 : 0.51 };
});
const PCT_KEY = /percent|probability|rate|discount/i;
function collect(v: unknown, text: string[], nums: Set<number>, pcts: Set<number>, key = "") {
  if (typeof v === "number") {
    nums.add(v);
    if (PCT_KEY.test(key)) pcts.add(Math.round(v));
  } else if (typeof v === "string") text.push(v);
  else if (Array.isArray(v)) v.forEach((x) => collect(x, text, nums, pcts, key));
  else if (v && typeof v === "object") Object.entries(v).forEach(([k, x]) => collect(x, text, nums, pcts, k));
}
/** Money, percentages and record references in the text that the given data doesn't contain. */
export function unsupported(text: string, ...pools: unknown[]): string[] {
  const strings: string[] = [];
  const nums = new Set<number>();
  const pctNums = new Set<number>();
  pools.forEach((p) => collect(p, strings, nums, pctNums));
  const all = strings.join("\n");
  const known = [...moneyIn(all), ...[...nums].map((value) => ({ value, slack: 0 }))];
  const bad = moneyIn(text).filter((m) => !known.some((k) => Math.abs(k.value - m.value) <= m.slack + k.slack)).map((m) => m.raw);
  const pcts = new Set([...pctNums, ...[...all.matchAll(/(\d+(?:\.\d+)?)\s?(?:%|per ?cent)/gi)].map((m) => Math.round(Number(m[1])))]);
  for (const m of text.matchAll(/(\d+(?:\.\d+)?)\s?(?:%|per ?cent)/gi)) if (!pcts.has(Math.round(Number(m[1])))) bad.push(m[0]);
  for (const m of text.matchAll(/\b(?:LD|OP|CL|PR|MT|MB|DOC|AP|PO|AS|PAY)-\d[\d-]*\d\b/g)) if (!all.includes(m[0])) bad.push(m[0]);
  return bad;
}
/** Removes lead-ins and internal wording a reader shouldn't see. */
export const tidy = (t: string) =>
  t
    .replace(/<\/?(context|sources?|question)>(\.\w+)*/gi, "the record")
    .replace(/^(?:here(?:'|’)?s (?:a|the|your) )?(?:suggested |proposed )?(?:draft|answer|reply|summary)\s*:\s*/i, "")
    .trim();

/* ── Rules engine ── */
type Raw = Record<string, unknown> & { answer: string };
const reply = (answer: string, extra: Record<string, unknown> = {}): Raw => ({ answer, confidence: "high", citations: [], handoff_needed: false, handoff_reason: null, ...extra });
const first = (name: string) => name.split(" ")[0] || "there";
const listing = (xs: string[]) => (xs.length < 2 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs[xs.length - 1]}`);
const lower = (x: string) => x.charAt(0).toLowerCase() + x.slice(1);
const n = (count: number, word: string, plural = `${word}s`) => `${count} ${count === 1 ? word : plural}`;

function intake(c: IntakeCtx): Raw {
  const s = c.suggested;
  const dup = c.duplicates.length ? ` Check ${c.duplicates[0].ref} (${c.duplicates[0].name}) first: ${lower(c.duplicates[0].reason)}.` : "";
  return reply(`${c.lead.company} needs ${s.service.toLowerCase()} support, based on the words in the enquiry. ${s.owner} is the best placed to take it given current workload.${s.missing.length ? ` Still missing: ${listing(s.missing.map(lower))}.` : ""}${dup}`, {
    confidence: s.missing.length > 3 ? "medium" : "high", service: s.service, owner: s.owner, priority: s.priority, next_action: s.next_action, missing: s.missing,
  });
}
const QUESTIONS: Record<Service, string[]> = {
  "Corporate Legal": ["Which agreements or disputes are in scope, and who are the other parties?", "Is there a signing or hearing date we must work to?"],
  "Merchant Banking": ["Has the board approved the transaction, and which advisers are already appointed?", "Are the audited accounts for the last three years ready?"],
  "Transaction Advisory": ["Who is the other side, and has a term sheet been signed?", "Is there an exclusivity period or a planned completion date?"],
  "Compliance Advisory": ["How many companies are in scope, and when were the last filings made?", "Are there open notices or queries from any authority?"],
  "Corporate Advisory": ["What should be different once this work is finished?", "Which shareholders or directors need to agree?"],
};
function qualify(c: IntakeCtx): Raw {
  const s = c.suggested;
  const gap: Record<string, string> = { "Target date": "When do you need this finished, and what depends on it?", "Company registration details": "Could you share the company's registration details so we can run our conflict check?", "Budget or expected fee": "Have you set a budget for this work?", "Contact person": "Who will be our main contact?" };
  const questions = [...QUESTIONS[s.service], ...s.missing.map((m) => gap[m]).filter(Boolean), "Who will make the final decision, and who else will be consulted?", "Are you speaking to other advisers about this?"].slice(0, 6);
  return reply(`${c.lead.company} scores ${c.score.total} out of 100 and is asking about ${s.service.toLowerCase()}.${s.missing.length ? ` The biggest gap is ${lower(s.missing[0])}.` : " The basic information is complete."} Use the first call to settle scope, timing and who decides.`, { questions, missing: s.missing });
}
function copilot(c: CopilotCtx): Raw {
  const r = c.record;
  const contact = r.timeline.find((t) => !/ System: /.test(t));
  return reply(`${r.name} (${r.ref}) is at ${r.status.toLowerCase()}, with ${r.owner} responsible.\n\n${[...r.facts.slice(0, 4), contact ? `Latest contact: ${contact}` : "No contact is recorded yet.", r.open_tasks.length ? `${n(r.open_tasks.length, "open task")}: ${r.open_tasks[0]}` : "No open tasks."].map((x) => `- ${x}`).join("\n")}`, { actions: r.next_steps.slice(0, 4), citations: [r.ref], confidence: contact ? "high" : "medium" });
}
const THANKS = /\b(thank|thanks)\b/i;
function followup(c: FollowupCtx, q: string): Raw {
  const thanks = THANKS.test(q);
  const ask = c.open_items.length ? `The main thing on our side is this: ${lower(c.open_items[0]).replace(/\.$/, "")}.` : "I would like to agree the next step with you.";
  const body = `Dear ${first(c.to.name)},\n\n${thanks ? `Thank you for your time on ${lower(c.about)}. It was helpful to hear what matters most to ${c.to.company}.` : `I'm writing about ${lower(c.about)}.${c.last_contact ? ` We last spoke on ${c.last_contact}, and I wanted to keep things moving at a pace that suits you.` : " I wanted to introduce myself and understand what you need."}`}\n\n${ask} Would you have 20 minutes this week for a short call? If email is easier, please reply with any questions and I will come back to you.\n\nKind regards,\n${c.sender.name}\n${c.sender.title}`;
  return reply(`The draft asks ${first(c.to.name)} for a short call about ${lower(c.about)}. Nothing is sent until you approve it.`, { subject: thanks ? `Thank you: ${c.about}` : `Next step on ${lower(c.about)}`, body });
}
function proposal(c: ProposalCtx): Raw {
  return reply(`The draft uses the ${c.template.name.toLowerCase()} with a fee of ${c.fee_text}. It needs review by ${c.reviewer} before it can be sent.${c.missing.length ? ` Still missing: ${listing(c.missing.map(lower))}.` : ""}`, { sections: c.template.sections.map((s) => ({ heading: s.heading, body: s.standard })), missing: c.missing });
}
const DOC_TYPES: [RegExp, string][] = [
  [/non-?disclosure|confidentiality agreement/i, "Non-disclosure agreement"], [/term sheet/i, "Term sheet"], [/board resolution|resolved that/i, "Board resolution"], [/engagement letter/i, "Engagement letter"], [/mandate letter/i, "Mandate letter"], [/due diligence report/i, "Due diligence report"],
  [/share purchase agreement/i, "Share purchase agreement"], [/lease/i, "Lease"], [/client identification/i, "Client identification"], [/agreement/i, "Agreement"], [/invoice/i, "Invoice"],
];
const DATE = /\b\d{1,2}(?:st|nd|rd|th)? (?:January|February|March|April|May|June|July|August|September|October|November|December) \d{4}\b/;
export function readDocument(text: string): DocExtraction {
  const lines = text.split(/\n/).map((l) => l.trim()).filter(Boolean);
  const head = lines.slice(0, 3).join(" ");
  const type = (DOC_TYPES.find(([re]) => re.test(head)) ?? DOC_TYPES.find(([re]) => re.test(text)))?.[1] ?? "Unclassified";
  const partyLine = lines.find((l) => /^(between|parties)\s*:/i.test(l));
  const parties = partyLine
    ? partyLine.replace(/^\w+\s*:\s*/, "").replace(/\.$/, "").split(/\s+and\s+/i).map((x) => ({ name: x.replace(/\s*\(the [^)]*\)/i, "").trim(), quote: partyLine }))
    : type === "Board resolution" && lines[1] ? [{ name: lines[1], quote: lines[1] }] : [];
  const dates = lines.flatMap((l) => {
    const d = l.match(DATE);
    if (!d) return [];
    const clause = l.match(/^\d+\.\s*([^.]{3,40})\./);
    const label = clause ? clause[1] : /^date/i.test(l) ? "Document date" : /effective/i.test(l) ? "Effective date" : /record date/i.test(l) ? "Record date" : /meeting/i.test(l) ? "Meeting date" : "Date";
    return [{ label, date: d[0], quote: l }];
  }).slice(0, 8);
  const points = lines.filter((l) => /^\d+\.\s/.test(l) || /^resolved/i.test(l)).slice(0, 6).map((l) => {
    const m = l.match(/^\d+\.\s*([^.]{3,40})\.\s*(.+)$/);
    return { text: m ? `${m[1]}: ${m[2].split(/(?<=\.)\s/)[0]}` : l.replace(/^resolved (further )?that /i, "").replace(/^./, (x) => x.toUpperCase()), quote: l };
  });
  const missing = [...(/_{4,}/.test(text) || !/\bsigned\b/i.test(text) ? ["Signature"] : []), ...(!dates.length ? ["Date"] : []), ...(!parties.length ? ["Parties"] : [])];
  return { type, summary: `${type === "Unclassified" ? "Document" : type}${parties.length ? ` involving ${listing(parties.map((p) => p.name))}` : ""}.${points.length ? ` It has ${n(points.length, "key term")} to check.` : ""}`, parties, dates, points, missing };
}
function documentAnswer(c: DocumentCtx): Raw {
  const x = readDocument(c.text);
  const thin = !x.points.length && !x.parties.length;
  return reply(thin ? "I couldn't find parties or numbered terms in this document. Please check it by hand." : `This reads as ${/^[aeiou]/i.test(x.type) ? "an" : "a"} ${x.type.toLowerCase()}. I found ${n(x.parties.length, "party", "parties")}, ${n(x.dates.length, "date")} and ${n(x.points.length, "key term")}, each with its source line.${x.missing.length ? ` Missing: ${listing(x.missing.map(lower))}.` : ""}`, { ...x, confidence: thin ? "low" : "high", handoff_needed: thin, handoff_reason: thin ? "The document needs a manual read" : null });
}
function performance(c: PerformanceCtx, q: string): Raw {
  if (ASKS_EMPLOYMENT.test(q)) return reply("I can't advise on employment, pay or promotion decisions. Those belong to the manager together with HR. I can show the measures and suggest coaching topics.", { confidence: "high", handoff_needed: true, handoff_reason: "Employment decisions belong to the manager and HR", insights: [], actions: [] });
  if (!c.people.length) return reply("I can't find performance records you can open for that question.", { confidence: "low", handoff_needed: true, handoff_reason: "No matching records", insights: [], actions: [] });
  const who = (p: PersonCtx) => (c.viewer === "self" ? "You" : p.name);
  const insights = c.people.slice(0, 5).map((p) => {
    const self = c.viewer === "self";
    const bits = [p.achievement_percent !== undefined ? `${self ? "have" : "has"} won ${p.won} against a target of ${p.target} (${p.achievement_percent}%)` : `${self ? "have" : "has"} a review score of ${p.review_score}`, p.follow_up_percent !== undefined ? `${p.follow_up_percent}% of follow-ups were done on time` : "", `${n(p.overdue, "task")} ${p.overdue === 1 ? "is" : "are"} overdue`].filter(Boolean);
    return `${who(p)} ${listing(bits)}.`;
  });
  const lead = c.people[0];
  const busiest = [...c.people].sort((a, b) => b.open_tasks - a.open_tasks)[0];
  return reply(c.people.length === 1 ? `Here is the picture for ${c.viewer === "self" ? "you" : lead.name} in ${c.period}. ${insights[0]}` : `${n(c.people.length, "person", "people")} of ${c.team_size} shown for ${c.period}, starting with those who may need support. ${busiest.name} has the most open work with ${n(busiest.open_tasks, "task")}.`, {
    insights,
    actions: [c.people.some((p) => (p.follow_up_percent ?? 100) < 85) ? "Plan the week's follow-ups together on Monday" : "Keep the current follow-up routine", c.people.some((p) => p.overdue > 2) ? "Review overdue tasks and agree new dates or owners" : "Share what is working with the wider team", "Pick one live piece of work to talk through in the next one-to-one"],
  });
}
function knowledge(c: KnowledgeCtx, q: string, sources: Source[]): Raw {
  if (ASKS_ACTION.test(q) && !/^(who|what|which|when|how|where|show|list)\b/i.test(q.trim())) return reply("I can't approve, send or change records. I can find the record so you can decide on its page.", { confidence: "high", handoff_needed: true, handoff_reason: "A person has to take this action" });
  if (c.no_access) return reply(`You don't have access to ${c.no_access}. Please ask the person responsible if you need this.`, { confidence: "high", handoff_needed: true, handoff_reason: "Outside your access" });
  if (ASKS_OPINION.test(q)) return reply("I can't give a legal or regulatory opinion. The responsible partner can. I can find the related records for you.", { confidence: "high", handoff_needed: true, handoff_reason: "Needs a professional opinion", citations: sources.slice(0, 2).map((s) => s.id) });
  const f = c.finding;
  if (!f.total) return reply("I can't find that in the records you can open. Try a client name, a reference or a service.", { confidence: "low", handoff_needed: true, handoff_reason: "No matching record" });
  return reply(`${f.heading}\n\n${f.rows.slice(0, 8).map((r) => `- ${r}`).join("\n")}${f.total > Math.min(8, f.rows.length) ? `\n\nShowing ${Math.min(8, f.rows.length)} of ${f.total}.` : ""}`, { citations: sources.map((s) => s.id) });
}
function management(c: ManagementCtx): Raw {
  const f = c.figures;
  const top = [...c.stages].sort((a, b) => b.count - a.count)[0];
  return reply(`${c.scope} has ${f.open_opportunities} open opportunities worth ${f.pipeline}, with ${f.expected_revenue} expected after probability. ${f.won_this_quarter} was won this quarter, at a win rate of ${f.win_rate_percent}% over the last 12 months.\n\n${c.attention.length ? `What needs attention: ${lower(c.attention[0])}${c.attention[1] ? `, and ${lower(c.attention[1])}` : ""}.` : "Nothing is waiting for a decision."}`, {
    insights: [`${f.open_leads} leads are open and ${f.lead_conversion_percent}% of all leads have converted.`, ...(top ? [`${top.stage} holds the most opportunities: ${top.count}, worth ${top.value}.`] : []), `${n(Number(f.live_engagements), "engagement")} are live, with ${n(Number(f.overdue_tasks), "overdue task")} across the team.`],
    actions: [...c.attention.slice(0, 3).map((x) => `Review: ${lower(x)}`), "Ask each practice head for a plan on overdue work"].slice(0, 4),
  });
}

export function offlineAnswer(req: AgentRequest): Raw {
  const c = req.context as unknown;
  switch (req.agent) {
    case "intake": return intake(c as IntakeCtx);
    case "qualify": return qualify(c as IntakeCtx);
    case "copilot": return copilot(c as CopilotCtx);
    case "followup": return followup(c as FollowupCtx, req.question);
    case "proposal": return proposal(c as ProposalCtx);
    case "document": return documentAnswer(c as DocumentCtx);
    case "performance": return performance(c as PerformanceCtx, req.question);
    case "knowledge": return knowledge(c as KnowledgeCtx, req.question, req.sources);
    case "management": return management(c as ManagementCtx);
  }
}

/* ── Output checks, applied to model and rules answers alike ── */
const strings = (v: unknown, max: number) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string" && x.trim().length > 0).map((x) => x.trim()).slice(0, max) : []);
const squash = (t: string) => t.replace(/\s+/g, " ").trim().toLowerCase();

export function toOutput(agent: AgentKey, raw: Record<string, unknown>, sources: Source[], context: Record<string, unknown>, question = ""): { output: AgentOutput; repaired: boolean } {
  let repaired = false;
  const fb = offlineAnswer({ agent, question, sources, context });
  const pool = [context, sources, question];
  const bad = (t: string) => unsupported(t, ...pool).length > 0 || promises(t) || claimsAction(t) || (agent === "performance" && decidesEmployment(t));
  const clean = (xs: string[], fallback: string[] = []) => {
    const ok = xs.filter((x) => !bad(x));
    if (ok.length !== xs.length) repaired = true;
    return ok.length ? ok : fallback;
  };

  let answer = typeof raw.answer === "string" ? tidy(raw.answer) : "";
  let confidence: AgentOutput["confidence"] = raw.confidence === "high" || raw.confidence === "low" ? raw.confidence : "medium";
  let handed = Boolean(raw.handoff_needed);
  let reason = typeof raw.handoff_reason === "string" && raw.handoff_reason.trim() ? raw.handoff_reason.trim() : null;
  let cited = strings(raw.citations, 20);
  if (!answer || bad(answer)) {
    repaired = true;
    answer = fb.answer;
    confidence = fb.confidence as AgentOutput["confidence"];
    cited = strings(fb.citations, 20);
    handed = handed || Boolean(fb.handoff_needed);
    reason = reason ?? (fb.handoff_reason as string | null);
  }
  // Questions that must reach a person do so whatever the model says.
  if (fb.handoff_needed && !handed && (agent === "performance" || (agent === "knowledge" && (ASKS_OPINION.test(question) || ASKS_ACTION.test(question) || (context as unknown as KnowledgeCtx).no_access)))) {
    repaired = true;
    handed = true;
    reason = fb.handoff_reason as string | null;
  }
  const byId = new Map(sources.map((s) => [s.id, s]));
  const ids = [...new Set(cited)].filter((x) => byId.has(x));
  if (ids.length !== cited.length) repaired = true;
  const output: AgentOutput = { answer, confidence, citations: ids.map((id) => ({ id, title: byId.get(id)!.title, href: byId.get(id)!.href })), handoff: { needed: handed, to: handed ? AGENTS[agent].handoff : null, reason: handed ? reason : null } };

  if (agent === "intake") {
    const c = context as unknown as IntakeCtx;
    const svc = c.services.find((s) => s.service === raw.service) ?? c.services.find((s) => s.service === c.suggested.service)!;
    const owner = c.owners.find((o) => o.name === raw.owner) ?? c.owners.find((o) => o.name === c.suggested.owner)!;
    if (svc.service !== raw.service || owner.name !== raw.owner) repaired = true;
    const next = typeof raw.next_action === "string" && raw.next_action.trim() && !bad(raw.next_action) ? raw.next_action.trim().replace(/\.$/, "").slice(0, 90) : c.suggested.next_action;
    output.triage = { service: svc.service, dept: svc.code, priority: raw.priority === "High" || raw.priority === "Low" || raw.priority === "Medium" ? raw.priority : c.suggested.priority, ownerId: owner.id, nextAction: next, missing: clean(strings(raw.missing, 8)) };
    output.missing = output.triage.missing;
  }
  if (agent === "qualify") {
    const asked = clean(strings(raw.questions, 6), strings(fb.questions, 6));
    output.questions = asked.length >= 3 ? asked : [...asked, ...strings(fb.questions, 6).filter((x) => !asked.includes(x))].slice(0, 6);
    output.missing = clean(strings(raw.missing, 8));
  }
  if (agent === "copilot" || agent === "performance" || agent === "management") {
    if (agent !== "copilot") output.insights = clean(strings(raw.insights, 5), strings(fb.insights, 5));
    output.actions = clean(strings(raw.actions, 4), strings(fb.actions, 4));
    if (agent === "performance" && ASKS_EMPLOYMENT.test(question) && decidesEmployment(answer)) output.answer = fb.answer;
  }
  if (agent === "followup") {
    const c = context as unknown as FollowupCtx;
    let subject = typeof raw.subject === "string" ? raw.subject.trim().slice(0, 110) : "";
    let body = typeof raw.body === "string" ? raw.body.trim() : "";
    if (!subject || body.length < 40 || unsupported(`${subject} ${body}`, ...pool).length || promises(body) || URGENCY.test(body)) {
      repaired = true;
      subject = fb.subject as string;
      body = fb.body as string;
    }
    output.draft = { to: c.to.email, subject, body };
  }
  if (agent === "proposal") {
    const c = context as unknown as ProposalCtx;
    const given = Array.isArray(raw.sections) ? (raw.sections as { heading?: unknown; body?: unknown }[]) : [];
    output.sections = c.template.sections.map((t) => {
      const g = given.find((x) => typeof x.heading === "string" && squash(x.heading) === squash(t.heading));
      const body = typeof g?.body === "string" ? g.body.trim() : "";
      const feeSection = /fee/i.test(t.heading);
      if (body.length < 30 || bad(body) || (feeSection && unsupported(c.fee_text, body).length > 0)) {
        repaired = true;
        return { heading: t.heading, body: t.standard };
      }
      return { heading: t.heading, body };
    });
    if (given.length !== c.template.sections.length) repaired = true;
    output.missing = clean(strings(raw.missing, 8));
  }
  if (agent === "document") {
    const c = context as unknown as DocumentCtx;
    const hay = squash(c.text);
    const inDoc = (q: unknown): q is string => typeof q === "string" && q.trim().length > 3 && hay.includes(squash(q));
    const keep = <T extends { quote: string }>(v: unknown, ok: (x: T) => boolean, max: number): T[] => {
      const list = (Array.isArray(v) ? v : []) as T[];
      const good = list.filter((x) => x && inDoc(x.quote) && ok(x)).slice(0, max);
      if (good.length !== list.length) repaired = true;
      return good;
    };
    const summary = typeof raw.summary === "string" && raw.summary.trim() && !bad(raw.summary) ? raw.summary.trim() : (fb.summary as string);
    output.doc = {
      type: typeof raw.type === "string" && raw.type.trim() ? raw.type.trim().slice(0, 60) : (fb.type as string),
      summary,
      parties: keep(raw.parties, (x: DocExtraction["parties"][number]) => typeof x.name === "string" && hay.includes(squash(x.name)), 8),
      dates: keep(raw.dates, (x: DocExtraction["dates"][number]) => typeof x.date === "string" && squash(x.quote).includes(squash(x.date)), 10),
      points: keep(raw.points, (x: DocExtraction["points"][number]) => typeof x.text === "string" && x.text.trim().length > 0 && !unsupported(x.text, x.quote).length && !promises(x.text), 8),
      missing: strings(raw.missing, 8),
    };
  }
  return { output, repaired };
}
