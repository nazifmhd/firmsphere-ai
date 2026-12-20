// The seven reports. Each one filters records the person may open, then returns
// figures, a breakdown and rows with links. Screen and export use the same rows.

import { KPI_DEFS } from "./catalog";
import { can, canSeePerson, type Permission, type Scope } from "./rbac";
import { band, deptName, isLive, isOpenLead, reviewScore, userName, weighted, workload } from "./rules";
import type { User, Workspace } from "./types";
import { avg, DAY, fmtDate, inr, inrShort, isoDate, monthLabel, sum, type Row } from "./util";

export type ReportKey = "leads" | "sales" | "people" | "legal" | "banking" | "payroll" | "inventory";
export interface Filters {
  range: string; // days, or "all"
  dept: string;
  owner: string;
  service: string;
  status: string;
}
export interface Report {
  figures: { label: string; value: string | number }[];
  breakdown: { title: string; format?: (n: number) => string; items: { label: string; value: number }[] };
  rows: { row: Row; href?: string }[];
  statuses: string[];
}

export const REPORTS: { key: ReportKey; label: string; perms: Permission[]; uses: (keyof Filters)[] }[] = [
  { key: "leads", label: "Leads", perms: ["leads.view"], uses: ["range", "dept", "owner", "service", "status"] },
  { key: "sales", label: "Sales", perms: ["opps.view"], uses: ["range", "dept", "owner", "service", "status"] },
  { key: "people", label: "Employees", perms: ["performance.team"], uses: ["dept", "status"] },
  { key: "legal", label: "Legal matters", perms: ["matters.view"], uses: ["range", "owner", "service", "status"] },
  { key: "banking", label: "Merchant banking", perms: ["mandates.view"], uses: ["range", "owner", "service", "status"] },
  { key: "payroll", label: "Payroll", perms: ["payroll.view"], uses: ["dept"] },
  { key: "inventory", label: "Inventory", perms: ["assets.view"], uses: ["status"] },
];
export const reportsFor = (u: User) => REPORTS.filter((r) => can(u, "reports.view") && r.perms.some((p) => can(u, p)));

const tally = (labels: string[]) => {
  const m = new Map<string, number>();
  for (const l of labels) m.set(l, (m.get(l) ?? 0) + 1);
  return [...m].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
};
const total = <T,>(list: T[], key: (t: T) => string, val: (t: T) => number) => {
  const m = new Map<string, number>();
  for (const x of list) m.set(key(x), (m.get(key(x)) ?? 0) + val(x));
  return [...m].map(([label, value]) => ({ label, value })).sort((a, b) => b.value - a.value);
};
const uniq = (l: string[]) => [...new Set(l)].sort();

export function buildReport(s: Workspace, u: User, scope: Scope, key: ReportKey, f: Filters, now: Date): Report {
  const since = f.range === "all" ? "" : new Date(now.getTime() - Number(f.range) * DAY).toISOString();
  const org = (id: string) => s.orgs.find((o) => o.id === id)?.name ?? "";
  switch (key) {
    case "leads": {
      const base = scope.leads.filter((l) => l.createdAt >= since && (!f.dept || l.dept === f.dept) && (!f.owner || l.ownerId === f.owner) && (!f.service || l.service === f.service));
      const list = base.filter((l) => !f.status || l.status === f.status).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
      const conv = list.filter((l) => l.status === "Converted").length;
      return {
        figures: [{ label: "Leads", value: list.length }, { label: "Still open", value: list.filter(isOpenLead).length }, { label: "Converted", value: conv }, { label: "Conversion", value: `${list.length ? Math.round((conv / list.length) * 100) : 0}%` }, { label: "Expected value", value: inrShort(sum(list.map((l) => l.value))) }],
        breakdown: { title: "Leads by source", items: tally(list.map((l) => l.source)) },
        rows: list.map((l) => ({ href: `/leads/${l.ref}`, row: { Reference: l.ref, Company: l.company, Service: l.service ?? "Not set", Source: l.source, Status: l.status, Owner: userName(s, l.ownerId), "Value (₹)": l.value, Received: isoDate(new Date(l.createdAt)) } })),
        statuses: uniq(base.map((l) => l.status)),
      };
    }
    case "sales": {
      const base = scope.opps.filter((o) => (o.closedAt ?? now.toISOString()) >= since && (!f.dept || o.dept === f.dept) && (!f.owner || o.ownerId === f.owner) && (!f.service || o.service === f.service));
      const list = base.filter((o) => !f.status || o.stage === f.status).sort((a, b) => b.value - a.value);
      const won = list.filter((o) => o.stage === "Won");
      const lost = list.filter((o) => o.stage === "Lost");
      const open = list.filter((o) => o.stage !== "Won" && o.stage !== "Lost");
      return {
        figures: [{ label: "Won", value: inrShort(sum(won.map((o) => o.value))) }, { label: "Win rate", value: `${won.length + lost.length ? Math.round((won.length / (won.length + lost.length)) * 100) : 0}%` }, { label: "Typical size, won", value: inrShort(avg(won.map((o) => o.value))) }, { label: "Open pipeline", value: inrShort(sum(open.map((o) => o.value))) }, { label: "Expected from it", value: inrShort(sum(open.map(weighted))) }],
        breakdown: { title: "Value by service", format: inrShort, items: total(list.filter((o) => o.stage !== "Lost"), (o) => o.service, (o) => o.value) },
        rows: list.map((o) => ({ href: `/opportunities/${o.ref}`, row: { Reference: o.ref, Opportunity: o.name, Company: o.company, Service: o.service, Stage: o.stage, Owner: userName(s, o.ownerId), "Value (₹)": o.value, "Chance (%)": o.probability, Closing: o.closeDate.slice(0, 10) } })),
        statuses: uniq(base.map((o) => o.stage)),
      };
    }
    case "people": {
      const base = s.users.filter((x) => x.active && x.role !== "auditor" && x.id !== u.id && canSeePerson(s, u, x.id) && (!f.dept || x.dept === f.dept)).map((x) => {
        const r = s.reviews.find((y) => y.userId === x.id)!;
        return { x, r, score: reviewScore(r, KPI_DEFS), w: workload(s, x.id, now) };
      });
      const list = base.filter((x) => !f.status || x.r.status === f.status).sort((a, b) => b.score - a.score);
      return {
        figures: [{ label: "People", value: list.length }, { label: "Average score", value: Math.round(avg(list.map((x) => x.score))) }, { label: "Open tasks", value: sum(list.map((x) => x.w.open)) }, { label: "Late tasks", value: sum(list.map((x) => x.w.overdue)) }, { label: "Reviews completed", value: list.filter((x) => x.r.status === "Completed").length }],
        breakdown: { title: "People by score", items: tally(list.map((x) => band(x.score))) },
        rows: list.map(({ x, r, score, w }) => ({ href: `/performance/${x.id}`, row: { Name: x.name, Title: x.title, Department: deptName(s, x.dept), Score: score, "Open tasks": w.open, Late: w.overdue, Engagements: w.engagements, Review: r.status } })),
        statuses: uniq(base.map((x) => x.r.status)),
      };
    }
    case "legal":
    case "banking": {
      const kind = key === "legal" ? "matter" : "mandate";
      const base = scope.engagements.filter((e) => e.kind === kind && new Date(e.opened).toISOString() >= since && (!f.owner || e.leadId === f.owner) && (!f.service || e.area === f.service));
      const list = base.filter((e) => !f.status || e.status === f.status).sort((a, b) => b.opened.localeCompare(a.opened));
      const live = list.filter(isLive);
      const today = isoDate(now);
      const late = live.filter((e) => e.dates.some((d) => !d.done && d.date < today)).length;
      const last = kind === "matter" ? { label: "Hours recorded", value: sum(list.map((e) => e.hours)) } : { label: "Due diligence done", value: `${Math.round((sum(list.map((e) => e.checklist.filter((c) => c.done).length)) / Math.max(1, sum(list.map((e) => e.checklist.length)))) * 100)}%` };
      return {
        figures: [{ label: kind === "matter" ? "Matters" : "Mandates", value: list.length }, { label: "Live", value: live.length }, { label: "With a date passed", value: late }, { label: "Fee value", value: inrShort(sum(list.map((e) => e.value))) }, last],
        breakdown: { title: "By status", items: tally(list.map((e) => e.status)) },
        rows: list.map((e) => ({ href: `/${kind === "matter" ? "matters" : "mandates"}/${e.ref}`, row: { Reference: e.ref, Title: e.title, Client: org(e.orgId), [kind === "matter" ? "Practice area" : "Transaction"]: e.area, Status: e.status, Lead: userName(s, e.leadId), "Fee (₹)": e.value, "Next date": e.dates.find((d) => !d.done)?.date ?? "", Opened: e.opened.slice(0, 10) } })),
        statuses: uniq(base.map((e) => e.status)),
      };
    }
    case "payroll": {
      const p = s.payrolls[s.payrolls.length - 1];
      const prev = s.payrolls[s.payrolls.length - 2];
      const dept = (id: string) => s.users.find((x) => x.id === id)?.dept ?? "";
      const pick = (x: typeof p) => x.lines.filter((l) => !f.dept || dept(l.userId) === f.dept);
      const lines = pick(p);
      const net = sum(lines.map((l) => l.net));
      const before = sum(pick(prev).map((l) => l.net));
      return {
        figures: [{ label: `Net pay, ${monthLabel(p.period, true)}`, value: inrShort(net) }, { label: "Last month", value: inrShort(before) }, { label: "Change", value: `${before ? (((net - before) / before) * 100).toFixed(1) : "0.0"}%` }, { label: "People", value: lines.length }, { label: "Exceptions", value: lines.filter((l) => l.exception).length }],
        breakdown: { title: "Net pay by department", format: inrShort, items: total(lines, (l) => deptName(s, s.users.find((x) => x.id === l.userId)?.dept), (l) => l.net) },
        rows: s.departments.filter((d) => !f.dept || d.code === f.dept).map((d) => {
          const l = p.lines.filter((x) => dept(x.userId) === d.code);
          return { href: "/payroll", row: { Department: d.name, People: l.length, "Basic (₹)": sum(l.map((x) => x.basic)), "Allowances (₹)": sum(l.map((x) => x.allowances)), "Deductions (₹)": sum(l.map((x) => x.deductions)), "Net (₹)": sum(l.map((x) => x.net)) } };
        }),
        statuses: [],
      };
    }
    case "inventory": {
      const list = s.assets.filter((a) => !f.status || a.status === f.status);
      return {
        figures: [{ label: "Assets", value: list.length }, { label: "Cost when bought", value: inrShort(sum(list.map((a) => a.cost))) }, { label: "Available", value: list.filter((a) => a.status === "Available").length }, { label: "In repair", value: list.filter((a) => a.status === "In repair").length }, { label: "Low stock items", value: s.stock.filter((i) => i.qty <= i.threshold).length }],
        breakdown: { title: "Assets by category", items: tally(list.map((a) => a.category)) },
        rows: list.map((a) => ({ href: `/assets?id=${a.ref}`, row: { Reference: a.ref, Asset: a.name, Category: a.category, Serial: a.serial, Status: a.status, "Assigned to": a.userId ? userName(s, a.userId) : "", Office: a.office, "Cost (₹)": a.cost, Bought: a.purchased } })),
        statuses: ["Available", "Assigned", "In repair", "Retired"],
      };
    }
  }
}
/** How one value is written on screen. Exports keep the raw number. */
export const showCell = (head: string, v: Row[string]) => (typeof v === "number" ? (head.includes("₹") ? inr(v) : v.toLocaleString("en-IN")) : /^\d{4}-\d{2}-\d{2}$/.test(String(v)) ? fmtDate(String(v)) : v || "None");
