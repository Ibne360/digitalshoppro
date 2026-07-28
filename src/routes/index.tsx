import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { getStats } from "@/lib/admin.functions";
import { AdminShell } from "@/components/admin-shell";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Dashboard — Telegram Store Console" },
      {
        name: "description",
        content: "Live stats for your Telegram store bot: users, orders, revenue and messages.",
      },
      { property: "og:title", content: "Dashboard — Telegram Store Console" },
      {
        property: "og:description",
        content: "Live stats for your Telegram store bot: users, orders, revenue and messages.",
      },
    ],
  }),
  component: Dashboard,
});

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <Card className="panel gap-1 p-5">
      <p className="text-xs tracking-wide text-muted-foreground uppercase">{label}</p>
      <p className="stat-value">{value}</p>
      {hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}
    </Card>
  );
}

function Dashboard() {
  const fetchStats = useServerFn(getStats);
  const { data, isLoading } = useQuery({
    queryKey: ["stats"],
    queryFn: () => fetchStats(),
    refetchInterval: 15000,
  });

  return (
    <AdminShell
      title="Dashboard"
      description="Everything happening inside your Telegram store."
      actions={
        <Badge className="bg-primary/15 text-primary">
          {isLoading ? "Syncing…" : "Live"}
        </Badge>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <Stat label="Users" value={String(data?.userCount ?? 0)} hint="Bot subscribers" />
        <Stat label="Orders" value={String(data?.orderCount ?? 0)} hint="All time" />
        <Stat
          label="Revenue"
          value={`${(data?.revenue ?? 0).toFixed(2)}`}
          hint="Completed orders"
        />
        <Stat
          label="Wallet held"
          value={`${(data?.walletHeld ?? 0).toFixed(2)}`}
          hint="User balances"
        />
      </div>

      <div className="mt-4 grid gap-4 sm:grid-cols-2">
        <Stat label="Messages logged" value={String(data?.messageCount ?? 0)} />
        <Stat label="Open tickets" value={String(data?.openTickets ?? 0)} />
      </div>

      <Card className="panel mt-6 p-0">
        <div className="border-b border-border px-5 py-4">
          <h2 className="text-base font-semibold">Recent orders</h2>
        </div>
        <div className="divide-y divide-border">
          {(data?.recentOrders ?? []).length === 0 ? (
            <p className="px-5 py-8 text-sm text-muted-foreground">No orders yet.</p>
          ) : (
            data!.recentOrders.map((o: any) => (
              <div key={o.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">
                <div>
                  <p className="font-medium">
                    #{o.order_no} · {o.product_name} × {o.quantity}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {new Date(o.created_at).toLocaleString()} · ID {o.telegram_id}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-mono">{Number(o.total).toFixed(2)}</p>
                  <Badge
                    className={
                      o.status === "completed"
                        ? "bg-success/15 text-success"
                        : "bg-warning/15 text-warning"
                    }
                  >
                    {o.status}
                  </Badge>
                </div>
              </div>
            ))
          )}
        </div>
      </Card>
    </AdminShell>
  );
}
