import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useState } from "react";
import {
  addProductCodes,
  announceProductToUsers,
  deleteProduct,
  deleteDeliveryItem,
  getDeliveryItems,
  getProducts,
  saveDeliveryItem,
  updateProductFlags,
  upsertProduct,
} from "@/lib/admin.functions";
import { AdminShell } from "@/components/admin-shell";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Switch } from "@/components/ui/switch";
import { toast } from "sonner";

export const Route = createFileRoute("/products")({
  head: () => ({
    meta: [
      { title: "Products — Telegram Store Console" },
      { name: "description", content: "Manage store products, pricing, stock and delivery codes." },
      { property: "og:title", content: "Products — Telegram Store Console" },
      {
        property: "og:description",
        content: "Manage store products, pricing, stock and delivery codes.",
      },
    ],
  }),
  component: ProductsPage,
});

type Form = {
  id?: string;
  name: string;
  emoji: string;
  description: string;
  category: string;
  price: number;
  is_active: boolean;
  stock_quantity: number;
  low_stock_threshold: number;
  warranty: string;
  image_url: string;
  delivery_type: string;
  force_out_of_stock: boolean;
  shared_delivery: boolean;
  shared_content: string;
  sort_order: number;
};

const EMPTY: Form = {
  name: "",
  emoji: "",
  description: "",
  category: "General",
  price: 0,
  is_active: true,
  stock_quantity: 0,
  low_stock_threshold: 3,
  warranty: "",
  image_url: "",
  delivery_type: "auto",
  force_out_of_stock: false,
  shared_delivery: false,
  shared_content: "",
  sort_order: 0,
};

function ProductsPage() {
  const fetchProducts = useServerFn(getProducts);
  const save = useServerFn(upsertProduct);
  const remove = useServerFn(deleteProduct);
  const addCodes = useServerFn(addProductCodes);
  const announce = useServerFn(announceProductToUsers);
  const setFlags = useServerFn(updateProductFlags);
  const qc = useQueryClient();
  const [form, setForm] = useState<Form>(EMPTY);
  const [newCategory, setNewCategory] = useState(false);

  const { data: products = [] } = useQuery({
    queryKey: ["products"],
    queryFn: () => fetchProducts(),
  });

  // Which product rows are expanded (collapsed by default for easy browsing).
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const toggleRow = (id: string) => setExpanded((s) => ({ ...s, [id]: !s[id] }));
  const expandAll = () =>
    setExpanded(Object.fromEntries((products as any[]).map((p) => [p.id, true])));
  const collapseAll = () => setExpanded({});



  const categories = Array.from(
    new Set(
      (products as any[])
        .map((p) => String(p.category || "").trim())
        .filter(Boolean),
    ),
  ).sort();

  const announceMutation = useMutation({
    mutationFn: (vars: { productId: string; added?: number }) => announce({ data: vars }),
    onSuccess: (res: any) => toast.success(`Notification sent to ${res.sent} users`),
    onError: (e: Error) => toast.error(e.message),
  });

  const flagsMutation = useMutation({
    mutationFn: (vars: {
      id: string;
      force_out_of_stock?: boolean;
      delivery_type?: string;
      shared_delivery?: boolean;
      shared_content?: string;
    }) => setFlags({ data: vars }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ["products"] }),
    onError: (e: Error) => toast.error(e.message),
  });

  const saveMutation = useMutation({
    mutationFn: () => save({ data: form }),
    onSuccess: (res: any) => {
      if (res?.duplicate) {
        toast.info("This product is already saved — nothing was added again.");
      } else {
        toast.success(
          res?.announced?.sent
            ? `Product saved · notified ${res.announced.sent} users`
            : "Product saved",
        );
      }
      setForm(EMPTY);
      qc.invalidateQueries({ queryKey: ["products"] });
    },
    onError: (e: Error) => toast.error(e.message),
  });


  const deleteMutation = useMutation({
    mutationFn: (id: string) => remove({ data: { id } }),
    onSuccess: () => {
      toast.success("Product deleted");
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
    <AdminShell
      title="Products"
      description="Catalogue shown inside the bot. Stock drops automatically on every sale."
    >
      <div className="grid gap-4 lg:grid-cols-[1fr_400px]">
        <Card className="panel p-0">
          <div className="flex items-center justify-between gap-2 border-b border-border px-5 py-3">
            <p className="text-xs text-muted-foreground">
              {products.length} products · tap a row to expand its delivery settings
            </p>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={expandAll}>
                Expand all
              </Button>
              <Button size="sm" variant="ghost" onClick={collapseAll}>
                Collapse all
              </Button>
            </div>
          </div>
          <div className="divide-y divide-border">
            {products.map((p: any) => {
              const threshold = Number(p.low_stock_threshold ?? 3);
              const forcedOut = Boolean(p.force_out_of_stock);
              const shownStock = forcedOut ? 0 : p.stock;
              const isOpen = Boolean(expanded[p.id]);
              const sharedReady = Boolean(p.shared_delivery && (p.shared_content ?? "").trim());
              const tone =
                shownStock <= 0
                  ? "bg-destructive/15 text-destructive"
                  : p.stock <= threshold
                    ? "bg-muted text-muted-foreground"
                    : "bg-success/15 text-success";
              return (
                <div key={p.id} className="px-5 py-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-start gap-2">
                      <button
                        type="button"
                        aria-expanded={isOpen}
                        aria-label={isOpen ? "Collapse product" : "Expand product"}
                        onClick={() => toggleRow(p.id)}
                        className="mt-0.5 rounded-md border border-border px-2 text-xs text-muted-foreground hover:bg-muted"
                      >
                        {isOpen ? "−" : "+"}
                      </button>
                      <div>
                        <p className="font-medium">
                          {p.emoji} {p.name}{" "}
                          {!p.is_active ? (
                            <Badge className="bg-muted text-muted-foreground">hidden</Badge>
                          ) : null}
                          {p.shared_delivery ? (
                            <Badge
                              className={
                                sharedReady
                                  ? "bg-success/15 text-success"
                                  : "bg-destructive/15 text-destructive"
                              }
                            >
                              {sharedReady ? "♾ shared ready" : "♾ shared empty"}
                            </Badge>
                          ) : null}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {p.category} · sold {p.sold_count} · order #{p.sort_order}
                        </p>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="font-mono text-sm">{Number(p.price).toFixed(2)}</span>
                      <Badge className={tone}>
                        {p.shared_delivery
                          ? "♾ unlimited"
                          : shownStock > 0
                            ? `stock ${shownStock}`
                            : "out of stock"}
                      </Badge>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() =>
                          setForm({
                            id: p.id,
                            force_out_of_stock: Boolean(p.force_out_of_stock),
                            shared_delivery: Boolean(p.shared_delivery),
                            shared_content: p.shared_content ?? "",
                            name: p.name,
                            emoji: p.emoji,
                            description: p.description ?? "",
                            category: p.category,
                            price: Number(p.price),
                            is_active: p.is_active,
                            stock_quantity: Number(p.stock_quantity ?? 0),
                            low_stock_threshold: threshold,
                            warranty: p.warranty ?? "",
                            image_url: p.image_url ?? "",
                            delivery_type: p.delivery_type ?? "auto",
                            sort_order: Number(p.sort_order ?? 0),
                          })
                        }
                      >
                        Edit
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => announceMutation.mutate({ productId: p.id })}
                        disabled={announceMutation.isPending}
                      >
                        Notify
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-destructive"
                        onClick={() => deleteMutation.mutate(p.id)}
                      >
                        Delete
                      </Button>
                    </div>
                  </div>
                  {isOpen ? (
                    <>
                      <div className="mt-3 flex flex-wrap items-center gap-5">
                        <label className="flex items-center gap-2 text-sm">
                          <Switch
                            checked={!forcedOut}
                            onCheckedChange={(v) =>
                              flagsMutation.mutate({ id: p.id, force_out_of_stock: !v })
                            }
                          />
                          <span className={forcedOut ? "text-destructive" : "text-success"}>
                            {forcedOut ? "Shown as out of stock" : "Shown as in stock"}
                          </span>
                        </label>
                        <label className="flex items-center gap-2 text-sm">
                          <Switch
                            checked={(p.delivery_type ?? "auto") === "manual"}
                            disabled={Boolean(p.shared_delivery)}
                            onCheckedChange={(v) =>
                              flagsMutation.mutate({
                                id: p.id,
                                delivery_type: v ? "manual" : "auto",
                              })
                            }
                          />
                          <span className="text-muted-foreground">
                            {(p.delivery_type ?? "auto") === "manual"
                              ? "Manual delivery (contact buttons)"
                              : "Auto delivery (codes)"}
                          </span>
                        </label>
                        <label className="flex items-center gap-2 text-sm">
                          <Switch
                            checked={Boolean(p.shared_delivery)}
                            onCheckedChange={(v) =>
                              flagsMutation.mutate({ id: p.id, shared_delivery: v })
                            }
                          />
                          <span className="text-muted-foreground">
                            ♾ Shared for everyone (unlimited, instant)
                          </span>
                        </label>
                      </div>
                      {p.shared_delivery ? (
                        <SharedContent
                          initial={p.shared_content ?? ""}
                          name={`${p.emoji ?? ""} ${p.name}`.trim()}
                          price={Number(p.price)}
                          saving={flagsMutation.isPending}
                          onSave={(content) =>
                            flagsMutation.mutate({ id: p.id, shared_content: content })
                          }
                        />
                      ) : (
                        <DeliveryStock
                          productId={p.id}
                          onAdd={(items) =>
                            codesMutation.mutate({ productId: p.id, codes: items })
                          }
                        />
                      )}
                    </>
                  ) : null}
                </div>
              );
            })}
          </div>
        </Card>

        <Card className="panel h-fit space-y-3 p-5">
          <h2 className="text-base font-semibold">{form.id ? "Edit product" : "New product"}</h2>
          <Input
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
            placeholder="Product name (add your own icon here, e.g. 🔥 Netflix)"
          />
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Category</Label>
              {newCategory ? (
                <div className="flex gap-2">
                  <Input
                    autoFocus
                    value={form.category}
                    placeholder="New category name"
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setNewCategory(false)}
                  >
                    ✕
                  </Button>
                </div>
              ) : (
                <select
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={categories.includes(form.category) ? form.category : ""}
                  onChange={(e) => {
                    if (e.target.value === "__new") {
                      setNewCategory(true);
                      setForm({ ...form, category: "" });
                    } else {
                      setForm({ ...form, category: e.target.value });
                    }
                  }}
                >
                  <option value="" disabled>
                    Select category
                  </option>
                  {categories.map((c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  ))}
                  <option value="__new">+ Create new category…</option>
                </select>
              )}
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Price (USDT)</Label>
              <Input
                type="number"
                step="0.01"
                value={form.price}
                onChange={(e) => setForm({ ...form, price: parseFloat(e.target.value) || 0 })}
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Stock quantity</Label>
              <Input
                type="number"
                value={form.stock_quantity}
                onChange={(e) =>
                  setForm({ ...form, stock_quantity: parseInt(e.target.value, 10) || 0 })
                }
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Low-stock at</Label>
              <Input
                type="number"
                value={form.low_stock_threshold}
                onChange={(e) =>
                  setForm({ ...form, low_stock_threshold: parseInt(e.target.value, 10) || 0 })
                }
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Warranty</Label>
              <Input
                value={form.warranty}
                onChange={(e) => setForm({ ...form, warranty: e.target.value })}
                placeholder="14 days"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs text-muted-foreground">Sort order</Label>
              <Input
                type="number"
                value={form.sort_order}
                onChange={(e) => setForm({ ...form, sort_order: parseInt(e.target.value, 10) || 0 })}
              />
            </div>
          </div>

          <div className="space-y-1">
            <Label className="text-xs text-muted-foreground">
              Image URL — shown as a photo above the product details in the bot
            </Label>
            <Input
              value={form.image_url}
              onChange={(e) => setForm({ ...form, image_url: e.target.value })}
              placeholder="https://example.com/product.jpg"
            />
            {form.image_url.trim() ? (
              <img
                src={form.image_url}
                alt="Product preview"
                className="mt-2 max-h-44 w-full rounded-lg border border-border object-cover"
                onError={(e) => ((e.target as HTMLImageElement).style.display = "none")}
              />
            ) : null}
          </div>

          <div className="space-y-1">
            <Label className="text-xs text-muted-foreground">
              Description — shown in a highlighted quote block in the bot
            </Label>
            <Textarea
              value={form.description}
              onChange={(e) => setForm({ ...form, description: e.target.value })}
              placeholder={"1 year private account\nCard-free activation\nInstant delivery"}
              rows={6}
            />
          </div>

          <div className="space-y-2 rounded-lg border border-border px-3 py-2">
            <div className="flex items-center justify-between">
              <span className="text-sm">♾ Shared for everyone (unlimited, instant)</span>
              <Switch
                checked={form.shared_delivery}
                onCheckedChange={(v) => setForm({ ...form, shared_delivery: v })}
              />
            </div>
            {form.shared_delivery ? (
              <>
                <p className="text-xs text-muted-foreground">
                  One post delivered to every buyer — never runs out. Set price 0 to give it free.
                </p>
                <Textarea
                  value={form.shared_content}
                  onChange={(e) => setForm({ ...form, shared_content: e.target.value })}
                  placeholder={"Free method post…\nStep 1: …\nStep 2: …"}
                  rows={6}
                />
                <BotPreview
                  name={form.name}
                  price={Number(form.price)}
                  content={form.shared_content}
                />
              </>
            ) : null}
          </div>

          {!form.shared_delivery ? (
            <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2">
              <span className="text-sm">Auto delivery (codes)</span>
              <Switch
                checked={form.delivery_type === "auto"}
                onCheckedChange={(v) => setForm({ ...form, delivery_type: v ? "auto" : "manual" })}
              />
            </div>
          ) : null}
          <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2">
            <span className="text-sm">Show as out of stock</span>
            <Switch
              checked={form.force_out_of_stock}
              onCheckedChange={(v) => setForm({ ...form, force_out_of_stock: v })}
            />
          </div>
          <div className="flex items-center justify-between rounded-lg border border-border px-3 py-2">
            <span className="text-sm">Visible in bot</span>
            <Switch
              checked={form.is_active}
              onCheckedChange={(v) => setForm({ ...form, is_active: v })}
            />
          </div>

          <div className="flex gap-2">
            <Button
              onClick={() => saveMutation.mutate()}
              disabled={!form.name || saveMutation.isPending}
            >
              {saveMutation.isPending ? "Saving…" : "Save"}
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

function BotPreview({
  name,
  price,
  content,
}: {
  name: string;
  price: number;
  content: string;
}) {
  const body = content.trim();
  return (
    <div className="dark rounded-xl border border-border bg-[#0f1720] p-3 text-foreground">
      <p className="mb-2 text-[10px] uppercase tracking-wider text-muted-foreground">
        Live preview — what the user receives
      </p>
      <div className="max-w-md rounded-2xl rounded-tl-sm bg-[#1b2733] px-3 py-2 font-mono text-[13px] leading-relaxed text-foreground">
        <div>
          ✅ <b>Order completed</b> #1024
        </div>
        <div>{name || "Product name"}</div>
        <div>
          Paid: <b>{price > 0 ? `$${price.toFixed(2)}` : "🎁 FREE"}</b>
        </div>
        <div className="h-3" />
        <div>🔑 Your items:</div>
        <div className="h-3" />
        <div className="whitespace-pre-wrap break-words">
          {body || "…your shared content shows here…"}
        </div>
        <div className="h-3" />
        <div>
          💰 New balance: <b>$0.00</b>
        </div>
        <div className="mt-2 rounded-lg bg-[#243447] px-2 py-1 text-center text-xs">
          ⬅️ Products
        </div>
      </div>
    </div>
  );
}

function SharedContent({
  initial,
  saving,
  name,
  price,
  onSave,
}: {
  initial: string;
  saving: boolean;
  name: string;
  price: number;
  onSave: (content: string) => void;
}) {
  const [value, setValue] = useState(initial);
  return (
    <div className="mt-3 space-y-2 rounded-lg border border-border bg-muted/20 p-3">
      <Label className="text-xs text-muted-foreground">
        Shared content — this exact post is delivered instantly to everyone who buys/claims it
      </Label>
      <Textarea
        value={value}
        onChange={(e) => setValue(e.target.value)}
        rows={6}
        placeholder={"Write the post everyone will receive…"}
      />
      <BotPreview name={name} price={price} content={value} />
      <div className="flex items-center gap-2">
        <Button size="sm" disabled={saving} onClick={() => onSave(value)}>
          Save shared content
        </Button>
        {!initial ? (
          <span className="text-xs text-destructive">Empty — buyers get nothing yet</span>
        ) : null}
      </div>
    </div>
  );
}

function DeliveryStock({
  productId,
  onAdd,
}: {
  productId: string;
  onAdd: (items: string[]) => void;
}) {
  const list = useServerFn(getDeliveryItems);
  const del = useServerFn(deleteDeliveryItem);
  const save = useServerFn(saveDeliveryItem);
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);

  const { data: items = [] } = useQuery({
    queryKey: ["delivery-items", productId],
    queryFn: () => list({ data: { productId } }),
    enabled: open,
  });

  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["delivery-items", productId] });
    qc.invalidateQueries({ queryKey: ["products"] });
  };

  const delMutation = useMutation({
    mutationFn: (id: string) => del({ data: { id } }),
    onSuccess: () => {
      toast.success("Delivery item removed");
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  const saveMutation = useMutation({
    mutationFn: (vars: { id: string; content: string }) => save({ data: vars }),
    onSuccess: () => {
      toast.success("Delivery item updated");
      setEditing(null);
      refresh();
    },
    onError: (e: Error) => toast.error(e.message),
  });

  if (!open) {
    return (
      <Button variant="ghost" size="sm" className="mt-2 px-0" onClick={() => setOpen(true)}>
        📄 Delivery content ({"manage posts"})
      </Button>
    );
  }

  return (
    <div className="mt-3 space-y-3 rounded-lg border border-border p-3">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium">Delivery content</p>
        <Button variant="ghost" size="sm" onClick={() => setOpen(false)}>
          Close
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        One entry = one delivery. Write the full post the buyer should receive (login details,
        instructions, links, warranty…). Multi-line is fine — it is sent exactly as written.
      </p>

      <div className="space-y-2">
        {items.map((item: any, idx: number) => (
          <div key={item.id} className="rounded-lg bg-muted/40 p-3">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-medium text-muted-foreground">Item #{idx + 1}</span>
              <div className="flex gap-1">
                {editing && editing.id === item.id ? (
                  <>
                    <Button
                      size="sm"
                      onClick={() =>
                        saveMutation.mutate({ id: item.id, content: editing!.text })
                      }
                    >
                      Save
                    </Button>
                    <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
                      Cancel
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => setEditing({ id: item.id, text: item.code })}
                    >
                      Edit
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-destructive"
                      onClick={() => delMutation.mutate(item.id)}
                    >
                      Delete
                    </Button>
                  </>
                )}
              </div>
            </div>
            {editing && editing.id === item.id ? (
              <Textarea
                rows={8}
                value={editing.text}
                onChange={(e) => setEditing({ id: item.id, text: e.target.value })}
              />
            ) : (
              <pre className="whitespace-pre-wrap font-sans text-sm">{item.code}</pre>
            )}
          </div>
        ))}
        {!items.length ? (
          <p className="text-xs text-muted-foreground">No delivery content yet.</p>
        ) : null}
      </div>

      <div className="space-y-2">
        <Label className="text-xs text-muted-foreground">New delivery post</Label>
        <Textarea
          rows={6}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={"🎓 Lovable AI Pro — 1 Year\n\nEmail: user@mail.com\nPassword: ******\n\n⚠️ Do not change the password.\n🛡 Warranty: 14 days"}
        />
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            disabled={!draft.trim()}
            onClick={() => {
              onAdd([draft]);
              setDraft("");
              setTimeout(refresh, 400);
            }}
          >
            Add as one delivery
          </Button>
          <Button
            size="sm"
            variant="outline"
            disabled={!draft.trim()}
            onClick={() => {
              onAdd(draft.split("\n"));
              setDraft("");
              setTimeout(refresh, 400);
            }}
          >
            Add one per line (codes)
          </Button>
        </div>
      </div>
    </div>
  );
}
