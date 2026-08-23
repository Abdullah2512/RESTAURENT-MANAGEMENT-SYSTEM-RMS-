import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Bike, Plus, ShieldOff, Truck } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import { formatMoney } from "@/lib/inventory";
import {
  DELIVERY_STATUS_LABELS,
  formatDateTime,
  opsTone,
  type DeliveryAssignment,
  type DeliveryRider,
  type DeliveryStatus,
} from "@/lib/operations";
import type { Order } from "@/lib/pos";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";

const NEXT_DELIVERY: Partial<Record<DeliveryStatus, DeliveryStatus[]>> = {
  ASSIGNED: ["PICKED_UP", "FAILED"],
  PICKED_UP: ["DELIVERED", "FAILED"],
};

export const Route = createFileRoute("/_authenticated/delivery")({
  head: () => ({
    meta: [
      { title: "Delivery & Dispatch — Synexus RMS" },
      {
        name: "description",
        content:
          "Manage delivery riders, dispatch takeaway and delivery orders, and track every drop from pickup to delivered.",
      },
      { property: "og:title", content: "Delivery & Dispatch — Synexus RMS" },
      {
        property: "og:description",
        content: "Rider roster, order dispatch and live delivery status tracking.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: DeliveryPage,
});

function DeliveryPage() {
  const { can, isAdmin, company, profile, branches, user } = useAuth();
  const queryClient = useQueryClient();

  const canView = isAdmin || can("delivery_order.view");
  const canManage = isAdmin || can("delivery_order.create") || can("delivery_order.update");
  const branchId = profile?.default_branch_id ?? branches[0]?.id ?? null;

  const ridersQuery = useQuery({
    queryKey: ["delivery-riders"],
    queryFn: async (): Promise<DeliveryRider[]> => {
      const { data, error } = await supabase.from("delivery_riders").select("*").order("name");
      if (error) throw error;
      return data ?? [];
    },
    enabled: canView,
  });

  const ordersQuery = useQuery({
    queryKey: ["delivery-orders"],
    queryFn: async (): Promise<Order[]> => {
      const { data, error } = await supabase
        .from("orders")
        .select("*")
        .eq("order_type", "DELIVERY")
        .order("created_at", { ascending: false })
        .limit(100);
      if (error) throw error;
      return data ?? [];
    },
    enabled: canView,
  });

  const assignmentsQuery = useQuery({
    queryKey: ["delivery-assignments"],
    queryFn: async (): Promise<DeliveryAssignment[]> => {
      const { data, error } = await supabase
        .from("delivery_assignments")
        .select("*")
        .order("assigned_at", { ascending: false })
        .limit(200);
      if (error) throw error;
      return data ?? [];
    },
    enabled: canView,
  });

  const createRider = useMutation({
    mutationFn: async (input: { name: string; phone: string; vehicle: string }) => {
      if (!company?.id) throw new Error("No company context");
      const { error } = await supabase.from("delivery_riders").insert({
        company_id: company.id,
        branch_id: branchId,
        name: input.name,
        phone: input.phone || null,
        vehicle: input.vehicle || null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Rider added");
      void queryClient.invalidateQueries({ queryKey: ["delivery-riders"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const toggleRider = useMutation({
    mutationFn: async (input: { id: string; is_active: boolean }) => {
      const { error } = await supabase
        .from("delivery_riders")
        .update({ is_active: input.is_active })
        .eq("id", input.id);
      if (error) throw error;
    },
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ["delivery-riders"] }),
    onError: (error: Error) => toast.error(error.message),
  });

  const createAssignment = useMutation({
    mutationFn: async (input: {
      order_id: string;
      rider_id: string | null;
      delivery_fee: number;
      address: string;
      notes: string;
    }) => {
      if (!company?.id) throw new Error("No company context");
      if (!branchId) throw new Error("No branch assigned to your profile");
      const { error } = await supabase.from("delivery_assignments").insert({
        company_id: company.id,
        branch_id: branchId,
        order_id: input.order_id,
        rider_id: input.rider_id,
        delivery_fee: input.delivery_fee,
        address: input.address || null,
        notes: input.notes || null,
        created_by: user?.id ?? null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Order dispatched");
      void queryClient.invalidateQueries({ queryKey: ["delivery-assignments"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const advance = useMutation({
    mutationFn: async (input: { id: string; status: DeliveryStatus }) => {
      const stamps: Record<string, string> = {};
      if (input.status === "PICKED_UP") stamps["picked_up_at"] = new Date().toISOString();
      if (input.status === "DELIVERED") stamps["delivered_at"] = new Date().toISOString();

      const { error } = await supabase
        .from("delivery_assignments")
        .update({ status: input.status, ...stamps })
        .eq("id", input.id);
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Delivery updated");
      void queryClient.invalidateQueries({ queryKey: ["delivery-assignments"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  if (!canView) {
    return (
      <EmptyState
        icon={ShieldOff}
        title="You can't view delivery"
        body="Your roles don't include the delivery_order.view permission."
      />
    );
  }

  const riders = ridersQuery.data ?? [];
  const orders = ordersQuery.data ?? [];
  const assignments = assignmentsQuery.data ?? [];
  const assignedOrderIds = new Set(assignments.map((entry) => entry.order_id));
  const dispatchable = orders.filter((order) => !assignedOrderIds.has(order.id));
  const riderName = (id: string | null) =>
    id ? (riders.find((rider) => rider.id === id)?.name ?? "Rider") : "Unassigned";
  const orderNumber = (id: string) =>
    orders.find((order) => order.id === id)?.order_number ?? "Order";

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <PageHeader
        icon={Truck}
        title="Delivery & Dispatch"
        subtitle="Assign delivery orders to riders and follow each drop through pickup and delivery."
        action={
          canManage ? (
            <DispatchDialog
              orders={dispatchable}
              riders={riders.filter((rider) => rider.is_active)}
              pending={createAssignment.isPending}
              onSubmit={(payload) => createAssignment.mutate(payload)}
            />
          ) : undefined
        }
      />

      <Tabs defaultValue="dispatch">
        <TabsList className="w-full justify-start overflow-x-auto">
          <TabsTrigger value="dispatch">Dispatch board</TabsTrigger>
          <TabsTrigger value="riders">Riders</TabsTrigger>
        </TabsList>

        <TabsContent value="dispatch" className="mt-4">
          {assignmentsQuery.isLoading ? (
            <Skeleton className="h-52 w-full" />
          ) : assignments.length === 0 ? (
            <EmptyState
              icon={Truck}
              title="Nothing on the road"
              body="Dispatch a delivery order to a rider to start tracking it here."
            />
          ) : (
            <div className="surface-card overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-4 py-3 font-semibold">Order</th>
                    <th className="px-4 py-3 font-semibold">Rider</th>
                    <th className="px-4 py-3 font-semibold">Address</th>
                    <th className="px-4 py-3 text-right font-semibold">Fee</th>
                    <th className="px-4 py-3 font-semibold">Assigned</th>
                    <th className="px-4 py-3 font-semibold">Status</th>
                    <th className="px-4 py-3" />
                  </tr>
                </thead>
                <tbody>
                  {assignments.map((assignment) => (
                    <tr key={assignment.id} className="border-b border-border/60 last:border-0">
                      <td className="px-4 py-3 font-medium">{orderNumber(assignment.order_id)}</td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {riderName(assignment.rider_id)}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {assignment.address ?? "—"}
                      </td>
                      <td className="stat-tabular px-4 py-3 text-right">
                        {formatMoney(assignment.delivery_fee)}
                      </td>
                      <td className="px-4 py-3 text-muted-foreground">
                        {formatDateTime(assignment.assigned_at)}
                      </td>
                      <td className="px-4 py-3">
                        <span
                          className={cn(
                            "inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium",
                            opsTone(assignment.status),
                          )}
                        >
                          {DELIVERY_STATUS_LABELS[assignment.status]}
                        </span>
                      </td>
                      <td className="px-4 py-3">
                        {canManage && (
                          <span className="flex flex-wrap justify-end gap-2">
                            {(NEXT_DELIVERY[assignment.status] ?? []).map((status) => (
                              <Button
                                key={status}
                                size="sm"
                                variant={status === "FAILED" ? "ghost" : "outline"}
                                disabled={advance.isPending}
                                onClick={() => advance.mutate({ id: assignment.id, status })}
                              >
                                {DELIVERY_STATUS_LABELS[status]}
                              </Button>
                            ))}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </TabsContent>

        <TabsContent value="riders" className="mt-4 space-y-4">
          {canManage && (
            <RiderDialog
              pending={createRider.isPending}
              onSubmit={(payload) => createRider.mutate(payload)}
            />
          )}
          {ridersQuery.isLoading ? (
            <Skeleton className="h-40 w-full" />
          ) : riders.length === 0 ? (
            <EmptyState
              icon={Bike}
              title="No riders yet"
              body="Add your delivery riders so orders can be dispatched to them."
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2">
              {riders.map((rider) => (
                <div key={rider.id} className="surface-card flex items-center justify-between p-4">
                  <div className="min-w-0">
                    <p className="truncate font-semibold">{rider.name}</p>
                    <p className="truncate text-xs text-muted-foreground">
                      {[rider.phone, rider.vehicle].filter(Boolean).join(" · ") || "No contact"}
                    </p>
                  </div>
                  {canManage && (
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={toggleRider.isPending}
                      onClick={() =>
                        toggleRider.mutate({ id: rider.id, is_active: !rider.is_active })
                      }
                    >
                      {rider.is_active ? "Set off-duty" : "Set on-duty"}
                    </Button>
                  )}
                </div>
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}

function DispatchDialog({
  orders,
  riders,
  pending,
  onSubmit,
}: {
  orders: Order[];
  riders: DeliveryRider[];
  pending: boolean;
  onSubmit: (payload: {
    order_id: string;
    rider_id: string | null;
    delivery_fee: number;
    address: string;
    notes: string;
  }) => void;
}) {
  const [open, setOpen] = useState(false);
  const [orderId, setOrderId] = useState("");
  const [riderId, setRiderId] = useState("none");
  const [fee, setFee] = useState("0");
  const [address, setAddress] = useState("");
  const [notes, setNotes] = useState("");

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="size-4" />
          Dispatch order
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Dispatch delivery order</DialogTitle>
          <DialogDescription>
            Only delivery orders that are not on the road yet are listed.
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!orderId) {
              toast.error("Pick a delivery order");
              return;
            }
            onSubmit({
              order_id: orderId,
              rider_id: riderId === "none" ? null : riderId,
              delivery_fee: Number(fee) || 0,
              address: address.trim(),
              notes: notes.trim(),
            });
            setOpen(false);
            setOrderId("");
            setAddress("");
            setNotes("");
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="dispatch-order">Order</Label>
            <Select value={orderId} onValueChange={setOrderId}>
              <SelectTrigger id="dispatch-order">
                <SelectValue placeholder="Select a delivery order" />
              </SelectTrigger>
              <SelectContent>
                {orders.map((order) => (
                  <SelectItem key={order.id} value={order.id}>
                    {order.order_number} · {order.customer_name ?? "Guest"}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {orders.length === 0 && (
              <p className="text-xs text-muted-foreground">
                No undispatched delivery orders. Create one from the POS terminal.
              </p>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="dispatch-rider">Rider</Label>
            <Select value={riderId} onValueChange={setRiderId}>
              <SelectTrigger id="dispatch-rider">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Unassigned</SelectItem>
                {riders.map((rider) => (
                  <SelectItem key={rider.id} value={rider.id}>
                    {rider.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="dispatch-fee">Delivery fee</Label>
            <Input
              id="dispatch-fee"
              type="number"
              min="0"
              step="0.01"
              value={fee}
              onChange={(event) => setFee(event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="dispatch-address">Address</Label>
            <Textarea
              id="dispatch-address"
              value={address}
              onChange={(event) => setAddress(event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="dispatch-notes">Notes</Label>
            <Input
              id="dispatch-notes"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              Dispatch
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function RiderDialog({
  pending,
  onSubmit,
}: {
  pending: boolean;
  onSubmit: (payload: { name: string; phone: string; vehicle: string }) => void;
}) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [vehicle, setVehicle] = useState("");

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline">
          <Plus className="size-4" />
          Add rider
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add rider</DialogTitle>
          <DialogDescription>Riders on duty can be assigned to delivery orders.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!name.trim()) {
              toast.error("Rider name is required");
              return;
            }
            onSubmit({ name: name.trim(), phone: phone.trim(), vehicle: vehicle.trim() });
            setOpen(false);
            setName("");
            setPhone("");
            setVehicle("");
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="rider-name">Name</Label>
            <Input id="rider-name" value={name} onChange={(event) => setName(event.target.value)} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="rider-phone">Phone</Label>
            <Input
              id="rider-phone"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="rider-vehicle">Vehicle</Label>
            <Input
              id="rider-vehicle"
              value={vehicle}
              placeholder="Bike, car, scooter"
              onChange={(event) => setVehicle(event.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              Add rider
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
