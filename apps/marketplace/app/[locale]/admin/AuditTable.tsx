import type { AuditRow } from "@/features/admin/types";

/** Read-only audit rows, newest first. Used by /admin and /admin/audit. */
export function AuditTable({ rows }: { rows: AuditRow[] }) {
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">No events yet.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-left text-sm">
        <thead>
          <tr className="border-b">
            <th className="py-2 pr-4">When (UTC)</th>
            <th className="py-2 pr-4">Actor</th>
            <th className="py-2 pr-4">Action</th>
            <th className="py-2">Entity</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((e) => (
            <tr key={e.id} className="border-b">
              <td className="py-2 pr-4">{e.createdAt.toISOString().replace("T", " ").slice(0, 19)}</td>
              <td className="py-2 pr-4">{e.actorEmail}</td>
              <td className="py-2 pr-4">{e.action}</td>
              <td className="py-2 font-mono text-xs">
                {e.entityType} {e.entityId}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
