import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { fetchButtonLabels, storeButtonLabels } from "@/lib/admin.functions";
import { AdminShell } from "@/components/admin-shell";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";

export const Route = createFileRoute("/buttons")({
  head: () => ({
    meta: [
      { title: "Bot Buttons — Telegram Store Console" },
      {
        name: "description",
        content: "Rename every bot button and menu label per language without touching code.",
      },
      { property: "og:title", content: "Bot Buttons — Telegram Store Console" },
      {
        property: "og:description",
        content: "Rename every bot button and menu label per language without touching code.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: ButtonsPage,
});

const LANGS = [
  { code: "", label: "All languages" },
  { code: "en", label: "English" },
  { code: "bn", label: "বাংলা" },
  { code: "hi", label: "हिन्दी" },
  { code: "ur", label: "اردو" },
  { code: "ar", label: "العربية" },
  { code: "vi", label: "Tiếng Việt" },
];

function ButtonsPage() {
  const load = useServerFn(fetchButtonLabels);
  const save = useServerFn(storeButtonLabels);
  const qc = useQueryClient();
  const [lang, setLang] = useState("");
  const [values, setValues] = useState<Record<string, string>>({});

  const { data } = useQuery({ queryKey: ["button-labels"], queryFn: () => load() });

  useEffect(() => {
    if (data) setValues(data.values ?? {});
  }, [data]);

  const mutation = useMutation({
    mutationFn: () => save({ data: { values } }),
    onSuccess: () => {
      toast.success("Button labels updated — live in the bot within seconds");
      qc.invalidateQueries({ queryKey: ["button-labels"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const keys = data?.keys ?? [];
  const groups = Array.from(new Set(keys.map((k) => k.group)));
  const field = (key: string) => (lang ? `${lang}:${key}` : key);

  return (
    <AdminShell
      title="Bot Buttons"
      description="Rename any button or menu label the bot shows. Leave a field empty to keep the built-in text."
      actions={
        <Button onClick={() => mutation.mutate()} disabled={mutation.isPending}>
          Save labels
        </Button>
      }
    >
      <Card className="panel mb-4 flex flex-wrap items-center gap-2 p-4">
        <span className="text-xs text-muted-foreground">Editing:</span>
        {LANGS.map((l) => (
          <button
            key={l.code || "all"}
            onClick={() => setLang(l.code)}
            className={`rounded-lg px-3 py-1.5 text-sm transition-colors ${
              lang === l.code
                ? "bg-primary text-primary-foreground"
                : "bg-muted text-muted-foreground hover:text-foreground"
            }`}
          >
            {l.label}
          </button>
        ))}
        <p className="w-full text-xs text-muted-foreground">
          "All languages" overrides every language at once. A per-language value wins over it.
          Emojis are allowed — e.g. <code>🛒 Shop now</code>.
        </p>
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        {groups.map((group) => (
          <Card key={group} className="panel space-y-3 p-5">
            <h2 className="text-base font-semibold">{group}</h2>
            {keys
              .filter((k) => k.group === group)
              .map((k) => (
                <div key={k.key} className="space-y-1">
                  <Label className="text-xs text-muted-foreground">{k.label}</Label>
                  <Input
                    placeholder={values[k.key] || "Default text"}
                    value={values[field(k.key)] ?? ""}
                    onChange={(e) =>
                      setValues({ ...values, [field(k.key)]: e.target.value })
                    }
                  />
                </div>
              ))}
          </Card>
        ))}
      </div>
    </AdminShell>
  );
}
