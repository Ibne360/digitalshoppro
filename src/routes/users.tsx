import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { changeBalance, getUsers, toggleBan } from "@/lib/admin.functions";
import { AdminShell } from "@/components/admin-shell";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";

export const Route = createFileRoute("/users")({
  head: () => ({
    meta: [
      { title: "Users — Telegram Store Console" },
      { name: "description", content: "Browse bot users, adjust wallet balances and ban accounts." },
      { property: "og:title", content: "Users — Telegram Store Console" },
      {
        property: "og:description",
        content: "Browse bot users, adjust wallet balances and ban accounts.",
      },
    ],
  }),
  component: UsersPage,
});

function UsersPage() {
  const [search, setSearch] = useState("");
  const fetchUsers = useServerFn(getUsers);
  const adjust = useServerFn(changeBalance);
  const ban = useServerFn(toggleBan);
  const qc = useQueryClient();

  const { data: users = [] } = useQuery({
    queryKey: ["users", search],
    queryFn: () => fetchUsers({ data: { search } }),
  });

  const adjustMutation = useMutation({
    mutationFn: (vars: { telegramId: number; amount: number }) =>
      adjust({ data: { telegramId: vars.telegramId, amount: vars.amount } }),
    onSuccess: () => {
      toast.success("Balance updated and user notified");
      qc.invalidateQueries({ queryKey: ["users"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const banMutation = useMutation({
    mutationFn: (vars: { telegramId: number; banned: boolean }) => ban({ data: vars }),
    onSuccess: () => {
      toast.success("User updated");
      qc.invalidateQueries({ queryKey: ["users"] });
    },
  });

  return (
    <AdminShell title="Users" description={`${users.length} bot users`}>
      <Input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Search by username or name…"
        className="mb-4 max-w-sm"
      />

      <Card className="panel p-0">
        <div className="divide-y divide-border">
          {users.length === 0 ? (
            <p className="px-5 py-8 text-sm text-muted-foreground">No users yet.</p>
          ) : (
            users.map((u: any) => (
              <div
                key={u.id}
                className="flex flex-wrap items-center justify-between gap-3 px-5 py-4"
              >
                <div className="min-w-0">
                  <p className="font-medium">
                    {u.first_name ?? "Unknown"}{" "}
                    <span className="text-muted-foreground">@{u.username ?? "—"}</span>
                    {u.is_banned ? (
                      <Badge className="ml-2 bg-destructive/15 text-destructive">banned</Badge>
                    ) : null}
                  </p>
                  <p className="font-mono text-xs text-muted-foreground">
                    ID {u.telegram_id} · ⭐ {u.points} pts · 🤝 {u.referral_count} refs
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-mono text-sm">{Number(u.balance).toFixed(2)}</span>
                  <BalanceControl
                    onSubmit={(amount) =>
                      adjustMutation.mutate({ telegramId: u.telegram_id, amount })
                    }
                  />
                  <Button
                    variant={u.is_banned ? "secondary" : "outline"}
                    size="sm"
                    onClick={() =>
                      banMutation.mutate({ telegramId: u.telegram_id, banned: !u.is_banned })
                    }
                  >
                    {u.is_banned ? "Unban" : "Ban"}
                  </Button>
                </div>
              </div>
            ))
          )}
        </div>
      </Card>
    </AdminShell>
  );
}

function BalanceControl({ onSubmit }: { onSubmit: (amount: number) => void }) {
  const [value, setValue] = useState("");
  return (
    <div className="flex items-center gap-1">
      <Input
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="+/- amount"
        className="h-9 w-28"
      />
      <Button
        size="sm"
        onClick={() => {
          const amount = parseFloat(value);
          if (!amount) return;
          onSubmit(amount);
          setValue("");
        }}
      >
        Apply
      </Button>
    </div>
  );
}
