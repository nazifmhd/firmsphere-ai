"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { ArrowRight } from "lucide-react";
import { PASSWORD } from "@/lib/seed";
import { useStore } from "@/lib/store";
import type { User } from "@/lib/types";
import { hash } from "@/lib/util";
import { Avatar, Button, Callout, Field, Input, toast } from "@/components/ui";
import { Logo } from "@/components/providers";

const GROUPS: [string, string[]][] = [
  ["Leadership and business development", ["Arvind Khanna", "Meera Krishnan", "Rohan Malhotra", "Neha Kulkarni", "Aarav Sharma", "Sanjana Iyer"]],
  ["Legal and merchant banking", ["Ishaan Deshmukh", "Varun Bhatt"]],
  ["People, finance and operations", ["Farah Siddiqui", "Gopal Pillai", "Lakshmi Subramanian", "Dev Chauhan", "Tara Joshi"]],
  ["Administration and audit", ["Devika Menon", "Cyrus Daruwala"]],
];
/** Six-digit sign-in code for accounts that need a second step. */
const codeFor = (u: User) => String(100000 + (hash(`${u.id}code`) % 900000));

export default function SignIn() {
  const users = useStore((s) => s.users);
  const requireAll = useStore((s) => s.settings.requireMfa);
  const signIn = useStore((s) => s.signIn);
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [pending, setPending] = useState<User | null>(null);
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const enter = (u: User) => {
    signIn(u.id);
    router.push("/");
    toast.success(`Welcome, ${u.name.split(" ")[0]}`);
  };
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
      <div className="on-dark hidden flex-col justify-between bg-nav p-10 lg:flex">
        <Logo dark />
        <div>
          <p className="font-display max-w-md text-[2.5rem] leading-[1.12] font-medium text-white">Every client, matter and mandate, with the people responsible.</p>
          <p className="mt-5 max-w-sm text-[0.95rem] text-white/65">150 people across Mumbai, New Delhi and Bengaluru work here, each seeing only what their role allows.</p>
        </div>
        <Link href="/enquire" className="text-[0.88rem] font-semibold text-[#8fd6cd] hover:underline">Visiting as a client? Send an enquiry</Link>
      </div>
      <div className="px-5 py-8 sm:px-10 lg:px-14">
        <div className="lg:hidden"><Logo /></div>
        <div className="mx-auto max-w-2xl pt-8 pb-24">
          <h1 className="font-display text-[2rem] font-semibold">Sign in</h1>
          {pending ? (
            <form className="mt-6 max-w-sm space-y-4" noValidate onSubmit={(e) => {
              e.preventDefault();
              if (code.trim() !== codeFor(pending)) return setError("That code isn't right. Check it and try again.");
              enter(pending);
            }}>
              <Callout title="Enter your sign-in code">An authenticator app isn&apos;t connected here, so the code is shown: <b className="tabular-nums">{codeFor(pending)}</b></Callout>
              <Field label="Six-digit code" error={error}>{(id) => <Input id={id} inputMode="numeric" autoFocus maxLength={6} value={code} onChange={(e) => setCode(e.target.value)} />}</Field>
              <div className="flex gap-2">
                <Button type="submit">Continue</Button>
                <Button type="button" variant="ghost" onClick={() => { setPending(null); setError(null); setCode(""); }}>Back</Button>
              </div>
            </form>
          ) : (
            <form className="mt-6 max-w-sm space-y-4" noValidate onSubmit={(e) => {
              e.preventDefault();
              const u = users.find((x) => x.email.toLowerCase() === email.trim().toLowerCase());
              if (!u || password !== PASSWORD) return setError("That email and password don't match an account.");
              if (!u.active) return setError("This account is disabled. Please ask your administrator.");
              setError(null);
              if (u.mfa || requireAll) setPending(u);
              else enter(u);
            }}>
              <Field label="Work email">{(id) => <Input id={id} type="email" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} />}</Field>
              <Field label="Password" error={error}>{(id) => <Input id={id} type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} aria-invalid={Boolean(error)} />}</Field>
              <Button type="submit" size="lg" className="w-full">Sign in <ArrowRight className="h-4 w-4" /></Button>
            </form>
          )}
          <div className="mt-10 border-t border-line pt-6">
            <p className="text-[0.9rem] text-ink-2">Or go straight in with one of these accounts. The password for all of them is <b className="font-semibold text-ink">{PASSWORD}</b>.</p>
            <div className="mt-5 space-y-6">
              {GROUPS.map(([label, names]) => (
                <section key={label}>
                  <h2 className="text-[0.86rem] font-semibold text-ink">{label}</h2>
                  <div className="mt-2 grid gap-x-4 sm:grid-cols-2">
                    {names.map((n) => users.find((u) => u.name === n)).filter((u): u is User => Boolean(u?.active)).map((u) => (
                      <button key={u.id} onClick={() => enter(u)} className="group flex items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-card hover:shadow-card">
                        <Avatar name={u.name} hue={u.hue} size={34} />
                        <span className="min-w-0">
                          <span className="block truncate text-[0.88rem] font-semibold text-ink group-hover:text-brand">{u.name}</span>
                          <span className="block truncate text-[0.79rem] text-ink-3">{u.title}</span>
                        </span>
                      </button>
                    ))}
                  </div>
                </section>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
