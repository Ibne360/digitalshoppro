import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { getBotSettings, saveBotSettings, runBinanceTest } from "@/lib/admin.functions";
import { AdminShell } from "@/components/admin-shell";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

export const Route = createFileRoute("/settings")({
  head: () => ({
    meta: [
      { title: "Payments & Settings — Telegram Store Console" },
      {
        name: "description",
        content: "Configure Binance Pay, USDT BEP20, bKash, Nagad and referral commission.",
      },
      { property: "og:title", content: "Payments & Settings — Telegram Store Console" },
      {
        property: "og:description",
        content: "Configure Binance Pay, USDT BEP20, bKash, Nagad and referral commission.",
      },
    ],
  }),
  component: SettingsPage,
});

const FIELDS: { key: string; label: string; hint?: string }[] = [
  { key: "binance_pay_id", label: "Binance Pay ID", hint: "Binance Pay merchant / Pay ID" },
  {
    key: "usdt_bep20_address",
    label: "USDT BEP20 address",
    hint: "BSC wallet used for automatic reconciliation",
  },
  { key: "bkash_number", label: "bKash number", hint: "Send Money number" },
  { key: "nagad_number", label: "Nagad number", hint: "Send Money number" },
  { key: "usdt_rate_bdt", label: "USDT → BDT rate", hint: "Used for bKash / Nagad amounts" },
  { key: "referral_commission_percent", label: "Referral commission %", hint: "Paid on each purchase" },
  {
    key: "admin_telegram_id",
    label: "Admin Telegram ID(s)",
    hint: "Numeric Telegram user ID — order alerts are sent here. Comma-separate for multiple admins. Get yours from @userinfobot and press Start on your bot once.",
  },
];

function SettingsPage() {
  const fetchSettings = useServerFn(getBotSettings);
  const binanceTest = useServerFn(runBinanceTest);
  const [testResult, setTestResult] = useState<string>("");
  const save = useServerFn(saveBotSettings);
  const qc = useQueryClient();
  const [values, setValues] = useState<Record<string, string>>({});

  const { data } = useQuery({ queryKey: ["settings"], queryFn: () => fetchSettings() });

  useEffect(() => {
    if (data) setValues(data);
  }, [data]);

  const mutation = useMutation({
    mutationFn: () => save({ data: { values } }),
    onSuccess: () => {
      toast.success("Settings saved");
      qc.invalidateQueries({ queryKey: ["settings"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const testMutation = useMutation({
    mutationFn: () => binanceTest(),
    onSuccess: (r: any) => {
      const recent = (r.recent ?? [])
        .map((t: any) => `• ${t.transactionId} — ${t.amount} ${t.currency} (${t.payer})`)
        .join("\n");
      setTestResult([r.message, recent].filter(Boolean).join("\n"));
      r.ok ? toast.success("Binance auto-verify is working") : toast.error("Binance check failed");
    },
    onError: (e: Error) => {
      setTestResult(e.message);
      toast.error(e.message);
    },
  });

  return (
    <AdminShell title="Payments & Settings" description="Deposit methods and bot configuration.">
      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="panel space-y-4 p-5">
          <h2 className="text-base font-semibold">Payment methods</h2>
          {FIELDS.map((f) => (
            <div key={f.key} className="space-y-1">
              <Label className="text-xs text-muted-foreground">{f.label}</Label>
              <Input
                value={values[f.key] ?? ""}
                onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
              />
              {f.hint ? <p className="text-xs text-muted-foreground">{f.hint}</p> : null}
            </div>
          ))}
        </Card>

        <Card className="panel space-y-4 p-5">
          <h2 className="text-base font-semibold">Forced join gate</h2>
          <p className="text-xs text-muted-foreground">
            Users must join these before they can use the bot. Add the bot as an admin in both,
            then leave a field empty to skip it. Set the toggle field to <code>off</code> to
            disable the gate entirely.
          </p>
          {[
            { key: "force_join_enabled", label: "Gate enabled", hint: "on / off" },
            { key: "required_channel", label: "Channel", hint: "@channelusername or -100…" },
            { key: "required_channel_url", label: "Channel invite link", hint: "Optional for private channels" },
            { key: "required_group", label: "Group", hint: "@groupusername or -100…" },
            { key: "required_group_url", label: "Group invite link", hint: "Optional for private groups" },
          ].map((f) => (
            <div key={f.key} className="space-y-1">
              <Label className="text-xs text-muted-foreground">{f.label}</Label>
              <Input
                value={values[f.key] ?? ""}
                onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
              />
              <p className="text-xs text-muted-foreground">{f.hint}</p>
            </div>
          ))}
        </Card>

        <Card className="panel space-y-4 p-5">
          <h2 className="text-base font-semibold">Welcome message</h2>
          <Textarea
            rows={6}
            value={values.welcome_message ?? ""}
            onChange={(e) => setValues({ ...values, welcome_message: e.target.value })}
          />
          <div className="rounded-lg border border-border p-4 text-sm text-muted-foreground">
            <p className="mb-2 font-medium text-foreground">Automatic crypto reconciliation</p>
            <p>
              USDT (BEP20) deposits are matched by a unique amount and credited automatically.
              Binance Pay is credited through the merchant webhook at
              <code className="mx-1">/api/public/binance/webhook</code>.
            </p>
          </div>
          <Button onClick={() => mutation.mutate()} disabled={mutation.isPending}>
            Save settings
          </Button>
        </Card>

        <Card className="panel space-y-4 p-5">
          <h2 className="text-base font-semibold">Delivery contact (after purchase)</h2>
          <p className="text-xs text-muted-foreground">
            Shown as buttons right after a paid order so the buyer can message you for manual
            delivery. WhatsApp only appears when the toggle below is <code>on</code>.
          </p>
          {[
            {
              key: "contact_telegram_username",
              label: "Your Telegram username",
              hint: "Without @ — e.g. DigitalShopAdmin",
            },
            { key: "contact_whatsapp_enabled", label: "WhatsApp button", hint: "on / off" },
            {
              key: "contact_whatsapp_number",
              label: "WhatsApp number",
              hint: "With country code, digits only — e.g. 8801XXXXXXXXX",
            },
          ].map((f) => (
            <div key={f.key} className="space-y-1">
              <Label className="text-xs text-muted-foreground">{f.label}</Label>
              <Input
                value={values[f.key] ?? ""}
                onChange={(e) => setValues({ ...values, [f.key]: e.target.value })}
              />
              <p className="text-xs text-muted-foreground">{f.hint}</p>
            </div>
          ))}
          <Button onClick={() => mutation.mutate()} disabled={mutation.isPending}>
            Save settings
          </Button>
        </Card>

        <Card className="panel space-y-3 p-5">
          <h2 className="text-base font-semibold">Binance auto-verify test</h2>
          <p className="text-xs text-muted-foreground">
            Checks the read-only Binance API keys and lists recent incoming Binance Pay transfers.
            Buyers get instant credit when they send their Pay transaction ID to the bot.
          </p>
          <Button
            variant="secondary"
            onClick={() => testMutation.mutate()}
            disabled={testMutation.isPending}
          >
            {testMutation.isPending ? "Testing…" : "Run test"}
          </Button>
          {testResult ? (
            <pre className="overflow-x-auto rounded-lg border border-border p-3 text-xs whitespace-pre-wrap">
              {testResult}
            </pre>
          ) : null}
        </Card>
      </div>
    </AdminShell>
  );
}
