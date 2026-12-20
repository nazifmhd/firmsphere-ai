"use client";

import { useParams } from "next/navigation";
import { canSeePerson } from "@/lib/rbac";
import { useScope } from "@/components/bits";
import { PersonRecord } from "@/components/person-record";
import { Guard, NoRecord } from "@/components/shell";

export default function PersonPage() {
  return (
    <Guard perm="performance.self" what="performance records">
      <Load />
    </Guard>
  );
}

function Load() {
  const { id } = useParams<{ id: string }>();
  const { s, me } = useScope();
  const u = s.users.find((x) => x.id === id);
  return u && canSeePerson(s, me, u.id) && s.reviews.some((r) => r.userId === u.id) ? <PersonRecord key={u.id} u={u} /> : <NoRecord what="performance record" />;
}
