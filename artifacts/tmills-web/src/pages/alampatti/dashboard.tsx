import { useState } from "react";
import { useListBills } from "@workspace/api-client-react";
import { Link } from "wouter";
import { format } from "date-fns";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Plus } from "lucide-react";

export default function AlampattiDashboard() {
  const { data: bills, isLoading } = useListBills({ limit: 50 });

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Alampatti Dashboard</h2>
          <p className="text-muted-foreground">Manage dyeing bills and initiate new workflows.</p>
        </div>
        <Link href="/alampatti/bills/new">
          <Button className="gap-2">
            <Plus className="w-4 h-4" />
            New Bill
          </Button>
        </Link>
      </div>

      <Card>
        <CardContent className="p-0">
          <table className="w-full text-sm text-left">
            <thead className="bg-muted/50 font-medium text-muted-foreground">
              <tr>
                <th className="p-4">Bill Number</th>
                <th className="p-4">Material</th>
                <th className="p-4">Current Stage</th>
                <th className="p-4">Status</th>
                <th className="p-4">Created</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr><td colSpan={5} className="p-4 text-center">Loading...</td></tr>
              ) : (
                bills?.items?.map(bill => (
                  <tr key={bill.id} className="border-t hover:bg-muted/30">
                    <td className="p-4 font-mono font-medium">
                      <Link href={`/bills/${bill.id}`} className="text-primary hover:underline">
                        {bill.billNumber}
                      </Link>
                    </td>
                    <td className="p-4">{bill.materialType}</td>
                    <td className="p-4">{bill.currentStageName || 'Completed'}</td>
                    <td className="p-4"><Badge variant={bill.status === "completed" ? "default" : "secondary"}>{bill.status}</Badge></td>
                    <td className="p-4 text-muted-foreground">{format(new Date(bill.createdAt), 'PP')}</td>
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