import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import { addProductCodes, getProducts, upsertProduct } from "@/lib/admin.functions";
import { AdminShell } from "@/components/admin-shell";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";

export const Route = createFileRoute("/products")({
  head: () => ({
    meta: [
      { title: "Products — Telegram Store Console" },
      { name: "description", content: "Manage store products, pricing and delivery code stock." },
      { property: "og:title", content: "Products — Telegram Store Console" },
      {
        property: "og:description",
        content: "Manage store products, pricing and delivery code stock.",
      },
    ],
  }),
  component: ProductsPage,
});

const EMPTY = { name: "", emoji: "📦", description: "", category: "General", price: 0, is_active: true };

function ProductsPage() {
  const fetchProducts = useServerFn(getProducts);
  const save = useServerFn(upsertProduct);
  const addCodes = useServerFn(addProductCodes);
  const qc = useQueryClient();
  const [form, setForm] = useState(EMPTY);

  const { data: products = [] } = useQuery({
    queryKey: ["products"],
    queryFn: () => fetchProducts(),
  });

  const saveMutation = useMutation({
    mutationFn: () => save({ data: form }),
    onSuccess: () => {
      toast.success("Product saved");
      setForm(EMPTY);
      qc.invalidateQueries({ queryKey: ["products"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const codesMutation = useMutation({
    mutationFn: (vars: { productId: string; codes: string[] }) => addCodes({ data: vars }),
    onSuccess: (res) => {
      toast.success(`${res.added} codes added to stock`);
      qc.invalidateQueries({ queryKey: ["products"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });

  return (
    <AdminShell title="Products" description="Catalogue shown inside the bot.">
      <div className="grid gap-4 lg:grid-cols-[1fr_360px]">
        <Card className="panel p-0">
          <div className="divide-y divide-border">
            {products.map((p: any) => (
              <div key={p.id} className="px-5 py-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-medium">
                      {p.emoji} {p.name}{" "}
                      {!p.is_active ? (
                        <Badge className="bg-muted text-muted-foreground">hidden</Badge>
                      ) : null}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {p.category} · sold {p.sold_count}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="font-mono text-sm">{Number(p.price).toFixed(2)}</span>
                    <Badge
                      className={
                        p.stock > 0 ? "bg-success/15 text-success" : "bg-warning/15 text-warning"
                      }
                    >
                      {p.stock > 0 ? `stock ${p.stock}` : "pre-order"}
                    </Badge>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        setForm({
                          ...(p as any),
                          description: p.description ?? "",
                          price: Number(p.price),
                        })
                      }
                    >
                      Edit
                    </Button>
                  </div>
                </div>
                <CodeAdder onAdd={(codes) => codesMutation.mutate({ productId: p.id, codes })} />
              </div>
            ))}
          </div>
        </Card>

        <Card className="panel h-fit space-y-3 p-5">
          <h2 className="text-base font-semibold">{(form as any).id ? "Edit product" : "New product"}</h2>
          <div className="flex gap-2">
            <Input
              value={form.emoji}
              onChange={(e) => setForm({ ...form, emoji: e.target.value })}
              className="w-16"
            />
            <Input
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              placeholder="Product name"
            />
          </div>
          <Input
            value={form.category}
            onChange={(e) => setForm({ ...form, category: e.target.value })}
            placeholder="Category"
          />
          <Input
            type="number"
            step="0.01"
            value={form.price}
            onChange={(e) => setForm({ ...form, price: parseFloat(e.target.value) || 0 })}
            placeholder="Price"
          />
          <Textarea
            value={form.description}
            onChange={(e) => setForm({ ...form, description: e.target.value })}
            placeholder="Description shown in the bot"
            rows={4}
          />
          <div className="flex gap-2">
            <Button onClick={() => saveMutation.mutate()} disabled={!form.name}>
              Save
            </Button>
            <Button variant="ghost" onClick={() => setForm(EMPTY)}>
              Clear
            </Button>
          </div>
        </Card>
      </div>
    </AdminShell>
  );
}

function CodeAdder({ onAdd }: { onAdd: (codes: string[]) => void }) {
  const [value, setValue] = useState("");
  const [open, setOpen] = useState(false);

  if (!open) {
    return (
      <Button variant="ghost" size="sm" className="mt-2 px-0" onClick={() => setOpen(true)}>
        + Add stock codes
      </Button>
    );
  }

  return (
    <div className="mt-3 space-y-2">
      <Textarea
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="One code or link per line"
        rows={3}
      />
      <div className="flex gap-2">
        <Button
          size="sm"
          onClick={() => {
            onAdd(value.split("\n"));
            setValue("");
            setOpen(false);
          }}
        >
          Add to stock
        </Button>
        <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
