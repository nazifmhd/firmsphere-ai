"use client";

import { useEffect, useState } from "react";
import { useStore } from "@/lib/store";
import { GuidedTour } from "./guided-tour";
import { Toaster } from "./ui";

export function Providers({ children }: { children: React.ReactNode }) {
  // Render once the workspace has been read from storage, so server and client markup agree.
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const stop = useStore.persist.onFinishHydration(() => setReady(true));
    if (useStore.persist.hasHydrated()) setReady(true);
    return stop;
  }, []);
  useEffect(() => {
    if (!ready) return;
    // A workspace left for most of a day starts again from a fresh morning.
    if (Date.now() - useStore.getState().clock.startedAt > 20 * 3_600_000) useStore.getState().reset();
  }, [ready]);
  const primary = useStore((s) => s.settings.primary);
  const accent = useStore((s) => s.settings.accent);
  const tour = useStore((s) => s.settings.tourEnabled);
  useEffect(() => {
    document.documentElement.style.setProperty("--brand", primary);
    document.documentElement.style.setProperty("--accent", accent);
  }, [primary, accent]);
  return (
    <>
      {ready ? children : <Splash />}
      {ready && tour && <GuidedTour />}
      <Toaster />
    </>
  );
}

function Splash() {
  return (
    <div className="grid min-h-dvh place-items-center">
      <div className="flex flex-col items-center gap-4">
        <Mark size={44} />
        <div className="skeleton h-1 w-28" />
      </div>
    </div>
  );
}

/** The firm's mark, the same drawing as the browser icon. */
export function Mark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden>
      <rect width="64" height="64" rx="14" fill="#1a3049" />
      <path d="M15 18l17 30 17-30" fill="none" stroke="#f4f7f9" strokeWidth="5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="32" cy="19" r="4.5" fill="#1fa596" />
    </svg>
  );
}
export function Logo({ dark }: { dark?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <Mark size={34} />
      <span className="leading-tight">
        <span className={`font-display block text-[1.06rem] font-semibold ${dark ? "text-white" : "text-ink"}`}>Veltrane Associates</span>
        <span className={`block text-[0.72rem] ${dark ? "text-white/55" : "text-ink-3"}`}>FirmSphere</span>
      </span>
    </span>
  );
}
