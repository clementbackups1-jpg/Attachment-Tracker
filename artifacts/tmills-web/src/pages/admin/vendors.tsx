import { useState } from "react";
import { useListVendors, useCreateVendor, getListVendorsQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { format } from "date-fns";
import { Badge } from "@/components/ui/badge";
import { useToast } from "@/hooks/use-toast";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

export default function VendorsList() {
  const { data: vendors, isLoading } = useListVendors();
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [name, setName] = useState("");
  const [contact, setContact] = useState("");
  const [address, setAddress] = useState("");
  const { toast } = useToast();
  const queryClient = useQueryClient();
  
  const createVendor = useCreateVendor({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListVendorsQueryKey() });
        toast({ title: "Vendor created" });
        setIsCreateOpen(false);
      }
    }
  });

  const handleCreate = (e: React.FormEvent) => {
    e.preventDefault();
    createVendor.mutate({ data: { name, contact, address } });
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight">Vendors</h2>
          <p className="text-muted-foreground">Manage factory vendors and sites.</p>
        </div>
        <Dialog open={isCreateOpen} onOpenChange={setIsCreateOpen}>
          <DialogTrigger asChild>
            <Button>Add Vendor</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Create New Vendor</DialogTitle>
            </DialogHeader>
            <form onSubmit={handleCreate} className="space-y-4">
              <div>
                <label className="text-sm font-medium">Name</label>
                <Input value={name} onChange={e => setName(e.target.value)} required />
              </div>
              <div>
                <label className="text-sm font-medium">Contact Details</label>
                <Input value={contact} onChange={e => setContact(e.target.value)} />
              </div>
              <div>
                <label className="text-sm font-medium">Address</label>
                <Input value={address} onChange={e => setAddress(e.target.value)} />
              </div>
              <Button type="submit" className="w-full" disabled={createVendor.isPending}>
                Create Vendor
              </Button>
            </form>
          </DialogContent>
        </Dialog>
      </div>

      <Card>
        <CardContent className="p-0">
          <table className="w-full text-sm text-left">
            <thead className="bg-muted/50 font-medium text-muted-foreground">
              <tr>
                <th className="p-4">Name</th>
                <th className="p-4">Contact</th>
                <th className="p-4">Address</th>
                <th className="p-4">Status</th>
                <th className="p-4">Created</th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr><td colSpan={5} className="p-4 text-center">Loading...</td></tr>
              ) : (
                vendors?.map(vendor => (
                  <tr key={vendor.id} className="border-t">
                    <td className="p-4 font-medium">{vendor.name}</td>
                    <td className="p-4 text-muted-foreground">{vendor.contact || '-'}</td>
                    <td className="p-4 text-muted-foreground">{vendor.address || '-'}</td>
                    <td className="p-4">
                      {vendor.isActive ? <Badge variant="default" className="bg-green-600">Active</Badge> : <Badge variant="destructive">Inactive</Badge>}
                    </td>
                    <td className="p-4 text-muted-foreground">{format(new Date(vendor.createdAt), 'PP')}</td>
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