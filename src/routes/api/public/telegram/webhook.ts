import { createFileRoute } from "@tanstack/react-router";
import { createHash, timingSafeEqual } from "crypto";

function deriveSecret(telegramApiKey: string) {
  return createHash("sha256").update(`telegram-webhook:${telegramApiKey}`).digest("base64url");
}

function safeEqual(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export const Route = createFileRoute("/api/public/telegram/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const telegramApiKey = process.env.TELEGRAM_API_KEY;
        if (!telegramApiKey) return new Response("Not configured", { status: 500 });

        const expected = deriveSecret(telegramApiKey);
        const actual = request.headers.get("X-Telegram-Bot-Api-Secret-Token") ?? "";
        if (!safeEqual(actual, expected)) return new Response("Unauthorized", { status: 401 });

        const update = await request.json();

        try {
          const { handleUpdate } = await import("@/lib/bot-logic.server");
          await handleUpdate(update);
        } catch (error) {
          console.error("Telegram update handling failed:", error);
        }

        // Always 200 so Telegram does not retry-storm on app errors.
        return Response.json({ ok: true });
      },
    },
  },
});
