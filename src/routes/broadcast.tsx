import { createFileRoute } from "@tanstack/react-router";
import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { sendBroadcast } from "@/lib/admin.functions";
import { AdminShell } from "@/components/admin-shell";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";

export const Route = createFileRoute("/broadcast")({
  head: () => ({
    meta: [
      { title: "Broadcast — Telegram Store Console" },
      { name: "description", content: "Send an announcement to every user of your Telegram bot." },
      { property: "og:title", content: "Broadcast — Telegram Store Console" },
      {
        property: "og:description",
        content: "Send an announcement to every user of your Telegram bot.",
      },
    ],
  }),
  component: BroadcastPage,
});

function BroadcastPage() {
  const send = useServerFn(sendBroadcast);
  const [text, setText] = useState("");

  const mutation = useMutation({
    mutationFn: () => send({ data: { text } }),
    onSuccess: (res) => {
      toast.success(`Sent to ${res.sent} users (${res.failed} failed)`);
      setText("");
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <AdminShell title="Broadcast" description="One message, every subscriber.">
      <Card className="panel max-w-2xl space-y-4 p-6">
        <Textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={8}
          placeholder="🔥 New products just dropped! Open the store to grab them."
        />
        <p className="text-xs text-muted-foreground">
          Basic HTML is supported: &lt;b&gt;bold&lt;/b&gt;, &lt;i&gt;italic&lt;/i&gt;,
          &lt;code&gt;code&lt;/code&gt;.
        </p>
        <Button
          onClick={() => mutation.mutate()}
          disabled={!text.trim() || mutation.isPending}
        >
          {mutation.isPending ? "Sending…" : "Send broadcast"}
        </Button>
      </Card>
    </AdminShell>
  );
}
