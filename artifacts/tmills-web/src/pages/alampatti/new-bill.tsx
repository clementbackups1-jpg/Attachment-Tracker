import { useState } from "react";
import { useCreateBill, useListVendors, getListBillsQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { useLocation } from "wouter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";

export default function NewBill() {
  const [billNumber, setBillNumber] = useState("");
  const [materialType, setMaterialType] = useState("");
  const [totalQuantity, setTotalQuantity] = useState("");
  const [vendorId, setVendorId] = useState<string>("");
  
  const { data: vendors } = useListVendors();
  const { toast } = useToast();
  const [, setLocation] = useLocation();
  const queryClient = useQueryClient();
  
  const createBill = useCreateBill({
    mutation: {
      onSuccess: (data) => {
        queryClient.invalidateQueries({ queryKey: getListBillsQueryKey() });
        toast({ title: "Bill created successfully" });
        setLocation(`/bills/${data.id}`);
      },
      onError: (err) => {
        toast({ title: "Failed to create bill", description: err.message, variant: "destructive" });
      }
    }
  });

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!vendorId) {
      toast({ title: "Please select a vendor", variant: "destructive" });
      return;
    }

    createBill.mutate({
      data: {
        billNumber,
        materialType,
        totalQuantity,
        firstStageVendorId: parseInt(vendorId),
      },
    });
  };

  return (
    <div className="space-y-6 max-w-2xl mx-auto">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Create New Bill</h2>
        <p className="text-muted-foreground">Initiate a new dyeing workflow.</p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Bill Details</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="text-sm font-medium mb-1 block">Bill Number</label>
              <Input value={billNumber} onChange={e => setBillNumber(e.target.value)} required />
            </div>
            <div>
              <label className="text-sm font-medium mb-1 block">Material Type</label>
              <Input value={materialType} onChange={e => setMaterialType(e.target.value)} required />
            </div>
            <div>
              <label className="text-sm font-medium mb-1 block">Total Quantity</label>
              <Input value={totalQuantity} onChange={e => setTotalQuantity(e.target.value)} />
            </div>
            <div>
              <label className="text-sm font-medium mb-1 block">Initial Dyeing Vendor</label>
              <Select value={vendorId} onValueChange={setVendorId}>
                <SelectTrigger><SelectValue placeholder="Select vendor..." /></SelectTrigger>
                <SelectContent>
                  {vendors?.filter(v => v.isActive).map(v => (
                    <SelectItem key={v.id} value={v.id.toString()}>{v.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="pt-4">
              <Button type="submit" className="w-full" disabled={createBill.isPending}>
                {createBill.isPending ? "Creating..." : "Create Workflow"}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}