import { useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ClipboardList, Plus, ShieldOff } from "lucide-react";
import { toast } from "sonner";

import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth-context";
import {
  RESERVATION_STATUS_LABELS,
  formatDateTime,
  opsTone,
  toLocalInputValue,
  type Reservation,
  type ReservationStatus,
} from "@/lib/operations";
import type { DiningTable } from "@/lib/pos";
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
import { Textarea } from "@/components/ui/textarea";
import { PageHeader } from "@/components/page-header";
import { EmptyState } from "@/components/empty-state";

const NEXT_STATUS: Partial<Record<ReservationStatus, ReservationStatus[]>> = {
  BOOKED: ["SEATED", "CANCELLED", "NO_SHOW"],
  SEATED: ["COMPLETED"],
};

export const Route = createFileRoute("/_authenticated/reservations")({
  head: () => ({
    meta: [
      { title: "Reservations — Synexus RMS" },
      {
        name: "description",
        content:
          "Take table bookings with covers and timing, seat guests onto the floor plan and track no-shows.",
      },
      { property: "og:title", content: "Reservations — Synexus RMS" },
      {
        property: "og:description",
        content: "Table bookings with covers, timing, seating and no-show tracking.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: ReservationsPage,
});

function ReservationsPage() {
  const { can, isAdmin, company, profile, branches, user } = useAuth();
  const queryClient = useQueryClient();

  const canView = isAdmin || can("reservation.view");
  const canCreate = isAdmin || can("reservation.create");
  const canUpdate = isAdmin || can("reservation.update");
  const branchId = profile?.default_branch_id ?? branches[0]?.id ?? null;

  const tablesQuery = useQuery({
    queryKey: ["dining-tables", "reservations"],
    queryFn: async (): Promise<DiningTable[]> => {
      const { data, error } = await supabase
        .from("dining_tables")
        .select("*")
        .eq("is_active", true)
        .order("area")
        .order("code");
      if (error) throw error;
      return data ?? [];
    },
    enabled: canView,
  });

  const reservationsQuery = useQuery({
    queryKey: ["reservations"],
    queryFn: async (): Promise<Reservation[]> => {
      const { data, error } = await supabase
        .from("reservations")
        .select("*")
        .order("reserved_for", { ascending: true })
        .limit(200);
      if (error) throw error;
      return data ?? [];
    },
    enabled: canView,
  });

  const createReservation = useMutation({
    mutationFn: async (input: {
      guest_name: string;
      guest_phone: string;
      party_size: number;
      reserved_for: string;
      table_id: string | null;
      notes: string;
    }) => {
      if (!company?.id) throw new Error("No company context");
      if (!branchId) throw new Error("No branch assigned to your profile");
      const { error } = await supabase.from("reservations").insert({
        company_id: company.id,
        branch_id: branchId,
        guest_name: input.guest_name,
        guest_phone: input.guest_phone || null,
        party_size: input.party_size,
        reserved_for: new Date(input.reserved_for).toISOString(),
        table_id: input.table_id,
        notes: input.notes || null,
        created_by: user?.id ?? null,
      });
      if (error) throw error;
    },
    onSuccess: () => {
      toast.success("Reservation booked");
      void queryClient.invalidateQueries({ queryKey: ["reservations"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  const updateStatus = useMutation({
    mutationFn: async (input: {
      reservation: Reservation;
      status: ReservationStatus;
    }) => {
      const { error } = await supabase
        .from("reservations")
        .update({ status: input.status })
        .eq("id", input.reservation.id);
      if (error) throw error;

      if (input.reservation.table_id) {
        if (input.status === "SEATED") {
          await supabase
            .from("dining_tables")
            .update({ status: "SEATED" })
            .eq("id", input.reservation.table_id);
        } else if (input.status === "CANCELLED" || input.status === "NO_SHOW") {
          await supabase
            .from("dining_tables")
            .update({ status: "FREE" })
            .eq("id", input.reservation.table_id)
            .eq("status", "RESERVED");
        }
      }
    },
    onSuccess: () => {
      toast.success("Reservation updated");
      void queryClient.invalidateQueries({ queryKey: ["reservations"] });
      void queryClient.invalidateQueries({ queryKey: ["dining-tables"] });
    },
    onError: (error: Error) => toast.error(error.message),
  });

  if (!canView) {
    return (
      <EmptyState
        icon={ShieldOff}
        title="You can't view reservations"
        body="Your roles don't include the reservation.view permission."
      />
    );
  }

  const tables = tablesQuery.data ?? [];
  const reservations = reservationsQuery.data ?? [];
  const tableLabel = (id: string | null) => {
    if (!id) return "Unassigned";
    const table = tables.find((entry) => entry.id === id);
    return table ? `${table.area} · ${table.code}` : "Table";
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <PageHeader
        icon={ClipboardList}
        title="Reservations"
        subtitle="Seating a booking flips its table to Seated on the live floor plan."
        action={
          canCreate ? (
            <ReservationDialog
              tables={tables}
              pending={createReservation.isPending}
              onSubmit={(payload) => createReservation.mutate(payload)}
            />
          ) : undefined
        }
      />

      {reservationsQuery.isLoading ? (
        <Skeleton className="h-52 w-full" />
      ) : reservations.length === 0 ? (
        <EmptyState
          icon={ClipboardList}
          title="No reservations booked"
          body="Take a booking with guest name, covers and time so the floor team can plan the service."
        />
      ) : (
        <div className="surface-card overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
              <tr>
                <th className="px-4 py-3 font-semibold">Guest</th>
                <th className="px-4 py-3 font-semibold">When</th>
                <th className="px-4 py-3 text-right font-semibold">Covers</th>
                <th className="px-4 py-3 font-semibold">Table</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {reservations.map((reservation) => (
                <tr key={reservation.id} className="border-b border-border/60 last:border-0">
                  <td className="px-4 py-3 font-medium">
                    {reservation.guest_name}
                    {reservation.guest_phone && (
                      <span className="block text-xs text-muted-foreground">
                        {reservation.guest_phone}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {formatDateTime(reservation.reserved_for)}
                  </td>
                  <td className="stat-tabular px-4 py-3 text-right">{reservation.party_size}</td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {tableLabel(reservation.table_id)}
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={cn(
                        "inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium",
                        opsTone(reservation.status),
                      )}
                    >
                      {RESERVATION_STATUS_LABELS[reservation.status]}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {canUpdate && (
                      <span className="flex flex-wrap justify-end gap-2">
                        {(NEXT_STATUS[reservation.status] ?? []).map((status) => (
                          <Button
                            key={status}
                            size="sm"
                            variant={status === "SEATED" || status === "COMPLETED" ? "outline" : "ghost"}
                            disabled={updateStatus.isPending}
                            onClick={() => updateStatus.mutate({ reservation, status })}
                          >
                            {RESERVATION_STATUS_LABELS[status]}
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
    </div>
  );
}

function ReservationDialog({
  tables,
  pending,
  onSubmit,
}: {
  tables: DiningTable[];
  pending: boolean;
  onSubmit: (payload: {
    guest_name: string;
    guest_phone: string;
    party_size: number;
    reserved_for: string;
    table_id: string | null;
    notes: string;
  }) => void;
}) {
  const [open, setOpen] = useState(false);
  const [guestName, setGuestName] = useState("");
  const [phone, setPhone] = useState("");
  const [partySize, setPartySize] = useState("2");
  const [when, setWhen] = useState(() => toLocalInputValue(new Date(Date.now() + 3600_000)));
  const [tableId, setTableId] = useState("none");
  const [notes, setNotes] = useState("");

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button>
          <Plus className="size-4" />
          New booking
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>New reservation</DialogTitle>
          <DialogDescription>Assign a table now or leave it for the host to decide.</DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (!guestName.trim()) {
              toast.error("Guest name is required");
              return;
            }
            const covers = Number(partySize);
            if (!covers || covers <= 0) {
              toast.error("Covers must be greater than zero");
              return;
            }
            if (!when) {
              toast.error("Pick a reservation time");
              return;
            }
            onSubmit({
              guest_name: guestName.trim(),
              guest_phone: phone.trim(),
              party_size: covers,
              reserved_for: when,
              table_id: tableId === "none" ? null : tableId,
              notes: notes.trim(),
            });
            setOpen(false);
            setGuestName("");
            setPhone("");
            setPartySize("2");
            setNotes("");
          }}
        >
          <div className="space-y-2">
            <Label htmlFor="res-name">Guest name</Label>
            <Input
              id="res-name"
              value={guestName}
              onChange={(event) => setGuestName(event.target.value)}
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="res-phone">Phone</Label>
              <Input id="res-phone" value={phone} onChange={(event) => setPhone(event.target.value)} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="res-covers">Covers</Label>
              <Input
                id="res-covers"
                type="number"
                min="1"
                value={partySize}
                onChange={(event) => setPartySize(event.target.value)}
              />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="res-when">Reserved for</Label>
            <Input
              id="res-when"
              type="datetime-local"
              value={when}
              onChange={(event) => setWhen(event.target.value)}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="res-table">Table</Label>
            <Select value={tableId} onValueChange={setTableId}>
              <SelectTrigger id="res-table">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">Unassigned</SelectItem>
                {tables.map((table) => (
                  <SelectItem key={table.id} value={table.id}>
                    {table.area} · {table.code} ({table.seats} seats)
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label htmlFor="res-notes">Notes</Label>
            <Textarea id="res-notes" value={notes} onChange={(event) => setNotes(event.target.value)} />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={pending}>
              Book table
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
