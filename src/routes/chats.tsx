import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { getChatMessages, getChats, sendChatMessage } from "@/lib/admin.functions";
import { AdminShell } from "@/components/admin-shell";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";

export const Route = createFileRoute("/chats")({
  head: () => ({
    meta: [
      { title: "Chats — Telegram Store Console" },
      { name: "description", content: "Read bot conversations and reply to users directly." },
      { property: "og:title", content: "Chats — Telegram Store Console" },
      {
        property: "og:description",
        content: "Read bot conversations and reply to users directly.",
      },
    ],
  }),
  component: ChatsPage,
});

function ChatsPage() {
  const fetchChats = useServerFn(getChats);
  const fetchMessages = useServerFn(getChatMessages);
  const send = useServerFn(sendChatMessage);
  const qc = useQueryClient();
  const [active, setActive] = useState<number | null>(null);
  const [draft, setDraft] = useState("");

  const { data: chats = [] } = useQuery({ queryKey: ["chats"], queryFn: () => fetchChats() });

  const { data: messages = [] } = useQuery({
    queryKey: ["chat", active],
    queryFn: () => fetchMessages({ data: { telegramId: active! } }),
    enabled: active !== null,
    refetchInterval: 10000,
  });

  const sendMutation = useMutation({
    mutationFn: () => send({ data: { telegramId: active!, text: draft } }),
    onSuccess: () => {
      setDraft("");
      qc.invalidateQueries({ queryKey: ["chat", active] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <AdminShell title="Chats" description="Every conversation your bot has had.">
      <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
        <Card className="panel h-fit max-h-[70vh] overflow-y-auto p-0">
          <div className="divide-y divide-border">
            {chats.length === 0 ? (
              <p className="px-4 py-6 text-sm text-muted-foreground">No conversations yet.</p>
            ) : (
              chats.map((c: any) => (
                <button
                  key={c.telegram_id}
                  onClick={() => setActive(c.telegram_id)}
                  className={`w-full px-4 py-3 text-left text-sm transition-colors ${
                    active === c.telegram_id ? "bg-secondary" : "hover:bg-secondary/60"
                  }`}
                >
                  <p className="font-medium">{c.first_name ?? "Unknown"}</p>
                  <p className="text-xs text-muted-foreground">@{c.username ?? c.telegram_id}</p>
                </button>
              ))
            )}
          </div>
        </Card>

        <Card className="panel flex min-h-[60vh] flex-col p-0">
          {active === null ? (
            <p className="m-auto text-sm text-muted-foreground">Select a conversation.</p>
          ) : (
            <>
              <div className="flex-1 space-y-2 overflow-y-auto p-4">
                {messages.map((m: any) => (
                  <div
                    key={m.id}
                    className={`max-w-[80%] rounded-xl px-3 py-2 text-sm whitespace-pre-wrap ${
                      m.direction === "in"
                        ? "bg-secondary"
                        : "ml-auto bg-primary/15 text-foreground"
                    }`}
                  >
                    {m.text}
                    <span className="mt-1 block text-[10px] text-muted-foreground">
                      {new Date(m.created_at).toLocaleTimeString()}
                    </span>
                  </div>
                ))}
              </div>
              <div className="flex items-end gap-2 border-t border-border p-3">
                <Textarea
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Write a reply…"
                  rows={2}
                />
                <Button
                  onClick={() => sendMutation.mutate()}
                  disabled={!draft.trim() || sendMutation.isPending}
                >
                  Send
                </Button>
              </div>
            </>
          )}
        </Card>
      </div>
    </AdminShell>
  );
}
