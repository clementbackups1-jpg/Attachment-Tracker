import { useListLogs } from "@workspace/api-client-react";
import { Card, CardContent } from "@/components/ui/card";
import { format } from "date-fns";

export default function LogsList() {
  const { data: logs, isLoading } = useListLogs({ limit: 100 });

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Audit Logs</h2>
        <p className="text-muted-foreground">System-wide activity history.</p>
      </div>

      <Card>
        <CardContent className="p-0">
          <table className="w-full text-sm text-left">
            <thead className="bg-muted/50 font-medium text-muted-foreground">
              <tr>
                <th className="p-4">Time</th>
                <th className="p-4">Actor</th>
                <th className="p-4">Action</th>
                <th className="p-4">Entity</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr><td colSpan={4} className="p-4 text-center">Loading...</td></tr>
              ) : (
                logs?.items?.map(log => (
                  <tr key={log.id} className="border-t">
                    <td className="p-4 text-muted-foreground whitespace-nowrap">{format(new Date(log.createdAt), 'PPp')}</td>
                    <td className="p-4 font-medium text-primary">{log.actorName || 'System'}</td>
                    <td className="p-4"><span className="font-semibold">{log.action}</span></td>
                    <td className="p-4 text-muted-foreground">
                      {log.entity} {log.entityId && `(#${log.entityId})`}
                      {log.billNumber && <span className="ml-2 px-1.5 py-0.5 bg-muted rounded font-mono text-xs">{log.billNumber}</span>}
                    </td>
                  </tr>
                ))
              )}
              {logs?.items?.length === 0 && (
                <tr><td colSpan={4} className="p-8 text-center text-muted-foreground">No logs found</td></tr>
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}