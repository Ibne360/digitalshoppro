import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { answerTicket, getTickets } from "@/lib/admin.functions";
import { AdminShell } from "@/components/admin-shell";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";

export const Route = createFileRoute("/support")({
  head: () => ({
    meta: [
      { title: "Support — Telegram Store Console" },
      { name: "description", content: "Answer support tickets raised by your Telegram bot users." },
      { property: "og:title", content: "Support — Telegram Store Console" },
      {
        property: "og:description",
        content: "Answer support tickets raised by your Telegram bot users.",
      },
    ],
  }),
  component: SupportPage,
});

function SupportPage() {
  const fetchTickets = useServerFn(getTickets);
  const reply = useServerFn(answerTicket);
  const qc = useQueryClient();

  const { data: tickets = [] } = useQuery({ queryKey: ["tickets"], queryFn: () => fetchTickets() });

  const mutation = useMutation({
    mutationFn: (vars: { id: string; reply: string }) => reply({ data: vars }),
    onSuccess: () => {
      toast.success("Reply sent to user");
      qc.invalidateQueries({ queryKey: ["tickets"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <AdminShell title="Support" description="Tickets created from the bot's support center.">
      <Card className="panel p-0">
        <div className="divide-y divide-border">
          {tickets.length === 0 ? (
            <p className="px-5 py-8 text-sm text-muted-foreground">No tickets yet.</p>
          ) : (
            tickets.map((t: any) => (
              <TicketRow
                key={t.id}
                ticket={t}
                onReply={(text) => mutation.mutate({ id: t.id, reply: text })}
              />
            ))
          )}
        </div>
      </Card>
    </AdminShell>
  );
}

function TicketRow({ ticket, onReply }: { ticket: any; onReply: (text: string) => void }) {
  const [text, setText] = useState("");
  return (
    <div className="px-5 py-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="font-medium">{ticket.topic}</p>
          <p className="text-xs text-muted-foreground">
            ID {ticket.telegram_id} · {new Date(ticket.created_at).toLocaleString()}
          </p>
        </div>
        <Badge
          className={
            ticket.status === "open" ? "bg-warning/15 text-warning" : "bg-success/15 text-success"
          }
        >
          {ticket.status}
        </Badge>
      </div>
      <p className="mt-2 text-sm whitespace-pre-wrap">{ticket.message}</p>
      {ticket.reply ? (
        <p className="mt-2 rounded-lg bg-secondary px-3 py-2 text-sm">↳ {ticket.reply}</p>
      ) : (
        <div className="mt-3 flex items-end gap-2">
          <Textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={2}
            placeholder="Reply to this ticket…"
          />
          <Button size="sm" disabled={!text.trim()} onClick={() => onReply(text)}>
            Reply
          </Button>
        </div>
      )}
    </div>
  );
}
