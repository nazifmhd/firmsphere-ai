// Small, dependency-free helpers shared by the seed, the rules and the UI.

/** Deterministic PRNG (mulberry32) so every restore produces the same starting data. */
export function rng(seed: number) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    int: (min: number, max: number) => Math.floor(next() * (max - min + 1)) + min,
    pick: <T,>(arr: readonly T[]) => arr[Math.floor(next() * arr.length)],
    chance: (p: number) => next() < p,
    shuffle: <T,>(arr: T[]) => {
      const out = [...arr];
      for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [out[i], out[j]] = [out[j], out[i]];
      }
      return out;
    },
  };
}
export type Rng = ReturnType<typeof rng>;

/** UUID v4 shaped id. Deterministic when a generator is passed (seed), random otherwise. */
export function uuid(r?: Rng): string {
  const rand = r ? r.next : Math.random;
  const hex = Array.from({ length: 32 }, () => Math.floor(rand() * 16).toString(16));
  hex[12] = "4";
  hex[16] = ((parseInt(hex[16], 16) & 0x3) | 0x8).toString(16);
  const h = hex.join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

export const DAY = 86_400_000;

/* ── Workspace clock ──
   The workspace runs on its own clock: it starts at the seeded operations
   time (a working morning) and advances in real time from then on. Every
   rule, record and screen reads the time from here. */
let clockAnchor = 0;
let clockStart = 0;
export function setClock(anchorIso: string, startedAt: number) {
  clockAnchor = new Date(anchorIso).getTime();
  clockStart = startedAt;
}
export function clockNow(): Date {
  if (!clockAnchor) return new Date();
  return new Date(clockAnchor + (Date.now() - clockStart));
}
export const nowIso = () => clockNow().toISOString();

/** Minutes after local midnight. */
export function minutesOf(d: Date | string): number {
  const x = typeof d === "string" ? new Date(d) : d;
  return x.getHours() * 60 + x.getMinutes();
}
/** ISO timestamp for a date (YYYY-MM-DD) at a minute-of-day. */
export function atMinutes(date: string, minutes: number): string {
  const d = new Date(date + "T00:00:00");
  d.setMinutes(minutes);
  return d.toISOString();
}
export function fmtTime(s: string | Date | null | undefined): string {
  if (!s) return "—";
  const d = typeof s === "string" ? new Date(s) : s;
  return d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}
/** Rupees in full, with Indian digit grouping: ₹12,50,000. */
export function inr(n: number): string {
  return `₹${Math.round(n).toLocaleString("en-IN")}`;
}
/** Short rupees: ₹12.5 L, ₹4.2 Cr. */
export function inrShort(n: number): string {
  const a = Math.abs(n);
  const f = (v: number) => String(Math.round(v * 10) / 10);
  if (a >= 1e7) return `₹${f(n / 1e7)} Cr`;
  if (a >= 1e5) return `₹${f(n / 1e5)} L`;
  if (a >= 1e3) return `₹${f(n / 1e3)}K`;
  return `₹${Math.round(n)}`;
}
export const round2 = (n: number) => Math.round(n * 100) / 100;
/** Stable small hash for deterministic per-record choices. */
export function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

export function isoDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export function addDays(d: Date | string, n: number): Date {
  const base = typeof d === "string" ? new Date(d.length === 10 ? d + "T00:00:00" : d) : d;
  return new Date(base.getTime() + n * DAY);
}

export function startOfWeek(d: Date): Date {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const dow = (x.getDay() + 6) % 7; // Monday = 0
  return addDays(x, -dow);
}

export function daysBetween(a: string | Date, b: string | Date): number {
  const da = typeof a === "string" ? new Date(a.length === 10 ? a + "T00:00:00" : a) : a;
  const db = typeof b === "string" ? new Date(b.length === 10 ? b + "T00:00:00" : b) : b;
  return Math.round((db.getTime() - da.getTime()) / DAY);
}

export const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"] as const;

/** Same day-of-month n months later (clamped to the month's last day). */
export function addMonths(d: Date | string, n: number): Date {
  const base = typeof d === "string" ? new Date(d.length === 10 ? d + "T00:00:00" : d) : d;
  const y = base.getFullYear();
  const m = base.getMonth() + n;
  const last = new Date(y, m + 1, 0).getDate();
  return new Date(y, m, Math.min(base.getDate(), last), base.getHours(), base.getMinutes());
}
export const monthKey = (d: Date | string) => (typeof d === "string" ? d.slice(0, 7) : isoDate(d).slice(0, 7));
export function monthLabel(key: string, long = false): string {
  return new Date(key + "-01T00:00:00").toLocaleDateString("en-GB", { month: long ? "long" : "short", year: long ? "numeric" : undefined });
}
/** Rounds down to the penny, so a capped amount never exceeds its cap. */
export const floor2 = (n: number) => Math.floor(n * 100 + 1e-6) / 100;

export function hhmm(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function fmtDate(s: string | null | undefined, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", year: "numeric" }): string {
  if (!s) return "—";
  const d = new Date(s.length === 10 ? s + "T00:00:00" : s);
  return d.toLocaleDateString("en-GB", opts);
}

/** "3 Dec to 18 Dec", with years whenever either end falls outside the current one. */
export function fmtRange(from: string, to: string): string {
  const year = String(clockNow().getFullYear());
  const sameYear = [from, to].every((x) => fmtDate(x, { year: "numeric" }) === year);
  const opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short", ...(sameYear ? {} : { year: "numeric" }) };
  return `${fmtDate(from, opts)} to ${fmtDate(to, opts)}`;
}

export function fmtDateTime(s: string | null | undefined): string {
  if (!s) return "—";
  const d = new Date(s);
  return d.toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function relTime(s: string): string {
  const diff = clockNow().getTime() - new Date(s).getTime();
  const mins = Math.round(diff / 60000);
  if (mins < 0) {
    const ahead = -mins;
    if (ahead < 60) return `in ${ahead} min`;
    if (ahead < 1440) return `in ${Math.round(ahead / 60)} h`;
    return `in ${Math.round(ahead / 1440)} d`;
  }
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  const hrs = Math.round(mins / 60);
  if (hrs < 24) return `${hrs} h ago`;
  const days = Math.round(hrs / 24);
  if (days < 30) return `${days} d ago`;
  return fmtDate(s);
}

/** Masks all but the last characters of an account number or sort code. */
export const mask = (s: string, keep = 4) => (s.length <= keep ? s : `${"•".repeat(Math.max(2, s.length - keep))}${s.slice(-keep)}`);

export function pct(n: number, digits = 0): string {
  return `${(Number.isFinite(n) ? n : 0).toFixed(digits)}%`;
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("");
}

export function sum(ns: number[]): number {
  return ns.reduce((a, b) => a + b, 0);
}

export function avg(ns: number[]): number {
  return ns.length ? sum(ns) / ns.length : 0;
}

export function groupBy<T, K extends string | number>(items: T[], key: (t: T) => K): Record<K, T[]> {
  const out = {} as Record<K, T[]>;
  for (const it of items) (out[key(it)] ??= []).push(it);
  return out;
}

export function byId<T extends { id: string }>(items: T[]): Map<string, T> {
  return new Map(items.map((i) => [i.id, i]));
}

export function toCsv(rows: Record<string, string | number | null | undefined>[]): string {
  if (!rows.length) return "";
  const headers = Object.keys(rows[0]);
  const esc = (v: unknown) => {
    const s = v == null ? "" : String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [headers.join(","), ...rows.map((r) => headers.map((h) => esc(r[h])).join(","))].join("\n");
}

export function download(filename: string, content: string | Uint8Array, type = "text/csv;charset=utf-8") {
  const blob = new Blob([content as BlobPart], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* ── XLSX export: a minimal workbook in an uncompressed zip ── */
const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(b: Uint8Array): number {
  let c = 0xffffffff;
  for (const x of b) c = CRC[(c ^ x) & 255] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function zip(files: [string, string][]): Uint8Array {
  const enc = new TextEncoder();
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  const head = (sig: number, fields: [number, 2 | 4][]) => {
    const b = new Uint8Array(4 + fields.reduce((a, f) => a + f[1], 0));
    const v = new DataView(b.buffer);
    v.setUint32(0, sig, true);
    let o = 4;
    for (const [n, size] of fields) {
      if (size === 2) v.setUint16(o, n, true);
      else v.setUint32(o, n, true);
      o += size;
    }
    return b;
  };
  for (const [name, text] of files) {
    const n = enc.encode(name);
    const d = enc.encode(text);
    const common: [number, 2 | 4][] = [[20, 2], [0x0800, 2], [0, 2], [0, 2], [33, 2], [crc32(d), 4], [d.length, 4], [d.length, 4], [n.length, 2], [0, 2]];
    const local = head(0x04034b50, common);
    parts.push(local, n, d);
    central.push(head(0x02014b50, [[20, 2], ...common, [0, 2], [0, 2], [0, 2], [0, 4], [offset, 4]]), n);
    offset += local.length + n.length + d.length;
  }
  const size = central.reduce((a, x) => a + x.length, 0);
  const all = [...parts, ...central, head(0x06054b50, [[0, 2], [0, 2], [files.length, 2], [files.length, 2], [size, 4], [offset, 4], [0, 2]])];
  const out = new Uint8Array(all.reduce((a, x) => a + x.length, 0));
  let o = 0;
  for (const x of all) {
    out.set(x, o);
    o += x.length;
  }
  return out;
}
export type Row = Record<string, string | number | null | undefined>;
export function toXlsx(rows: Row[], sheet = "Report"): Uint8Array {
  const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const heads = Object.keys(rows[0] ?? { Empty: "" });
  const cell = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? `<c><v>${v}</v></c>` : `<c t="inlineStr"><is><t xml:space="preserve">${esc(v == null ? "" : String(v))}</t></is></c>`);
  const data = [`<row>${heads.map(cell).join("")}</row>`, ...rows.map((r) => `<row>${heads.map((h) => cell(r[h])).join("")}</row>`)].join("");
  const x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const ns = "http://schemas.openxmlformats.org";
  return zip([
    ["[Content_Types].xml", `${x}<Types xmlns="${ns}/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/></Types>`],
    ["_rels/.rels", `${x}<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ["xl/workbook.xml", `${x}<workbook xmlns="${ns}/spreadsheetml/2006/main" xmlns:r="${ns}/officeDocument/2006/relationships"><sheets><sheet name="${esc(sheet.slice(0, 31))}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ["xl/_rels/workbook.xml.rels", `${x}<Relationships xmlns="${ns}/package/2006/relationships"><Relationship Id="rId1" Type="${ns}/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`],
    ["xl/worksheets/sheet1.xml", `${x}<worksheet xmlns="${ns}/spreadsheetml/2006/main"><sheetData>${data}</sheetData></worksheet>`],
  ]);
}

/** Splits pasted CSV or tab-separated text into rows of cells. */
export function parseTable(text: string): string[][] {
  const sep = text.split("\n")[0].includes("\t") ? "\t" : ",";
  return text
    .trim()
    .split(/\r?\n/)
    .filter((l) => l.trim())
    .map((line) => {
      const out: string[] = [];
      let cur = "";
      let quoted = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          if (quoted && line[i + 1] === '"') {
            cur += '"';
            i++;
          } else quoted = !quoted;
        } else if (ch === sep && !quoted) {
          out.push(cur.trim());
          cur = "";
        } else cur += ch;
      }
      return [...out, cur.trim()];
    });
}
