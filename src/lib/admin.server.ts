import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { sendMessage } from "./telegram.server";

export async function stats() {
  const [users, orders, tickets, msgs] = await Promise.all([
    supabaseAdmin.from("bot_users").select("balance", { count: "exact" }),
    supabaseAdmin.from("orders").select("total,status", { count: "exact" }),
    supabaseAdmin.from("support_tickets").select("id", { count: "exact", head: true }).eq("status", "open"),
    supabaseAdmin.from("messages").select("id", { count: "exact", head: true }),
  ]);

  const revenue = (orders.data ?? [])
    .filter((o) => o.status === "completed")
    .reduce((sum, o) => sum + Number(o.total), 0);
  const held = (users.data ?? []).reduce((sum, u) => sum + Number(u.balance), 0);

  const { data: recentOrders } = await supabaseAdmin
    .from("orders")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(8);

  return {
    userCount: users.count ?? 0,
    orderCount: orders.count ?? 0,
    openTickets: tickets.count ?? 0,
    messageCount: msgs.count ?? 0,
    revenue,
    walletHeld: held,
    recentOrders: recentOrders ?? [],
  };
}

export async function listUsers(search: string) {
  let q = supabaseAdmin.from("bot_users").select("*").order("created_at", { ascending: false }).limit(200);
  if (search.trim()) {
    const s = search.trim();
    q = q.or(`username.ilike.%${s}%,first_name.ilike.%${s}%`);
  }
  const { data } = await q;
  return data ?? [];
}

export async function listProducts() {
  const { data: products } = await supabaseAdmin
    .from("products")
    .select("*")
    .order("sort_order", { ascending: true });
  const { data: codes } = await supabaseAdmin
    .from("product_codes")
    .select("product_id,is_sold");
  return (products ?? []).map((p) => ({
    ...p,
    stock:
      (codes ?? []).filter((c) => c.product_id === p.id && !c.is_sold).length +
      Number((p as any).stock_quantity ?? 0),
  }));
}

export async function listOrders() {
  const { data } = await supabaseAdmin
    .from("orders")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(200);
  return data ?? [];
}

export async function listTickets() {
  const { data } = await supabaseAdmin
    .from("support_tickets")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(100);
  return data ?? [];
}

export async function listChats() {
  const { data: users } = await supabaseAdmin
    .from("bot_users")
    .select("telegram_id,username,first_name,balance")
    .order("last_seen_at", { ascending: false })
    .limit(100);
  return users ?? [];
}

export async function chatMessages(telegramId: number) {
  const { data } = await supabaseAdmin
    .from("messages")
    .select("*")
    .eq("telegram_id", telegramId)
    .order("created_at", { ascending: true })
    .limit(200);
  return data ?? [];
}

export async function sendChat(telegramId: number, text: string) {
  await sendMessage(telegramId, text);
  await supabaseAdmin.from("messages").insert({ telegram_id: telegramId, direction: "out", text });
  return { ok: true };
}

export async function broadcast(text: string) {
  const { data: users } = await supabaseAdmin.from("bot_users").select("telegram_id").eq("is_banned", false);
  let sent = 0;
  let failed = 0;
  for (const u of users ?? []) {
    try {
      await sendMessage(u.telegram_id as number, text);
      await supabaseAdmin
        .from("messages")
        .insert({ telegram_id: u.telegram_id as number, direction: "out", text });
      sent += 1;
    } catch {
      failed += 1;
    }
  }
  await supabaseAdmin.from("broadcasts").insert({ text, sent_count: sent, failed_count: failed });
  return { sent, failed };
}

export async function adjustBalance(telegramId: number, amount: number, note: string) {
  const { data: user } = await supabaseAdmin
    .from("bot_users")
    .select("balance")
    .eq("telegram_id", telegramId)
    .maybeSingle();
  if (!user) throw new Error("User not found");
  const next = Number(user.balance) + amount;
  await supabaseAdmin.from("bot_users").update({ balance: next }).eq("telegram_id", telegramId);
  await supabaseAdmin.from("transactions").insert({
    telegram_id: telegramId,
    amount,
    kind: amount >= 0 ? "deposit" : "adjustment",
    method: "admin",
    note,
  });
  await sendMessage(
    telegramId,
    `💰 Your wallet was updated by <b>${amount >= 0 ? "+" : ""}${amount.toFixed(2)}</b>.\nNew balance: <b>${next.toFixed(2)}</b>`,
  ).catch(() => undefined);
  return { balance: next };
}

export async function setBanned(telegramId: number, banned: boolean) {
  await supabaseAdmin.from("bot_users").update({ is_banned: banned }).eq("telegram_id", telegramId);
  return { ok: true };
}

export type ProductInput = {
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
  image_url?: string;
  delivery_type: string;
  force_out_of_stock?: boolean;
  shared_delivery?: boolean;
  shared_content?: string;
  sort_order: number;
  points_price?: number | null;
};

/** Sends a "new product" card to every active bot user, with a Buy now button. */
export async function announceProduct(productId: string, added?: number) {
  const { data: p } = await supabaseAdmin
    .from("products")
    .select("*")
    .eq("id", productId)
    .maybeSingle();
  if (!p) throw new Error("Product not found");

  const { count } = await supabaseAdmin
    .from("product_codes")
    .select("id", { count: "exact", head: true })
    .eq("product_id", productId)
    .eq("is_sold", false);
  const stock = (count ?? 0) + Number(p.stock_quantity ?? 0);

  const text = [
    `${p.emoji ?? "📦"} <b>${p.name}</b>${p.warranty ? ` — ${p.warranty} warranty` : ""}`,
    added ? `➕ Added: <b>${added}</b>` : "",
    `📦 Current stock: <b>${stock}</b>`,
    `💵 Price: <b>$${Number(p.price).toFixed(2)}</b>`,
  ]
    .filter(Boolean)
    .join("\n");

  const rows = [[{ text: "🛒 Buy now", callback_data: `p:${productId}` }]];

  const { data: users } = await supabaseAdmin
    .from("bot_users")
    .select("telegram_id")
    .eq("is_banned", false);

  let sent = 0;
  let failed = 0;
  for (const u of users ?? []) {
    try {
      await sendMessage(u.telegram_id as number, text, rows);
      await supabaseAdmin
        .from("messages")
        .insert({ telegram_id: u.telegram_id as number, direction: "out", text });
      sent += 1;
    } catch {
      failed += 1;
    }
  }
  return { sent, failed };
}

export async function saveProduct(input: ProductInput) {
  const payload = {
    name: input.name,
    emoji: input.emoji,
    description: input.description,
    category: input.category,
    price: input.price,
    is_active: input.is_active,
    stock_quantity: Math.max(0, Math.trunc(input.stock_quantity ?? 0)),
    low_stock_threshold: Math.max(0, Math.trunc(input.low_stock_threshold ?? 3)),
    warranty: input.warranty || null,
    image_url: (input.image_url ?? "").trim() || null,
    delivery_type: input.delivery_type || "auto",
    force_out_of_stock: input.force_out_of_stock ?? false,
    shared_delivery: input.shared_delivery ?? false,
    shared_content: (input.shared_content ?? "").trim() || null,
    sort_order: Math.trunc(input.sort_order ?? 0),
    points_price: input.points_price ?? null,
  };

  if (input.id) {
    await supabaseAdmin.from("products").update(payload).eq("id", input.id);
    return { id: input.id, announced: { sent: 0, failed: 0 }, duplicate: false };
  }

  // Guard against double-clicks / duplicate submissions: same name is only saved once.
  const { data: existing } = await supabaseAdmin
    .from("products")
    .select("id")
    .ilike("name", payload.name.trim())
    .maybeSingle();
  if (existing) {
    return { id: existing.id, announced: { sent: 0, failed: 0 }, duplicate: true };
  }

  const { data, error } = await supabaseAdmin
    .from("products")
    .insert(payload)
    .select("id")
    .single();
  if (error) throw error;
  let announced = { sent: 0, failed: 0 };
  if (payload.is_active) {
    announced = await announceProduct(data.id, payload.stock_quantity || undefined).catch(() => ({
      sent: 0,
      failed: 0,
    }));
  }
  return { id: data.id, announced, duplicate: false };
}

type ProductFlagPatch = {
  force_out_of_stock?: boolean;
  delivery_type?: string;
  is_active?: boolean;
  shared_delivery?: boolean;
  shared_content?: string;
};

export async function setProductFlags(id: string, patch: ProductFlagPatch) {
  const payload: {
    force_out_of_stock?: boolean;
    delivery_type?: string;
    is_active?: boolean;
    shared_delivery?: boolean;
    shared_content?: string | null;
  } = {};
  if (typeof patch.force_out_of_stock === "boolean")
    payload["force_out_of_stock"] = patch.force_out_of_stock;
  if (patch.delivery_type)
    payload["delivery_type"] = patch.delivery_type === "manual" ? "manual" : "auto";
  if (typeof patch.is_active === "boolean") payload["is_active"] = patch.is_active;
  if (typeof patch.shared_delivery === "boolean")
    payload["shared_delivery"] = patch.shared_delivery;
  if (typeof patch.shared_content === "string")
    payload["shared_content"] = patch.shared_content.trim() || null;
  if (!Object.keys(payload).length) return { ok: true };
  const { error } = await supabaseAdmin.from("products").update(payload).eq("id", id);
  if (error) throw error;
  return { ok: true };
}

export async function removeProduct(id: string) {
  await supabaseAdmin.from("product_codes").delete().eq("product_id", id);
  const { error } = await supabaseAdmin.from("products").delete().eq("id", id);
  if (error) throw error;
  return { ok: true };
}

export async function listDeliveryItems(productId: string) {
  const { data } = await supabaseAdmin
    .from("product_codes")
    .select("id, code, is_sold, created_at")
    .eq("product_id", productId)
    .eq("is_sold", false)
    .order("created_at", { ascending: true });
  return data ?? [];
}

export async function removeDeliveryItem(id: string) {
  const { error } = await supabaseAdmin
    .from("product_codes")
    .delete()
    .eq("id", id)
    .eq("is_sold", false);
  if (error) throw error;
  return { ok: true };
}

export async function updateDeliveryItem(id: string, content: string) {
  const value = content.trim();
  if (!value) throw new Error("Content is empty");
  const { error } = await supabaseAdmin
    .from("product_codes")
    .update({ code: value })
    .eq("id", id)
    .eq("is_sold", false);
  if (error) throw error;
  return { ok: true };
}

export async function addCodes(productId: string, codes: string[]) {
  const rows = codes
    .map((c) => c.trim())
    .filter(Boolean)
    .map((code) => ({ product_id: productId, code }));
  if (!rows.length) return { added: 0 };
  const { error } = await supabaseAdmin.from("product_codes").insert(rows);
  if (error) throw error;
  await announceProduct(productId, rows.length).catch(() => undefined);
  return { added: rows.length };
}

const SETTING_KEYS = [
  "welcome_message",
  "admin_telegram_id",
  "usdt_bep20_address",
  "binance_pay_id",
  "referral_commission_percent",
  "force_join_enabled",
  "required_channel",
  "required_channel_url",
  "required_group",
  "required_group_url",
  "contact_telegram_username",
  "contact_whatsapp_enabled",
  "contact_whatsapp_number",
];


export async function getSettings() {
  const { data } = await supabaseAdmin.from("bot_settings").select("key,value").in("key", SETTING_KEYS);
  const out: Record<string, string> = {};
  for (const key of SETTING_KEYS) out[key] = "";
  for (const row of data ?? []) out[row.key as string] = (row.value as string) ?? "";
  return out;
}

export async function saveSettings(values: Record<string, string>) {
  const rows = Object.entries(values)
    .filter(([key]) => SETTING_KEYS.includes(key))
    .map(([key, value]) => ({ key, value, updated_at: new Date().toISOString() }));
  if (!rows.length) return { ok: true };
  const { error } = await supabaseAdmin.from("bot_settings").upsert(rows, { onConflict: "key" });
  if (error) throw error;
  // Drop the bot's short-lived caches so new settings apply immediately.
  await import("./bot-logic.server").then((m) => m.clearBotCaches()).catch(() => undefined);
  return { ok: true };
}

export async function replyTicket(id: string, reply: string) {
  const { data: ticket } = await supabaseAdmin
    .from("support_tickets")
    .select("telegram_id")
    .eq("id", id)
    .maybeSingle();
  await supabaseAdmin.from("support_tickets").update({ reply, status: "closed" }).eq("id", id);
  if (ticket) {
    await sendMessage(ticket.telegram_id as number, `🎫 <b>Support reply</b>\n\n${reply}`).catch(
      () => undefined,
    );
  }
  return { ok: true };
}

export async function pendingTransactions() {
  const { data } = await supabaseAdmin
    .from("transactions")
    .select("*")
    .eq("status", "pending")
    .order("created_at", { ascending: false })
    .limit(50);
  return data ?? [];
}

export async function approveTransaction(id: string) {
  const { data: tx } = await supabaseAdmin.from("transactions").select("*").eq("id", id).maybeSingle();
  if (!tx) throw new Error("Transaction not found");
  await supabaseAdmin.from("transactions").update({ status: "completed" }).eq("id", id);
  const { data: user } = await supabaseAdmin
    .from("bot_users")
    .select("balance")
    .eq("telegram_id", tx.telegram_id)
    .maybeSingle();
  if (user) {
    const next = Number(user.balance) + Number(tx.amount);
    await supabaseAdmin.from("bot_users").update({ balance: next }).eq("telegram_id", tx.telegram_id);
    await sendMessage(
      tx.telegram_id as number,
      `✅ Top-up of <b>${Number(tx.amount).toFixed(2)}</b> confirmed.\nNew balance: <b>${next.toFixed(2)}</b>`,
    ).catch(() => undefined);
  }
  return { ok: true };
}

export async function getButtonLabels() {
  const { BUTTON_KEYS, readButtonLabels } = await import("./labels.server");
  return { keys: BUTTON_KEYS, values: await readButtonLabels() };
}

export async function saveButtonLabels(values: Record<string, string>) {
  const { writeButtonLabels } = await import("./labels.server");
  return writeButtonLabels(values);
}

export async function testBinance() {
  const { binanceDiagnostics } = await import("./payments.server");
  return binanceDiagnostics();
}
