import { useAnalyticsSummary, useAnalyticsRecentActivity } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { format } from "date-fns";
import { Link } from "wouter";

export default function ChairmanDashboard() {
  const { data: summary, isLoading: isLoadingSummary } = useAnalyticsSummary();
  const { data: recentActivity } = useAnalyticsRecentActivity({ limit: 10 });

  if (isLoadingSummary) {
    return <div className="p-6">Loading dashboard...</div>;
  }

  return (
    <div className="space-y-6 max-w-6xl mx-auto">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Chairman Dashboard</h2>
        <p className="text-muted-foreground">Executive overview of all factory operations.</p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Total Value Processed</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-primary">₹{summary?.totalAmount || '0'}</div>
            <p className="text-xs text-muted-foreground mt-1">Across all bills</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Active Workflows</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold">{summary?.inProgressCount || 0}</div>
            <p className="text-xs text-muted-foreground mt-1">Currently in production</p>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-medium text-muted-foreground">Attention Needed</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-3xl font-bold text-destructive">{summary?.agingCount || 0}</div>
            <p className="text-xs text-muted-foreground mt-1">Bills older than 20 days</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card className="flex flex-col">
          <CardHeader>
            <CardTitle>Recent Activity</CardTitle>
            <CardDescription>Latest system events</CardDescription>
          </CardHeader>
          <CardContent className="flex-1 overflow-auto">
            <div className="space-y-4">
              {recentActivity?.map((activity) => (
                <div key={activity.id} className="flex gap-4 text-sm border-b pb-3 last:border-0">
                  <div className="text-xs text-muted-foreground w-16 pt-0.5 shrink-0">
                    {format(new Date(activity.createdAt), 'MMM d')}
                  </div>
                  <div>
                    <span className="font-semibold">{activity.actorName}</span> {activity.action} {activity.entity}
                    {activity.billNumber && activity.workOrderId && (
                      <Link href={`/bills/${activity.workOrderId}`} className="ml-1 text-primary hover:underline font-mono">
                        {activity.billNumber}
                      </Link>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
        
        <Card>
          <CardHeader>
            <CardTitle>Stage Breakdown</CardTitle>
            <CardDescription>Current load across factory stages</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-6">
              {summary?.perStage.map(stage => (
                <div key={stage.stageId} className="space-y-2">
                  <div className="flex justify-between text-sm">
                    <span className="font-medium">{stage.name}</span>
                    <span className="text-muted-foreground">{stage.count} bills</span>
                  </div>
                  <div className="h-2 w-full bg-muted rounded-full overflow-hidden">
                    <div 
                      className="h-full bg-primary" 
                      style={{ width: `${Math.min(100, Math.max(5, (stage.count / (summary.inProgressCount || 1)) * 100))}%` }} 
                    />
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}