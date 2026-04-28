import { useAnalyticsSummary, useAnalyticsRecentActivity, useAnalyticsStages, useAnalyticsVendors } from "@workspace/api-client-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { format } from "date-fns";

export default function AdminDashboard() {
  const { data: summary, isLoading: isLoadingSummary } = useAnalyticsSummary();
  const { data: recentActivity } = useAnalyticsRecentActivity({ limit: 5 });
  const { data: stages } = useAnalyticsStages();
  const { data: vendors } = useAnalyticsVendors();

  if (isLoadingSummary) {
    return <div className="p-6">Loading dashboard...</div>;
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight text-foreground">Admin Dashboard</h2>
        <p className="text-muted-foreground">Overview of factory operations and performance.</p>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Active Bills</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{summary?.inProgressCount || 0}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Completed Bills</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{summary?.approvedCount || 0}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Aging Bills ({'>'}20 days)</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-destructive">{summary?.agingCount || 0}</div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Value</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">₹{summary?.totalAmount || '0'}</div>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-7">
        <Card className="col-span-4">
          <CardHeader>
            <CardTitle>Stage Performance</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {stages?.map(stage => (
                <div key={stage.stageId} className="flex items-center justify-between">
                  <div>
                    <div className="font-medium">{stage.name}</div>
                    <div className="text-sm text-muted-foreground">{stage.pendingCount} pending, {stage.inProgressCount} active</div>
                  </div>
                  <div className="text-right">
                    <div className="font-bold">{stage.approvedCount} completed</div>
                    {stage.oldestPendingDays ? (
                      <div className="text-sm text-destructive">Max aging: {stage.oldestPendingDays}d</div>
                    ) : null}
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
        
        <Card className="col-span-3">
          <CardHeader>
            <CardTitle>Recent Activity</CardTitle>
            <CardDescription>Latest actions across all sites</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              {recentActivity?.map((activity) => (
                <div key={activity.id} className="flex flex-col gap-1">
                  <div className="text-sm">
                    <span className="font-semibold text-primary">{activity.actorName}</span> {activity.action} {activity.entity}
                    {activity.billNumber && <span className="font-mono bg-muted px-1 py-0.5 rounded ml-1 text-xs">{activity.billNumber}</span>}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {format(new Date(activity.createdAt), 'MMM d, h:mm a')}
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
