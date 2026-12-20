"use client";

import Link from "next/link";
import { useState } from "react";
import { CheckCircle2 } from "lucide-react";
import { OFFICES, SERVICES } from "@/lib/catalog";
import { attempt, useStore } from "@/lib/store";
import type { Service } from "@/lib/types";
import { Button, Callout, Field, Input, Select, Textarea } from "@/components/ui";
import { Logo } from "@/components/providers";

const EMPTY = { company: "", contact: "", email: "", phone: "", city: OFFICES[0] as string, service: "", requirement: "", agree: false };

export default function Enquire() {
  const create = useStore((s) => s.createLead);
  const [f, setF] = useState(EMPTY);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<string | null>(null);
  const set = (p: Partial<typeof EMPTY>) => setF((x) => ({ ...x, ...p }));
  return (
    <div className="min-h-dvh bg-card">
      <header className="border-b border-line">
        <div className="mx-auto flex max-w-5xl items-center justify-between px-5 py-4">
          <Logo />
          <Link href="/signin" className="text-[0.86rem] font-semibold text-ink-2 hover:text-brand">Team sign in</Link>
        </div>
      </header>
      <main className="mx-auto grid max-w-5xl gap-10 px-5 py-10 lg:grid-cols-[2fr_3fr] lg:py-16">
        <div>
          <h1 className="font-display text-[2.3rem] leading-tight font-semibold">Tell us what you&apos;re planning</h1>
          <p className="mt-4 text-ink-2">Corporate legal, merchant banking, transaction and compliance advice from offices in {OFFICES.join(", ").replace(/, ([^,]+)$/, " and $1")}.</p>
          <p className="mt-4 text-[0.9rem] text-ink-3">Please leave out confidential details at this stage. Sending an enquiry doesn&apos;t make us your advisers; that starts with a signed engagement letter.</p>
        </div>
        {sent ? (
          <div className="rounded-xl border border-line bg-raised p-8">
            <CheckCircle2 className="h-8 w-8 text-mint" />
            <h2 className="font-display mt-3 text-xl font-semibold">Thank you. We have your enquiry.</h2>
            <p className="mt-2 text-ink-2">Your reference is <b>{sent}</b>. Someone from our team will contact you within one working day.</p>
            <Button variant="secondary" className="mt-5" onClick={() => { setF(EMPTY); setSent(null); }}>Send another</Button>
          </div>
        ) : (
          <form className="grid gap-4 sm:grid-cols-2" noValidate onSubmit={(e) => {
            e.preventDefault();
            if (!f.contact.trim()) return setError("Enter your name");
            if (!f.agree) return setError("Please confirm we may contact you about this enquiry");
            const r = attempt(() => create({ company: f.company, contact: f.contact, email: f.email, phone: f.phone, city: f.city, source: "Website", requirement: f.requirement, service: (f.service || null) as Service | null, value: 0 }, { website: true }));
            if (!r.ok) return setError(r.error);
            setError(null);
            setSent(r.value);
          }}>
            <Field label="Company" required>{(id) => <Input id={id} value={f.company} onChange={(e) => set({ company: e.target.value })} autoComplete="organization" />}</Field>
            <Field label="Your name" required>{(id) => <Input id={id} value={f.contact} onChange={(e) => set({ contact: e.target.value })} autoComplete="name" />}</Field>
            <Field label="Email">{(id) => <Input id={id} type="email" value={f.email} onChange={(e) => set({ email: e.target.value })} autoComplete="email" />}</Field>
            <Field label="Phone">{(id) => <Input id={id} type="tel" value={f.phone} onChange={(e) => set({ phone: e.target.value })} autoComplete="tel" />}</Field>
            <Field label="Nearest office">{(id) => <Select id={id} value={f.city} onChange={(e) => set({ city: e.target.value })}>{OFFICES.map((o) => <option key={o}>{o}</option>)}</Select>}</Field>
            <Field label="Service, if you know it">{(id) => <Select id={id} value={f.service} onChange={(e) => set({ service: e.target.value })}><option value="">Not sure</option>{SERVICES.map((o) => <option key={o}>{o}</option>)}</Select>}</Field>
            <Field label="What do you need?" required className="sm:col-span-2">{(id) => <Textarea id={id} rows={5} maxLength={1200} value={f.requirement} onChange={(e) => set({ requirement: e.target.value })} />}</Field>
            <label className="flex items-start gap-2 text-[0.88rem] text-ink-2 sm:col-span-2">
              <input type="checkbox" className="mt-1" checked={f.agree} onChange={(e) => set({ agree: e.target.checked })} /> You may use these details to reply to this enquiry.
            </label>
            {error && <Callout tone="rose" className="sm:col-span-2">{error}</Callout>}
            <div className="sm:col-span-2"><Button type="submit" size="lg">Send enquiry</Button></div>
          </form>
        )}
      </main>
    </div>
  );
}
