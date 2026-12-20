"use client";

import { Download } from "lucide-react";
import { deptName } from "@/lib/rules";
import { useStore } from "@/lib/store";
import type { Payroll, PayLine } from "@/lib/types";
import { download, fmtDate, inr, monthLabel, toCsv } from "@/lib/util";
import { Button, Modal } from "./ui";

export function Payslip({ p, line, onClose }: { p: Payroll; line: PayLine; onClose: () => void }) {
  const s = useStore();
  const u = s.users.find((x) => x.id === line.userId)!;
  const month = monthLabel(p.period, true);
  const rows: [string, number][] = [["Basic pay", line.basic], ["Allowances", line.allowances], ["Deductions", -line.deductions]];
  return (
    <Modal
      open
      onClose={onClose}
      size="sm"
      title={`${month} payslip`}
      footer={
        <Button
          variant="secondary"
          icon={<Download className="h-4 w-4" />}
          onClick={() => {
            download(`Payslip ${u.name} ${p.period}.csv`, `\uFEFF${toCsv([...rows.map(([Item, v]) => ({ Item, "Amount (₹)": v })), { Item: "Net pay", "Amount (₹)": line.net }])}`);
            s.log("payroll.payslip", "payroll", `${p.ref} payslip downloaded`);
          }}
        >
          Download
        </Button>
      }
    >
      <p className="font-display text-lg font-semibold text-ink">{s.settings.orgName}</p>
      <p className="mt-2 text-[0.9rem] text-ink">
        {u.name}
        <span className="block text-ink-3">
          {u.title}, {deptName(s, u.dept)}
        </span>
      </p>
      <dl className="mt-4 divide-y divide-line-2 border-y border-line text-[0.9rem]">
        <div className="flex justify-between py-2.5">
          <dt className="text-ink-2">Paid days</dt>
          <dd className="tabular-nums">{line.days} of 30</dd>
        </div>
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between py-2.5">
            <dt className="text-ink-2">{k}</dt>
            <dd className="tabular-nums">{v < 0 ? `−${inr(-v)}` : inr(v)}</dd>
          </div>
        ))}
        <div className="flex justify-between py-3 text-base font-semibold text-ink">
          <dt>Net pay</dt>
          <dd className="tabular-nums">{inr(line.net)}</dd>
        </div>
      </dl>
      <p className="mt-3 text-[0.8rem] text-ink-3">{p.releasedAt ? `Released ${fmtDate(p.releasedAt)}` : "Not released yet"}</p>
    </Modal>
  );
}
