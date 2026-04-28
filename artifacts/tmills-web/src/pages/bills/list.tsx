import { useState } from "react";
import { useListBills } from "@workspace/api-client-react";
import { format } from "date-fns";
import { Link } from "wouter";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";

export default function BillsList() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<string>("all");
  
  const { data, isLoading } = useListBills({ 
    search: search || undefined,
    status: status !== "all" ? status as any : undefined,
    limit: 50
  });

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">All Bills</h2>
          <p className="text-muted-foreground">Browse and track active production bills.</p>
        </div>
        
        <div className="flex items-center gap-2 w-full sm:w-auto">
          <Input 
            placeholder="Search bill number..." 
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full sm:w-64"
          />
          <Select value={status} onValueChange={setStatus}>
            <SelectTrigger className="w-[140px]">
              <SelectValue placeholder="Status" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Statuses</SelectItem>
              <SelectItem value="draft">Draft</SelectItem>
              <SelectItem value="in_progress">In Progress</SelectItem>
              <SelectItem value="completed">Completed</SelectItem>
            </SelectContent>
          </Select>
        </div>
      </div>

      <Card>
        <CardContent className="p-0">
          <div className="relative w-full overflow-auto">
            <table className="w-full caption-bottom text-sm">
              <thead className="[&_tr]:border-b bg-muted/50">
                <tr className="border-b transition-colors hover:bg-muted/50 data-[state=selected]:bg-muted">
                  <th className="h-12 px-4 text-left align-middle font-medium text-muted-foreground">Bill #</th>
                  <th className="h-12 px-4 text-left align-middle font-medium text-muted-foreground">Material</th>
                  <th className="h-12 px-4 text-left align-middle font-medium text-muted-foreground">Current Stage</th>
                  <th className="h-12 px-4 text-left align-middle font-medium text-muted-foreground">Vendor</th>
                  <th className="h-12 px-4 text-left align-middle font-medium text-muted-foreground">Created</th>
                </tr>
              </thead>
              <tbody className="[&_tr:last-child]:border-0">
                {isLoading ? (
                  Array.from({ length: 5 }).map((_, i) => (
                    <tr key={i} className="border-b">
                      <td className="p-4"><Skeleton className="h-4 w-20" /></td>
                      <td className="p-4"><Skeleton className="h-4 w-24" /></td>
                      <td className="p-4"><Skeleton className="h-4 w-24" /></td>
                      <td className="p-4"><Skeleton className="h-4 w-32" /></td>
                      <td className="p-4"><Skeleton className="h-4 w-24" /></td>
                    </tr>
                  ))
                ) : data?.items?.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="p-8 text-center text-muted-foreground">
                      No bills found
                    </td>
                  </tr>
                ) : (
                  data?.items?.map((bill) => (
                    <tr key={bill.id} className="border-b transition-colors hover:bg-muted/50">
                      <td className="p-4 font-mono font-medium">
                        <Link href={`/bills/${bill.id}`} className="text-primary hover:underline">
                          {bill.billNumber}
                        </Link>
                      </td>
                      <td className="p-4">{bill.materialType}</td>
                      <td className="p-4">
                        <div className="flex items-center gap-2">
                          {bill.currentStageName || "Completed"}
                          <Badge variant={bill.status === "completed" ? "default" : "secondary"}>
                            {bill.status}
                          </Badge>
                        </div>
                      </td>
                      <td className="p-4">{bill.currentVendorName || "-"}</td>
                      <td className="p-4 text-muted-foreground">
                        {format(new Date(bill.createdAt), "MMM d, yyyy")}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
