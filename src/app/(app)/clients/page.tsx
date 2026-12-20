"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { INDUSTRIES } from "@/lib/catalog";
import { clientHealth, isLive } from "@/lib/rules";
import { fmtDate } from "@/lib/util";
import { More, Person, REF_LINK, useScope } from "@/components/bits";
import { Guard } from "@/components/shell";
import { Card, EmptyState, PageHeader, SearchInput, Select, StatusBadge, Table, Td, Th, useNow } from "@/components/ui";

export default function ClientsPage() {
  return (
    <Guard perm="clients.view" what="clients">
      <Clients />
    </Guard>
  );
}

function Clients() {
  const { s, scope } = useScope();
  const now = useNow(60_000);
  const [f, setF] = useState({ q: "", status: "Client", industry: "", health: "" });
  const [max, setMax] = useState(25);
  const rows = useMemo(
    () =>
      scope.orgs
        .filter((o) => (!f.q || `${o.name} ${o.ref} ${o.city}`.toLowerCase().includes(f.q.toLowerCase())) && (!f.status || o.status === f.status) && (!f.industry || o.industry === f.industry))
        .map((o) => ({ o, h: clientHealth(s, o, now), live: scope.engagements.filter((e) => e.orgId === o.id && isLive(e)).length }))
        .filter((x) => !f.health || x.h.label === f.health)
        .sort((a, b) => b.live - a.live || b.h.score - a.h.score),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [scope, f, now],
  );
  return (
    <>
      <PageHeader title="Clients" description="Organisations you may open, with the health of each relationship." />
      <Card>
        <div className="flex flex-wrap gap-2 px-4 py-3">
          <SearchInput value={f.q} onChange={(q) => setF({ ...f, q })} placeholder="Name, city or reference" />
          <Select className="w-40" aria-label="Status" value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}>
            <option value="">Any status</option>
            {["Client", "Prospect", "Dormant"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </Select>
          <Select className="w-48" aria-label="Industry" value={f.industry} onChange={(e) => setF({ ...f, industry: e.target.value })}>
            <option value="">Any industry</option>
            {INDUSTRIES.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </Select>
          <Select className="w-44" aria-label="Relationship" value={f.health} onChange={(e) => setF({ ...f, health: e.target.value })}>
            <option value="">Any relationship</option>
            {["Strong", "Steady", "At risk"].map((x) => (
              <option key={x}>{x}</option>
            ))}
          </Select>
        </div>
        {!rows.length ? (
          <EmptyState title="No clients match" body="Only organisations linked to your role or your work are listed." />
        ) : (
          <Table>
            <thead>
              <tr>
                <Th>Organisation</Th>
                <Th>Relationship</Th>
                <Th>Latest signal</Th>
                <Th className="text-right">Active work</Th>
                <Th>Manager</Th>
                <Th>Renewal</Th>
              </tr>
            </thead>
            <tbody>
              {rows.slice(0, max).map(({ o, h, live }) => (
                <tr key={o.id} className="hover:bg-paper/60">
                  <Td>
                    <Link href={`/clients/${o.ref}`} className={REF_LINK}>
                      {o.name}
                    </Link>
                    <p className="text-[0.78rem] text-ink-3">
                      {o.ref}, {o.industry}, {o.city}
                    </p>
                  </Td>
                  <Td>
                    <StatusBadge status={h.label} />
                  </Td>
                  <Td className="text-[0.84rem]">{h.reasons[0]}</Td>
                  <Td className="text-right tabular-nums">{live}</Td>
                  <Td>
                    <Person id={o.rmId} />
                  </Td>
                  <Td className="whitespace-nowrap">{o.renewal ? fmtDate(o.renewal) : "None"}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
        <More shown={max} total={rows.length} onMore={() => setMax(max + 50)} />
      </Card>
    </>
  );
}
