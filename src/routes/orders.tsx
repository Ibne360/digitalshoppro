import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { approveTopup, getOrders, getPendingTopups } from "@/lib/admin.functions";
import { AdminShell } from "@/components/admin-shell";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

export const Route = createFileRoute("/orders")({
  head: () => ({
    meta: [
      { title: "Orders — Telegram Store Console" },
      { name: "description", content: "Review store orders and approve wallet top-up requests." },
      { property: "og:title", content: "Orders — Telegram Store Console" },
      {
        property: "og:description",
        content: "Review store orders and approve wallet top-up requests.",
      },
    ],
  }),
  component: OrdersPage,
});

function OrdersPage() {
  const fetchOrders = useServerFn(getOrders);
  const fetchTopups = useServerFn(getPendingTopups);
  const approve = useServerFn(approveTopup);
  const qc = useQueryClient();

  const { data: orders = [] } = useQuery({ queryKey: ["orders"], queryFn: () => fetchOrders() });
  const { data: topups = [] } = useQuery({ queryKey: ["topups"], queryFn: () => fetchTopups() });

  const approveMutation = useMutation({
    mutationFn: (id: string) => approve({ data: { id } }),
    onSuccess: () => {
      toast.success("Top-up approved and wallet credited");
      qc.invalidateQueries({ queryKey: ["topups"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <AdminShell title="Orders" description="Purchases and pending deposits.">
      <Card className="panel mb-6 p-0">
        <div className="border-b border-border px-5 py-4">
          <h2 className="text-base font-semibold">Pending top-ups</h2>
        </div>
        <div className="divide-y divide-border">
          {topups.length === 0 ? (
            <p className="px-5 py-6 text-sm text-muted-foreground">Nothing waiting for approval.</p>
          ) : (
            topups.map((t: any) => (
              <div key={t.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                <div>
                  <p className="font-medium font-mono">{Number(t.amount).toFixed(2)}</p>
                  <p className="text-xs text-muted-foreground">
                    ID {t.telegram_id} · {new Date(t.created_at).toLocaleString()}
                  </p>
                </div>
                <Button size="sm" onClick={() => approveMutation.mutate(t.id)}>
                  Approve
                </Button>
              </div>
            ))
          )}
        </div>
      </Card>

      <Card className="panel p-0">
        <div className="divide-y divide-border">
          {orders.length === 0 ? (
            <p className="px-5 py-8 text-sm text-muted-foreground">No orders yet.</p>
          ) : (
            orders.map((o: any) => (
              <div key={o.id} className="px-5 py-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-medium">
                      #{o.order_no} · {o.product_name} × {o.quantity}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      ID {o.telegram_id} · {new Date(o.created_at).toLocaleString()} ·{" "}
                      {o.payment_method}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-sm">{Number(o.total).toFixed(2)}</span>
                    <Badge
                      className={
                        o.status === "completed"
                          ? "bg-success/15 text-success"
                          : o.status === "preorder"
                            ? "bg-accent/15 text-accent"
                            : "bg-warning/15 text-warning"
                      }
                    >
                      {o.status}
                    </Badge>
                  </div>
                </div>
                {(o.delivered_codes ?? []).length > 0 ? (
                  <p className="mt-2 font-mono text-xs text-muted-foreground">
                    {(o.delivered_codes as string[]).join(" · ")}
                  </p>
                ) : null}
              </div>
            ))
          )}
        </div>
      </Card>
    </AdminShell>
  );
}
