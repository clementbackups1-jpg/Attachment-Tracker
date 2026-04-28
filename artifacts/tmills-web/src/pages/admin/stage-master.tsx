import { useState } from "react";
import { useListStageMaster, useListStageFields, useListStageVendors, useAddStageField, useAddStageVendor, useUpdateStageField, useDeleteStageField, useDeleteStageVendor, getListStageFieldsQueryKey, getListStageVendorsQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import { Switch } from "@/components/ui/switch";

export default function StageMaster() {
  const { data: stages, isLoading: isLoadingStages } = useListStageMaster();
  const [selectedStageId, setSelectedStageId] = useState<number | null>(null);

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-2xl font-bold tracking-tight">Stage Master</h2>
        <p className="text-muted-foreground">Configure dynamic fields and assignable vendors per stage.</p>
      </div>

      <div className="grid md:grid-cols-4 gap-6">
        <Card className="md:col-span-1 h-[calc(100vh-12rem)]">
          <CardHeader>
            <CardTitle className="text-lg">Stages</CardTitle>
          </CardHeader>
          <CardContent className="p-0">
            <div className="flex flex-col">
              {isLoadingStages ? (
                <div className="p-4 text-center text-muted-foreground text-sm">Loading...</div>
              ) : (
                stages?.map(stage => (
                  <button
                    key={stage.id}
                    onClick={() => setSelectedStageId(stage.id)}
                    className={`text-left p-4 border-b transition-colors hover:bg-muted/50 ${selectedStageId === stage.id ? 'bg-primary/5 border-l-4 border-l-primary' : ''}`}
                  >
                    <div className="font-medium">{stage.name}</div>
                    <div className="text-xs text-muted-foreground font-mono mt-1">{stage.code}</div>
                  </button>
                ))
              )}
            </div>
          </CardContent>
        </Card>

        <div className="md:col-span-3">
          {selectedStageId ? (
            <StageConfig stageId={selectedStageId} />
          ) : (
            <Card className="h-[calc(100vh-12rem)] flex items-center justify-center text-muted-foreground">
              Select a stage to configure
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

function StageConfig({ stageId }: { stageId: number }) {
  const { data: fields, isLoading: isLoadingFields } = useListStageFields(stageId, { query: { enabled: !!stageId, queryKey: getListStageFieldsQueryKey(stageId) } });
  const { data: vendors, isLoading: isLoadingVendors } = useListStageVendors(stageId, { query: { enabled: !!stageId, queryKey: getListStageVendorsQueryKey(stageId) } });
  
  const queryClient = useQueryClient();
  const { toast } = useToast();

  const [isFieldOpen, setIsFieldOpen] = useState(false);
  const [fieldName, setFieldName] = useState("");
  const [fieldLabel, setFieldLabel] = useState("");
  const [fieldType, setFieldType] = useState("text");
  const [isRequired, setIsRequired] = useState(false);

  const addField = useAddStageField({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getListStageFieldsQueryKey(stageId) });
        toast({ title: "Field added" });
        setIsFieldOpen(false);
        setFieldName("");
        setFieldLabel("");
      }
    }
  });

  const handleAddField = (e: React.FormEvent) => {
    e.preventDefault();
    addField.mutate({ id: stageId, data: { fieldName, fieldLabel, fieldType: fieldType as any, isRequired } });
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-lg">Dynamic Fields</CardTitle>
          <Dialog open={isFieldOpen} onOpenChange={setIsFieldOpen}>
            <DialogTrigger asChild>
              <Button size="sm">Add Field</Button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Add Stage Field</DialogTitle>
              </DialogHeader>
              <form onSubmit={handleAddField} className="space-y-4">
                <div>
                  <label className="text-sm font-medium">Field Key (internal)</label>
                  <Input value={fieldName} onChange={e => setFieldName(e.target.value)} required placeholder="e.g. ph_value" />
                </div>
                <div>
                  <label className="text-sm font-medium">Label (display)</label>
                  <Input value={fieldLabel} onChange={e => setFieldLabel(e.target.value)} required placeholder="e.g. pH Value" />
                </div>
                <div>
                  <label className="text-sm font-medium">Type</label>
                  <Select value={fieldType} onValueChange={setFieldType}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="text">Text</SelectItem>
                      <SelectItem value="number">Number</SelectItem>
                      <SelectItem value="date">Date</SelectItem>
                      <SelectItem value="boolean">Boolean</SelectItem>
                      <SelectItem value="textarea">Textarea</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex items-center gap-2 pt-2">
                  <Switch checked={isRequired} onCheckedChange={setIsRequired} id="required" />
                  <label htmlFor="required" className="text-sm font-medium">Required field</label>
                </div>
                <Button type="submit" className="w-full" disabled={addField.isPending}>Add Field</Button>
              </form>
            </DialogContent>
          </Dialog>
        </CardHeader>
        <CardContent className="p-0">
          <table className="w-full text-sm text-left">
            <thead className="bg-muted/50 font-medium text-muted-foreground">
              <tr>
                <th className="p-4">Label</th>
                <th className="p-4">Key</th>
                <th className="p-4">Type</th>
                <th className="p-4">Required</th>
              </tr>
            </thead>
            <tbody>
              {isLoadingFields ? (
                <tr><td colSpan={4} className="p-4 text-center text-muted-foreground">Loading...</td></tr>
              ) : fields?.length === 0 ? (
                <tr><td colSpan={4} className="p-4 text-center text-muted-foreground">No fields configured</td></tr>
              ) : (
                fields?.map(field => (
                  <tr key={field.id} className="border-t">
                    <td className="p-4 font-medium">{field.fieldLabel}</td>
                    <td className="p-4 font-mono text-xs text-muted-foreground">{field.fieldName}</td>
                    <td className="p-4"><Badge variant="outline">{field.fieldType}</Badge></td>
                    <td className="p-4">{field.isRequired ? "Yes" : "No"}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <CardTitle className="text-lg">Assignable Vendors</CardTitle>
          <Button size="sm" variant="outline">Manage Vendors</Button>
        </CardHeader>
        <CardContent className="p-0">
          <table className="w-full text-sm text-left">
            <thead className="bg-muted/50 font-medium text-muted-foreground">
              <tr>
                <th className="p-4">Vendor Name</th>
                <th className="p-4">Status</th>
              </tr>
            </thead>
            <tbody>
              {isLoadingVendors ? (
                <tr><td colSpan={2} className="p-4 text-center text-muted-foreground">Loading...</td></tr>
              ) : vendors?.length === 0 ? (
                <tr><td colSpan={2} className="p-4 text-center text-muted-foreground">No vendors assigned</td></tr>
              ) : (
                vendors?.map(vendor => (
                  <tr key={vendor.id} className="border-t">
                    <td className="p-4 font-medium">{vendor.vendorName}</td>
                    <td className="p-4">
                      {vendor.isActive ? <Badge variant="default" className="bg-green-600">Active</Badge> : <Badge variant="destructive">Inactive</Badge>}
                    </td>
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