"use client";

import { EngagementList } from "@/components/engagements";
import { Guard } from "@/components/shell";

export default function Page() {
  return (
    <Guard perm="mandates.view" what="mandates">
      <EngagementList kind="mandate" />
    </Guard>
  );
}
