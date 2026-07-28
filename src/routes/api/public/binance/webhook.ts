import { createFileRoute } from "@tanstack/react-router";
import { createHmac, timingSafeEqual } from "crypto";

function safeEqual(a: string, b: string) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

/**
 * Binance Pay merchant webhook. Verifies the HMAC signature, then credits the
 * matching pending deposit intent automatically.
 */
export const Route = createFileRoute("/api/public/binance/webhook")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const secret = process.env.BINANCE_PAY_SECRET;
        if (!secret) return new Response("Not configured", { status: 500 });

        const body = await request.text();
        const timestamp = request.headers.get("BinancePay-Timestamp") ?? "";
        const nonce = request.headers.get("BinancePay-Nonce") ?? "";
        const signature = (request.headers.get("BinancePay-Signature") ?? "").toUpperCase();

        const payload = `${timestamp}\n${nonce}\n${body}\n`;
        const expected = createHmac("sha512", secret).update(payload).digest("hex").toUpperCase();
        if (!safeEqual(signature, expected)) {
          return new Response("Invalid signature", { status: 401 });
        }

        try {
          const event = JSON.parse(body) as { bizType?: string; bizStatus?: string; data?: string };
          if (event.bizStatus !== "PAY_SUCCESS") {
            return Response.json({ returnCode: "SUCCESS", returnMessage: null });
          }
          const data = JSON.parse(event.data ?? "{}");
          const amount = Number(data.totalFee ?? data.orderAmount ?? 0);
          const reference = String(data.transactionId ?? data.merchantTradeNo ?? Date.now());

          const { reconcileBinanceOrder } = await import("@/lib/payments.server");
          await reconcileBinanceOrder({ amount, reference });
        } catch (error) {
          console.error("Binance Pay webhook handling failed:", error);
        }

        return Response.json({ returnCode: "SUCCESS", returnMessage: null });
      },
    },
  },
});
