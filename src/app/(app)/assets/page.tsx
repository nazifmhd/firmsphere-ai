"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { ArrowRightLeft, ClipboardList, PackageCheck, Plus, RotateCcw, ShoppingCart, UserPlus, Wrench } from "lucide-react";
import { OFFICES, VENDORS } from "@/lib/catalog";
import { can } from "@/lib/rbac";
import { deptName, userName } from "@/lib/rules";
import { attempt } from "@/lib/store";
import type { Asset, StockItem } from "@/lib/types";
import { fmtDate, fmtDateTime, inr, inrShort, sum } from "@/lib/util";
import { Facts, Figures, More, Person, ReasonModal, REF_LINK, useScope, useTab } from "@/components/bits";
import { Guard } from "@/components/shell";
import { Button, Card, cx, done, Drawer, EmptyState, Field, Input, Modal, PageHeader, SearchInput, Select, StatusBadge, Table, Tabs, Td, Th } from "@/components/ui";

const TABS = ["assets", "stock", "purchases"] as const;

export default function AssetsPage() {
  return (
    <Guard perm="assets.view" what="inventory and assets">
      <Assets />
    </Guard>
  );
}

function Assets() {
  const { s, me } = useScope();
  const [tab, setTab] = useTab("assets", TABS);
  const [add, setAdd] = useState<"asset" | "purchase" | null>(null);
  const manage = can(me, "assets.manage");
  const low = s.stock.filter((i) => i.qty <= i.threshold);
  const waiting = s.purchases.filter((p) => p.status === "Awaiting approval");
  const n = (x: Asset["status"]) => s.assets.filter((a) => a.status === x).length;
  return (
    <>
      <PageHeader
        title="Inventory & assets"
        actions={
          manage ? (
            <>
              <Button variant="secondary" icon={<ShoppingCart className="h-4 w-4" />} onClick={() => setAdd("purchase")}>
                Request a purchase
              </Button>
              <Button icon={<Plus className="h-4 w-4" />} onClick={() => setAdd("asset")}>
                Register an asset
              </Button>
            </>
          ) : undefined
        }
      />
      <Figures
        items={[
          { label: "Assets", value: s.assets.length, note: `${inrShort(sum(s.assets.map((a) => a.cost)))} when bought` },
          { label: "Assigned", value: n("Assigned") },
          { label: "Available", value: n("Available") },
          { label: "In repair", value: n("In repair") },
          { label: "Low stock items", value: low.length, alert: low.length > 0, href: "/assets?tab=stock" },
          { label: "Purchases waiting", value: waiting.length, href: "/assets?tab=purchases" },
        ]}
      />
      <Tabs className="my-5 w-fit max-w-full" value={tab} onChange={setTab} items={[{ value: "assets", label: "Assets" }, { value: "stock", label: "Stock", count: low.length || undefined }, { value: "purchases", label: "Purchases", count: waiting.length || undefined }]} />
      {tab === "assets" ? <AssetList manage={manage} /> : tab === "stock" ? <Stock manage={manage} /> : <Purchases manage={manage} />}
      {add === "asset" && <Register onClose={() => setAdd(null)} />}
      {add === "purchase" && <BuyForm onClose={() => setAdd(null)} />}
    </>
  );
}

function AssetList({ manage }: { manage: boolean }) {
  const { s } = useScope();
  const params = useSearchParams();
  const router = useRouter();
  const [f, setF] = useState({ q: "", category: "", status: "" });
  const [max, setMax] = useState(25);
  const sel = s.assets.find((a) => a.ref === params.get("id"));
  const order = ["In repair", "Available", "Assigned", "Retired"];
  const rows = s.assets
    .filter((a) => (!f.category || a.category === f.category) && (!f.status || a.status === f.status) && (!f.q || `${a.ref} ${a.name} ${a.serial} ${a.userId ? userName(s, a.userId) : ""} ${a.history.map((h) => h.text).join(" ")}`.toLowerCase().includes(f.q.toLowerCase())))
    .sort((a, b) => order.indexOf(a.status) - order.indexOf(b.status) || a.ref.localeCompare(b.ref));
  return (
    <Card>
      <div className="flex flex-wrap gap-2 px-4 py-3">
        <SearchInput value={f.q} onChange={(q) => setF({ ...f, q })} placeholder="Reference, serial or person" />
        <Select className="w-48" aria-label="Category" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value })}>
          <option value="">All categories</option>
          {[...new Set(s.assets.map((a) => a.category))].map((c) => (
            <option key={c}>{c}</option>
          ))}
        </Select>
        <Select className="w-40" aria-label="Status" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
          <option value="">Any status</option>
          {order.map((c) => (
            <option key={c}>{c}</option>
          ))}
        </Select>
      </div>
      {!rows.length ? (
        <EmptyState title="No assets match" />
      ) : (
        <Table>
          <thead>
            <tr>
              <Th>Asset</Th>
              <Th>Category</Th>
              <Th>Status</Th>
              <Th>With</Th>
              <Th>Office</Th>
              <Th className="text-right">Cost</Th>
            </tr>
          </thead>
          <tbody>
            {rows.slice(0, max).map((a) => (
              <tr key={a.id} className="hover:bg-paper/60">
                <Td>
                  <button className={cx(REF_LINK, "text-left")} onClick={() => router.replace(`/assets?id=${a.ref}`, { scroll: false })}>
                    {a.name}
                  </button>
                  <p className="text-[0.78rem] text-ink-3">
                    {a.ref}, {a.serial}
                  </p>
                </Td>
                <Td>{a.category}</Td>
                <Td>
                  <StatusBadge status={a.status} />
                </Td>
                <Td>{a.userId ? <Person id={a.userId} /> : a.status === "Assigned" ? "Shared" : "No one"}</Td>
                <Td>{a.office}</Td>
                <Td className="text-right tabular-nums">{inr(a.cost)}</Td>
              </tr>
            ))}
          </tbody>
        </Table>
      )}
      <More shown={max} total={rows.length} onMore={() => setMax(max + 50)} />
      <Drawer open={Boolean(sel)} onClose={() => router.replace("/assets", { scroll: false })} title={<p className="font-semibold">{sel?.ref}</p>}>
        {sel && <AssetDetail key={`${sel.id}${sel.status}`} a={sel} manage={manage} />}
      </Drawer>
    </Card>
  );
}

function AssetDetail({ a, manage }: { a: Asset; manage: boolean }) {
  const { s } = useScope();
  const [to, setTo] = useState("");
  const [q, setQ] = useState("");
  const [ask, setAsk] = useState<"return" | "repair" | "retire" | null>(null);
  const [panel, setPanel] = useState<"move" | "service" | null>(null);
  const people = s.users.filter((u) => u.active && (!q || u.name.toLowerCase().includes(q.toLowerCase()))).sort((x, y) => x.name.localeCompare(y.name));
  const ASK = {
    return: { title: "Return to stock", label: "What condition is it in?", confirm: "Return", run: (r: string) => s.returnAsset(a.id, r, false), ok: "Returned to stock" },
    repair: { title: "Send for repair", label: "What's wrong with it?", confirm: "Send for repair", run: (r: string) => (a.status === "Assigned" ? s.returnAsset(a.id, r, true) : s.setAssetStatus(a.id, "In repair", r)), ok: "Sent for repair" },
    retire: { title: "Retire this asset", label: "Why is it being retired?", confirm: "Retire", run: (r: string) => s.setAssetStatus(a.id, "Retired", r), ok: "Asset retired" },
  };
  return (
    <div className="space-y-6 p-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-display text-xl font-semibold text-ink">{a.name}</p>
          <p className="text-[0.86rem] text-ink-3">{a.category}</p>
        </div>
        <StatusBadge status={a.status} />
      </div>
      <Facts
        rows={[
          ["Serial number", a.serial],
          ["With", a.userId ? <Person key="p" id={a.userId} sub={deptName(s, s.users.find((u) => u.id === a.userId)?.dept)} /> : a.status === "Assigned" ? "Shared in the office" : "No one"],
          ["Office", a.office],
          ["Bought", fmtDate(a.purchased)],
          ["Vendor", a.vendor],
          ["Cost", inr(a.cost)],
        ]}
      />
      {manage && a.status === "Available" && (
        <div className="rounded-lg border border-line p-4">
          <p className="text-[0.88rem] font-semibold text-ink">Assign to</p>
          <Input className="mt-2" value={q} onChange={(e) => { setQ(e.target.value); setTo(""); }} placeholder="Type a name" aria-label="Find a person" />
          <Select className="mt-2" aria-label="Person" value={to} onChange={(e) => setTo(e.target.value)}>
            <option value="">Choose a person</option>
            {people.slice(0, 60).map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}, {u.title}
              </option>
            ))}
          </Select>
          <Button className="mt-3" icon={<UserPlus className="h-4 w-4" />} disabled={!to} onClick={() => done(attempt(() => s.assignAsset(a.id, to)), `Assigned to ${userName(s, to)}`)}>
            Assign
          </Button>
        </div>
      )}
      {manage && a.status !== "Retired" && (
        <div className="flex flex-wrap gap-2">
          {a.status === "Assigned" && (
            <Button size="sm" variant="secondary" icon={<RotateCcw className="h-3.5 w-3.5" />} onClick={() => setAsk("return")}>
              Return
            </Button>
          )}
          {a.status === "In repair" ? (
            <Button size="sm" variant="secondary" icon={<PackageCheck className="h-3.5 w-3.5" />} onClick={() => done(attempt(() => s.setAssetStatus(a.id, "Available", "")), "Back in stock")}>
              Repaired
            </Button>
          ) : (
            <Button size="sm" variant="secondary" icon={<Wrench className="h-3.5 w-3.5" />} onClick={() => setAsk("repair")}>
              Send for repair
            </Button>
          )}
          {a.status !== "Assigned" && (
            <Button size="sm" variant="secondary" icon={<ArrowRightLeft className="h-3.5 w-3.5" />} onClick={() => setPanel("move")}>
              Move to another office
            </Button>
          )}
          <Button size="sm" variant="secondary" icon={<ClipboardList className="h-3.5 w-3.5" />} onClick={() => setPanel("service")}>
            Log maintenance
          </Button>
          {a.status !== "Assigned" && (
            <Button size="sm" variant="ghost" onClick={() => setAsk("retire")}>
              Retire
            </Button>
          )}
        </div>
      )}
      <div>
        <p className="text-[0.88rem] font-semibold text-ink">Maintenance</p>
        {!a.maintenance.length ? (
          <p className="mt-1 text-[0.86rem] text-ink-3">No maintenance recorded.</p>
        ) : (
          <ul className="mt-2 divide-y divide-line-2 rounded-lg border border-line">
            {[...a.maintenance].reverse().map((m, i) => (
              <li key={i} className="flex items-start justify-between gap-3 px-3 py-2.5 text-[0.86rem]">
                <span className="min-w-0">
                  <span className="text-ink">
                    <b className="font-semibold">{m.kind}.</b> {m.text}
                  </span>
                  <span className="block text-[0.78rem] text-ink-3">
                    {m.by ? `${userName(s, m.by)}, ` : ""}
                    {fmtDate(m.at)}
                  </span>
                </span>
                <span className="shrink-0 tabular-nums text-ink-2">{m.cost ? inr(m.cost) : "No charge"}</span>
              </li>
            ))}
          </ul>
        )}
        {a.maintenance.length > 0 && <p className="mt-1.5 text-[0.78rem] text-ink-3">Total spent {inr(sum(a.maintenance.map((m) => m.cost)))}</p>}
      </div>
      <div>
        <p className="text-[0.88rem] font-semibold text-ink">History</p>
        <ul className="mt-2 space-y-3">
          {[...a.history].reverse().map((h, i) => (
            <li key={i} className="border-l-2 border-line pl-3 text-[0.87rem]">
              <span className="text-ink">{h.text}</span>
              <span className="block text-[0.78rem] text-ink-3">
                {h.by ? `${userName(s, h.by)}, ` : ""}
                {fmtDateTime(h.at)}
              </span>
            </li>
          ))}
        </ul>
      </div>
      {panel === "move" && <MoveAsset a={a} onClose={() => setPanel(null)} />}
      {panel === "service" && <LogService a={a} onClose={() => setPanel(null)} />}
      {ask && <ReasonModal onClose={() => setAsk(null)} title={ASK[ask].title} label={ASK[ask].label} confirm={ASK[ask].confirm} danger={ask === "retire"} onConfirm={(r) => done(attempt(() => ASK[ask].run(r)), ASK[ask].ok) && setAsk(null)} />}
    </div>
  );
}

function MoveAsset({ a, onClose }: { a: Asset; onClose: () => void }) {
  const { s } = useScope();
  const [office, setOffice] = useState<string>(OFFICES.find((o) => o !== a.office) ?? OFFICES[0]);
  const [why, setWhy] = useState("");
  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title={`Move ${a.ref}`}
      description={`It's in ${a.office} now.`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => done(attempt(() => s.transferAsset(a.id, office, why)), `Moved to ${office}`) && onClose()}>Move</Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="To office">
          {(id) => (
            <Select id={id} value={office} onChange={(e) => setOffice(e.target.value)}>
              {OFFICES.filter((o) => o !== a.office).map((o) => (
                <option key={o}>{o}</option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Reason">{(id) => <Input id={id} value={why} onChange={(e) => setWhy(e.target.value)} placeholder="For example, a new joiner starts there" maxLength={160} />}</Field>
      </div>
    </Modal>
  );
}

function LogService({ a, onClose }: { a: Asset; onClose: () => void }) {
  const { s } = useScope();
  const [kind, setKind] = useState<Asset["maintenance"][number]["kind"]>("Service");
  const [text, setText] = useState("");
  const [cost, setCost] = useState("0");
  const [error, setError] = useState<string | null>(null);
  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title="Log maintenance"
      description={`${a.name}, ${a.ref}`}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            onClick={() => {
              const r = attempt(() => s.logMaintenance(a.id, { kind, text, cost: Number(cost) }));
              if (!r.ok) return setError(r.error);
              done(r, "Maintenance recorded");
              onClose();
            }}
          >
            Save
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Field label="Type">
          {(id) => (
            <Select id={id} value={kind} onChange={(e) => setKind(e.target.value as typeof kind)}>
              <option>Service</option>
              <option>Repair</option>
              <option>Upgrade</option>
            </Select>
          )}
        </Field>
        <Field label="Work done" error={error}>
          {(id) => <Input id={id} value={text} onChange={(e) => setText(e.target.value)} placeholder="For example, keyboard replaced" maxLength={200} aria-invalid={Boolean(error)} />}
        </Field>
        <Field label="Cost (₹)">{(id) => <Input id={id} type="number" min={0} inputMode="numeric" value={cost} onChange={(e) => setCost(e.target.value)} />}</Field>
      </div>
    </Modal>
  );
}

function Stock({ manage }: { manage: boolean }) {
  const { s } = useScope();
  const [buy, setBuy] = useState<StockItem | null>(null);
  const [issue, setIssue] = useState<StockItem | null>(null);
  const [qty, setQty] = useState("1");
  const rows = [...s.stock].sort((a, b) => a.qty / a.threshold - b.qty / b.threshold);
  return (
    <Card>
      <Table>
        <thead>
          <tr>
            <Th>Item</Th>
            <Th>Office</Th>
            <Th className="text-right">In stock</Th>
            <Th className="text-right">Reorder at</Th>
            <Th className="text-right">Unit cost</Th>
            <Th />
          </tr>
        </thead>
        <tbody>
          {rows.map((i) => {
            const low = i.qty <= i.threshold;
            const ordered = s.purchases.some((p) => p.stockId === i.id && ["Awaiting approval", "Approved"].includes(p.status));
            return (
              <tr key={i.id} className="hover:bg-paper/60">
                <Td>
                  <span className="font-semibold text-ink">{i.name}</span>
                  <p className="text-[0.78rem] text-ink-3">{i.ref}</p>
                </Td>
                <Td>{i.office}</Td>
                <Td className={cx("text-right font-semibold tabular-nums", low ? "text-rose" : "text-ink")}>{i.qty}</Td>
                <Td className="text-right tabular-nums">{i.threshold}</Td>
                <Td className="text-right tabular-nums">{inr(i.unitCost)}</Td>
                <Td>
                  {manage && (
                    <div className="flex justify-end gap-1.5">
                      {low && (ordered ? <span className="self-center text-[0.82rem] text-ink-3">On order</span> : <Button size="sm" onClick={() => setBuy(i)}>Reorder</Button>)}
                      <Button size="sm" variant="secondary" disabled={!i.qty} onClick={() => { setQty("1"); setIssue(i); }}>
                        Issue
                      </Button>
                    </div>
                  )}
                </Td>
              </tr>
            );
          })}
        </tbody>
      </Table>
      {buy && <BuyForm item={buy} onClose={() => setBuy(null)} />}
      {issue && (
        <Modal open onClose={() => setIssue(null)} size="sm" title={`Issue ${issue.name}`} description={`${issue.qty} in stock`} footer={<Button onClick={() => done(attempt(() => s.useStock(issue.id, Number(qty))), "Stock updated") && setIssue(null)}>Issue</Button>}>
          <Field label="Quantity">{(id) => <Input id={id} type="number" min={1} value={qty} onChange={(e) => setQty(e.target.value)} />}</Field>
        </Modal>
      )}
    </Card>
  );
}

function Purchases({ manage }: { manage: boolean }) {
  const { s } = useScope();
  const rows = [...s.purchases].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return (
    <Card>
      <Table>
        <thead>
          <tr>
            <Th>Purchase</Th>
            <Th>Vendor</Th>
            <Th>Reason</Th>
            <Th className="text-right">Amount</Th>
            <Th>Status</Th>
            <Th />
          </tr>
        </thead>
        <tbody>
          {rows.map((p) => {
            const a = s.approvals.find((x) => x.onId === p.id);
            return (
              <tr key={p.id}>
                <Td>
                  <span className="font-semibold text-ink">
                    {p.qty} × {p.item}
                  </span>
                  <p className="text-[0.78rem] text-ink-3">
                    {p.ref}, {fmtDate(p.createdAt)}
                  </p>
                </Td>
                <Td>{p.vendor}</Td>
                <Td>{p.reason}</Td>
                <Td className="text-right tabular-nums">{inr(p.amount)}</Td>
                <Td>
                  <StatusBadge status={p.status} />
                  {p.status === "Awaiting approval" && a && <p className="mt-1 text-[0.78rem] text-ink-3">With {userName(s, a.approverId)}</p>}
                  {p.status === "Rejected" && a?.note && <p className="mt-1 text-[0.78rem] text-ink-3">{a.note}</p>}
                </Td>
                <Td className="text-right">
                  {manage && p.status === "Approved" && (
                    <Button size="sm" onClick={() => done(attempt(() => s.receivePurchase(p.id)), "Received and added to stock")}>
                      Mark as received
                    </Button>
                  )}
                </Td>
              </tr>
            );
          })}
        </tbody>
      </Table>
    </Card>
  );
}

function BuyForm({ item, onClose }: { item?: StockItem; onClose: () => void }) {
  const { s } = useScope();
  const start = item ? Math.max(10, item.threshold * 2 - item.qty) : 1;
  const [f, setF] = useState({ item: item?.name ?? "", qty: String(start), amount: item ? String(start * item.unitCost) : "", vendor: VENDORS[0], reason: item ? "Reached the reorder threshold" : "" });
  const big = Number(f.amount) > s.settings.purchaseLimit;
  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title="Request a purchase"
      footer={<Button onClick={() => done(attempt(() => s.requestPurchase({ item: f.item, stockId: item?.id ?? null, qty: Number(f.qty), amount: Number(f.amount), vendor: f.vendor, reason: f.reason })), "Sent for approval") && onClose()}>Send for approval</Button>}
    >
      <div className="space-y-4">
        <Field label="Item" required>
          {(id) => <Input id={id} value={f.item} disabled={Boolean(item)} onChange={(e) => setF({ ...f, item: e.target.value })} />}
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Quantity" required>
            {(id) => <Input id={id} type="number" value={f.qty} onChange={(e) => setF({ ...f, qty: e.target.value, amount: item ? String(Number(e.target.value) * item.unitCost) : f.amount })} />}
          </Field>
          <Field label="Total (₹)" required>
            {(id) => <Input id={id} type="number" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />}
          </Field>
        </div>
        <Field label="Vendor">
          {(id) => (
            <Select id={id} value={f.vendor} onChange={(e) => setF({ ...f, vendor: e.target.value })}>
              {VENDORS.map((v) => (
                <option key={v}>{v}</option>
              ))}
            </Select>
          )}
        </Field>
        <Field label="Reason">{(id) => <Input id={id} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} maxLength={200} />}</Field>
        <p className="text-[0.84rem] text-ink-2">{big ? `This is above ${inr(s.settings.purchaseLimit)}, so it goes to the managing partner.` : "This goes to the finance controller for approval."}</p>
      </div>
    </Modal>
  );
}

function Register({ onClose }: { onClose: () => void }) {
  const { s } = useScope();
  const cats = [...new Set(s.assets.map((a) => a.category))];
  const [f, setF] = useState({ name: "", category: cats[0], serial: "", cost: "", vendor: VENDORS[0], office: OFFICES[0] as string });
  const pick = (k: "category" | "vendor" | "office", options: readonly string[], label: string) => (
    <Field label={label}>
      {(id) => (
        <Select id={id} value={f[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })}>
          {options.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </Select>
      )}
    </Field>
  );
  return (
    <Modal open onClose={onClose} title="Register an asset" footer={<Button onClick={() => { const r = attempt(() => s.registerAsset({ ...f, cost: Number(f.cost) || 0 })); if (done(r, r.ok ? `${r.value} registered` : undefined)) onClose(); }}>Register</Button>}>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Name" required>
          {(id) => <Input id={id} value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} />}
        </Field>
        <Field label="Serial number" required>
          {(id) => <Input id={id} value={f.serial} onChange={(e) => setF({ ...f, serial: e.target.value })} />}
        </Field>
        {pick("category", cats, "Category")}
        {pick("office", OFFICES, "Office")}
        {pick("vendor", VENDORS, "Vendor")}
        <Field label="Cost (₹)">{(id) => <Input id={id} type="number" value={f.cost} onChange={(e) => setF({ ...f, cost: e.target.value })} />}</Field>
      </div>
    </Modal>
  );
}
