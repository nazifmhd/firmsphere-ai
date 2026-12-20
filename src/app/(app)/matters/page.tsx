"use client";

import { EngagementList } from "@/components/engagements";
import { Guard } from "@/components/shell";

export default function Page() {
  return (
    <Guard perm="matters.view" what="legal matters">
      <EngagementList kind="matter" />
    </Guard>
  );
}
