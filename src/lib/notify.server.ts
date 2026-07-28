import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { sendMessage, type InlineButton } from "./telegram.server";

/**
 * Sends an operational alert to every admin Telegram ID stored in
 * bot_settings.admin_telegram_id (comma separated). Never throws.
 */
export async function notifyAdmin(text: string, rows?: InlineButton[][]) {
  try {
    const { data } = await supabaseAdmin
      .from("bot_settings")
      .select("value")
      .eq("key", "admin_telegram_id")
      .maybeSingle();

    const ids = String(data?.value ?? "")
      .split(/[,\s]+/)
      .map((s) => s.trim())
      .filter((s) => /^-?\d+$/.test(s));

    for (const id of ids) {
      await sendMessage(Number(id), text, rows).catch(() => undefined);
    }
  } catch (error) {
    console.error("notifyAdmin failed:", error);
  }
}

export type NewOrderAlert = {
  orderNo: number | string;
  productName: string;
  emoji?: string | null;
  quantity: number;
  total: number;
  manualCount: number;
  telegramId: number;
  username?: string | null;
  firstName?: string | null;
};

export async function notifyAdminNewOrder(o: NewOrderAlert) {
  const who = o.username ? `@${o.username}` : (o.firstName ?? "user");
  const text = [
    o.manualCount > 0
      ? `🚨 <b>Manual delivery needed</b> — order #${o.orderNo}`
      : `🧾 <b>New order</b> #${o.orderNo}`,
    `${o.emoji ?? "📦"} ${o.productName} × ${o.quantity}`,
    `💵 Paid: <b>${o.total.toFixed(2)} USDT</b>`,
    `👤 ${who} · <code>${o.telegramId}</code>`,
    o.manualCount > 0 ? `\n⏳ <b>${o.manualCount}</b> item(s) must be delivered manually.` : "",
  ]
    .filter(Boolean)
    .join("\n");

  await notifyAdmin(text, [
    [{ text: "💬 Open chat with buyer", url: `tg://user?id=${o.telegramId}` }],
  ]);
}
