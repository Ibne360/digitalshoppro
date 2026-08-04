/**
 * Admin-editable bot button labels. Server-only.
 *
 * Overrides are stored as one JSON blob in bot_settings.button_labels.
 * Keys are either "<i18nKey>" (applies to every language) or
 * "<lang>:<i18nKey>" (applies to that language only).
 */
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { setLabelOverrides } from "./i18n.server";

export const BUTTON_KEYS: { key: string; group: string; label: string }[] = [
  { key: "products", group: "Main menu", label: "Products" },
  { key: "wallet", group: "Main menu", label: "Wallet" },
  { key: "orders", group: "Main menu", label: "My Orders" },
  { key: "refer", group: "Main menu", label: "Refer & Earn" },
  { key: "support", group: "Main menu", label: "Support" },
  { key: "profile", group: "Main menu", label: "Profile" },
  { key: "language", group: "Main menu", label: "Language" },
  { key: "menu", group: "Navigation", label: "Menu / Home" },
  { key: "back", group: "Navigation", label: "Back" },
  { key: "refresh", group: "Navigation", label: "Refresh" },
  { key: "store", group: "Navigation", label: "Store title" },
  { key: "buy_now", group: "Shopping", label: "Buy now" },
  { key: "deposit", group: "Wallet", label: "Deposit" },
  { key: "binance", group: "Wallet", label: "Binance Pay" },
  { key: "usdt", group: "Wallet", label: "USDT (BEP20)" },
  { key: "bkash", group: "Wallet", label: "bKash" },
  { key: "nagad", group: "Wallet", label: "Nagad" },
  { key: "my_tickets", group: "Support", label: "My tickets" },
  { key: "support_center", group: "Support", label: "Support centre title" },
  { key: "contact_telegram_btn", group: "After purchase", label: "Contact on Telegram button" },
  { key: "contact_whatsapp_btn", group: "After purchase", label: "Contact on WhatsApp button" },
  { key: "contact_after_order", group: "After purchase", label: "Contact instruction line" },
];

const SETTING_KEY = "button_labels";

let cache: { at: number; map: Record<string, string> } | null = null;

export async function readButtonLabels(): Promise<Record<string, string>> {
  const { data } = await supabaseAdmin
    .from("bot_settings")
    .select("value")
    .eq("key", SETTING_KEY)
    .maybeSingle();
  try {
    const parsed = JSON.parse(String(data?.value ?? "{}"));
    return parsed && typeof parsed === "object" ? (parsed as Record<string, string>) : {};
  } catch {
    return {};
  }
}

export async function writeButtonLabels(map: Record<string, string>) {
  const clean: Record<string, string> = {};
  for (const [k, v] of Object.entries(map ?? {})) {
    const value = String(v ?? "").trim();
    if (value) clean[k] = value.slice(0, 120);
  }
  const { error } = await supabaseAdmin
    .from("bot_settings")
    .upsert(
      { key: SETTING_KEY, value: JSON.stringify(clean), updated_at: new Date().toISOString() },
      { onConflict: "key" },
    );
  if (error) throw error;
  cache = { at: Date.now(), map: clean };
  setLabelOverrides(clean);
  return { ok: true };
}

/** Loads (cached ~15s) and applies the overrides to the translation layer. */
export async function applyButtonLabels() {
  if (cache && Date.now() - cache.at < 15_000) {
    setLabelOverrides(cache.map);
    return;
  }
  const map = await readButtonLabels().catch(() => ({}));
  cache = { at: Date.now(), map };
  setLabelOverrides(map);
}
