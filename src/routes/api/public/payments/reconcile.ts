import { createFileRoute } from "@tanstack/react-router";

/**
 * Polls the chain for incoming USDT (BEP20) transfers and credits matching
 * pending deposits. Safe to call on a schedule (e.g. every minute).
 */
export const Route = createFileRoute("/api/public/payments/reconcile")({
  server: {
    handlers: {
      GET: async () => {
        const { reconcileBep20 } = await import("@/lib/payments.server");
        try {
          return Response.json(await reconcileBep20());
        } catch (error) {
          console.error("Reconcile failed:", error);
          return Response.json({ error: String(error) }, { status: 500 });
        }
      },
    },
  },
});
