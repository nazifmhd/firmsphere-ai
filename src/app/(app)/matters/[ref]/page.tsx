"use client";

import { EngagementPage } from "@/components/engagements";
import { Guard } from "@/components/shell";

export default function Page() {
  return (
    <Guard perm="matters.view" what="legal matters">
      <EngagementPage kind="matter" />
    </Guard>
  );
}
