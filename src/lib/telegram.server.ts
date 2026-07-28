/**
 * Telegram Bot API helpers routed through the Lovable connector gateway.
 * Server-only.
 */

const GATEWAY_URL = "https://connector-gateway.lovable.dev/telegram";

export type InlineButton = { text: string; callback_data?: string; url?: string };

function keys() {
  const lovableKey = process.env.LOVABLE_API_KEY;
  const telegramKey = process.env.TELEGRAM_API_KEY;
  if (!lovableKey) throw new Error("LOVABLE_API_KEY is not configured");
  if (!telegramKey) throw new Error("TELEGRAM_API_KEY is not configured");
  return { lovableKey, telegramKey };
}

export async function telegramCall<T = any>(
  method: string,
  body: Record<string, unknown>,
): Promise<T> {
  const { lovableKey, telegramKey } = keys();
  const response = await fetch(`${GATEWAY_URL}/${method}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${lovableKey}`,
      "X-Connection-Api-Key": telegramKey,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });

  if (!response.ok) {
    const errorBody = await response.text();
    console.error(`Telegram ${method} failed [${response.status}]: ${errorBody}`);
    throw new Error(`Telegram ${method} failed [${response.status}]: ${errorBody}`);
  }

  const json = (await response.json()) as { ok: boolean; description?: string; result?: T };
  if (!json.ok) {
    console.error(`Telegram ${method} returned not-ok: ${json.description}`);
    throw new Error(`Telegram ${method} error: ${json.description}`);
  }
  return json.result as T;
}

export function keyboard(rows: InlineButton[][]) {
  return { inline_keyboard: rows };
}

export async function sendMessage(
  chatId: number | string,
  text: string,
  rows?: InlineButton[][],
) {
  return telegramCall("sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
    ...(rows ? { reply_markup: keyboard(rows) } : {}),
  });
}

export async function editMessage(
  chatId: number | string,
  messageId: number,
  text: string,
  rows?: InlineButton[][],
) {
  return telegramCall("editMessageText", {
    chat_id: chatId,
    message_id: messageId,
    text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
    ...(rows ? { reply_markup: keyboard(rows) } : {}),
  });
}

export async function answerCallback(callbackQueryId: string, text?: string) {
  return telegramCall("answerCallbackQuery", {
    callback_query_id: callbackQueryId,
    ...(text ? { text, show_alert: false } : {}),
  });
}

export async function getBotInfo() {
  return telegramCall<{ username: string; first_name: string; id: number }>("getMe", {});
}
