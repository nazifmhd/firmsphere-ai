"use client";

import { Person, useScope } from "./bits";
import { Card, CardHeader } from "./ui";

export function Departments() {
  const { s } = useScope();
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {s.departments.map((d) => {
        const people = s.users.filter((u) => u.dept === d.code && u.active);
        const titles = [...new Set(people.map((u) => u.title))].map((t) => [t, people.filter((u) => u.title === t).length] as const).sort((a, b) => b[1] - a[1]);
        return (
          <Card key={d.code}>
            <CardHeader title={d.name} subtitle={`${people.length} people`} />
            <div className="p-5">
              <p className="mb-1.5 text-[0.78rem] text-ink-3">Head of department</p>
              <Person id={d.headId} sub={s.users.find((u) => u.id === d.headId)?.title} size={30} />
              <ul className="mt-4 space-y-1 text-[0.86rem] text-ink-2">
                {titles.slice(0, 4).map(([t, n]) => (
                  <li key={t} className="flex justify-between gap-3">
                    <span className="truncate">{t}</span>
                    <span className="tabular-nums">{n}</span>
                  </li>
                ))}
              </ul>
            </div>
          </Card>
        );
      })}
    </div>
  );
}
