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
    stock: (codes ?? []).filter((c) => c.product_id === p.id && !c.is_sold).length,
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

export async function saveProduct(input: {
  id?: string;
  name: string;
  emoji: string;
  description: string;
  category: string;
  price: number;
  is_active: boolean;
}) {
  if (input.id) {
    await supabaseAdmin
      .from("products")
      .update({
        name: input.name,
        emoji: input.emoji,
        description: input.description,
        category: input.category,
        price: input.price,
        is_active: input.is_active,
      })
      .eq("id", input.id);
    return { id: input.id };
  }
  const { data, error } = await supabaseAdmin
    .from("products")
    .insert({
      name: input.name,
      emoji: input.emoji,
      description: input.description,
      category: input.category,
      price: input.price,
      is_active: input.is_active,
    })
    .select("id")
    .single();
  if (error) throw error;
  return { id: data.id };
}

export async function addCodes(productId: string, codes: string[]) {
  const rows = codes
    .map((c) => c.trim())
    .filter(Boolean)
    .map((code) => ({ product_id: productId, code }));
  if (!rows.length) return { added: 0 };
  const { error } = await supabaseAdmin.from("product_codes").insert(rows);
  if (error) throw error;
  return { added: rows.length };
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
