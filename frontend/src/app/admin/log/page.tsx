"use client";
import * as React from "react";
import { Download, ScrollText } from "lucide-react";
import { useAdmin } from "@/lib/admin-store";
import { exportCsv } from "@/lib/admin-ui";
import { ago } from "@/lib/format";
import { Button, Card, EmptyState, PageHeader, Td, Th } from "@/components/ui";

export default function AdminLogPage() {
  const log = useAdmin((a) => a.log);
  return (
    <>
      <PageHeader title="Admin log" subtitle="Every admin action, who did it and why" actions={<Button variant="secondary" icon={<Download size={16} />} onClick={() => exportCsv("admin-log.csv", [["Time", "Admin", "Action", "Studio", "Reason"], ...log.map((l) => [l.at, l.admin, l.action, l.studio ?? "", l.reason ?? ""])])}>Export</Button>} />
      <Card className="overflow-x-auto">
        {log.length === 0 ? <EmptyState icon={<ScrollText size={22} />} title="Nothing yet" /> : (
          <table className="w-full min-w-[760px] text-sm"><thead className="border-b border-line bg-page/50"><tr><Th>When</Th><Th>Admin</Th><Th>Action</Th><Th>Studio</Th><Th>Reason</Th></tr></thead>
            <tbody className="divide-y divide-line">{log.map((l) => <tr key={l.id}><Td className="whitespace-nowrap text-muted">{ago(l.at)}</Td><Td>{l.admin}</Td><Td className="font-medium">{l.action}</Td><Td>{l.studio ?? "—"}</Td><Td className="text-muted">{l.reason ?? "—"}</Td></tr>)}</tbody></table>
        )}
      </Card>
    </>
  );
}
