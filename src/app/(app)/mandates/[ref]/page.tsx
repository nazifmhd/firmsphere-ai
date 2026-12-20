"use client";

import { EngagementPage } from "@/components/engagements";
import { Guard } from "@/components/shell";

export default function Page() {
  return (
    <Guard perm="mandates.view" what="mandates">
      <EngagementPage kind="mandate" />
    </Guard>
  );
}
