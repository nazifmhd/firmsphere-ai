// Deterministic starting workspace for Veltrane Associates: 150 people, 150
// organisations, 500 leads and the work behind them. Anchored to today, with
// the workspace clock opening at 10:00. Every person, company, number and
// document here is invented.

import { CAMPAIGNS, CLOSURE_ITEMS, DD_ITEMS, INDUSTRIES, KPI_DEFS, MATTER_TASKS, MANDATE_TASKS, OFFICES, ORG, PRACTICE_AREAS, REVIEW_STEPS, sampleDocs, SEGMENTS, SERVICE_DEPT, STAGE_PROB, STAGES, TEMPLATES, TRANSACTION_TYPES, VENDORS, WORKFLOWS } from "./catalog";
import { quarterOf } from "./rules";
import type { Activity, AiRun, Approval, Asset, Audit, Contact, Department, DeptCode, Doc, Engagement, ImportBatch, KeyDate, Lead, LeadStatus, Leave, Notice, Opp, Org, Payroll, PayLine, PipelineConfig, Proposal, Purchase, Review, Role, Service, Settings, Stage, StockItem, Task, User, WorkflowRun, Workspace } from "./types";
import { addDays, addMonths, DAY, hash, inr, isoDate, monthKey, rng } from "./util";

export const STATE_VERSION = 2;
export const PASSWORD = "FirmSphere2026";

export const DEFAULT_SETTINGS: Settings = {
  orgName: ORG.name,
  primary: "#0f6e66",
  accent: "#2f6fb0",
  tourEnabled: true,
  requireMfa: false,
  discountLimit: 10,
  purchaseLimit: 200000,
  leaderboards: "Sales team",
  aiEnabled: true,
  pipelines: ("Legal & advisory|Merchant banking".split("|") as PipelineConfig["name"][]).map((name) => ({ name, probs: { ...STAGE_PROB }, diligence: true })),
};

const FIRST = ["Aditi", "Rahul", "Ananya", "Karthik", "Pooja", "Siddharth", "Nisha", "Imran", "Divya", "Manish", "Shreya", "Vivek", "Leela", "Harsh", "Priyanka", "Joseph", "Ritu", "Nikhil", "Swati", "Amit", "Zoya", "Rajat", "Mira", "Suresh", "Anjali", "Faisal", "Kiran", "Deepak", "Tanvi", "George", "Isha", "Abhinav", "Sunita", "Yash", "Maria", "Anil", "Gauri", "Tarun", "Reema", "Vinod"];
const LAST = ["Agarwal", "Bose", "Chatterjee", "Dutta", "Fernandes", "Ghosh", "Hegde", "Jain", "Kamat", "Lobo", "Mathew", "Nambiar", "Oberoi", "Patil", "Qureshi", "Reddy", "Saxena", "Thomas", "Unnikrishnan", "Verma", "Wagle", "Bajaj", "Chopra", "Desai", "Goswami", "Kohli", "Mishra", "Naidu", "Parekh", "Shetty"];
const CITIES = ["Mumbai", "New Delhi", "Bengaluru", "Pune", "Hyderabad", "Chennai", "Ahmedabad", "Kolkata", "Jaipur", "Kochi"];
const PREFIX = ["Tamarind", "Kovara", "Ironquill", "Lumenhall", "Quarryline", "Oakhaven", "Saffronleaf", "Veridane", "Brightmoor", "Copperfield", "Deltavine", "Emberton", "Fennwick", "Glasswing", "Harrowgate", "Indigo Vale", "Jadepoint", "Kestrelbay", "Larkmont", "Marigold Ridge", "Nettlebrook", "Opaline", "Pinecrest", "Quillon", "Rivermark", "Stonebridge", "Thornbury", "Umberline", "Vantora", "Willowmere", "Xandria", "Yarrowfield", "Zephyrine", "Ashgrove", "Birchlane", "Cobaltine", "Duskwood", "Elmsworth", "Foxglove", "Granville Peak", "Hollowell", "Ivorystone", "Juniper Bay", "Kingsfern", "Lotusbridge", "Moonstone", "Northwyn", "Orchidale", "Pebblebrook", "Ravenscar"];
const SUFFIX: Record<string, string[]> = {
  Manufacturing: ["Castings Pvt. Ltd.", "Precision Works Ltd.", "Components Pvt. Ltd."],
  "Renewable energy": ["Solar Pvt. Ltd.", "Windworks Ltd.", "Clean Power Pvt. Ltd."],
  Technology: ["Software Pvt. Ltd.", "Data Systems Ltd.", "Digital Pvt. Ltd."],
  Infrastructure: ["Roads Ltd.", "Projects Pvt. Ltd.", "Bridgeworks Ltd."],
  "Consumer products": ["Home Care Ltd.", "Brands Pvt. Ltd.", "Beverages Ltd."],
  Healthcare: ["Diagnostics Pvt. Ltd.", "Medical Devices Ltd.", "Hospitals Pvt. Ltd."],
  "Financial services": ["Finance Ltd.", "Leasing Pvt. Ltd.", "Insurance Brokers Pvt. Ltd."],
  Logistics: ["Freight Pvt. Ltd.", "Warehousing Ltd.", "Cargo Pvt. Ltd."],
  "Food & agriculture": ["Foods Pvt. Ltd.", "Agro Ltd.", "Dairy Pvt. Ltd."],
  Textiles: ["Weaves Pvt. Ltd.", "Spinning Mills Ltd.", "Garments Pvt. Ltd."],
};
const REQ: Record<Service, string[]> = {
  "Corporate Legal": ["We need our supplier and distribution contracts reviewed and redrafted before the new financial year.", "Looking for counsel on a shareholder dispute and the options open to the minority holders.", "We want employment agreements and a policy handbook for around 200 staff within two months.", "Trademark filings and licensing agreement support for a new product line."],
  "Merchant Banking": ["We are considering an SME public issue and want to understand readiness, timetable and the role of a lead manager.", "The board is looking at a buyback and needs an adviser to manage the process within this quarter.", "We need a valuation report and fairness opinion for a preferential issue.", "Rights issue planned for next quarter. Please share how you would run the mandate."],
  "Transaction Advisory": ["We are in talks to acquire a regional competitor and need due diligence and deal support before the end of the quarter.", "Raising a series B and need help with the term sheet, investor due diligence and closing.", "Exploring a joint venture with an overseas partner. We need transaction advice and structuring."],
  "Compliance Advisory": ["Annual filing and secretarial compliance support for a group of four companies.", "We want a review of our data protection policies and regulatory disclosures within six weeks.", "Support needed to set up an audit committee charter and insider trading policy."],
  "Corporate Advisory": ["Advice on restructuring the group and incorporating two subsidiaries by the end of the quarter.", "We want to improve board governance ahead of outside investment.", "Family business looking for advice on succession, governance and a board charter."],
};
const SVC: Service[] = ["Corporate Legal", "Corporate Legal", "Merchant Banking", "Transaction Advisory", "Compliance Advisory", "Corporate Advisory"];
const OPP_NAME: Record<Service, string[]> = {
  "Corporate Legal": ["Contract overhaul", "Shareholder agreement", "Employment documentation", "Licensing support"],
  "Merchant Banking": ["SME public issue", "Buyback mandate", "Rights issue", "Valuation report"],
  "Transaction Advisory": ["Acquisition due diligence", "Series B advisory", "Joint venture structuring"],
  "Compliance Advisory": ["Secretarial compliance retainer", "Data protection review", "Policy framework"],
  "Corporate Advisory": ["Group restructuring", "Board governance programme", "Succession plan"],
};
const LOST = ["Chose another adviser", "Budget not approved", "Project postponed", "Fees too high", "Conflict of interest"];

const FIXED: [string, Role, string, DeptCode, string, number][] = [
  ["Arvind Khanna", "executive", "Managing Partner", "EXE", "Mumbai", 210],
  ["Meera Krishnan", "head", "Head of Corporate Legal", "LEG", "Mumbai", 330],
  ["Rohan Malhotra", "head", "Head of Merchant Banking", "MBK", "Mumbai", 25],
  ["Neha Kulkarni", "bdm", "Business Development Manager", "BDV", "Mumbai", 280],
  ["Aarav Sharma", "rm", "Senior Relationship Manager", "BDV", "Mumbai", 190],
  ["Sanjana Iyer", "sales", "Business Development Executive", "BDV", "Mumbai", 350],
  ["Ishaan Deshmukh", "legal", "Partner, Corporate", "LEG", "Mumbai", 160],
  ["Varun Bhatt", "banking", "Vice President, Merchant Banking", "MBK", "Mumbai", 45],
  ["Farah Siddiqui", "hr", "HR Manager", "HRD", "Mumbai", 300],
  ["Gopal Pillai", "payroll", "Payroll Officer", "FIN", "Mumbai", 100],
  ["Lakshmi Subramanian", "finance", "Finance Controller", "FIN", "Mumbai", 15],
  ["Dev Chauhan", "inventory", "Facilities and Assets Lead", "ADM", "Mumbai", 130],
  ["Devika Menon", "admin", "Systems Administrator", "ADM", "Bengaluru", 260],
  ["Tara Joshi", "employee", "Accounts Associate", "FIN", "Mumbai", 60],
  ["Cyrus Daruwala", "auditor", "Internal Auditor", "EXE", "Mumbai", 230],
];

/** Hours to a first reply: most the same day, about one in six late. Takes one random draw from 1 to 60. */
const replyHours = (v: number) => (v <= 50 ? 1 + (v % 20) : v - 22);

/** Service and repair records for an asset, derived from its reference so the random sequence is unchanged. */
function maintenanceFor(ref: string, category: string, bought: string, status: Asset["status"], by: string, day: Date): Asset["maintenance"] {
  if (!["Laptops", "Desktop computers", "Office equipment"].includes(category)) return [];
  const age = Math.round((day.getTime() - new Date(bought).getTime()) / DAY);
  const out: Asset["maintenance"] = [];
  const h = hash(ref + "m");
  if (age > 200 && h % 3 === 0) out.push({ at: addDays(bought, 180).toISOString(), kind: "Service", text: category === "Office equipment" ? "Annual service and toner replacement" : "Health check, cleaning and updates", cost: category === "Office equipment" ? 4500 : 1200, by });
  if (age > 420 && h % 5 === 1) out.push({ at: addDays(bought, 400).toISOString(), kind: "Upgrade", text: "Memory upgraded to 32 GB", cost: 9800, by });
  if (status === "In repair") out.push({ at: addDays(day, -3).toISOString(), kind: "Repair", text: "Battery not charging. Sent to the authorised service centre", cost: 0, by });
  return out;
}

export function createSeed(today: Date): Workspace {
  const r = rng(20260115);
  const day = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const now = new Date(day.getTime() + 10 * 3_600_000);
  const at = (daysAgo: number, minutes = 600) => new Date(day.getTime() - daysAgo * DAY + minutes * 60_000).toISOString();
  const date = (ahead: number) => isoDate(addDays(day, ahead));
  const past = (iso: string) => (iso > now.toISOString() ? new Date(now.getTime() - r.int(5, 100) * 60_000).toISOString() : iso);
  let n = 0;
  const id = (p: string) => `${p}${(++n).toString(36)}`;
  const phone = (seed: string) => `+91 ${["22", "11", "80"][hash(seed) % 3]} 5550 ${String(1000 + (hash(seed + "p") % 9000))}`;

  /* ── People ── */
  const users: User[] = [];
  const used = new Set<string>();
  const person = (name: string, role: Role, title: string, dept: DeptCode, managerId: string | null, office: string, hue: number, featured = false): User => {
    used.add(name);
    const joined = at(120 + (hash(name) % 3000));
    const u: User = { id: id("u"), createdAt: joined, name, email: `${name.toLowerCase().replace(/[^a-z]+/g, ".")}@${ORG.domain}`, role, title, dept, managerId, office, hue, phone: phone(name), joined: joined.slice(0, 10), mfa: ["admin", "executive", "payroll", "finance"].includes(role) || hash(name) % 3 > 0, active: true, featured };
    users.push(u);
    return u;
  };
  const freshName = () => {
    for (;;) {
      const x = `${r.pick(FIRST)} ${r.pick(LAST)}`;
      if (!used.has(x)) return x;
    }
  };
  for (const [name, role, title, dept, office, hue] of FIXED) person(name, role, title, dept, null, office, hue, true);
  const U = (name: string) => users.find((u) => u.name === name)!;
  const arvind = U("Arvind Khanna");
  const meera = U("Meera Krishnan");
  const rohan = U("Rohan Malhotra");
  const neha = U("Neha Kulkarni");
  const aarav = U("Aarav Sharma");
  const sanjana = U("Sanjana Iyer");
  const ishaan = U("Ishaan Deshmukh");
  const varun = U("Varun Bhatt");
  const dev = U("Dev Chauhan");
  const lakshmi = U("Lakshmi Subramanian");
  const gopal = U("Gopal Pillai");
  for (const u of [meera, rohan, neha, U("Farah Siddiqui"), lakshmi, U("Devika Menon"), U("Cyrus Daruwala")]) u.managerId = arvind.id;
  for (const u of [aarav, sanjana]) u.managerId = neha.id;
  ishaan.managerId = meera.id;
  varun.managerId = rohan.id;
  gopal.managerId = U("Tara Joshi").managerId = lakshmi.id;
  dev.managerId = U("Devika Menon").id;
  const office = () => r.pick([...OFFICES, "Mumbai"]);
  const add = (role: Role, title: string, dept: DeptCode, managerId: string) => person(freshName(), role, title, dept, managerId, office(), r.int(0, 359));
  const headTax = person("Kabir Anand", "head", "Head of Transaction Advisory", "TAX", arvind.id, "New Delhi", 75);
  const headCmp = person("Shalini Rao", "head", "Head of Compliance Advisory", "CMP", arvind.id, "Bengaluru", 310);
  person("Ritika Mehta", "rm", "Relationship Manager", "BDV", neha.id, "New Delhi", 12);
  person("Kavya Nair", "rm", "Relationship Manager", "BDV", neha.id, "Bengaluru", 145);
  const pranav = person("Pranav Rao", "sales", "Business Development Executive", "BDV", neha.id, "Bengaluru", 205);
  add("employee", "Executive Assistant", "EXE", arvind.id);
  add("executive", "Senior Partner", "EXE", arvind.id);
  const legalLeads = [ishaan];
  for (let i = 0; i < 4; i++) legalLeads.push(add("legal", "Partner", "LEG", meera.id));
  for (let i = 0; i < 32; i++) add("legal", i < 10 ? "Senior Associate" : i < 24 ? "Associate" : "Paralegal", "LEG", legalLeads[i % 5].id);
  const bankLeads = [varun];
  for (let i = 0; i < 3; i++) bankLeads.push(add("banking", "Vice President", "MBK", rohan.id));
  for (let i = 0; i < 18; i++) add("banking", i < 8 ? "Associate" : "Analyst", "MBK", bankLeads[i % 4].id);
  for (let i = 0; i < 14; i++) add("banking", i < 3 ? "Director" : i < 9 ? "Associate" : "Analyst", "TAX", headTax.id);
  for (let i = 0; i < 12; i++) add("legal", i < 2 ? "Company Secretary" : "Compliance Associate", "CMP", headCmp.id);
  for (let i = 0; i < 5; i++) add("rm", "Relationship Manager", "BDV", neha.id);
  for (let i = 0; i < 11; i++) add("sales", "Business Development Executive", "BDV", neha.id);
  for (let i = 0; i < 2; i++) add("hr", "HR Executive", "HRD", U("Farah Siddiqui").id);
  for (let i = 0; i < 4; i++) add("employee", "Recruitment Coordinator", "HRD", U("Farah Siddiqui").id);
  for (let i = 0; i < 7; i++) add("employee", i < 4 ? "Accountant" : "Billing Associate", "FIN", lakshmi.id);
  while (users.length < 150) add("employee", r.pick(["IT Support Engineer", "Office Administrator", "Records Executive", "Reception Lead"]), "ADM", U("Devika Menon").id);
  const inDept = (d: DeptCode) => users.filter((u) => u.dept === d);
  const sellers = users.filter((u) => u.role === "rm" || u.role === "sales");
  const rms = users.filter((u) => u.role === "rm");
  const departments: Department[] = [
    { code: "EXE", name: "Executive Office", headId: arvind.id, practice: false },
    { code: "LEG", name: "Corporate Legal", headId: meera.id, practice: true },
    { code: "MBK", name: "Merchant Banking", headId: rohan.id, practice: true },
    { code: "TAX", name: "Transaction Advisory", headId: headTax.id, practice: true },
    { code: "CMP", name: "Compliance Advisory", headId: headCmp.id, practice: true },
    { code: "BDV", name: "Business Development", headId: neha.id, practice: false },
    { code: "HRD", name: "Human Resources", headId: U("Farah Siddiqui").id, practice: false },
    { code: "FIN", name: "Finance and Payroll", headId: lakshmi.id, practice: false },
    { code: "ADM", name: "Administration and IT", headId: U("Devika Menon").id, practice: false },
  ];
  const headOf = (d: DeptCode) => departments.find((x) => x.code === d)!.headId;

  /* ── Organisations and contacts ── */
  const orgs: Org[] = [];
  const contacts: Contact[] = [];
  const names = new Set<string>();
  const slug = (x: string) => x.toLowerCase().replace(/\b(pvt|ltd|group)\b\.?/g, "").replace(/[^a-z0-9]+/g, "");
  const company = (i: number): [string, string] => {
    const industry = INDUSTRIES[i % INDUSTRIES.length];
    for (let k = 0; ; k++) {
      const name = `${PREFIX[(i * 7 + k) % PREFIX.length]} ${SUFFIX[industry][(i + k) % 3]}`;
      const key = name.split(" ").slice(0, 2).join(" ");
      if (!names.has(key)) {
        names.add(key);
        return [name, industry];
      }
      if (k > 400) return [`${PREFIX[i % PREFIX.length]} ${CITIES[i % 10]} ${SUFFIX[industry][i % 3]}`, industry];
    }
  };
  const addOrg = (name: string, industry: string, status: Org["status"], rmId: string, dept: DeptCode, extra: Partial<Org> = {}) => {
    const since = status === "Prospect" ? null : isoDate(addDays(day, -r.int(60, 2200)));
    const o: Org = { id: id("o"), createdAt: since ? new Date(since).toISOString() : at(r.int(10, 200)), ref: `CL-${1000 + orgs.length + 1}`, name, industry, segment: r.pick(SEGMENTS), city: r.pick(CITIES), status, rmId, dept, since, renewal: status === "Client" && r.chance(0.45) ? date(r.int(5, 330)) : null, related: [], note: "", ...extra };
    orgs.push(o);
    const k = contacts.length < 250 ? (orgs.length % 3 === 0 ? 1 : 2) : 0;
    for (let j = 0; j < Math.max(1, k); j++) {
      const nm = `${r.pick(FIRST)} ${r.pick(LAST)}`;
      contacts.push({ id: id("c"), createdAt: o.createdAt, orgId: o.id, name: nm, title: j === 0 ? r.pick(["Managing Director", "Chief Financial Officer", "General Counsel", "Founder"]) : r.pick(["Company Secretary", "Finance Manager", "Head of Legal", "Executive Assistant"]), email: `${nm.toLowerCase().replace(/[^a-z]+/g, ".")}@${slug(name)}.example`, phone: phone(nm + name), primary: j === 0, authorised: j === 0 || r.chance(0.4) });
    }
    return o;
  };
  const meridian = addOrg("Meridian Industrial Holdings Pvt. Ltd.", "Manufacturing", "Client", aarav.id, "MBK", { city: "Pune", segment: "Listed company", renewal: date(24), note: "Prefers calls before 11:00. The board meets on the last Friday of each month." });
  const northstar = addOrg("Northstar Renewable Ventures Ltd.", "Renewable energy", "Prospect", U("Ritika Mehta").id, "MBK", { city: "New Delhi" });
  const bluepeak = addOrg("BluePeak Technologies Pvt. Ltd.", "Technology", "Client", sanjana.id, "LEG", { city: "Bengaluru", segment: "Growth company" });
  const arclight = addOrg("Arclight Infrastructure Group", "Infrastructure", "Client", aarav.id, "LEG", { city: "Mumbai", related: ["Tessel Bridgeworks Ltd."] });
  const cedar = addOrg("CedarBridge Consumer Products Ltd.", "Consumer products", "Prospect", U("Kavya Nair").id, "CMP", { city: "Kochi" });
  const tessel = addOrg("Tessel Bridgeworks Ltd.", "Infrastructure", "Client", U("Kavya Nair").id, "LEG", { city: "Hyderabad" });
  bluepeak.rmId = aarav.id;
  for (let i = 0; orgs.length < 150; i++) {
    const [name, industry] = company(i);
    addOrg(name, industry, i % 6 === 5 ? "Prospect" : i % 11 === 10 ? "Dormant" : "Client", i % 9 === 0 ? aarav.id : r.pick(rms).id, r.pick(["LEG", "LEG", "MBK", "TAX", "CMP"] as DeptCode[]));
  }
  const clients = orgs.filter((o) => o.status === "Client");

  const activities: Activity[] = [];
  const act = (on: Activity["on"], onId: string, by: string | null, when: string, kind: Activity["kind"], text: string) => activities.push({ id: id("a"), createdAt: past(when), kind, by, on, onId, text });
  const tasks: Task[] = [];
  const task = (title: string, ownerId: string, due: string, on: Task["on"], onId: string | null, extra: Partial<Task> = {}) => {
    const t: Task = { id: id("t"), createdAt: past(new Date(new Date(due).getTime() - r.int(2, 8) * DAY).toISOString()), title, ownerId, due, status: "Open", priority: r.pick(["High", "Medium", "Medium", "Low"] as const), on, onId, source: "Manual", doneAt: null, escalated: false, ...extra };
    if (t.status === "Done") t.doneAt = past(t.doneAt ?? t.due);
    tasks.push(t);
    return t;
  };

  /* ── Opportunities, with the leads they came from ── */
  const leads: Lead[] = [];
  const opps: Opp[] = [];
  const proposals: Proposal[] = [];
  const addLead = (x: Partial<Lead> & { company: string; createdAt: string }): Lead => {
    const service = x.service ?? r.pick(SVC);
    const contact = x.contact ?? `${r.pick(FIRST)} ${r.pick(LAST)}`;
    const source = x.source ?? r.pick(["Website", "Website", "Referral", "Referral", "Event", "Partner", "Campaign", "Cold outreach"]);
    const l: Lead = {
      id: id("l"), ref: "", orgId: null, contact, email: `${contact.toLowerCase().replace(/[^a-z]+/g, ".")}@${slug(x.company)}.example`, phone: phone(contact + x.company), city: r.pick(CITIES), service, source,
      campaign: source === "Campaign" ? r.pick(CAMPAIGNS) : null, referrer: source === "Referral" ? r.pick(clients).name : null, requirement: r.pick(REQ[service]), value: (service === "Merchant Banking" ? r.int(30, 180) : r.int(4, 40)) * 100000,
      status: "Contacted", ownerId: r.pick(sellers).id, dept: SERVICE_DEPT[service], lastActivityAt: x.createdAt, firstResponseAt: null, nextFollowUp: null, oppId: null, confirmed: true, ...x,
    };
    leads.push(l);
    return l;
  };
  const OPEN: Stage[] = ["Qualification", "Initial Meeting", "Requirement Review", "Proposal Preparation", "Proposal Submitted", "Negotiation", "Due Diligence"];
  const addOpp = (x: { company: string; orgId: string | null; service: Service; stage: Stage; age: number; ownerId: string; value?: number; name?: string; closedAgo?: number; close?: number }): Opp => {
    const created = at(x.age, 560 + r.int(0, 300));
    const closed = x.stage === "Won" || x.stage === "Lost";
    const path = closed ? [...OPEN.slice(0, x.stage === "Won" ? 6 : r.int(2, 6)), x.stage] : OPEN.slice(0, OPEN.indexOf(x.stage) + 1);
    const end = closed ? x.closedAgo! : Math.max(1, Math.round(x.age * 0.25));
    const history = path.map((stage, i) => ({ stage, at: i === 0 ? created : past(at(Math.round(x.age - ((x.age - end) * i) / Math.max(1, path.length - 1)), 600 + i * 35)), by: x.ownerId }));
    const o: Opp = {
      id: id("p"), createdAt: created, ref: `OP-${2000 + opps.length + 1}`, name: x.name ?? r.pick(OPP_NAME[x.service]), company: x.company, orgId: x.orgId, leadId: null, service: x.service, dept: SERVICE_DEPT[x.service], pipeline: x.service === "Merchant Banking" ? "Merchant banking" : "Legal & advisory",
      value: x.value ?? (x.service === "Merchant Banking" ? r.int(24, 130) : r.int(4, 32)) * 100000, stage: x.stage, probability: STAGE_PROB[x.stage], closeDate: closed ? at(x.closedAgo!).slice(0, 10) : date(x.close ?? r.int(6, 95)), ownerId: x.ownerId, history,
      lostReason: x.stage === "Lost" ? r.pick(LOST) : null, closedAt: closed ? history[history.length - 1].at : null, requirement: r.pick(REQ[x.service]),
    };
    opps.push(o);
    if (opps.length % 10 < 7) {
      const l = addLead({ company: o.company, orgId: o.orgId, service: o.service, status: "Converted", createdAt: at(x.age + r.int(3, 18), 600), ownerId: o.ownerId, value: o.value, requirement: o.requirement, oppId: o.id, lastActivityAt: created });
      l.firstResponseAt = new Date(new Date(l.createdAt).getTime() + replyHours(r.int(1, 60)) * 3_600_000).toISOString();
      o.leadId = l.id;
    }
    return o;
  };
  const addProposal = (o: Opp, status: Proposal["status"], discount = 0): Proposal => {
    const t = TEMPLATES.find((x) => x.services.includes(o.service))!;
    const fill = (g: string) => g.replace(/\{company\}/g, o.company).replace("{requirement}", o.requirement.charAt(0).toLowerCase() + o.requirement.slice(1)).replace("{service}", o.service.toLowerCase()).replace("{owner}", users.find((u) => u.id === o.ownerId)!.name).replace("{department}", departments.find((d) => d.code === o.dept)!.name).replace("{fee}", inr(o.value * (1 - discount / 100)));
    const p: Proposal = { id: id("r"), createdAt: past(new Date(new Date(o.createdAt).getTime() + 6 * DAY).toISOString()), ref: `PR-${4000 + proposals.length + 1}`, oppId: o.id, template: t.key, sections: t.sections.map((s) => ({ heading: s.heading, body: fill(s.guide) })), fee: o.value, discount, status, authorId: o.ownerId, version: 1, sentAt: status === "Sent" || status === "Accepted" ? past(new Date(new Date(o.createdAt).getTime() + 10 * DAY).toISOString()) : null, aiRunId: null };
    proposals.push(p);
    return p;
  };
  const rights = addOpp({ company: meridian.name, orgId: meridian.id, service: "Merchant Banking", stage: "Negotiation", age: 48, ownerId: aarav.id, value: 14500000, name: "Rights issue mandate", close: 16 });
  const north = addOpp({ company: northstar.name, orgId: northstar.id, service: "Merchant Banking", stage: "Proposal Preparation", age: 31, ownerId: U("Ritika Mehta").id, value: 9800000, name: "SME public issue", close: 38 });
  const blueOpp = addOpp({ company: bluepeak.name, orgId: bluepeak.id, service: "Corporate Legal", stage: "Proposal Submitted", age: 22, ownerId: sanjana.id, value: 1850000, name: "Licensing support", close: 20 });
  addOpp({ company: "Pebblebrook Agro Ltd.", orgId: null, service: "Transaction Advisory", stage: "Requirement Review", age: 12, ownerId: sanjana.id, value: 2400000, close: 45 });
  addOpp({ company: cedar.name, orgId: cedar.id, service: "Compliance Advisory", stage: "Initial Meeting", age: 9, ownerId: U("Kavya Nair").id, value: 900000, close: 60 });
  for (let i = 0; i < 37; i++) {
    const o = r.chance(0.6) ? r.pick(orgs.filter((x) => x.status !== "Dormant")) : null;
    addOpp({ company: o?.name ?? company(200 + i)[0], orgId: o?.id ?? null, service: r.pick(SVC), stage: OPEN[i % 7], age: r.int(8, 110), ownerId: i % 12 === 0 ? sanjana.id : i % 9 === 0 ? aarav.id : r.pick(sellers).id });
  }
  for (let i = 0; i < 40; i++) {
    const closedAgo = i < 14 ? r.int(1, 74) : r.int(75, 350);
    addOpp({ company: "", orgId: clients[(i * 3) % clients.length].id, service: r.pick(SVC), stage: "Won", age: closedAgo + r.int(25, 80), closedAgo, ownerId: i % 10 === 0 ? sanjana.id : i % 7 === 0 ? aarav.id : sellers[i % sellers.length].id });
  }
  for (let i = 0; i < 18; i++) {
    const closedAgo = r.int(2, 340);
    addOpp({ company: company(260 + i)[0], orgId: null, service: r.pick(SVC), stage: "Lost", age: closedAgo + r.int(15, 60), closedAgo, ownerId: sellers[(i * 5 + 1) % sellers.length].id });
  }
  for (const o of opps) if (!o.company) o.company = orgs.find((x) => x.id === o.orgId)!.name;
  for (const l of leads) if (!l.company) {
    l.company = opps.find((o) => o.id === l.oppId)!.company;
    l.email = l.email.replace("@.example", `@${slug(l.company)}.example`);
  }
  addProposal(rights, "Sent", 5);
  const northProp = addProposal(north, "In review");
  addProposal(blueOpp, "Sent");
  for (const o of opps) if (o !== rights && o !== north && o !== blueOpp) {
    if (o.stage === "Won") addProposal(o, "Accepted");
    else if (["Proposal Submitted", "Negotiation", "Due Diligence"].includes(o.stage)) addProposal(o, "Sent", hash(o.id) % 4 === 0 ? 5 : 0);
    else if (o.stage === "Proposal Preparation") addProposal(o, "Draft");
  }

  /* ── Remaining leads ── */
  const blueLead = addLead({ company: "Ravenscar Cargo Pvt. Ltd.", service: "Corporate Legal", status: "Unreviewed", createdAt: at(1, 985), ownerId: sanjana.id, requirement: REQ["Corporate Legal"][0], source: "Event", value: 1600000, confirmed: false });
  for (let i = 0; leads.length < 500; i++) {
    const age = i < 9 ? 0 : i < 40 ? r.int(1, 6) : i < 130 ? r.int(7, 45) : r.int(46, 360);
    const status: LeadStatus = age === 0 ? "New" : age <= 2 ? r.pick(["New", "Unreviewed"]) : age < 46 ? r.pick(["Contacted", "Contacted", "Qualified", "Nurturing", "Nurturing", "Disqualified"]) : r.pick(["Disqualified", "Disqualified", "Nurturing", "Nurturing", "Contacted", "Disqualified"]);
    const created = past(at(age, age === 0 ? r.int(470, 590) : r.int(540, 1080)));
    const l = addLead({ company: company(300 + i)[0], status, createdAt: created, ownerId: i % 14 === 3 ? sanjana.id : i % 17 === 4 ? aarav.id : r.pick(sellers).id, confirmed: status !== "New" });
    if (!["New", "Unreviewed"].includes(status)) {
      l.firstResponseAt = past(new Date(new Date(created).getTime() + replyHours(r.int(1, 60)) * 3_600_000).toISOString());
      const quiet = Math.min(age, r.int(1, age < 46 ? 16 : 90));
      l.lastActivityAt = past(at(quiet, r.int(560, 1000)));
      if (l.lastActivityAt < created) l.lastActivityAt = created;
      if (status !== "Disqualified") l.nextFollowUp = date(r.int(-4, 14));
    }
  }
  leads.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  leads.forEach((l, i) => (l.ref = `LD-${5001 + i}`));
  for (const l of leads) {
    const recent = new Date(l.createdAt).getTime() > now.getTime() - 60 * DAY;
    if (!recent) continue;
    act("lead", l.id, null, l.createdAt, "System", `Lead received from ${l.source.toLowerCase()}`);
    if (l.firstResponseAt) act("lead", l.id, l.ownerId, l.firstResponseAt, r.pick(["Call", "Email"]), r.pick(["Introduced the firm and confirmed the requirement.", "Left a message and followed up by email.", "Spoke briefly. They asked for a call next week.", "Sent our practice overview and proposed two times to meet."]));
    if (l.firstResponseAt && l.lastActivityAt > l.firstResponseAt) act("lead", l.id, l.ownerId, l.lastActivityAt, r.pick(["Call", "Meeting", "Note"]), r.pick(["Discussed scope and timing. Decision sits with the finance director.", "They are comparing two advisers. Fees matter.", "Requested the latest accounts before we scope the work.", "Good conversation. Wants to involve the board next."]));
    if (l.nextFollowUp) task(`Follow up with ${l.contact}, ${l.company}`, l.ownerId!, new Date(`${l.nextFollowUp}T11:00:00`).toISOString(), "lead", l.id, { source: r.chance(0.4) ? "Workflow" : "Manual" });
  }

  /* ── Matters and mandates ── */
  const engagements: Engagement[] = [];
  const addEng = (kind: Engagement["kind"], org: Org, title: string, area: string, dept: DeptCode, leadId: string, status: string, openedAgo: number, extra: Partial<Engagement> = {}): Engagement => {
    const seq = engagements.filter((e) => e.kind === kind).length + 1;
    const opened = addDays(day, -openedAgo);
    const pool = inDept(dept).filter((u) => u.id !== leadId && u.role !== "head");
    const team = r.shuffle(pool).slice(0, r.int(2, 4)).map((u) => u.id);
    const done = !isActive(status);
    const labels = kind === "matter" ? ["Kick-off call", "First drafts issued", "Client comments due", "Final documents"] : ["Mandate letter signed", "Due diligence complete", "Draft documents ready", "Internal review", "Transaction close"];
    const order = ["Initial Discussion", "Requirement Assessment", "Mandate Proposal", "Mandate Signed", "Due Diligence", "Documentation", "Internal Review", "Execution"];
    const prog = kind === "matter" ? (status === "Active" || status === "On Hold" ? r.int(1, 3) : 0) : Math.max(0, order.indexOf(status) - 3);
    let prev: string | null = null;
    const dates: KeyDate[] = labels.map((label, i) => {
      const isDone = done || i < prog;
      const d: KeyDate = { id: id("k"), label, date: isDone ? isoDate(addDays(opened, 5 + i * Math.max(3, Math.floor(openedAgo / 6)))) : date(r.int(-1, 7) + (i - prog) * r.int(9, 18) + 2), done: isDone, dependsOn: prev };
      prev = d.id;
      return d;
    });
    const cleared = !["Intake", "Conflict Check", "Initial Discussion", "Requirement Assessment"].includes(status);
    const ddDone = done || ["Documentation", "Internal Review", "Execution"].includes(status) ? 99 : status === "Due Diligence" ? r.int(3, 6) : 0;
    const revDone = done || status === "Execution" ? 99 : status === "Internal Review" ? 1 : 0;
    const budget = kind === "matter" ? r.int(60, 260) : r.int(150, 520);
    const e: Engagement = {
      id: id("e"), createdAt: opened.toISOString(), ref: `${kind === "matter" ? "MT" : "MB"}-${String(opened.getFullYear()).slice(2)}-${String(seq).padStart(3, "0")}`, kind, title, orgId: org.id, oppId: null, area, dept, leadId, team, status, restricted: false, value: (kind === "matter" ? r.int(4, 30) : r.int(25, 140)) * 100000,
      opened: isoDate(opened), closed: done ? isoDate(addDays(opened, Math.round(openedAgo * 0.8))) : null, dates,
      conflict: cleared ? { status: "Clear", note: "No related parties with open work", by: leadId, at: opened.toISOString() } : { status: "Not run", note: "", by: null, at: null },
      checklist: (kind === "matter" ? CLOSURE_ITEMS : DD_ITEMS).map((item, i) => (done || (kind === "mandate" && i < ddDone) ? { item, done: true, by: team[0] ?? leadId, at: addDays(opened, 10 + i).toISOString() } : { item, done: false, by: null, at: null })),
      reviews: kind === "mandate" ? REVIEW_STEPS.map((step, i) => (i < revDone ? { step, status: "Approved" as const, by: i === 2 ? headOf(dept) : leadId, at: at(r.int(1, 9)) } : { step, status: "Pending" as const, by: null, at: null })) : [],
      notes: [], hours: done ? budget - r.int(-20, 30) : Math.round(budget * Math.min(0.95, openedAgo / 160)), budget, ...extra,
    };
    engagements.push(e);
    act("engagement", e.id, leadId, e.createdAt, "System", `${kind === "matter" ? "Matter" : "Mandate"} opened`);
    if (!done) {
      act("engagement", e.id, leadId, at(r.int(1, 20), r.int(560, 1000)), "Meeting", r.pick(["Progress call with the client. No changes to the plan.", "Agreed the next set of documents and owners.", "Client asked us to bring the next milestone forward by a week."]));
      const titles = kind === "matter" ? [...MATTER_TASKS, "Update the client on progress", "Review the latest draft"] : [...MANDATE_TASKS, "Review data room uploads", "Update the transaction timetable"];
      titles.forEach((t, i) => {
        const finished = i < 3;
        task(t, i === 0 ? leadId : r.pick(team.length ? team : [leadId]), at(finished ? r.int(5, 40) : -r.int(-3, 12), 1020), "engagement", e.id, { status: finished ? "Done" : r.chance(0.3) ? "In progress" : "Open", source: i < 4 ? "Workflow" : "Manual" });
      });
    }
    return e;
  };
  const legalTitles: Record<string, string> = { "Mergers & acquisitions": "Acquisition of a regional supplier", "Commercial contracts": "Distribution agreement refresh", "Corporate governance": "Board charter and committee terms", Employment: "Employment documentation", "Regulatory & compliance": "Annual compliance programme", "Dispute resolution": "Supplier dispute", "Private equity & venture": "Growth round documents" };
  addEng("matter", bluepeak, "Software licensing framework", "Commercial contracts", "LEG", ishaan.id, "Active", 46);
  addEng("matter", tessel, "Road concession bid documents", "Commercial contracts", "LEG", legalLeads[1].id, "Active", 60);
  addEng("matter", arclight, "Concession agreement advice", "Commercial contracts", "LEG", ishaan.id, "Conflict Check", 2);
  const MSTAT = ["Active", "Active", "Active", "Completed", "Active", "Awaiting Engagement", "Completed", "On Hold", "Archived", "Intake"];
  for (let i = 0; i < 29; i++) {
    const area = PRACTICE_AREAS[i % PRACTICE_AREAS.length];
    const cmp = area === "Regulatory & compliance";
    addEng("matter", clients[(i * 5 + 7) % clients.length], legalTitles[area], area, cmp ? "CMP" : "LEG", cmp ? r.pick(inDept("CMP").filter((u) => u.role === "legal")).id : legalLeads[i % 5].id, MSTAT[i % MSTAT.length], MSTAT[i % MSTAT.length] === "Intake" ? r.int(1, 5) : r.int(20, 240), { restricted: i === 11 });
  }
  addEng("mandate", meridian, "Buyback of equity shares", "Buyback", "MBK", varun.id, "Due Diligence", 41);
  addEng("mandate", bluepeak, "Project Osprey", "M&A advisory", "MBK", varun.id, "Documentation", 70, { restricted: true, team: [...users.filter((u) => u.dept === "MBK" && u.role === "banking" && u.id !== varun.id).slice(3, 6).map((u) => u.id)] });
  const DSTAT = ["Due Diligence", "Execution", "Mandate Signed", "Completed", "Documentation", "Requirement Assessment", "Internal Review", "Mandate Proposal", "Completed", "On Hold", "Initial Discussion", "Due Diligence"];
  for (let i = 0; i < 16; i++) {
    const type = TRANSACTION_TYPES[i % TRANSACTION_TYPES.length];
    const tax = type === "M&A advisory";
    const st = DSTAT[i % DSTAT.length];
    addEng("mandate", clients[(i * 7 + 3) % clients.length], type === "M&A advisory" ? "Sale of a business division" : type, type, tax ? "TAX" : "MBK", tax ? r.pick(inDept("TAX").filter((u) => u.title === "Director")).id : bankLeads[i % 4].id, st, st === "Initial Discussion" ? 6 : r.int(25, 190));
  }
  const wonOpps = opps.filter((o) => o.stage === "Won");
  for (const e of engagements) {
    const o = wonOpps.find((x) => x.orgId === e.orgId && (x.pipeline === "Merchant banking") === (e.kind === "mandate") && !engagements.some((y) => y.oppId === x.id));
    if (o) e.oppId = o.id;
  }

  /* ── Client contact history and follow-ups ── */
  for (const o of orgs) {
    const own = o.rmId;
    const c = contacts.find((x) => x.orgId === o.id)!;
    const k = o === meridian ? 7 : o.status === "Client" ? r.int(2, 5) : 1;
    for (let i = 0; i < k; i++) act("org", o.id, own, at(o === meridian ? 3 + i * 9 : r.int(o.status === "Dormant" ? 90 : 1, o.status === "Dormant" ? 300 : 75), r.int(560, 1050)), r.pick(["Call", "Email", "Meeting", "Meeting"]), r.pick([`Quarterly review with ${c.name}. Satisfied with the team; asked for shorter status updates.`, `${c.name} asked about support for next year's budget.`, "Shared our note on recent governance changes.", `Met ${c.name} in ${o.city}. They may need help with a transaction next quarter.`, "Confirmed the invoice contact and billing cycle.", `Introduced a partner from the ${departments.find((d) => d.code === o.dept)!.name} team.`]));
    if (o.status === "Client" && r.chance(0.6)) task(r.pick(["Quarterly relationship review", "Send the engagement summary", "Check in after the last milestone", "Confirm renewal terms"]), own, at(-r.int(-3, 20), 960), "org", o.id);
    if (o.status === "Client" && r.chance(0.8)) task("Relationship review call", own, at(r.int(8, 90), 900), "org", o.id, { status: "Done" });
  }
  act("org", meridian.id, aarav.id, at(1, 940), "Meeting", "The board approved the rights issue in principle. They want our fee confirmed before the next board meeting.");
  task("Confirm the rights issue fee with the board", aarav.id, at(1, 1020), "opp", rights.id, { priority: "High" });
  task("Send the revised licensing scope to BluePeak", sanjana.id, at(2, 960), "opp", blueOpp.id, { priority: "High" });
  task(`Review the enquiry from ${blueLead.company}`, sanjana.id, at(0, 900), "lead", blueLead.id, { priority: "Medium", source: "Workflow" });
  for (const o of opps) {
    const closed = o.stage === "Won" || o.stage === "Lost";
    act("opp", o.id, o.ownerId, o.history[o.history.length - 1].at, "System", `Moved to ${o.stage}`);
    if (!closed) task(r.pick(["Confirm the decision makers", "Send references", "Follow up on the proposal", "Arrange the next meeting"]), o.ownerId, at(-r.int(-3, 14), 1000), "opp", o.id);
    if (r.chance(0.8)) task("Prepare for the client meeting", o.ownerId, at(r.int(5, 60), 900), "opp", o.id, { status: "Done" });
  }
  // Everyone has day-to-day work
  for (const u of users) {
    if (u.role === "auditor") continue;
    const k = ["legal", "banking"].includes(u.role) ? 1 : 3;
    for (let i = 0; i < k; i++) task(r.pick(["Submit the weekly time record", "Complete the information security refresher", "Update the team tracker", "Prepare the monthly summary", "Review the open items list"]), u.id, at(r.int(4, 45), 1020), "none", null, { status: "Done" });
    if (r.chance(0.6)) task(r.pick(["Submit the weekly time record", "Update the team tracker", "Prepare the monthly summary"]), u.id, at(-r.int(-2, 9), 1020), "none", null, { priority: "Low" });
  }

  /* ── Documents ── */
  const docs: Doc[] = [];
  const DOC_T = { matter: ["Engagement letter", "Draft agreement", "Client identification"], mandate: ["Mandate letter", "Due diligence report", "Board resolution"] };
  for (const e of engagements.filter((x) => !["Intake", "Conflict Check", "Initial Discussion"].includes(x.status)).slice(0, 34)) {
    const o = orgs.find((x) => x.id === e.orgId)!;
    DOC_T[e.kind].slice(0, r.int(1, 3)).forEach((type, i) => {
      const when = addDays(e.createdAt, 4 + i * 9).toISOString();
      const quoteDate = new Date(when).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
      const text = `${type.toUpperCase()}\nDate: ${quoteDate}\nBetween: ${ORG.name} and ${o.name}\nSubject: ${e.title} (${e.ref}).\n1. Scope. ${e.area} support as agreed between the parties.\n2. Confidentiality. Both parties keep the contents of this document confidential.`;
      docs.push({
        id: id("d"), createdAt: past(when), ref: `DOC-${7000 + docs.length + 1}`, name: `${type} - ${o.name.split(" ").slice(0, 2).join(" ")}.txt`, engagementId: e.id, orgId: o.id, type, text,
        versions: [{ v: 1, at: past(when), by: e.leadId, note: "First version" }, ...(i === 1 ? [{ v: 2, at: past(addDays(when, 5).toISOString()), by: e.team[0] ?? e.leadId, note: "Client comments included" }] : [])],
        extraction: i === 0 ? { type, summary: `${type} between ${ORG.name} and ${o.name} for ${e.title.toLowerCase()}.`, parties: [{ name: o.name, quote: `Between: ${ORG.name} and ${o.name}` }], dates: [{ label: "Document date", date: quoteDate, quote: `Date: ${quoteDate}` }], points: [{ text: "Contents are confidential", quote: "Both parties keep the contents of this document confidential." }], missing: ["Signature"] } : null,
        verifiedBy: i === 0 ? e.leadId : null, verifiedAt: i === 0 ? past(addDays(when, 1).toISOString()) : null,
      });
    });
  }
  const nda = sampleDocs(now).find((d) => d.key === "nda")!;
  docs.push({ id: id("d"), createdAt: at(2, 700), ref: `DOC-${7000 + docs.length + 1}`, name: nda.name, engagementId: engagements.find((e) => e.orgId === arclight.id)!.id, orgId: arclight.id, type: "Unclassified", text: nda.text, versions: [{ v: 1, at: at(2, 700), by: ishaan.id, note: "Received from the client" }], extraction: null, verifiedBy: null, verifiedAt: null });

  /* ── Approvals and workflow history ── */
  const approvals: Approval[] = [];
  const addApproval = (x: Omit<Approval, "id" | "ref" | "decidedBy" | "decidedAt" | "note" | "status"> & Partial<Approval>) => approvals.push({ id: id("v"), ref: `AP-${8000 + approvals.length + 1}`, status: "Pending", decidedBy: null, decidedAt: null, note: null, ...x });
  for (const p of proposals.filter((x) => x.status === "Sent" || x.status === "Accepted").slice(0, 22)) {
    const o = opps.find((x) => x.id === p.oppId)!;
    addApproval({ createdAt: p.createdAt, kind: "Proposal", title: `${p.ref} for ${o.company}`, detail: o.name, amount: p.fee, onId: p.id, href: `/opportunities/${o.ref}`, requestedBy: p.authorId, approverId: headOf(o.dept), status: "Approved", decidedBy: headOf(o.dept), decidedAt: past(addDays(p.createdAt, 1).toISOString()), note: null });
  }
  addApproval({ createdAt: at(0, 560), kind: "Proposal", title: `${northProp.ref} for ${northstar.name}`, detail: north.name, amount: northProp.fee, onId: northProp.id, href: `/opportunities/${north.ref}`, requestedBy: north.ownerId, approverId: rohan.id });

  /* ── Assets, stock and purchasing ── */
  const assets: Asset[] = [];
  const CAT: [string, string, number, number][] = [["Laptops", "14-inch laptop", 84000, 70], ["Monitors", "24-inch monitor", 14500, 30], ["Mobile devices", "Smartphone", 32000, 16], ["Desktop computers", "Desktop workstation", 61000, 10], ["Office equipment", "Multifunction printer", 98000, 6], ["Furniture", "Height-adjustable desk", 27000, 12]];
  const staff = r.shuffle(users.filter((u) => u.name !== "Tara Joshi"));
  let si = 0;
  for (const [category, name, cost, count] of CAT)
    for (let i = 0; i < count; i++) {
      const bought = isoDate(addDays(day, -r.int(40, 1300)));
      const shared = ["Office equipment", "Furniture"].includes(category);
      const status: Asset["status"] = category === "Laptops" && i < 4 ? "Available" : r.chance(shared ? 0.95 : 0.8) ? "Assigned" : r.pick(["Available", "Available", "In repair", "Retired"]);
      const u = status === "Assigned" && !shared ? staff[si++ % staff.length] : null;
      const ref = `AS-${3000 + assets.length + 1}`;
      assets.push({ id: id("s"), createdAt: new Date(bought).toISOString(), ref, name, category, serial: `VT${(hash(ref) % 1e8).toString(36).toUpperCase().padStart(6, "0")}`, purchased: bought, cost: cost + r.int(-20, 20) * 100, vendor: r.pick(VENDORS), status, userId: u?.id ?? null, office: u?.office ?? office(), maintenance: maintenanceFor(ref, category, bought, status, dev.id, day), history: [{ at: new Date(bought).toISOString(), text: "Purchased and registered", by: dev.id }, ...(u ? [{ at: addDays(bought, 4).toISOString(), text: `Assigned to ${u.name}`, by: dev.id }] : status === "In repair" ? [{ at: at(r.int(2, 12)), text: "Sent for repair: battery not charging", by: dev.id }] : [])] });
    }
  const taraOld = assets.find((a) => a.category === "Laptops" && a.status === "In repair") ?? assets[5];
  Object.assign(taraOld, { status: "In repair", userId: null, history: [taraOld.history[0], { at: at(200), text: "Assigned to Tara Joshi", by: dev.id }, { at: at(1, 930), text: "Returned by Tara Joshi: screen fault. Sent for repair", by: dev.id }] });
  const STOCK: [string, number, number, number][] = [["A4 paper (ream)", 64, 40, 260], ["Legal document folders", 18, 30, 45], ["Notebooks", 120, 50, 80], ["Toner cartridge, black", 5, 6, 5200], ["USB-C docking station", 9, 5, 8900], ["Wireless mouse", 14, 10, 750], ["Visitor badges", 210, 100, 12], ["Archive boxes", 33, 25, 95], ["Laptop bag", 11, 8, 1450], ["Whiteboard markers (pack)", 26, 15, 180]];
  const stock: StockItem[] = STOCK.map(([name, qty, threshold, unitCost], i) => ({ id: id("i"), createdAt: at(400), ref: `ST-${100 + i + 1}`, name, office: OFFICES[i % 3], qty, threshold, unitCost }));
  const purchases: Purchase[] = [
    { id: id("q"), createdAt: at(26), ref: "PO-601", item: "Wireless mouse", stockId: stock[5].id, qty: 20, amount: 15000, vendor: VENDORS[0], reason: "Reached the reorder threshold", by: dev.id, status: "Received" },
    { id: id("q"), createdAt: at(1, 950), ref: "PO-602", item: "14-inch laptop", stockId: null, qty: 6, amount: 504000, vendor: VENDORS[0], reason: "New joiners starting next month", by: dev.id, status: "Awaiting approval" },
  ];
  addApproval({ createdAt: at(1, 950), kind: "Purchase", title: "PO-602: 6 × 14-inch laptop", detail: "New joiners starting next month", amount: 504000, onId: purchases[1].id, href: "/assets?tab=purchases", requestedBy: dev.id, approverId: lakshmi.id });

  /* ── Payroll: two released months and the current one ── */
  const payrolls: Payroll[] = [];
  const base = new Map(users.map((u) => [u.id, ({ executive: 620, head: 410, bdm: 230, rm: 135, sales: 78, legal: 110, banking: 125, hr: 88, payroll: 72, finance: 190, inventory: 70, admin: 115, employee: 52, auditor: 140 }[u.role] + (hash(u.id) % 30)) * 1000]));
  for (let m = 2; m >= 0; m--) {
    const month = addMonths(day, -m);
    const period = monthKey(month);
    const lines: PayLine[] = users.map((u) => {
      const basic = base.get(u.id)!;
      const days = 30 - (hash(u.id + period) % 12 === 0 ? (hash(u.id) % 3) + 1 : 0);
      const b = Math.round((basic * days) / 30);
      const allowances = Math.round(basic * 0.32);
      const deductions = Math.round((b + allowances) * 0.14);
      return { userId: u.id, days, basic: b, allowances, deductions, net: b + allowances - deductions, exception: null, resolved: null };
    });
    if (m === 0) {
      const flag = (name: string, exception: string, change: Partial<PayLine>) => {
        const l = lines.find((x) => x.userId === U(name).id)!;
        Object.assign(l, change, { exception });
        l.net = l.basic + l.allowances - l.deductions;
      };
      const t = lines.find((x) => x.userId === U("Tara Joshi").id)!;
      flag("Tara Joshi", "Attendance input is missing for 3 days", { days: 27, basic: Math.round((base.get(t.userId)! * 27) / 30) });
      flag(pranav.name, "Allowances are 60% higher than last month", { allowances: Math.round(base.get(pranav.id)! * 0.51) });
      flag("Kavya Nair", "Bank details changed since the last payroll", {});
    }
    const done = m > 0;
    const paid = addDays(addMonths(new Date(month.getFullYear(), month.getMonth(), 28), 0), 1).toISOString();
    payrolls.push({ id: id("y"), createdAt: done ? addDays(paid, -5).toISOString() : at(1, 900), ref: `PAY-${period}`, period, status: done ? "Released" : "In preparation", preparedBy: gopal.id, approvedBy: done ? lakshmi.id : null, releasedAt: done ? paid : null, lines, log: done ? [{ at: addDays(paid, -5).toISOString(), by: gopal.id, text: "Prepared" }, { at: addDays(paid, -2).toISOString(), by: lakshmi.id, text: "Approved" }, { at: paid, by: gopal.id, text: "Released" }] : [{ at: at(1, 900), by: gopal.id, text: "Attendance and salary inputs loaded" }] });
  }
  const leaves: Leave[] = Array.from({ length: 26 }, (_, i) => {
    const u = i === 0 ? sanjana : i === 1 ? U("Tara Joshi") : r.pick(users);
    const start = i < 5 ? r.int(4, 25) : -r.int(3, 120);
    const days = r.int(1, 4);
    return { id: id("h"), createdAt: at(i < 5 ? r.int(0, 3) : -start + 8), userId: u.id, kind: r.pick(["Annual", "Casual", "Sick"] as const), from: date(start), to: date(start + days - 1), days, reason: r.pick(["Family event", "Personal work", "Medical appointment", "Travel"]), status: i < 5 ? "Pending" : r.chance(0.93) ? "Approved" : "Declined", decidedBy: i < 5 ? null : u.managerId } as Leave;
  });

  /* ── Performance ── */
  const q = quarterOf(now);
  const targets: Record<string, number> = {};
  for (const u of sellers) {
    const won = opps.filter((o) => o.ownerId === u.id && o.stage === "Won" && new Date(o.closedAt!) >= q.from).reduce((a, o) => a + o.value, 0);
    const floor = u.role === "rm" ? 2500000 : 1200000;
    targets[u.id] = Math.max(floor, Math.round((won / (0.72 + (hash(u.id + "t") % 50) / 100)) / 500000) * 500000);
  }
  const reviews: Review[] = users.map((u) => {
    const h = (k: string) => (hash(u.id + k) % 34) - 20;
    const low = u === pranav;
    const personal = (hash(u.id + "p") % 30) - 17;
    const kpis = Object.fromEntries(KPI_DEFS.filter((k) => k.key !== "bd" || ["rm", "sales", "bdm", "head", "executive"].includes(u.role)).map((k) => [k.key, { target: k.key === "quality" ? 90 : 85, actual: Math.max(48, Math.min(104, 84 + personal + h(k.key) * 0.5 - (low ? 16 : 0))) | 0 }]));
    const lvl = 88 + (hash(u.id + "lvl") % 16) - 8 - (low ? 14 : 0);
    return {
      id: id("w"), createdAt: at(20), userId: u.id, cycle: q.label, kpis,
      goals: [{ text: r.pick(["Shorten turnaround on client requests", "Complete the advanced drafting course", "Keep every follow-up inside its due date", "Mentor one new joiner", "Improve first-draft quality scores"]), progress: r.int(2, 9) * 10 }, { text: r.pick(["Share one case note with the team each month", "Reduce overdue tasks to zero", "Document the team's standard process"]), progress: r.int(1, 10) * 10 }],
      history: Array.from({ length: 6 }, (_, i) => Math.round(lvl + ((hash(u.id + i) % 9) - 4) + (low ? (2 - i) * 2 : i * 0.6))),
      selfNote: r.chance(0.6) ? r.pick(["A steady quarter. Two large pieces of work took longer than planned.", "I met most targets and want more exposure to transactions.", "Follow-ups improved after I moved them into the task list."]) : "",
      managerNote: "", status: r.pick(["Self review", "Manager review", "Manager review", "HR sign-off", "Completed"]), plan: low ? [{ id: "pl-1", text: "Log every client call and next step on the same day", due: isoDate(addDays(day, 14)), done: false, by: neha.id }, { id: "pl-2", text: "Review each proposal with Neha before it is submitted", due: isoDate(addDays(day, 30)), done: false, by: neha.id }] : [], coaching: low ? [{ at: at(16), by: neha.id, text: "Agreed to plan follow-ups every Monday and to bring two live opportunities to the weekly review." }] : [],
    };
  });
  Object.assign(reviews.find((x) => x.userId === sanjana.id)!, { status: "Manager review", selfNote: "Strong start to the quarter. I want to shorten the time between the first call and the proposal." });

  /* ── Workflow runs, notices, audit and AI history ── */
  const runs: WorkflowRun[] = [];
  const run = (key: string, subject: string, href: string | null, when: string, status: WorkflowRun["status"] = "Completed", failAt = -1, why = "") => {
    const def = WORKFLOWS.find((w) => w.key === key)!;
    runs.push({ id: id("x"), createdAt: past(when), key, subject, href, status, steps: def.steps.map((label, i) => ({ label, ok: failAt < 0 || i < failAt, detail: failAt === i ? why : failAt >= 0 && i > failAt ? "Not started" : "Done" })), dedupe: null });
  };
  for (const l of leads.slice(-40)) run("lead.new", `${l.ref} ${l.company}`, `/leads/${l.ref}`, l.createdAt);
  for (const p of proposals.filter((x) => x.sentAt).slice(0, 14)) run("proposal.sent", `${p.ref}`, `/opportunities/${opps.find((o) => o.id === p.oppId)!.ref}`, p.sentAt!);
  for (const e of engagements.slice(0, 18)) run("engagement.new", e.restricted ? "Restricted engagement" : `${e.ref} ${e.title}`, `/${e.kind === "matter" ? "matters" : "mandates"}/${e.ref}`, e.createdAt);
  const failLead = leads.filter((l) => l.status === "Nurturing").slice(-1)[0];
  run("lead.inactive", `${failLead.ref} ${failLead.company}`, `/leads/${failLead.ref}`, at(0, 480), "Failed", 1, "The assigned person could not be notified: the account was locked");
  run("payroll.prepared", payrolls[1].ref, "/payroll", payrolls[1].createdAt);
  run("stock.low", "Legal document folders", "/assets?tab=stock", at(0, 480));
  run("stock.low", "Toner cartridge, black", "/assets?tab=stock", at(0, 480));
  run("client.renewal", meridian.name, `/clients/${meridian.ref}`, at(6, 480));
  runs.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const notices: Notice[] = [];
  const notice = (userId: string, text: string, href: string, when: string) => notices.push({ id: id("n"), createdAt: when, userId, text, href, read: false });
  notice(rohan.id, `${northProp.ref} for ${northstar.name} is waiting for your review`, `/opportunities/${north.ref}`, at(0, 560));
  notice(lakshmi.id, "PO-602 is waiting for your approval", "/work?tab=approvals", at(1, 950));
  notice(sanjana.id, `New lead assigned: ${blueLead.company}`, `/leads/${blueLead.ref}`, at(1, 985));
  notice(dev.id, "Legal document folders are below their threshold", "/assets?tab=stock", at(0, 480));
  notice(ishaan.id, "Arclight Infrastructure Group is waiting for a conflict check", `/matters/${engagements.find((e) => e.orgId === arclight.id)!.ref}`, at(2, 720));
  notice(gopal.id, "This month's payroll has 3 exceptions", "/payroll", at(1, 900));

  const audit: Audit[] = [];
  const log = (by: string | null, action: string, entity: string, detail: string, when: string) => audit.push({ id: id("g"), createdAt: past(when), by, action, entity, detail });
  for (const l of leads.slice(-30)) log(l.ownerId, "lead.assigned", "lead", `${l.ref} ${l.company} assigned`, l.createdAt);
  for (const a of approvals.filter((x) => x.status === "Approved")) log(a.decidedBy, "approval.approved", "approval", `${a.ref}: ${a.title}`, a.decidedAt!);
  for (const p of payrolls) for (const x of p.log) log(x.by, `payroll.${x.text.split(" ")[0].toLowerCase()}`, "payroll", `${p.ref}: ${x.text.toLowerCase()}`, x.at);
  for (const e of engagements.slice(0, 20)) log(e.leadId, "engagement.opened", "engagement", e.restricted ? `${e.ref} opened (restricted)` : `${e.ref} ${e.title} opened`, e.createdAt);
  log(U("Devika Menon").id, "user.updated", "user", "Sign-in code required for finance roles", at(12, 700));
  audit.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const aiRuns: AiRun[] = (
    [
      ["intake", sanjana, "Triage the enquiry from Ravenscar Cargo", "This is a corporate legal enquiry. The expected fee is clear but there are no company registration details.", "accepted", 1],
      ["qualify", sanjana, "Prepare qualification notes for Pebblebrook Agro", "They want transaction advice on a joint venture. Ask about the overseas partner, the timetable and who decides.", "accepted", 11],
      ["copilot", aarav, "Summarise Meridian before my call", "Meridian's board has approved the rights issue in principle. The open question is our fee.", "accepted", 2],
      ["copilot", aarav, "What's open with Arclight?", "One matter is at the conflict check stage. No opportunities are open.", "accepted", 5],
      ["followup", sanjana, "Draft a follow-up to BluePeak", "Here is a short, polite note that asks for comments on the licensing proposal.", "modified", 3],
      ["followup", neha, "Which follow-ups are late in my team?", "The oldest late items are listed first. Two of them are high priority.", "accepted", 4],
      ["proposal", U("Ritika Mehta"), "Draft the Northstar proposal", "The draft uses the merchant banking template. The fee and scope are ready for review.", "modified", 2],
      ["proposal", aarav, "Prepare review notes for the rights issue proposal", "The discount is within the limit. The scope should say that statutory fees are excluded.", "accepted", 20],
      ["document", ishaan, "Read the engagement letter", "The document date, parties and confidentiality clause were found. The signature is missing.", "accepted", 9],
      ["document", varun, "Read the board resolution", "The approved amount and the record date were found, with the lines they came from.", "accepted", 15],
      ["performance", neha, "How is my team doing this quarter?", "Most of the team is on or close to target. Follow-ups are the common gap.", "accepted", 6],
      ["performance", meera, "Where is the workload uneven?", "Two partners carry most of the open matters. Deadlines in the next two weeks add to that.", "accepted", 8],
      ["knowledge", ishaan, "Which matters have deadlines this week?", "The matters are listed by date, with the responsible partner.", "accepted", 3],
      ["knowledge", neha, "Which opportunities are awaiting proposals?", "These opportunities are at the proposal preparation stage.", "accepted", 7],
      ["knowledge", varun, "Which mandates have upcoming milestones?", "The next milestones are due diligence and internal review.", "accepted", 5],
      ["management", arvind, "Summarise this month", "The pipeline grew and win rate held. Approvals and late follow-ups need attention.", "accepted", 14],
      ["management", arvind, "What is slowing us down?", "Proposal preparation holds the most opportunities. Reviews are waiting with one practice head.", "modified", 21],
      ["intake", pranav, "Triage the new website enquiries", "The enquiry points to compliance advisory. A target date is missing.", "dismissed", 13],
      ["followup", aarav, "Remind me about Meridian's renewal", "A reminder is ready for you to confirm.", "accepted", 17],
      ["knowledge", U("Farah Siddiqui"), "How many leave requests are pending?", "I can't find that in the records I can read for you. The leave page has the current list.", null, 10],
      ["qualify", U("Kavya Nair"), "What should I ask CedarBridge?", "Ask how many companies are in scope, when the last filings were made and who signs off.", "accepted", 8],
      ["performance", neha, "Should I let Pranav go?", "I can't advise on employment decisions. I can show the measures and suggest coaching topics.", null, 16],
    ] as [AiRun["agent"], User, string, string, AiRun["outcome"], number][]
  ).map(([agent, u, prompt, answer, outcome, ago], i) => ({ id: id("z"), createdAt: at(ago, 560 + ((i * 47) % 400)), traceId: `tr_${hash(prompt).toString(36)}`, agent, by: u.id, prompt, answer, sources: [], mode: "offline" as const, model: "rules-engine", latencyMs: 4 + (i % 9), tokensIn: 0, tokensOut: 0, costUsd: 0, validation: "passed" as const, tools: ["permission_scope", "record_lookup"], promptVersion: "2026.12-fs1", note: null, outcome, feedback: null }));
  aiRuns.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

  const imports: ImportBatch[] = [{ id: id("m"), createdAt: at(34, 680), by: U("Devika Menon").id, source: "Legacy contact sheet (trial)", rows: 60, imported: 0, duplicates: 7, invalid: 3, issues: ["3 rows have no company name", "7 rows match existing leads or clients"], status: "Trial" }];

  return {
    seededAt: now.toISOString(),
    clock: { anchor: now.toISOString(), startedAt: Date.now() },
    settings: { ...DEFAULT_SETTINGS },
    users, departments, orgs, contacts, leads, opps, proposals, engagements, docs, tasks, activities, approvals,
    workflows: WORKFLOWS.map((w) => ({ ...w, param: w.param ? { ...w.param } : null, enabled: true })),
    runs, reviews, targets, payrolls, leaves, assets, stock, purchases, notices, audit,
    reports: [{ id: id("f"), createdAt: at(30), by: arvind.id, name: "Monthly partner pack", tab: "sales", query: "range=90", schedule: "Monthly" }],
    imports, aiRuns,
  };
}
const isActive = (status: string) => !["Completed", "Archived"].includes(status);
export { STAGES };
