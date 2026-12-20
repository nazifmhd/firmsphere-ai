"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import { BarChart3, Bell, Briefcase, Building2, CheckSquare, ChevronDown, Contact, Gauge, KeyRound, Landmark, LayoutDashboard, LogOut, Menu, Package, Scale, Search, Settings2, Sparkles, Target, Users, Wallet, X } from "lucide-react";
import { AGENTS, agentAllowed } from "@/lib/ai/agents";
import { can, ROLE_LABEL, scopeFor, type Permission } from "@/lib/rbac";
import { isOverdue } from "@/lib/rules";
import { useMe, useStore } from "@/lib/store";
import type { User, Workspace } from "@/lib/types";
import { relTime } from "@/lib/util";
import { Assistant } from "./assistant";
import { Logo, Mark } from "./providers";
import { Avatar, cx, Drawer, EmptyState, Kbd, PermissionDenied, StatusBadge, toast, useNow } from "./ui";

interface Item {
  href: string;
  label: string;
  icon: typeof Users;
  perms: Permission[];
  badge?: (s: Workspace, me: User, now: Date) => number;
}
const NAV: { label: string; items: Item[] }[] = [
  { label: "", items: [{ href: "/", label: "Overview", icon: LayoutDashboard, perms: ["tasks.view", "audit.view"] }] },
  {
    label: "Business development",
    items: [
      { href: "/crm", label: "CRM", icon: Target, perms: ["crm.view"] },
      { href: "/leads", label: "Leads", icon: Contact, perms: ["leads.view"], badge: (s, me) => s.leads.filter((l) => l.ownerId === me.id && (l.status === "New" || l.status === "Unreviewed")).length },
      { href: "/opportunities", label: "Opportunities", icon: Briefcase, perms: ["opps.view"] },
      { href: "/clients", label: "Clients", icon: Building2, perms: ["clients.view"] },
    ],
  },
  {
    label: "Professional work",
    items: [
      { href: "/matters", label: "Matters & engagements", icon: Scale, perms: ["matters.view"] },
      { href: "/mandates", label: "Merchant banking", icon: Landmark, perms: ["mandates.view"] },
      { href: "/work", label: "Tasks & workflows", icon: CheckSquare, perms: ["tasks.view", "workflows.view"], badge: (s, me, now) => s.approvals.filter((a) => a.status === "Pending" && a.approverId === me.id).length + s.tasks.filter((t) => t.ownerId === me.id && isOverdue(t, now)).length },
    ],
  },
  {
    label: "Firm",
    items: [
      { href: "/performance", label: "Performance", icon: Gauge, perms: ["performance.self"] },
      { href: "/reports", label: "Reports & analytics", icon: BarChart3, perms: ["reports.view"] },
      { href: "/people", label: "HR", icon: Users, perms: ["people.view"] },
      { href: "/payroll", label: "Payroll", icon: Wallet, perms: ["payroll.view"] },
      { href: "/assets", label: "Inventory & assets", icon: Package, perms: ["assets.view"] },
    ],
  },
  {
    label: "Platform",
    items: [
      { href: "/ai", label: "AI workspace", icon: Sparkles, perms: ["ai.use", "ai.oversight"] },
      { href: "/admin", label: "Administration", icon: Settings2, perms: ["admin.users", "audit.view"] },
    ],
  },
];
const ALL = NAV.flatMap((g) => g.items);
const active = (path: string, href: string) => (href === "/" ? path === "/" : path === href || path.startsWith(`${href}/`));

export function Shell({ children }: { children: ReactNode }) {
  const me = useMe();
  const router = useRouter();
  const path = usePathname();
  const [menu, setMenu] = useState(false);
  const [search, setSearch] = useState(false);
  const [ask, setAsk] = useState(false);
  useEffect(() => {
    if (!me) router.replace("/signin");
  }, [me, router]);
  useEffect(() => { setMenu(false); }, [path]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearch(true);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);
  if (!me) return null;
  return (
    <div className="min-h-dvh lg:pl-[244px]">
      <aside className="on-dark fixed inset-y-0 left-0 z-50 hidden w-[244px] flex-col bg-nav lg:flex" aria-label="Main">
        <Link href="/" className="px-5 pt-5 pb-5" aria-label="Overview">
          <Logo dark />
        </Link>
        <div className="nav-scroll flex-1 overflow-y-auto px-3 pb-6">
          <NavList />
        </div>
      </aside>
      <TopBar onMenu={() => setMenu(true)} onSearch={() => setSearch(true)} onAsk={() => setAsk(true)} />
      {menu && (
        <div className="fixed inset-0 z-[70] lg:hidden">
          <div className="animate-fade absolute inset-0 bg-nav/60" onClick={() => setMenu(false)} />
          <aside className="on-dark animate-fade absolute inset-y-0 left-0 flex w-[17rem] flex-col bg-nav p-3">
            <div className="flex items-center justify-between px-2 py-2">
              <Logo dark />
              <button className="rounded-lg p-1.5 text-white/60 hover:bg-white/5" onClick={() => setMenu(false)} aria-label="Close menu">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="nav-scroll mt-3 overflow-y-auto pb-16">
              <NavList />
            </div>
          </aside>
        </div>
      )}
      <main className="mx-auto min-w-0 max-w-[1500px] px-4 pt-6 pb-28 sm:px-6 lg:px-8">{children}</main>
      <QuickSearch open={search} onClose={() => setSearch(false)} />
      <Drawer open={ask} onClose={() => setAsk(false)} width="max-w-lg" title={<p className="font-bold text-ink">Ask about your records</p>}>
        <Assistant agent="knowledge" className="h-full" bare />
      </Drawer>
    </div>
  );
}

function NavList() {
  const path = usePathname();
  const me = useMe()!;
  const s = useStore();
  const now = useNow(60_000);
  return (
    <nav className="space-y-5">
      {NAV.map((g) => {
        const items = g.items.filter((i) => i.perms.some((p) => can(me, p)));
        if (!items.length) return null;
        return (
          <div key={g.label || "top"}>
            {g.label && <p className="mb-1 px-3 text-[0.74rem] font-medium text-white/45">{g.label}</p>}
            <ul className="space-y-0.5">
              {items.map((i) => {
                const on = active(path, i.href);
                const n = i.badge?.(s, me, now) ?? 0;
                return (
                  <li key={i.href}>
                    <Link href={i.href} aria-current={on ? "page" : undefined} className={cx("flex items-center gap-3 rounded-lg px-3 py-2 text-[0.86rem] font-medium transition-colors", on ? "bg-white/10 text-white" : "text-white/70 hover:bg-white/5 hover:text-white")}>
                      <i.icon className={cx("h-4 w-4", on ? "text-[#5cc3b6]" : "text-white/45")} />
                      <span className="flex-1">{i.label}</span>
                      {n > 0 && <span className="min-w-5 rounded-full bg-white/15 px-1.5 text-center text-[0.68rem] leading-5 font-semibold text-white tabular-nums">{n > 99 ? "99+" : n}</span>}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </nav>
  );
}

function TopBar({ onMenu, onSearch, onAsk }: { onMenu: () => void; onSearch: () => void; onAsk: () => void }) {
  const path = usePathname();
  const me = useMe();
  const now = useNow();
  const title = ALL.filter((i) => active(path, i.href)).sort((a, b) => b.href.length - a.href.length)[0]?.label ?? "Workspace";
  return (
    <header className="sticky top-0 z-40 border-b border-line bg-card/95 backdrop-blur">
      <div className="flex h-14 items-center gap-2 px-3 sm:px-5 lg:px-8">
        <button className="rounded-lg p-2 text-ink-2 hover:bg-paper-2 lg:hidden" onClick={onMenu} aria-label="Open menu">
          <Menu className="h-5 w-5" />
        </button>
        <Link href="/" className="lg:hidden" aria-label="Overview">
          <Mark size={28} />
        </Link>
        <span className="hidden truncate text-[0.9rem] font-semibold text-ink sm:block">{title}</span>
        <span className="hidden text-[0.8rem] text-ink-3 xl:block">{now.toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" })}</span>
        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          <button onClick={onSearch} className="hidden h-9 w-60 items-center gap-2 rounded-lg border border-line bg-field px-3 text-[0.82rem] text-ink-3 hover:border-ink-3/40 md:flex" aria-label="Search">
            <Search className="h-3.5 w-3.5" /> <span className="flex-1 text-left">Search records</span>
            <Kbd>Ctrl K</Kbd>
          </button>
          <button onClick={onSearch} className="rounded-lg p-2 text-ink-2 hover:bg-paper-2 md:hidden" aria-label="Search">
            <Search className="h-4 w-4" />
          </button>
          {agentAllowed(me, "knowledge") && (
            <button onClick={onAsk} className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line bg-field px-3 text-[0.82rem] font-semibold text-ink-2 hover:border-brand hover:text-brand" aria-label="Ask AI">
              <Sparkles className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Ask</span>
            </button>
          )}
          <Notices />
          <Account />
        </div>
      </div>
    </header>
  );
}

function Notices() {
  const me = useMe();
  const notices = useStore((s) => s.notices);
  const read = useStore((s) => s.readNotices);
  const [open, setOpen] = useState(false);
  const mine = notices.filter((n) => n.userId === me?.id);
  const unread = mine.filter((n) => !n.read).length;
  return (
    <div className="relative">
      <button className="relative rounded-lg p-2 text-ink-2 hover:bg-paper-2" onClick={() => setOpen(!open)} aria-label={`Notifications${unread ? `, ${unread} unread` : ""}`} aria-expanded={open}>
        <Bell className="h-4.5 w-4.5" />
        {unread > 0 && <span className="absolute top-1 right-1 h-2 w-2 rounded-full bg-rose ring-2 ring-card" />}
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div className="animate-rise fixed top-14 right-3 z-50 w-[min(22rem,calc(100vw-1.5rem))] overflow-hidden rounded-xl border border-line bg-card shadow-pop sm:absolute sm:top-11 sm:right-0">
            <div className="flex items-center justify-between border-b border-line-2 px-4 py-2.5">
              <p className="text-sm font-semibold">Notifications</p>
              {unread > 0 && (
                <button className="text-[0.78rem] font-semibold text-brand hover:underline" onClick={read}>
                  Mark all read
                </button>
              )}
            </div>
            <ul className="scroll-thin max-h-96 divide-y divide-line-2 overflow-y-auto">
              {!mine.length && <li className="px-4 py-8 text-center text-sm text-ink-3">You&apos;re up to date.</li>}
              {mine.slice(0, 25).map((n) => (
                <li key={n.id}>
                  <Link href={n.href} onClick={() => setOpen(false)} className="flex gap-2.5 px-4 py-3 text-[0.84rem] hover:bg-paper">
                    <span className={cx("mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full", n.read ? "bg-line" : "bg-brand")} />
                    <span className="min-w-0">
                      <span className="block text-ink">{n.text}</span>
                      <span className="text-[0.74rem] text-ink-3">{relTime(n.createdAt)}</span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </>
      )}
    </div>
  );
}

function Account() {
  const me = useMe();
  const users = useStore((s) => s.users);
  const signIn = useStore((s) => s.signIn);
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const list = useMemo(() => users.filter((u) => u.featured && u.active), [users]);
  if (!me) return null;
  return (
    <div className="relative">
      <button onClick={() => setOpen(!open)} className="flex items-center gap-2 rounded-lg py-1 pr-1.5 pl-1 hover:bg-paper-2" aria-expanded={open} aria-haspopup="menu" aria-label={`Account: ${me.name}`}>
        <Avatar name={me.name} hue={me.hue} size={30} />
        <span className="hidden text-left leading-tight lg:block">
          <span className="block max-w-36 truncate text-[0.82rem] font-semibold text-ink">{me.name}</span>
          <span className="block max-w-36 truncate text-[0.72rem] text-ink-3">{ROLE_LABEL[me.role]}</span>
        </span>
        <ChevronDown className="h-3.5 w-3.5 text-ink-3" />
      </button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div role="menu" className="animate-rise fixed top-14 right-3 z-50 w-72 rounded-xl border border-line bg-card p-1.5 shadow-pop sm:absolute sm:top-12 sm:right-0">
            <Link href="/profile" role="menuitem" onClick={() => setOpen(false)} className="flex items-center gap-2 rounded-lg px-2.5 py-2 text-[0.84rem] font-semibold text-ink-2 hover:bg-paper-2">
              <KeyRound className="h-4 w-4" /> My profile, leave and payslips
            </Link>
            <p className="mt-1 border-t border-line-2 px-2.5 pt-2.5 pb-1 text-[0.76rem] text-ink-3">Switch account</p>
            <div className="scroll-thin max-h-[52vh] overflow-y-auto">
              {list.map((u) => (
                <button
                  key={u.id}
                  role="menuitem"
                  onClick={() => {
                    signIn(u.id);
                    setOpen(false);
                    router.push("/");
                    toast.info(`Signed in as ${u.name}`);
                  }}
                  className={cx("flex w-full items-center gap-2.5 rounded-lg px-2.5 py-1.5 text-left hover:bg-paper-2", me.id === u.id && "bg-brand-tint")}
                >
                  <Avatar name={u.name} hue={u.hue} size={28} />
                  <span className="min-w-0">
                    <span className="block truncate text-[0.83rem] font-semibold text-ink">{u.name}</span>
                    <span className="block truncate text-[0.73rem] text-ink-3">{u.title}</span>
                  </span>
                </button>
              ))}
            </div>
            <button
              onClick={() => {
                signIn(null);
                router.push("/signin");
              }}
              className="mt-1 flex w-full items-center gap-2 border-t border-line-2 px-2.5 py-2.5 text-[0.84rem] font-semibold text-ink-2 hover:text-ink"
            >
              <LogOut className="h-4 w-4" /> Sign out
            </button>
          </div>
        </>
      )}
    </div>
  );
}

interface Hit {
  key: string;
  title: string;
  sub: string;
  href: string;
  status: string;
}
function QuickSearch({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [q, setQ] = useState("");
  const s = useStore();
  const me = useMe();
  const router = useRouter();
  useEffect(() => {
    if (!open) return;
    setQ("");
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);
  const hits = useMemo<Hit[]>(() => {
    const t = q.trim().toLowerCase();
    if (!open || t.length < 2 || !me) return [];
    const sc = scopeFor(s, me);
    const has = (x: string) => x.toLowerCase().includes(t);
    return [
      ...sc.orgs.filter((o) => has(`${o.name} ${o.ref}`)).slice(0, 5).map((o) => ({ key: o.id, title: o.name, sub: `${o.ref} · ${o.industry}`, href: `/clients/${o.ref}`, status: o.status })),
      ...sc.engagements.filter((e) => has(`${e.title} ${e.ref} ${s.orgs.find((o) => o.id === e.orgId)?.name}`)).slice(0, 5).map((e) => ({ key: e.id, title: e.title, sub: `${e.ref} · ${e.area}`, href: `/${e.kind === "matter" ? "matters" : "mandates"}/${e.ref}`, status: e.status })),
      ...sc.opps.filter((o) => has(`${o.company} ${o.ref} ${o.name}`)).slice(0, 5).map((o) => ({ key: o.id, title: `${o.name}, ${o.company}`, sub: o.ref, href: `/opportunities/${o.ref}`, status: o.stage })),
      ...sc.leads.filter((l) => has(`${l.company} ${l.ref} ${l.contact} ${l.email}`)).slice(0, 5).map((l) => ({ key: l.id, title: l.company, sub: `${l.ref} · ${l.contact}`, href: `/leads/${l.ref}`, status: l.status })),
    ].slice(0, 14);
  }, [q, s, me, open]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[90] flex items-start justify-center p-4 pt-[12vh]" role="dialog" aria-modal="true" aria-label="Search">
      <div className="animate-fade absolute inset-0 bg-nav/55" onClick={onClose} />
      <div className="animate-rise relative w-full max-w-xl overflow-hidden rounded-xl border border-line bg-card shadow-pop">
        <div className="flex items-center gap-2 border-b border-line-2 px-4">
          <Search className="h-4 w-4 text-ink-3" />
          <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Client, reference, contact or matter" className="flex-1 bg-transparent py-4 text-[0.95rem] text-ink outline-none placeholder:text-ink-3" />
          <Kbd>Esc</Kbd>
        </div>
        <ul className="scroll-thin max-h-[50vh] overflow-y-auto p-2">
          {!hits.length && <li className="px-3 py-6 text-center text-sm text-ink-3">{q.trim().length < 2 ? "Results only include records you can open." : "No matches in the records you can open."}</li>}
          {hits.map((h) => (
            <li key={h.key}>
              <button
                onClick={() => {
                  router.push(h.href);
                  onClose();
                }}
                className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left hover:bg-paper-2"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-ink">{h.title}</span>
                  <span className="block truncate text-[0.78rem] text-ink-3">{h.sub}</span>
                </span>
                <StatusBadge status={h.status} />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

/** Page-level gate. Store actions check the same permission again. */
export function Guard({ perm, what, children }: { perm: Permission | Permission[]; what: string; children: ReactNode }) {
  const me = useMe();
  const log = useStore((s) => s.log);
  const ok = (Array.isArray(perm) ? perm : [perm]).some((p) => can(me, p));
  useEffect(() => {
    if (me && !ok) log("access.denied", "page", `${me.name} was blocked from ${what}`);
  }, [me, ok, log, what]);
  return ok ? <>{children}</> : <PermissionDenied what={what} />;
}
/** Record-level gate: the same message whether the record is restricted or doesn't exist. */
export function NoRecord({ what }: { what: string }) {
  const me = useMe();
  const path = usePathname();
  const log = useStore((s) => s.log);
  useEffect(() => {
    if (me) log("access.denied", "record", `${me.name} could not open ${path}`);
  }, [me, path, log]);
  return (
    <div className="mx-auto mt-10 max-w-lg rounded-xl border border-line bg-card">
      <EmptyState icon={<KeyRound className="h-5 w-5" />} title={`You can't open this ${what}`} body="It doesn't exist, or it's limited to people working on it. The attempt has been recorded." />
    </div>
  );
}
export { AGENTS };
