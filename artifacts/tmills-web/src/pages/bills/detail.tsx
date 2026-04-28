import { useMemo, useState } from "react";
import {
  useGetBill,
  useUpdateStage,
  useActStage,
  useListStageVendors,
  useListStageMaster,
  getGetBillQueryKey,
  getListStageVendorsQueryKey,
} from "@workspace/api-client-react";
import { useParams } from "wouter";
import { format } from "date-fns";
import { useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/lib/auth-context";

type ActionKind = "approve" | "return" | "suggest" | "submit";

export default function BillDetail() {
  const { id } = useParams<{ id: string }>();
  const { data: bill, isLoading } = useGetBill(Number(id), {
    query: { enabled: !!id, queryKey: getGetBillQueryKey(Number(id)) },
  });
  const { role } = useAuth();

  if (isLoading) {
    return <div className="p-6 text-center text-muted-foreground">Loading bill details...</div>;
  }

  if (!bill) {
    return <div className="p-6 text-center text-muted-foreground">Bill not found</div>;
  }

  return (
    <div className="space-y-6 max-w-5xl mx-auto">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-2xl font-bold tracking-tight flex items-center gap-3">
            Bill <span className="font-mono text-primary">{bill.billNumber}</span>
            <Badge variant={bill.status === "completed" ? "default" : "secondary"}>
              {bill.status.replace("_", " ").toUpperCase()}
            </Badge>
          </h2>
          <p className="text-muted-foreground mt-1">
            Created by {bill.createdBy} on {format(new Date(bill.createdAt), "PPP")}
          </p>
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-3">
        <div className="md:col-span-1 space-y-6">
          <Card>
            <CardHeader>
              <CardTitle className="text-lg">Bill Overview</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div>
                <div className="text-sm font-medium text-muted-foreground">Material Type</div>
                <div className="font-medium">{bill.materialType}</div>
              </div>
              <div>
                <div className="text-sm font-medium text-muted-foreground">Total Quantity</div>
                <div className="font-medium">{bill.totalQuantity || "-"}</div>
              </div>
              <div>
                <div className="text-sm font-medium text-muted-foreground">Total Estimate</div>
                <div className="font-medium">
                  {bill.totalEstimate ? `₹${bill.totalEstimate}` : "-"}
                </div>
              </div>
              {bill.notes && (
                <div>
                  <div className="text-sm font-medium text-muted-foreground">Notes</div>
                  <div className="text-sm bg-muted/50 p-2 rounded-md mt-1">{bill.notes}</div>
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="md:col-span-2 space-y-6">
          <h3 className="text-xl font-semibold border-b pb-2">Production Timeline</h3>
          <div className="space-y-6">
            {bill.stages.map((stage, index) => {
              const isCurrent = index === bill.stages.length - 1 && bill.status !== "completed";
              return (
                <StageCard
                  key={stage.id}
                  stage={stage}
                  isCurrent={isCurrent}
                  role={role}
                  billId={bill.id}
                />
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}

function StageCard({
  stage,
  isCurrent,
  role,
  billId,
}: {
  stage: any;
  isCurrent: boolean;
  role: string | null;
  billId: number;
}) {
  const queryClient = useQueryClient();
  const { toast } = useToast();
  const [values, setValues] = useState<any>(stage.valuesJson || {});
  const [comments, setComments] = useState("");
  const [nextVendorId, setNextVendorId] = useState<string>("");
  const [suggestedVendorId, setSuggestedVendorId] = useState<string>("");

  const stageName = (stage.stageMaster?.name || "").toLowerCase();
  const isAlampattiOwner = role === "alampatti" && stageName === "dyeing";
  const isTmillsOwner =
    role === "tmills" && (stageName === "washing" || stageName === "quilting");
  const isAdmin = role === "superadmin" || role === "admin";

  const canEditFields = isCurrent && (isAlampattiOwner || isTmillsOwner || isAdmin);
  const canSubmit = isCurrent && (isAlampattiOwner || isAdmin);
  const canApprove = isCurrent && (isTmillsOwner || isAdmin);

  const { data: stageMasters } = useListStageMaster();
  const orderedMasters = useMemo(
    () =>
      [...(stageMasters || [])].sort(
        (a: any, b: any) => (a.defaultOrder ?? 0) - (b.defaultOrder ?? 0),
      ),
    [stageMasters],
  );
  const currentMasterIdx = orderedMasters.findIndex(
    (m: any) => m.id === stage.stageMasterId,
  );
  const nextMaster =
    currentMasterIdx >= 0 ? orderedMasters[currentMasterIdx + 1] : undefined;
  const isFinalStage = !nextMaster;

  const { data: nextStageVendors } = useListStageVendors(nextMaster?.id ?? 0, {
    query: {
      enabled: !!nextMaster?.id && canApprove,
      queryKey: nextMaster?.id ? getListStageVendorsQueryKey(nextMaster.id) : ["disabled"],
    },
  });
  const { data: thisStageVendors } = useListStageVendors(stage.stageMasterId, {
    query: {
      enabled: !!stage.stageMasterId && canApprove,
      queryKey: getListStageVendorsQueryKey(stage.stageMasterId),
    },
  });

  const updateStage = useUpdateStage({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetBillQueryKey(billId) });
        toast({ title: "Stage updated" });
      },
      onError: (err: any) => {
        toast({
          title: "Update failed",
          description: err?.message || "Could not save stage data",
          variant: "destructive",
        });
      },
    },
  });

  const actStage = useActStage({
    mutation: {
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: getGetBillQueryKey(billId) });
        setComments("");
        setNextVendorId("");
        setSuggestedVendorId("");
        toast({ title: "Action submitted" });
      },
      onError: (err: any) => {
        toast({
          title: "Action failed",
          description: err?.message || "Could not submit action",
          variant: "destructive",
        });
      },
    },
  });

  const handleSave = () => {
    updateStage.mutate({ id: stage.id, data: { valuesJson: values } });
  };

  const handleAction = (action: ActionKind) => {
    if ((action === "return" || action === "suggest") && comments.trim().length === 0) {
      toast({
        title: "Comments required",
        description: `Please enter a reason for ${action}.`,
        variant: "destructive",
      });
      return;
    }
    if (action === "approve" && !isFinalStage && !nextVendorId) {
      toast({
        title: "Next vendor required",
        description: "Pick a vendor for the next stage before approving.",
        variant: "destructive",
      });
      return;
    }
    if (action === "suggest" && !suggestedVendorId) {
      toast({
        title: "Vendor required",
        description: "Pick a vendor to suggest.",
        variant: "destructive",
      });
      return;
    }

    const data: any = { action };
    if (comments.trim().length > 0) data.comments = comments.trim();
    if (action === "approve" && nextVendorId) data.nextVendorId = Number(nextVendorId);
    if (action === "suggest" && suggestedVendorId)
      data.suggestedVendorId = Number(suggestedVendorId);
    actStage.mutate({ id: stage.id, data });
  };

  return (
    <Card className={isCurrent ? "border-primary shadow-md relative overflow-hidden" : "opacity-80"}>
      {isCurrent && <div className="absolute left-0 top-0 bottom-0 w-1 bg-primary"></div>}
      <CardHeader className="py-4">
        <div className="flex items-center justify-between">
          <CardTitle className="text-lg flex items-center gap-2">
            <div className="bg-primary/10 text-primary w-6 h-6 rounded-full flex items-center justify-center text-xs font-bold">
              {stage.stageOrder}
            </div>
            {stage.stageMaster?.name}
          </CardTitle>
          <Badge
            variant={
              stage.status === "approved" || stage.status === "completed"
                ? "default"
                : stage.status === "returned"
                  ? "destructive"
                  : "secondary"
            }
          >
            {stage.status.replace("_", " ").toUpperCase()}
          </Badge>
        </div>
      </CardHeader>
      <CardContent className="py-4 pt-0 space-y-4">
        <div className="grid grid-cols-2 gap-4 text-sm bg-muted/30 p-3 rounded-lg">
          <div>
            <span className="text-muted-foreground block text-xs uppercase tracking-wider mb-1">
              Vendor
            </span>
            <span className="font-medium">{stage.assignedVendor?.name || "-"}</span>
          </div>
          <div>
            <span className="text-muted-foreground block text-xs uppercase tracking-wider mb-1">
              Last Updated
            </span>
            <span className="font-medium">{format(new Date(stage.updatedAt), "PPp")}</span>
          </div>
        </div>

        {stage.fields && stage.fields.length > 0 && (
          <div className="space-y-3 pt-2">
            <h4 className="text-sm font-semibold">Stage Data</h4>
            <div className="grid gap-3">
              {stage.fields.map((field: any) => (
                <div key={field.id} className="grid grid-cols-3 items-center gap-4">
                  <label className="text-sm text-muted-foreground col-span-1">
                    {field.fieldLabel}
                  </label>
                  <div className="col-span-2">
                    {canEditFields ? (
                      field.fieldType === "textarea" ? (
                        <Textarea
                          value={values[field.fieldName] || ""}
                          onChange={(e) =>
                            setValues({ ...values, [field.fieldName]: e.target.value })
                          }
                          rows={2}
                        />
                      ) : (
                        <Input
                          type={field.fieldType === "number" ? "number" : "text"}
                          value={values[field.fieldName] || ""}
                          onChange={(e) =>
                            setValues({ ...values, [field.fieldName]: e.target.value })
                          }
                        />
                      )
                    ) : (
                      <span className="font-medium">
                        {String(values[field.fieldName] || "-")}
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
            {canEditFields && (
              <div className="flex justify-end pt-2">
                <Button size="sm" onClick={handleSave} disabled={updateStage.isPending}>
                  Save Data
                </Button>
              </div>
            )}
          </div>
        )}

        {(canSubmit || canApprove) && (
          <div className="pt-2 space-y-3">
            <div>
              <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                Comments {canApprove && <span className="text-muted-foreground/70">(required for return / suggest)</span>}
              </label>
              <Textarea
                value={comments}
                onChange={(e) => setComments(e.target.value)}
                placeholder="Add a note for the next reviewer..."
                rows={2}
                className="mt-1"
              />
            </div>

            {canApprove && !isFinalStage && (
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Next stage vendor ({nextMaster?.name})
                </label>
                <Select value={nextVendorId} onValueChange={setNextVendorId}>
                  <SelectTrigger className="mt-1">
                    <SelectValue placeholder="Select vendor for next stage" />
                  </SelectTrigger>
                  <SelectContent>
                    {(nextStageVendors || [])
                      .filter((v: any) => v.isActive)
                      .map((v: any) => (
                        <SelectItem key={v.vendorId} value={String(v.vendorId)}>
                          {v.vendorName}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {canApprove && (
              <div>
                <label className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
                  Suggested vendor (for current stage, optional)
                </label>
                <Select value={suggestedVendorId} onValueChange={setSuggestedVendorId}>
                  <SelectTrigger className="mt-1">
                    <SelectValue placeholder="Pick a vendor to suggest" />
                  </SelectTrigger>
                  <SelectContent>
                    {(thisStageVendors || [])
                      .filter((v: any) => v.isActive)
                      .map((v: any) => (
                        <SelectItem key={v.vendorId} value={String(v.vendorId)}>
                          {v.vendorName}
                        </SelectItem>
                      ))}
                  </SelectContent>
                </Select>
              </div>
            )}
          </div>
        )}
      </CardContent>

      {(canSubmit || canApprove) && (
        <CardFooter className="bg-muted/20 border-t flex items-center justify-between py-3 flex-wrap gap-2">
          <div className="text-sm text-muted-foreground">Actions</div>
          <div className="flex gap-2 flex-wrap">
            {canSubmit && (
              <Button
                size="sm"
                onClick={() => handleAction("submit")}
                disabled={actStage.isPending}
              >
                Submit for Review
              </Button>
            )}
            {canApprove && (
              <>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleAction("return")}
                  disabled={actStage.isPending}
                >
                  Return
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => handleAction("suggest")}
                  disabled={actStage.isPending}
                >
                  Suggest Vendor
                </Button>
                <Button
                  size="sm"
                  onClick={() => handleAction("approve")}
                  disabled={actStage.isPending}
                >
                  {isFinalStage ? "Approve & Complete" : "Approve & Advance"}
                </Button>
              </>
            )}
          </div>
        </CardFooter>
      )}
    </Card>
  );
}
