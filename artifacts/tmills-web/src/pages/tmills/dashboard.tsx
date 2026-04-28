import { useListBills } from "@workspace/api-client-react";
import { Link } from "wouter";
import { format } from "date-fns";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export default function TMillsDashboard() {
  const { data: bills, isLoading } = useListBills({ limit: 50, status: "in_progress" });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">TMills Dashboard</h2>
          <p className="text-muted-foreground">Manage active washing and quilting stages.</p>
        </div>
      </div>

      <Card>
        <CardContent className="p-0">
          <table className="w-full text-sm text-left">
            <thead className="bg-muted/50 font-medium text-muted-foreground">
              <tr>
                <th className="p-4">Bill Number</th>
                <th className="p-4">Material</th>
                <th className="p-4">Current Stage</th>
                <th className="p-4">Updated</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr><td colSpan={4} className="p-4 text-center">Loading...</td></tr>
              ) : (
                bills?.items?.map(bill => (
                  <tr key={bill.id} className="border-t hover:bg-muted/30">
                    <td className="p-4 font-mono font-medium">
                      <Link href={`/bills/${bill.id}`} className="text-primary hover:underline">
                        {bill.billNumber}
                      </Link>
                    </td>
                    <td className="p-4">{bill.materialType}</td>
                    <td className="p-4">
                      <Badge variant="secondary" className="bg-primary/10 text-primary hover:bg-primary/20">
                        {bill.currentStageName}
                      </Badge>
                    </td>
                    <td className="p-4 text-muted-foreground">{format(new Date(bill.updatedAt), 'PP')}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>
    </div>
  );
}