/**
 * Telegram digital-product store bot logic. Server-only.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { answerCallback, editMessage, sendMessage, type InlineButton } from "./telegram.server";

type BotUser = {
  id: string;
  telegram_id: number;
  username: string | null;
  first_name: string | null;
  balance: number;
  points: number;
  referral_code: string;
  referral_count: number;
  is_banned: boolean;
  state: Record<string, unknown>;
};

const CURRENCY = "USDT";

const SUPPORT_TOPICS: Record<string, string> = {
  paid: "I paid but wasn't credited",
  topup: "Top up / payment issue",
  delivery: "Orders / delivery issue",
  warranty: "Warranty request",
  account: "Account / login issue",
  other: "Other issue",
};

function money(n: number) {
  return `${Number(n).toFixed(2)} ${CURRENCY}`;
}

function randomCode() {
  return Math.random().toString(36).slice(2, 8).toUpperCase();
}

async function setting(key: string, fallback = "") {
  const { data } = await supabaseAdmin
    .from("bot_settings")
    .select("value")
    .eq("key", key)
    .maybeSingle();
  return (data?.value as string | null) ?? fallback;
}

async function logMessage(
  telegramId: number,
  direction: "in" | "out",
  text: string | null,
  updateId?: number,
  raw?: unknown,
) {
  await supabaseAdmin.from("messages").insert({
    telegram_id: telegramId,
    direction,
    text,
    update_id: updateId ?? null,
    raw: (raw as never) ?? null,
  });
}

async function reply(chatId: number, text: string, rows?: InlineButton[][]) {
  await sendMessage(chatId, text, rows);
  await logMessage(chatId, "out", text.replace(/<[^>]+>/g, ""));
}

async function getOrCreateUser(from: any, referralCode?: string): Promise<BotUser> {
  const telegramId = from.id as number;
  const { data: existing } = await supabaseAdmin
    .from("bot_users")
    .select("*")
    .eq("telegram_id", telegramId)
    .maybeSingle();

  if (existing) {
    await supabaseAdmin
      .from("bot_users")
      .update({
        username: from.username ?? existing.username,
        first_name: from.first_name ?? existing.first_name,
        last_seen_at: new Date().toISOString(),
      })
      .eq("telegram_id", telegramId);
    return existing as unknown as BotUser;
  }

  let referrer: number | null = null;
  if (referralCode) {
    const { data: ref } = await supabaseAdmin
      .from("bot_users")
      .select("telegram_id")
      .eq("referral_code", referralCode)
      .maybeSingle();
    if (ref && ref.telegram_id !== telegramId) referrer = ref.telegram_id as number;
  }

  const { data: created, error } = await supabaseAdmin
    .from("bot_users")
    .insert({
      telegram_id: telegramId,
      username: from.username ?? null,
      first_name: from.first_name ?? null,
      last_name: from.last_name ?? null,
      language: from.language_code ?? "en",
      referral_code: `${telegramId.toString(36).toUpperCase()}${randomCode()}`,
      referred_by: referrer,
    })
    .select("*")
    .single();
  if (error) throw error;

  if (referrer) {
    const reward = parseInt(await setting("referral_reward_points", "1"), 10) || 1;
    const { data: refUser } = await supabaseAdmin
      .from("bot_users")
      .select("points, referral_count")
      .eq("telegram_id", referrer)
      .maybeSingle();
    if (refUser) {
      await supabaseAdmin
        .from("bot_users")
        .update({
          points: (refUser.points ?? 0) + reward,
          referral_count: (refUser.referral_count ?? 0) + 1,
        })
        .eq("telegram_id", referrer);
      await reply(
        referrer,
        `🎉 New referral joined! You earned <b>${reward}</b> point(s).`,
      ).catch(() => undefined);
    }
  }

  return created as unknown as BotUser;
}

async function setState(telegramId: number, state: Record<string, unknown>) {
  await supabaseAdmin
    .from("bot_users")
    .update({ state: state as never })
    .eq("telegram_id", telegramId);
}

function mainMenuRows(): InlineButton[][] {
  return [
    [
      { text: "🛒 Products", callback_data: "products" },
      { text: "💰 Wallet", callback_data: "wallet" },
    ],
    [
      { text: "📦 My Orders", callback_data: "orders" },
      { text: "🤝 Refer & Earn", callback_data: "refer" },
    ],
    [
      { text: "🎫 Support", callback_data: "support" },
      { text: "👤 Profile", callback_data: "profile" },
    ],
  ];
}

async function mainMenuText(user: BotUser) {
  const welcome = await setting(
    "welcome_message",
    "Welcome to our store!",
  );
  return [
    `🏪 <b>Store</b>`,
    ``,
    welcome,
    ``,
    `💰 Balance: <b>${money(user.balance)}</b>`,
    `⭐ Points: <b>${user.points}</b>`,
  ].join("\n");
}

async function stockOf(productId: string) {
  const { count } = await supabaseAdmin
    .from("product_codes")
    .select("id", { count: "exact", head: true })
    .eq("product_id", productId)
    .eq("is_sold", false);
  return count ?? 0;
}

async function productListRows(): Promise<{ text: string; rows: InlineButton[][] }> {
  const { data: products } = await supabaseAdmin
    .from("products")
    .select("*")
    .eq("is_active", true)
    .order("sort_order", { ascending: true });

  if (!products?.length) {
    return { text: "No products available right now.", rows: [[{ text: "⬅️ Back", callback_data: "menu" }]] };
  }

  const rows: InlineButton[][] = [];
  const lines: string[] = ["🛒 <b>Products</b>", ""];
  for (const p of products) {
    const stock = await stockOf(p.id);
    const tag = stock > 0 ? `📦 ${stock}` : "PRE-ORDER";
    lines.push(`${p.emoji} <b>${p.name}</b> — ${money(Number(p.price))} | ${tag}`);
    rows.push([{ text: `${p.emoji} ${p.name} · ${money(Number(p.price))}`, callback_data: `p:${p.id}` }]);
  }
  rows.push([{ text: "⬅️ Back", callback_data: "menu" }]);
  return { text: lines.join("\n"), rows };
}

async function productDetail(productId: string) {
  const { data: p } = await supabaseAdmin.from("products").select("*").eq("id", productId).maybeSingle();
  if (!p) return null;
  const stock = await stockOf(productId);
  const text = [
    `${p.emoji} <b>${p.name}</b>`,
    ``,
    p.description ?? "",
    ``,
    `💵 Price: <b>${money(Number(p.price))}</b>`,
    `📦 Stock: <b>${stock > 0 ? stock : "PRE-ORDER"}</b>`,
    `🔥 Sold: <b>${p.sold_count}</b>`,
    ``,
    `Select quantity:`,
  ].join("\n");
  const rows: InlineButton[][] = [
    [1, 2, 3, 5].map((q) => ({ text: `${q}`, callback_data: `buy:${productId}:${q}` })),
    [{ text: "⬅️ Products", callback_data: "products" }],
  ];
  return { text, rows };
}

async function purchase(user: BotUser, productId: string, quantity: number) {
  const { data: p } = await supabaseAdmin.from("products").select("*").eq("id", productId).maybeSingle();
  if (!p) return "Product not found.";

  const unit = Number(p.price);
  const total = unit * quantity;

  const { data: codes } = await supabaseAdmin
    .from("product_codes")
    .select("*")
    .eq("product_id", productId)
    .eq("is_sold", false)
    .limit(quantity);

  const available = codes?.length ?? 0;
  const { data: order } = await supabaseAdmin
    .from("orders")
    .insert({
      telegram_id: user.telegram_id,
      product_id: productId,
      product_name: p.name,
      quantity,
      unit_price: unit,
      total,
      payment_method: "wallet",
      status: "pending",
    })
    .select("*")
    .single();

  if (Number(user.balance) < total) {
    return [
      `🧾 <b>Order created</b> #${order?.order_no}`,
      `${p.emoji} ${p.name} × ${quantity}`,
      `Total: <b>${money(total)}</b>`,
      ``,
      `❌ Not enough wallet balance (${money(user.balance)}).`,
      `Use 💰 Wallet → Deposit to top up, then reorder.`,
    ].join("\n");
  }

  if (available < quantity) {
    await supabaseAdmin.from("orders").update({ status: "preorder" }).eq("id", order!.id);
    return [
      `🧾 <b>Order created</b> #${order?.order_no}`,
      `${p.emoji} ${p.name} × ${quantity}`,
      `Total: <b>${money(total)}</b>`,
      ``,
      `⏳ Out of stock — marked as <b>PRE-ORDER</b>. Our team will deliver shortly.`,
    ].join("\n");
  }

  const codeValues = codes!.map((c) => c.code as string);
  await supabaseAdmin
    .from("product_codes")
    .update({ is_sold: true, sold_to: user.telegram_id, order_id: order!.id })
    .in(
      "id",
      codes!.map((c) => c.id),
    );

  await supabaseAdmin
    .from("bot_users")
    .update({ balance: Number(user.balance) - total })
    .eq("telegram_id", user.telegram_id);

  await supabaseAdmin
    .from("orders")
    .update({ status: "completed", delivered_codes: codeValues })
    .eq("id", order!.id);

  await supabaseAdmin
    .from("products")
    .update({ sold_count: (p.sold_count ?? 0) + quantity })
    .eq("id", productId);

  await supabaseAdmin.from("transactions").insert({
    telegram_id: user.telegram_id,
    amount: -total,
    kind: "purchase",
    method: "wallet",
    note: `${p.name} × ${quantity}`,
  });

  return [
    `✅ <b>Order completed</b> #${order?.order_no}`,
    `${p.emoji} ${p.name} × ${quantity}`,
    `Paid: <b>${money(total)}</b>`,
    ``,
    `🔑 Your items:`,
    ...codeValues.map((c) => `<code>${c}</code>`),
    ``,
    `💰 New balance: <b>${money(Number(user.balance) - total)}</b>`,
  ].join("\n");
}

async function walletView(user: BotUser) {
  const { data: txs } = await supabaseAdmin
    .from("transactions")
    .select("*")
    .eq("telegram_id", user.telegram_id)
    .order("created_at", { ascending: false })
    .limit(5);

  const lines = [
    `💰 <b>Wallet</b>`,
    ``,
    `Balance: <b>${money(user.balance)}</b>`,
    `Points: <b>${user.points}</b>`,
    ``,
    `<b>Recent activity</b>`,
    ...(txs?.length
      ? txs.map(
          (t) =>
            `${Number(t.amount) >= 0 ? "➕" : "➖"} ${money(Math.abs(Number(t.amount)))} · ${t.kind}`,
        )
      : ["No transactions yet."]),
  ];
  const rows: InlineButton[][] = [
    [{ text: "➕ Deposit", callback_data: "deposit" }],
    [{ text: "⬅️ Back", callback_data: "menu" }],
  ];
  return { text: lines.join("\n"), rows };
}

async function ordersView(user: BotUser) {
  const { data: orders } = await supabaseAdmin
    .from("orders")
    .select("*")
    .eq("telegram_id", user.telegram_id)
    .order("created_at", { ascending: false })
    .limit(10);

  const lines = [`📦 <b>My Orders</b>`, ""];
  if (!orders?.length) lines.push("You have no orders yet.");
  for (const o of orders ?? []) {
    lines.push(
      `#${o.order_no} · ${o.product_name} × ${o.quantity} · ${money(Number(o.total))} · <b>${o.status}</b>`,
    );
    if (o.status === "completed" && (o.delivered_codes as string[])?.length) {
      for (const c of o.delivered_codes as string[]) lines.push(`   🔑 <code>${c}</code>`);
    }
  }
  return { text: lines.join("\n"), rows: [[{ text: "⬅️ Back", callback_data: "menu" }]] };
}

async function referView(user: BotUser, botUsername: string) {
  const link = `https://t.me/${botUsername}?start=${user.referral_code}`;
  return {
    text: [
      `🤝 <b>Refer & Earn</b>`,
      ``,
      `Invite friends and earn points on every signup.`,
      ``,
      `Your link:`,
      `<code>${link}</code>`,
      ``,
      `👥 Referrals: <b>${user.referral_count}</b>`,
      `⭐ Points: <b>${user.points}</b>`,
    ].join("\n"),
    rows: [[{ text: "⬅️ Back", callback_data: "menu" }]] as InlineButton[][],
  };
}

function supportView() {
  const rows: InlineButton[][] = Object.entries(SUPPORT_TOPICS).map(([k, v]) => [
    { text: v, callback_data: `sup:${k}` },
  ]);
  rows.push([{ text: "📋 My tickets", callback_data: "tickets" }]);
  rows.push([{ text: "⬅️ Back", callback_data: "menu" }]);
  return { text: "🎫 <b>Support Center</b>\n\nChoose a topic:", rows };
}

export async function handleUpdate(update: any) {
  const callback = update.callback_query;
  const message = update.message ?? update.edited_message;
  const from = callback?.from ?? message?.from;
  if (!from) return;

  const chatId: number = callback?.message?.chat?.id ?? message?.chat?.id;
  const startPayload =
    typeof message?.text === "string" && message.text.startsWith("/start ")
      ? message.text.slice(7).trim()
      : undefined;

  const user = await getOrCreateUser(from, startPayload);
  if (user.is_banned) return;

  if (message) {
    await logMessage(chatId, "in", message.text ?? "[non-text]", update.update_id, update);
  }

  const botUsername = (await setting("bot_username", "")) || "your_bot";

  // ---- callback queries ----
  if (callback) {
    const data: string = callback.data ?? "";
    const messageId: number = callback.message?.message_id;
    await answerCallback(callback.id).catch(() => undefined);

    const show = async (text: string, rows?: InlineButton[][]) => {
      await editMessage(chatId, messageId, text, rows).catch(() => sendMessage(chatId, text, rows));
      await logMessage(chatId, "out", text.replace(/<[^>]+>/g, ""));
    };

    if (data === "menu") return show(await mainMenuText(user), mainMenuRows());
    if (data === "products") {
      const v = await productListRows();
      return show(v.text, v.rows);
    }
    if (data.startsWith("p:")) {
      const v = await productDetail(data.slice(2));
      if (!v) return show("Product not found.", [[{ text: "⬅️ Back", callback_data: "products" }]]);
      return show(v.text, v.rows);
    }
    if (data.startsWith("buy:")) {
      const [, productId, qty] = data.split(":");
      const result = await purchase(user, productId, Math.max(1, parseInt(qty, 10) || 1));
      return show(result, [
        [{ text: "🛒 More products", callback_data: "products" }],
        [{ text: "🏠 Menu", callback_data: "menu" }],
      ]);
    }
    if (data === "wallet") {
      const v = await walletView(user);
      return show(v.text, v.rows);
    }
    if (data === "deposit") {
      await setState(user.telegram_id, { awaiting: "deposit" });
      return show(
        [
          `➕ <b>Deposit</b>`,
          ``,
          `Send the amount you want to top up (e.g. <code>10</code>).`,
          `Our team will confirm your payment and credit your wallet.`,
        ].join("\n"),
        [[{ text: "⬅️ Back", callback_data: "wallet" }]],
      );
    }
    if (data === "orders") {
      const v = await ordersView(user);
      return show(v.text, v.rows);
    }
    if (data === "refer") {
      const v = await referView(user, botUsername);
      return show(v.text, v.rows);
    }
    if (data === "support") {
      const v = supportView();
      return show(v.text, v.rows);
    }
    if (data.startsWith("sup:")) {
      const topic = data.slice(4);
      await setState(user.telegram_id, { awaiting: "support", topic });
      return show(
        `🎫 <b>${SUPPORT_TOPICS[topic] ?? "Support"}</b>\n\nDescribe your issue in one message.`,
        [[{ text: "⬅️ Back", callback_data: "support" }]],
      );
    }
    if (data === "tickets") {
      const { data: tickets } = await supabaseAdmin
        .from("support_tickets")
        .select("*")
        .eq("telegram_id", user.telegram_id)
        .order("created_at", { ascending: false })
        .limit(10);
      const lines = ["📋 <b>My tickets</b>", ""];
      if (!tickets?.length) lines.push("No tickets yet.");
      for (const t of tickets ?? []) {
        lines.push(`• ${SUPPORT_TOPICS[t.topic] ?? t.topic} — <b>${t.status}</b>`);
        if (t.reply) lines.push(`   ↳ ${t.reply}`);
      }
      return show(lines.join("\n"), [[{ text: "⬅️ Back", callback_data: "support" }]]);
    }
    if (data === "profile") {
      return show(
        [
          `👤 <b>Profile</b>`,
          ``,
          `ID: <code>${user.telegram_id}</code>`,
          `Username: @${user.username ?? "-"}`,
          `Balance: <b>${money(user.balance)}</b>`,
          `Points: <b>${user.points}</b>`,
          `Referrals: <b>${user.referral_count}</b>`,
        ].join("\n"),
        [[{ text: "⬅️ Back", callback_data: "menu" }]],
      );
    }
    return show(await mainMenuText(user), mainMenuRows());
  }

  // ---- plain messages ----
  const text: string = message?.text ?? "";

  if (text.startsWith("/start")) {
    await setState(user.telegram_id, {});
    return reply(chatId, await mainMenuText(user), mainMenuRows());
  }
  if (text.startsWith("/help")) {
    return reply(
      chatId,
      "Commands:\n/start — main menu\n/products — browse store\n/balance — wallet\n/orders — purchase history\n/support — get help",
      mainMenuRows(),
    );
  }
  if (text.startsWith("/products")) {
    const v = await productListRows();
    return reply(chatId, v.text, v.rows);
  }
  if (text.startsWith("/balance")) {
    const v = await walletView(user);
    return reply(chatId, v.text, v.rows);
  }
  if (text.startsWith("/orders")) {
    const v = await ordersView(user);
    return reply(chatId, v.text, v.rows);
  }
  if (text.startsWith("/support")) {
    const v = supportView();
    return reply(chatId, v.text, v.rows);
  }

  const state = (user.state ?? {}) as { awaiting?: string; topic?: string };

  if (state.awaiting === "deposit") {
    const amount = parseFloat(text.replace(/[^0-9.]/g, ""));
    await setState(user.telegram_id, {});
    if (!amount || amount <= 0) return reply(chatId, "Invalid amount. Try 💰 Wallet → Deposit again.", mainMenuRows());
    await supabaseAdmin.from("transactions").insert({
      telegram_id: user.telegram_id,
      amount,
      kind: "deposit",
      method: "manual",
      status: "pending",
      note: "Requested from bot",
    });
    return reply(
      chatId,
      `🧾 Top-up request for <b>${money(amount)}</b> received.\nOur team will review and credit your wallet.`,
      mainMenuRows(),
    );
  }

  if (state.awaiting === "support") {
    await setState(user.telegram_id, {});
    await supabaseAdmin.from("support_tickets").insert({
      telegram_id: user.telegram_id,
      topic: state.topic ?? "other",
      message: text,
    });
    return reply(chatId, "🎫 Ticket created. Our team will reply here shortly.", mainMenuRows());
  }

  return reply(chatId, await mainMenuText(user), mainMenuRows());
}
