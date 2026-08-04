/**
 * Telegram Bot API helpers.
 * Server-only.
 */

export type InlineButton = { text: string; callback_data?: string; url?: string };

const GATEWAY_URL = "https://connector-gateway.lovable.dev/telegram";

function keys() {
  const telegramKey = process.env.TELEGRAM_API_KEY;
  const lovableKey = process.env.LOVABLE_API_KEY;
  if (!telegramKey) throw new Error("TELEGRAM_API_KEY is not configured");
  if (!lovableKey) throw new Error("LOVABLE_API_KEY is not configured");
  return { telegramKey, lovableKey };
}

export async function telegramCall<T = any>(
  method: string,
  body: Record<string, unknown>,
): Promise<T> {
  const { telegramKey, lovableKey } = keys();
  // The bot token lives in the connector gateway — it is never exposed to app code.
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

/** Persistent keyboard shown under the message input field. */
export function replyKeyboard(rows: string[][]) {
  return {
    keyboard: rows.map((row) => row.map((text) => ({ text }))),
    resize_keyboard: true,
    is_persistent: true,
    input_field_placeholder: "Write a message...",
  };
}

export async function sendMessage(
  chatId: number | string,
  text: string,
  rows?: InlineButton[][],
  replyMarkup?: Record<string, unknown>,
) {
  return telegramCall("sendMessage", {
    chat_id: chatId,
    text,
    parse_mode: "HTML",
    disable_web_page_preview: true,
    ...(replyMarkup ? { reply_markup: replyMarkup } : rows ? { reply_markup: keyboard(rows) } : {}),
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

export async function answerCallback(callbackQueryId: string, text?: string, alert = false) {
  return telegramCall("answerCallbackQuery", {
    callback_query_id: callbackQueryId,
    ...(text ? { text, show_alert: alert } : {}),
  });
}

/** Membership status of a user in a channel/group. Throws when the chat is unreachable. */
export async function getChatMember(chatId: string | number, userId: number) {
  return telegramCall<{ status: string }>("getChatMember", {
    chat_id: chatId,
    user_id: userId,
  });
}

export async function getBotInfo() {
  return telegramCall<{ username: string; first_name: string; id: number }>("getMe", {});
}


/** Commands shown in the "/" list and in the Menu button next to the input field. */
export async function setCommands(
  commands: { command: string; description: string }[],
  languageCode?: string,
) {
  return telegramCall("setMyCommands", {
    commands,
    ...(languageCode ? { language_code: languageCode } : {}),
  });
}

export async function setMenuButtonCommands() {
  return telegramCall("setChatMenuButton", { menu_button: { type: "commands" } });
}

/** Send a photo with an HTML caption (caption limit is 1024 chars). */
export async function sendPhoto(
  chatId: number | string,
  photo: string,
  caption: string,
  rows?: InlineButton[][],
) {
  return telegramCall("sendPhoto", {
    chat_id: chatId,
    photo,
    caption,
    parse_mode: "HTML",
    ...(rows ? { reply_markup: keyboard(rows) } : {}),
  });
}

/** Edit the caption of a photo message. */
export async function editCaption(
  chatId: number | string,
  messageId: number,
  caption: string,
  rows?: InlineButton[][],
) {
  return telegramCall("editMessageCaption", {
    chat_id: chatId,
    message_id: messageId,
    caption,
    parse_mode: "HTML",
    ...(rows ? { reply_markup: keyboard(rows) } : {}),
  });
}

export async function deleteMessage(chatId: number | string, messageId: number) {
  return telegramCall("deleteMessage", { chat_id: chatId, message_id: messageId });
}
