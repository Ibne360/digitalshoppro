/**
 * Telegram digital-product store bot logic. Server-only.
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import {
  answerCallback,
  editMessage,
  replyKeyboard,
  sendMessage,
  sendPhoto,
  deleteMessage,
  type InlineButton,
} from "./telegram.server";
import { LANGS, SUPPORT_TOPICS, normalizeLang, t, type Lang } from "./i18n.server";
import { joinCopy, joinGate, clearJoinGateCache } from "./join-gate.server";
import { notifyAdminNewOrder } from "./notify.server";
import { applyButtonLabels } from "./labels.server";


import {
  createCryptoIntent,
  paymentConfig,
  reconcileBep20,
} from "./payments.server";

type BotUser = {
  id: string;
  telegram_id: number;
  username: string | null;
  first_name: string | null;
  language: string;
  balance: number;
  points: number;
  referral_code: string;
  referral_count: number;
  referral_earnings: number;
  is_banned: boolean;
  state: Record<string, unknown>;
};

const JOIN_VERIFIED_KEY = "_joinVerifiedUntil";
const JOIN_VERIFIED_TTL = 30 * 60_000;

const CURRENCY = "USDT";

function money(n: number) {
  return `${Number(n).toFixed(2)} ${CURRENCY}`;
}

function randomCode() {
  return Math.random().toString(36).slice(2, 8).toUpperCase();
}

/** Short-lived settings cache so a button tap does not re-query the DB every time. */
const settingCache = new Map<string, { at: number; value: string }>();
const SETTING_TTL = 30_000;

async function setting(key: string, fallback = "") {
  const hit = settingCache.get(key);
  if (hit && Date.now() - hit.at < SETTING_TTL) return hit.value || fallback;
  const { data } = await supabaseAdmin
    .from("bot_settings")
    .select("value")
    .eq("key", key)
    .maybeSingle();
  const value = (data?.value as string | null) ?? "";
  settingCache.set(key, { at: Date.now(), value });
  return value || fallback;
}

/** Called by the admin panel after saving settings so changes apply instantly. */
export function clearBotCaches() {
  settingCache.clear();
  clearJoinGateCache();
}

/** Runs background work without blocking the reply to the user. */
function background(promise: PromiseLike<unknown>) {
  // Supabase query builders are thenable but have no `.catch`, so wrap first.
  void Promise.resolve(promise).catch(() => undefined);
}

/** Waits at most `ms` for slow external work, then continues (work keeps running). */
async function raceTimeout(promise: PromiseLike<unknown>, ms: number) {
  const settled = Promise.resolve(promise).catch(() => undefined);
  await Promise.race([settled, new Promise((resolve) => setTimeout(resolve, ms))]);
}

function logMessage(
  telegramId: number,
  direction: "in" | "out",
  text: string | null,
  updateId?: number,
  raw?: unknown,
) {
  // Fire-and-forget: message logging must never delay the bot's response.
  background(
    supabaseAdmin.from("messages").insert({
      telegram_id: telegramId,
      direction,
      text,
      update_id: updateId ?? null,
      raw: (raw as never) ?? null,
    }) as unknown as Promise<unknown>,
  );
}

async function reply(
  chatId: number,
  text: string,
  rows?: InlineButton[][],
  replyMarkup?: Record<string, unknown>,
) {
  await sendMessage(chatId, text, rows, replyMarkup);
  logMessage(chatId, "out", text.replace(/<[^>]+>/g, ""));
}

async function getOrCreateUser(from: any, referralCode?: string): Promise<BotUser> {
  const telegramId = from.id as number;
  const { data: existing } = await supabaseAdmin
    .from("bot_users")
    .select("*")
    .eq("telegram_id", telegramId)
    .maybeSingle();

  if (existing) {
    // Presence tracking is useful, but it must not block every button response.
    background(
      supabaseAdmin
        .from("bot_users")
        .update({
          username: from.username ?? existing.username,
          first_name: from.first_name ?? existing.first_name,
          last_seen_at: new Date().toISOString(),
        })
        .eq("telegram_id", telegramId) as unknown as Promise<unknown>,
    );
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
      language: normalizeLang(from.language_code),
      referral_code: `${telegramId.toString(36).toUpperCase()}${randomCode()}`,
      referred_by: referrer,
    })
    .select("*")
    .single();
  if (error) throw error;

  if (referrer) {
    const { data: refUser } = await supabaseAdmin
      .from("bot_users")
      .select("referral_count")
      .eq("telegram_id", referrer)
      .maybeSingle();
    if (refUser) {
      await supabaseAdmin
        .from("bot_users")
        .update({ referral_count: (refUser.referral_count ?? 0) + 1 })
        .eq("telegram_id", referrer);
      await sendMessage(referrer, "🎉 A new referral joined your team!").catch(() => undefined);
    }
  }

  return created as unknown as BotUser;
}

async function setState(
  telegramId: number,
  state: Record<string, unknown>,
  currentState?: Record<string, unknown>,
) {
  const verifiedUntil = Number(currentState?.[JOIN_VERIFIED_KEY] ?? 0);
  await supabaseAdmin
    .from("bot_users")
    .update({
      state: {
        ...state,
        ...(verifiedUntil > Date.now() ? { [JOIN_VERIFIED_KEY]: verifiedUntil } : {}),
      } as never,
    })
    .eq("telegram_id", telegramId);
}

// ---------- keyboards ----------

// Telegram has no button-colour API, so each action carries a fixed colour-coded
// emoji pair — the same trick the colourful shop bots use.
function mainMenuRows(lang: Lang): InlineButton[][] {
  return [
    [{ text: `🛒 ${t(lang, "products")}`, callback_data: "products" }],
    [
      { text: `🏦 ${t(lang, "wallet")}`, callback_data: "wallet" },
      { text: `📊 ${t(lang, "orders")}`, callback_data: "orders" },
    ],
    [
      { text: `🤝 ${t(lang, "refer")}`, callback_data: "refer" },
      { text: `🆘 ${t(lang, "support")}`, callback_data: "support" },
    ],
    [
      { text: `👤 ${t(lang, "profile")}`, callback_data: "profile" },
      { text: `🌐 ${t(lang, "language")}`, callback_data: "lang" },
    ],
  ];
}


/** Persistent buttons under the text input field. */
function persistentKeyboard(lang: Lang) {
  return replyKeyboard([
    [`🛒 ${t(lang, "products")}`, `💰 ${t(lang, "wallet")}`],
    [`📦 ${t(lang, "orders")}`, `🤝 ${t(lang, "refer")}`],
    [`🎫 ${t(lang, "support")}`, `🌐 ${t(lang, "language")}`],
  ]);
}

async function mainMenuText(user: BotUser, lang: Lang) {
  const welcome = await setting("welcome_message", "Welcome to our store!");
  return [
    `🏪 <b>${t(lang, "store")}</b>`,
    ``,
    welcome,
    ``,
    `💰 ${t(lang, "balance")}: <b>${money(user.balance)}</b>`,
    `⭐ ${t(lang, "points")}: <b>${user.points}</b>`,
  ].join("\n");
}

// ---------- products ----------

async function stockOf(product: any) {
  if (product.force_out_of_stock) return 0;
  if (product.shared_delivery) return 9999;
  const { count } = await supabaseAdmin
    .from("product_codes")
    .select("id", { count: "exact", head: true })
    .eq("product_id", product.id)
    .eq("is_sold", false);
  return (count ?? 0) + Number(product.stock_quantity ?? 0);
}

function stockTier(stock: number, threshold: number) {
  if (stock <= 0) return { rank: 2, dot: "🔴" };
  if (stock <= threshold) return { rank: 1, dot: "⚪️" };
  return { rank: 0, dot: "🟢" };
}

async function productListRows(lang: Lang): Promise<{ text: string; rows: InlineButton[][] }> {
  const { data: products } = await supabaseAdmin
    .from("products")
    .select("*")
    .eq("is_active", true)
    .order("sort_order", { ascending: true });

  if (!products?.length) {
    return {
      text: t(lang, "no_products"),
      rows: [[{ text: `⬅️ ${t(lang, "back")}`, callback_data: "menu" }]],
    };
  }

  const enriched = [];
  for (const p of products) {
    const stock = await stockOf(p);
    const tier = stockTier(stock, Number(p.low_stock_threshold ?? 3));
    enriched.push({ p, stock, ...tier });
  }
  enriched.sort((a, b) => a.rank - b.rank || Number(a.p.sort_order) - Number(b.p.sort_order));

  const rows: InlineButton[][] = enriched.map((e) => [
    {
      text: `${e.dot} ${e.p.emoji} ${e.p.name} — ${
        Number(e.p.price) <= 0 ? "🎁 FREE" : `$${Number(e.p.price).toFixed(2)}`
      } (${
        e.p.shared_delivery
          ? "♾"
          : e.stock > 0
            ? `${t(lang, "stock")}: ${e.stock}`
            : t(lang, "out_of_stock")
      })`,
      callback_data: `p:${e.p.id}`,
    },
  ]);
  rows.push([
    { text: `🔄 ${t(lang, "refresh")}`, callback_data: "products" },
    { text: `⬅️ ${t(lang, "back")}`, callback_data: "menu" },
  ]);

  const text = [
    `🛍 <b>${t(lang, "products")}</b>`,
    ``,
    `🟢 ${t(lang, "in_stock")}  ⚪️ ${t(lang, "limited")}  🔴 ${t(lang, "out_of_stock")}`,
  ].join("\n");
  return { text, rows };
}

async function productDetail(productId: string, lang: Lang) {
  const { data: p } = await supabaseAdmin
    .from("products")
    .select("*")
    .eq("id", productId)
    .maybeSingle();
  if (!p) return null;
  const stock = await stockOf(p);
  const tier = stockTier(stock, Number(p.low_stock_threshold ?? 3));
  const escape = (s: string) =>
    s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  const descLines = (p.description ?? "")
    .split("\n")
    .map((line: string) => escape(line.trim()))
    .join("\n")
    .trim();
  // Telegram blockquote = the highlighted "quoted" description block.
  const description = descLines
    ? `<blockquote>💬 <b>Description:</b>\n${descLines}</blockquote>`
    : "";

  const text = [
    `${p.emoji} <b>${escape(p.name)}</b>`,
    `<i>${escape(p.category ?? "")}</i>`,
    `━━━━━━━━━━━━━━`,
    `💵 ${t(lang, "price")}: <b>${Number(p.price) <= 0 ? "🎁 FREE" : money(Number(p.price))}</b>`,
    p.shared_delivery
      ? `♾ ${t(lang, "stock")}: <b>Unlimited</b>`
      : `${tier.dot} ${t(lang, "stock")}: <b>${stock > 0 ? stock : t(lang, "out_of_stock")}</b>`,
    `🔥 ${t(lang, "sold")}: <b>${p.sold_count}</b>`,
    `🚚 ${p.shared_delivery || p.delivery_type !== "manual" ? "Auto" : "Manual"} ⚡`,
    description,
    p.warranty ? `🛡 ${t(lang, "warranty")}: <b>${escape(p.warranty)}</b>` : "",
    ``,
    `${t(lang, "select_qty")}`,
  ]
    .filter((l) => l !== "")
    .join("\n");

  const rows: InlineButton[][] = [
    p.shared_delivery
      ? [{ text: `${Number(p.price) <= 0 ? "🎁 Get it free" : "🛒 Buy"}`, callback_data: `buy:${productId}:1` }]
      : [1, 2, 3, 5].map((q) => ({ text: `🛒 ${q}`, callback_data: `buy:${productId}:${q}` })),
    [
      { text: `🔄 ${t(lang, "refresh")}`, callback_data: `p:${productId}` },
      { text: `⬅️ ${t(lang, "products")}`, callback_data: "products" },
    ],
  ];
  const photo: string | null = (p.image_url ?? "").trim() || null;
  // Photo captions are capped at 1024 characters by Telegram.
  const caption = text.length > 1024 ? `${text.slice(0, 1000)}…` : text;
  return { text, rows, photo, caption };
}

async function payReferralCommission(buyer: BotUser, total: number) {
  const { data: row } = await supabaseAdmin
    .from("bot_users")
    .select("referred_by")
    .eq("telegram_id", buyer.telegram_id)
    .maybeSingle();
  const referrer = row?.referred_by as number | null;
  if (!referrer) return;

  const cfg = await paymentConfig();
  const percent = parseFloat(cfg.referral_commission_percent || "5") || 5;
  const commission = Number(((total * percent) / 100).toFixed(2));
  if (commission <= 0) return;

  const { data: refUser } = await supabaseAdmin
    .from("bot_users")
    .select("balance,referral_earnings,language")
    .eq("telegram_id", referrer)
    .maybeSingle();
  if (!refUser) return;

  await supabaseAdmin
    .from("bot_users")
    .update({
      balance: Number(refUser.balance) + commission,
      referral_earnings: Number(refUser.referral_earnings ?? 0) + commission,
    })
    .eq("telegram_id", referrer);

  await supabaseAdmin.from("transactions").insert({
    telegram_id: referrer,
    amount: commission,
    kind: "referral",
    method: "commission",
    status: "completed",
    note: `${percent}% of ${total.toFixed(2)} from referral purchase`,
  });

  const refLang = normalizeLang(refUser.language as string);
  await sendMessage(
    referrer,
    `🤝 ${t(refLang, "commission_received", { amount: commission.toFixed(2) })}`,
  ).catch(() => undefined);
}

type PurchaseResult = { text: string; rows?: InlineButton[][] };

type ContactDetails = {
  orderNo?: number | string;
  productName?: string;
  quantity?: number;
  unitPrice?: number;
  total?: number;
  payMethod?: string;
  manualCount?: number;
  user?: BotUser;
};

/** Builds the pre-filled message the buyer sends to the admin. */
function contactNote(d: ContactDetails): string {
  if (!d.orderNo && !d.productName) return "Hi, I need help with my order.";
  const u = d.user as any;
  const who = [u?.first_name, u?.username ? `@${u.username}` : null].filter(Boolean).join(" ");
  const lines = [
    `Hi! My order is paid — please deliver 🙏`,
    ``,
    d.orderNo ? `🧾 Order ID: #${d.orderNo}` : "",
    d.productName ? `📦 Product: ${d.productName}` : "",
    d.quantity ? `🔢 Quantity: ${d.quantity}` : "",
    typeof d.unitPrice === "number" ? `🏷 Unit price: ${d.unitPrice.toFixed(2)} USDT` : "",
    typeof d.total === "number" ? `💵 Paid: ${d.total.toFixed(2)} USDT` : "",
    d.payMethod ? `💳 Payment: ${d.payMethod}` : "",
    d.manualCount ? `🚚 Manual delivery: ${d.manualCount} item(s)` : "",
    ``,
    who ? `👤 Buyer: ${who}` : "",
    d.user ? `🆔 Telegram ID: ${d.user.telegram_id}` : "",
    `🕒 ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC`,
  ];
  return lines.filter((l) => l !== "").join("\n").slice(0, 900);
}

/** Reads how the buyer funded the wallet most recently. */
async function lastDepositMethod(telegramId: number): Promise<string> {
  const { data } = await supabaseAdmin
    .from("transactions")
    .select("method, kind, status")
    .eq("telegram_id", telegramId)
    .eq("kind", "deposit")
    .eq("status", "completed")
    .order("created_at", { ascending: false })
    .limit(1);
  const map: Record<string, string> = {
    binance: "Binance Pay",
    binance_pay: "Binance Pay",
    usdt: "USDT (BEP20)",
    usdt_bep20: "USDT (BEP20)",
    admin: "Added by admin",
  };
  const m = String(data?.[0]?.method ?? "").toLowerCase();
  return m ? `Wallet balance (funded via ${map[m] ?? m})` : "Wallet balance";
}

/** Contact buttons shown after a completed purchase (manual delivery). */
async function contactRows(lang: Lang, details: ContactDetails): Promise<InlineButton[][]> {
  const rows: InlineButton[][] = [];
  const tg = (await setting("contact_telegram_username", "")).trim().replace(/^@/, "");
  const waEnabled = (await setting("contact_whatsapp_enabled", "on")).trim().toLowerCase() !== "off";
  const wa = (await setting("contact_whatsapp_number", "")).replace(/[^\d]/g, "");
  const note = contactNote(details);

  if (tg) {
    rows.push([
      { text: t(lang, "contact_telegram_btn"), url: `https://t.me/${tg}?text=${encodeURIComponent(note)}` },
    ]);
  }
  if (waEnabled && wa) {
    rows.push([
      { text: t(lang, "contact_whatsapp_btn"), url: `https://wa.me/${wa}?text=${encodeURIComponent(note)}` },
    ]);
  }
  return rows;
}

async function purchase(
  user: BotUser,
  productId: string,
  quantity: number,
  lang: Lang,
): Promise<PurchaseResult> {
  const { data: p } = await supabaseAdmin
    .from("products")
    .select("*")
    .eq("id", productId)
    .maybeSingle();
  if (!p) return { text: t(lang, "product_not_found") };

  const unit = Number(p.price);

  // ---- shared delivery: one post for everyone, unlimited, instant ----
  if (p.shared_delivery) {
    if (p.force_out_of_stock) {
      return { text: `⛔️ ${t(lang, "out_of_stock")}` };
    }
    const content = String(p.shared_content ?? "").trim();
    if (!content) {
      return { text: `⚠️ ${t(lang, "out_of_stock")}` };
    }
    const sharedTotal = unit; // always a single copy
    if (Number(user.balance) < sharedTotal) {
      return {
        text: [
          `${p.emoji} ${p.name}`,
          `${t(lang, "total")}: <b>${money(sharedTotal)}</b>`,
          ``,
          `❌ ${t(lang, "not_enough_balance")} (${money(user.balance)}).`,
          t(lang, "topup_hint"),
        ].join("\n"),
      };
    }

    const { data: sharedOrder } = await supabaseAdmin
      .from("orders")
      .insert({
        telegram_id: user.telegram_id,
        product_id: productId,
        product_name: p.name,
        quantity: 1,
        unit_price: unit,
        total: sharedTotal,
        payment_method: "wallet",
        status: "completed",
        delivered_codes: [content],
      })
      .select("*")
      .single();

    const balanceLeft = Number(user.balance) - sharedTotal;
    if (sharedTotal > 0) {
      await supabaseAdmin
        .from("bot_users")
        .update({ balance: balanceLeft })
        .eq("telegram_id", user.telegram_id);
      await supabaseAdmin.from("transactions").insert({
        telegram_id: user.telegram_id,
        amount: -sharedTotal,
        kind: "purchase",
        method: "wallet",
        note: `${p.name} × 1`,
      });
      await payReferralCommission(user, sharedTotal);
    }

    await supabaseAdmin
      .from("products")
      .update({ sold_count: (p.sold_count ?? 0) + 1 })
      .eq("id", productId);

    return {
      text: [
        `✅ <b>${t(lang, "order_completed")}</b> #${sharedOrder?.order_no}`,
        `${p.emoji} ${p.name}`,
        `${t(lang, "paid")}: <b>${sharedTotal > 0 ? money(sharedTotal) : "🎁 FREE"}</b>`,
        ``,
        `🔑 ${t(lang, "your_items")}:`,
        ``,
        escapeHtml(content),
        ``,
        `💰 ${t(lang, "new_balance")}: <b>${money(balanceLeft)}</b>`,
      ].join("\n"),
      rows: [[{ text: `⬅️ ${t(lang, "products")}`, callback_data: "products" }]],
    };
  }

  const total = unit * quantity;

  const { data: codes } = await supabaseAdmin
    .from("product_codes")
    .select("*")
    .eq("product_id", productId)
    .eq("is_sold", false)
    .limit(quantity);

  const manualStock = Number(p.stock_quantity ?? 0);
  const manualDelivery = String(p.delivery_type ?? "auto") === "manual";
  const available = p.force_out_of_stock ? 0 : (codes?.length ?? 0) + manualStock;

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
    return {
      text: [
        `🧾 <b>${t(lang, "order_created")}</b> #${order?.order_no}`,
        `${p.emoji} ${p.name} × ${quantity}`,
        `${t(lang, "total")}: <b>${money(total)}</b>`,
        ``,
        `❌ ${t(lang, "not_enough_balance")} (${money(user.balance)}).`,
        t(lang, "topup_hint"),
      ].join("\n"),
    };
  }


  if (available < quantity) {
    await supabaseAdmin.from("orders").update({ status: "preorder" }).eq("id", order!.id);
    return {
      text: [
        `🧾 <b>${t(lang, "order_created")}</b> #${order?.order_no}`,
        `${p.emoji} ${p.name} × ${quantity}`,
        `${t(lang, "total")}: <b>${money(total)}</b>`,
        ``,
        `⏳ ${t(lang, "out_of_stock_notice")}`,
        ``,
        `📩 ${t(lang, "contact_after_order")}`,
      ].join("\n"),
      rows: await contactRows(lang, {
        orderNo: order?.order_no as number,
        productName: `${p.emoji ?? ""} ${p.name}`.trim(),
        quantity,
        unitPrice: Number(p.price),
        total,
        payMethod: await lastDepositMethod(user.telegram_id),
        manualCount: quantity,
        user,
      }),
    };

  }

  const usedCodes = (codes ?? []).slice(0, quantity);
  const codeValues = usedCodes.map((c) => c.code as string);
  if (usedCodes.length) {
    await supabaseAdmin
      .from("product_codes")
      .update({ is_sold: true, sold_to: user.telegram_id, order_id: order!.id })
      .in(
        "id",
        usedCodes.map((c) => c.id),
      );
  }

  const fromManual = quantity - usedCodes.length;
  const balanceAfter = Number(user.balance) - total;

  await supabaseAdmin
    .from("bot_users")
    .update({ balance: balanceAfter })
    .eq("telegram_id", user.telegram_id);

  await supabaseAdmin
    .from("orders")
    .update({
      status: manualDelivery || fromManual > 0 ? "processing" : "completed",
      delivered_codes: codeValues,
    })
    .eq("id", order!.id);

  await supabaseAdmin
    .from("products")
    .update({
      sold_count: (p.sold_count ?? 0) + quantity,
      stock_quantity: Math.max(0, manualStock - fromManual),
    })
    .eq("id", productId);

  await supabaseAdmin.from("transactions").insert({
    telegram_id: user.telegram_id,
    amount: -total,
    kind: "purchase",
    method: "wallet",
    note: `${p.name} × ${quantity}`,
  });

  await payReferralCommission(user, total);

  await notifyAdminNewOrder({
    orderNo: order?.order_no as number,
    productName: p.name as string,
    emoji: p.emoji as string | null,
    quantity,
    total,
    manualCount: fromManual,
    telegramId: user.telegram_id,
    username: (user as any).username ?? null,
    firstName: (user as any).first_name ?? null,
  });


  const rows =
    manualDelivery || fromManual > 0
      ? await contactRows(lang, {
          orderNo: order?.order_no as number,
          productName: `${p.emoji ?? ""} ${p.name}`.trim(),
          quantity,
          unitPrice: Number(p.price),
          total,
          payMethod: await lastDepositMethod(user.telegram_id),
          manualCount: manualDelivery ? quantity : fromManual,
          user,
        })
      : [];

  return {
    text: [
      `✅ <b>${t(lang, "order_completed")}</b> #${order?.order_no}`,
      `${p.emoji} ${p.name} × ${quantity}`,
      `${t(lang, "paid")}: <b>${money(total)}</b>`,
      ``,
      codeValues.length ? `🔑 ${t(lang, "your_items")}:` : "",
      ...codeValues.map((c) =>
        c.includes("\n")
          ? `\n${escapeHtml(c.trim())}\n`
          : `<code>${escapeHtml(c.trim())}</code>`,
      ),
      manualDelivery || fromManual > 0
        ? `⏳ ${manualDelivery ? "This product is delivered manually" : `${fromManual} item(s) will be delivered manually`} — message us below and we'll deliver within minutes.`
        : "",
      rows.length ? `\n📩 ${t(lang, "contact_after_order")}` : "",
      ``,
      `💰 ${t(lang, "new_balance")}: <b>${money(balanceAfter)}</b>`,
    ]
      .filter(Boolean)
      .join("\n"),
    rows,
  };

}

// ---------- wallet / deposits ----------

async function walletView(user: BotUser, lang: Lang) {
  const { data: txs } = await supabaseAdmin
    .from("transactions")
    .select("*")
    .eq("telegram_id", user.telegram_id)
    .order("created_at", { ascending: false })
    .limit(5);

  const lines = [
    `💰 <b>${t(lang, "wallet")}</b>`,
    ``,
    `${t(lang, "balance")}: <b>${money(user.balance)}</b>`,
    `${t(lang, "points")}: <b>${user.points}</b>`,
    ``,
    `<b>${t(lang, "recent_activity")}</b>`,
    ...(txs?.length
      ? txs.map(
          (tx) =>
            `${Number(tx.amount) >= 0 ? "➕" : "➖"} ${money(Math.abs(Number(tx.amount)))} · ${tx.kind}${
              tx.status === "pending" ? " ⏳" : ""
            }`,
        )
      : [t(lang, "no_tx")]),
  ];
  const rows: InlineButton[][] = [
    [{ text: `➕ ${t(lang, "deposit")}`, callback_data: "deposit" }],
    [
      { text: `🔄 ${t(lang, "refresh")}`, callback_data: "wallet" },
      { text: `⬅️ ${t(lang, "back")}`, callback_data: "menu" },
    ],
  ];
  return { text: lines.join("\n"), rows };
}

function depositMethods(lang: Lang) {
  const rows: InlineButton[][] = [
    [{ text: `🟡 ${t(lang, "binance")}`, callback_data: "dep:binance" }],
    [{ text: `🟢 ${t(lang, "usdt")}`, callback_data: "dep:bep20" }],
    [{ text: `⬅️ ${t(lang, "back")}`, callback_data: "wallet" }],
  ];
  return { text: `➕ <b>${t(lang, "deposit")}</b>\n\n${t(lang, "choose_method")}`, rows };
}

async function depositInstructions(user: BotUser, lang: Lang, method: string, amount: number) {
  if (method !== "bep20" && method !== "binance") {
    return `⚠️ ${t(lang, "choose_method")}`;
  }

  const { address, unique } = await createCryptoIntent(
    user.telegram_id,
    method as "binance" | "bep20",
    amount,
  );
  if (!address) {
    return `⚠️ ${method === "bep20" ? "USDT (BEP20)" : "Binance Pay"} is not configured yet. Please contact support.`;
  }
  const body =
    method === "bep20"
      ? [
          `🟢 <b>${t(lang, "usdt")}</b>`,
          ``,
          t(lang, "crypto_instructions", { amount: unique.toFixed(2) }),
          ``,
          `<code>${address}</code>`,
          ``,
          `⚠️ Network: <b>BSC (BEP20)</b> · exact amount required.`,
          ``,
          `🧾 ${t(lang, "send_txid")}`,
        ]
      : [
          `🟡 <b>${t(lang, "binance")}</b>`,
          ``,
          t(lang, "binance_instructions", { amount: unique.toFixed(2), id: address }),
          ``,
          `🧾 ${t(lang, "send_txid")}`,
        ];
  await setState(user.telegram_id, { awaiting: "txid", method, amount: unique }, user.state);
  return body.join("\n");
}

// ---------- other views ----------

async function ordersView(user: BotUser, lang: Lang) {
  const { data: orders } = await supabaseAdmin
    .from("orders")
    .select("*")
    .eq("telegram_id", user.telegram_id)
    .order("created_at", { ascending: false })
    .limit(10);

  const lines = [`📦 <b>${t(lang, "orders")}</b>`, ""];
  if (!orders?.length) lines.push(t(lang, "no_orders"));
  for (const o of orders ?? []) {
    lines.push(
      `#${o.order_no} · ${o.product_name} × ${o.quantity} · ${money(Number(o.total))} · <b>${o.status}</b>`,
    );
    if ((o.delivered_codes as string[])?.length) {
      for (const c of o.delivered_codes as string[]) lines.push(`   🔑 <code>${c}</code>`);
    }
  }
  return {
    text: lines.join("\n"),
    rows: [
      [
        { text: `🔄 ${t(lang, "refresh")}`, callback_data: "orders" },
        { text: `⬅️ ${t(lang, "back")}`, callback_data: "menu" },
      ],
    ] as InlineButton[][],
  };
}

async function referView(user: BotUser, botUsername: string, lang: Lang) {
  const cfg = await paymentConfig();
  const percent = cfg.referral_commission_percent || "5";
  const link = `https://t.me/${botUsername}?start=${user.referral_code}`;
  return {
    text: [
      `🤝 <b>${t(lang, "refer")}</b>`,
      ``,
      t(lang, "refer_text", { percent }),
      ``,
      `${t(lang, "your_link")}:`,
      `<code>${link}</code>`,
      ``,
      `👥 ${t(lang, "referrals")}: <b>${user.referral_count}</b>`,
      `💵 ${t(lang, "earnings")}: <b>${money(user.referral_earnings ?? 0)}</b>`,
    ].join("\n"),
    rows: [
      [{ text: "📤 Share", url: `https://t.me/share/url?url=${encodeURIComponent(link)}` }],
      [{ text: `⬅️ ${t(lang, "back")}`, callback_data: "menu" }],
    ] as InlineButton[][],
  };
}

function escapeHtml(v: string) {
  return v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

/** Pre-filled direct-contact buttons for support (Telegram + WhatsApp). */
async function supportContactRows(
  lang: Lang,
  user: BotUser,
  ctx?: { topic?: string; message?: string },
): Promise<InlineButton[][]> {
  const rows: InlineButton[][] = [];
  const tg = (await setting("contact_telegram_username", "")).trim().replace(/^@/, "");
  const waEnabled = (await setting("contact_whatsapp_enabled", "on")).trim().toLowerCase() !== "off";
  const wa = (await setting("contact_whatsapp_number", "")).replace(/[^\d]/g, "");
  const u = user as any;
  const who = [u?.first_name, u?.username ? `@${u.username}` : null].filter(Boolean).join(" ");
  const note = [
    `Hi, I need support 🙏`,
    ``,
    ctx?.topic ? `🎫 Topic: ${SUPPORT_TOPICS[ctx.topic]?.en ?? ctx.topic}` : "",
    ctx?.message ? `📝 Issue: ${ctx.message}` : "",
    ``,
    who ? `👤 ${who}` : "",
    `🆔 Telegram ID: ${user.telegram_id}`,
    `💰 Wallet: ${Number(user.balance).toFixed(2)} USDT`,
    `🕒 ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC`,
  ]
    .filter((l) => l !== "")
    .join("\n")
    .slice(0, 900);

  if (tg) {
    rows.push([
      { text: t(lang, "contact_telegram_btn"), url: `https://t.me/${tg}?text=${encodeURIComponent(note)}` },
    ]);
  }
  if (waEnabled && wa) {
    rows.push([
      { text: t(lang, "contact_whatsapp_btn"), url: `https://wa.me/${wa}?text=${encodeURIComponent(note)}` },
    ]);
  }
  return rows;
}

async function supportView(lang: Lang, user: BotUser) {
  const rows: InlineButton[][] = Object.entries(SUPPORT_TOPICS).map(([k, v]) => [
    { text: v[lang] ?? v.en, callback_data: `sup:${k}` },
  ]);
  rows.push(...(await supportContactRows(lang, user)));
  rows.push([{ text: `📋 ${t(lang, "my_tickets")}`, callback_data: "tickets" }]);
  rows.push([{ text: `⬅️ ${t(lang, "back")}`, callback_data: "menu" }]);
  return {
    text: `🎫 <b>${t(lang, "support_center")}</b>\n\n${t(lang, "choose_topic")}`,
    rows,
  };
}

function languageView(lang: Lang) {
  const entries = Object.entries(LANGS);
  const rows: InlineButton[][] = [];
  for (let i = 0; i < entries.length; i += 2) {
    rows.push(
      entries.slice(i, i + 2).map(([code, label]) => ({
        text: label,
        callback_data: `setlang:${code}`,
      })),
    );
  }
  rows.push([{ text: `⬅️ ${t(lang, "back")}`, callback_data: "menu" }]);
  return { text: `🌐 <b>${t(lang, "language")}</b>\n\n${t(lang, "choose_language")}`, rows };
}

// ---------- update handler ----------

export async function handleUpdate(update: any) {
  const callback = update.callback_query;
  const message = update.message ?? update.edited_message;
  const from = callback?.from ?? message?.from;
  if (!from) return;

  // Ack the tap immediately so Telegram stops the spinner on the button.
  if (callback) background(answerCallback(callback.id));

  const chatId: number = callback?.message?.chat?.id ?? message?.chat?.id;
  const startPayload =
    typeof message?.text === "string" && message.text.startsWith("/start ")
      ? message.text.slice(7).trim()
      : undefined;

  // Labels + user load in parallel instead of one after the other.
  const [, user] = await Promise.all([
    applyButtonLabels().catch(() => undefined),
    getOrCreateUser(from, startPayload),
  ]);
  if (user.is_banned) return;
  const lang = normalizeLang(user.language);

  if (message) {
    logMessage(chatId, "in", message.text ?? "[non-text]", update.update_id, update);
  }

  // ---- forced join gate ----
  const isVerifyTap = callback?.data === "joinverify";
  const persistedVerifiedUntil = Number(user.state?.[JOIN_VERIFIED_KEY] ?? 0);
  const gate = await joinGate(user.telegram_id, lang, isVerifyTap, persistedVerifiedUntil);
  if (gate && !isVerifyTap) {
    return reply(chatId, gate.text, gate.rows);
  }
  if (!gate && !isVerifyTap && persistedVerifiedUntil <= Date.now()) {
    const nextState = {
      ...(user.state ?? {}),
      [JOIN_VERIFIED_KEY]: Date.now() + JOIN_VERIFIED_TTL,
    };
    user.state = nextState;
    background(
      supabaseAdmin
        .from("bot_users")
        .update({ state: nextState as never })
        .eq("telegram_id", user.telegram_id) as unknown as Promise<unknown>,
    );
  }
  if (isVerifyTap) {
    const copy = joinCopy(lang);
    if (gate) {
      await answerCallback(callback.id, `❌ ${copy.fail}`, true).catch(() => undefined);
      return;
    }
    const nextState = {
      ...(user.state ?? {}),
      [JOIN_VERIFIED_KEY]: Date.now() + JOIN_VERIFIED_TTL,
    };
    await supabaseAdmin
      .from("bot_users")
      .update({ state: nextState as never })
      .eq("telegram_id", user.telegram_id);
    user.state = nextState;
    background(answerCallback(callback.id, `✅ ${copy.ok}`, false));
    await editMessage(chatId, callback.message?.message_id, `✅ <b>${copy.ok}</b>`, []).catch(
      () => undefined,
    );
    return reply(
      chatId,
      await mainMenuText(user, lang),
      undefined,
      persistentKeyboard(lang),
    ).then(() => reply(chatId, `👇 ${t(lang, "menu")}`, mainMenuRows(lang)));
  }

  // ---- callback queries ----
  if (callback) {
    const data: string = callback.data ?? "";
    const messageId: number = callback.message?.message_id;

    const show = async (text: string, rows?: InlineButton[][]) => {
      await editMessage(chatId, messageId, text, rows).catch(() =>
        sendMessage(chatId, text, rows),
      );
      logMessage(chatId, "out", text.replace(/<[^>]+>/g, ""));
    };


    if (data === "menu") return show(await mainMenuText(user, lang), mainMenuRows(lang));
    if (data === "products") {
      const v = await productListRows(lang);
      return show(v.text, v.rows);
    }
    if (data.startsWith("p:")) {
      const v = await productDetail(data.slice(2), lang);
      if (!v)
        return show(t(lang, "product_not_found"), [
          [{ text: `⬅️ ${t(lang, "back")}`, callback_data: "products" }],
        ]);
      if (v.photo) {
        // A photo cannot replace a text message — send a fresh photo card instead.
        try {
          await sendPhoto(chatId, v.photo, v.caption, v.rows);
          logMessage(chatId, "out", v.caption.replace(/<[^>]+>/g, ""));
          if (messageId) await deleteMessage(chatId, messageId).catch(() => {});
          return;
        } catch (e) {
          console.error("sendPhoto failed, falling back to text", e);
        }
      }
      return show(v.text, v.rows);
    }
    if (data.startsWith("buy:")) {
      const [, productId, qty] = data.split(":");
      const result = await purchase(user, productId, Math.max(1, parseInt(qty, 10) || 1), lang);
      return show(result.text, [
        ...(result.rows ?? []),
        [{ text: `🛒 ${t(lang, "products")}`, callback_data: "products" }],
        [{ text: `🏠 ${t(lang, "menu")}`, callback_data: "menu" }],
      ]);

    }
    if (data === "wallet") {
      // Give reconciliation a short window, then show the wallet regardless.
      await raceTimeout(reconcileBep20(), 1200);
      const fresh = await getOrCreateUser(from);
      const v = await walletView(fresh, lang);
      return show(v.text, v.rows);
    }
    if (data === "deposit") {
      const v = depositMethods(lang);
      return show(v.text, v.rows);
    }
    if (data.startsWith("dep:")) {
      const method = data.slice(4);
      await setState(user.telegram_id, { awaiting: "amount", method }, user.state);
      return show(
        `➕ <b>${t(lang, "deposit")}</b> · ${t(lang, method)}\n\n${t(lang, "enter_amount")}`,
        [[{ text: `⬅️ ${t(lang, "back")}`, callback_data: "deposit" }]],
      );
    }
    if (data === "orders") {
      const v = await ordersView(user, lang);
      return show(v.text, v.rows);
    }
    if (data === "refer") {
      const botUsername = (await setting("bot_username", "")) || "Digital_ShopPro_bot";
      const v = await referView(user, botUsername, lang);
      return show(v.text, v.rows);
    }
    if (data === "support") {
      const v = await supportView(lang, user);
      return show(v.text, v.rows);
    }
    if (data === "lang") {
      const v = languageView(lang);
      return show(v.text, v.rows);
    }
    if (data.startsWith("setlang:")) {
      const next = normalizeLang(data.slice(8));
      await supabaseAdmin
        .from("bot_users")
        .update({ language: next })
        .eq("telegram_id", user.telegram_id);
      await show(`✅ ${t(next, "language_set")}`, mainMenuRows(next));
      return reply(chatId, `🏪 ${t(next, "menu")}`, undefined, persistentKeyboard(next));
    }
    if (data.startsWith("sup:")) {
      const topic = data.slice(4);
      await setState(user.telegram_id, { awaiting: "support", topic }, user.state);
      return show(
        `🎫 <b>${SUPPORT_TOPICS[topic]?.[lang] ?? t(lang, "support")}</b>\n\n${t(lang, "describe_issue")}`,
        [[{ text: `⬅️ ${t(lang, "back")}`, callback_data: "support" }]],
      );
    }
    if (data === "tickets") {
      const { data: tickets } = await supabaseAdmin
        .from("support_tickets")
        .select("*")
        .eq("telegram_id", user.telegram_id)
        .order("created_at", { ascending: false })
        .limit(10);
      const lines = [`📋 <b>${t(lang, "my_tickets")}</b>`, ""];
      if (!tickets?.length) lines.push(t(lang, "no_tickets"));
      for (const ticket of tickets ?? []) {
        lines.push(
          `• ${SUPPORT_TOPICS[ticket.topic as string]?.[lang] ?? ticket.topic} — <b>${ticket.status}</b>`,
        );
        if (ticket.reply) lines.push(`   ↳ ${ticket.reply}`);
      }
      return show(lines.join("\n"), [
        [{ text: `⬅️ ${t(lang, "back")}`, callback_data: "support" }],
      ]);
    }
    if (data === "profile") {
      return show(
        [
          `👤 <b>${t(lang, "profile")}</b>`,
          ``,
          `ID: <code>${user.telegram_id}</code>`,
          `Username: @${user.username ?? "-"}`,
          `${t(lang, "balance")}: <b>${money(user.balance)}</b>`,
          `${t(lang, "points")}: <b>${user.points}</b>`,
          `${t(lang, "referrals")}: <b>${user.referral_count}</b>`,
          `${t(lang, "earnings")}: <b>${money(user.referral_earnings ?? 0)}</b>`,
        ].join("\n"),
        [[{ text: `⬅️ ${t(lang, "back")}`, callback_data: "menu" }]],
      );
    }
    return show(await mainMenuText(user, lang), mainMenuRows(lang));
  }

  // ---- plain messages ----
  const text: string = message?.text ?? "";
  const plain = text.replace(/^[^\p{L}\p{N}]+/u, "").trim().toLowerCase();
  const matches = (key: string) => plain === t(lang, key).toLowerCase();

  if (text.startsWith("/start")) {
    await setState(user.telegram_id, {}, user.state);
    return reply(
      chatId,
      await mainMenuText(user, lang),
      undefined,
      persistentKeyboard(lang),
    ).then(() => reply(chatId, `👇 ${t(lang, "menu")}`, mainMenuRows(lang)));
  }
  if (text.startsWith("/help")) return reply(chatId, t(lang, "help"), mainMenuRows(lang));
  if (text.startsWith("/menu")) return reply(chatId, await mainMenuText(user, lang), mainMenuRows(lang));
  if (text.startsWith("/products") || matches("products")) {
    const v = await productListRows(lang);
    return reply(chatId, v.text, v.rows);
  }
  if (text.startsWith("/wallet") || text.startsWith("/balance") || matches("wallet")) {
    await raceTimeout(reconcileBep20(), 1200);
    const fresh = await getOrCreateUser(from);
    const v = await walletView(fresh, lang);
    return reply(chatId, v.text, v.rows);
  }
  if (text.startsWith("/orders") || text.startsWith("/history") || matches("orders")) {
    const v = await ordersView(user, lang);
    return reply(chatId, v.text, v.rows);
  }
  if (text.startsWith("/refer") || matches("refer")) {
    const botUsername = (await setting("bot_username", "")) || "Digital_ShopPro_bot";
    const v = await referView(user, botUsername, lang);
    return reply(chatId, v.text, v.rows);
  }
  if (text.startsWith("/support") || matches("support")) {
    const v = await supportView(lang, user);
    return reply(chatId, v.text, v.rows);
  }
  if (text.startsWith("/language") || matches("language")) {
    const v = languageView(lang);
    return reply(chatId, v.text, v.rows);
  }
  if (text.startsWith("/profile")) {
    return reply(
      chatId,
      [
        `👤 <b>${t(lang, "profile")}</b>`,
        `ID: <code>${user.telegram_id}</code>`,
        `${t(lang, "balance")}: <b>${money(user.balance)}</b>`,
        `${t(lang, "referrals")}: <b>${user.referral_count}</b>`,
      ].join("\n"),
      mainMenuRows(lang),
    );
  }

  const state = (user.state ?? {}) as {
    awaiting?: string;
    topic?: string;
    method?: string;
    amount?: number;
  };

  if (state.awaiting === "amount") {
    const amount = parseFloat(text.replace(/[^0-9.]/g, ""));
    if (!amount || amount <= 0) return reply(chatId, `⚠️ ${t(lang, "invalid_amount")}`);
    await setState(user.telegram_id, {}, user.state);
    const body = await depositInstructions(user, lang, state.method ?? "bep20", amount);
    return reply(chatId, body, [
      [{ text: `💰 ${t(lang, "wallet")}`, callback_data: "wallet" }],
      [{ text: `🏠 ${t(lang, "menu")}`, callback_data: "menu" }],
    ]);
  }

  if (state.awaiting === "txid") {
    const reference = text.trim();
    await reply(chatId, `⏳ ${t(lang, "verifying")}`);

    let result:
      | { ok: true; amount: number; balance: number }
      | { ok: false; reason: string };

    if (state.method === "binance") {
      const { verifyBinanceTxId, submitBinanceReference } = await import("./payments.server");
      result = await verifyBinanceTxId(user.telegram_id, reference);
      if (!result.ok && result.reason === "not_configured") {
        await setState(user.telegram_id, {}, user.state);
        await submitBinanceReference(user.telegram_id, reference, state.amount ?? 0);
        return reply(chatId, `🧾 ${t(lang, "tx_manual_queued")}`, mainMenuRows(lang));
      }
    } else {
      const { verifyBep20TxHash } = await import("./payments.server");
      result = await verifyBep20TxHash(user.telegram_id, reference);
    }

    if (result.ok) {
      await setState(user.telegram_id, {}, user.state);
      return reply(
        chatId,
        `✅ ${t(lang, "tx_verified", {
          amount: result.amount.toFixed(2),
          balance: result.balance.toFixed(2),
        })}`,
        mainMenuRows(lang),
      );
    }

    const reasonKey =
      result.reason === "format"
        ? "tx_bad_format"
        : result.reason === "duplicate"
          ? "tx_duplicate"
          : result.reason === "wrong_address"
            ? "tx_wrong_address"
            : "tx_not_found";
    return reply(chatId, `⚠️ ${t(lang, reasonKey)}`, [
      [{ text: `🏠 ${t(lang, "menu")}`, callback_data: "menu" }],
    ]);
  }


  if (state.awaiting === "support") {
    await setState(user.telegram_id, {}, user.state);
    await supabaseAdmin.from("support_tickets").insert({
      telegram_id: user.telegram_id,
      topic: state.topic ?? "other",
      message: text,
    });
    const supRows = await supportContactRows(lang, user, {
      topic: state.topic ?? "other",
      message: text,
    });
    return reply(
      chatId,
      [
        `🎫 ${t(lang, "ticket_created")}`,
        supRows.length ? `\n📩 ${t(lang, "contact_after_order")}` : "",
      ]
        .filter(Boolean)
        .join("\n"),
      supRows.length ? [...supRows, ...mainMenuRows(lang)] : mainMenuRows(lang),
    );
  }

  return reply(chatId, await mainMenuText(user, lang), mainMenuRows(lang));
}
