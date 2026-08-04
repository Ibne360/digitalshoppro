-- These tables are only accessed by trusted server-side code (Telegram bot webhook
-- and admin server functions) using the service role, which bypasses RLS.
-- No browser/anon/authenticated client should ever reach them, so we make the
-- deny-by-default posture explicit instead of relying on "RLS enabled, no policies".

REVOKE ALL ON public.bot_users FROM anon, authenticated;
REVOKE ALL ON public.crypto_payments FROM anon, authenticated;
REVOKE ALL ON public.orders FROM anon, authenticated;
REVOKE ALL ON public.products FROM anon, authenticated;
REVOKE ALL ON public.support_tickets FROM anon, authenticated;
REVOKE ALL ON public.transactions FROM anon, authenticated;

GRANT ALL ON public.bot_users TO service_role;
GRANT ALL ON public.crypto_payments TO service_role;
GRANT ALL ON public.orders TO service_role;
GRANT ALL ON public.products TO service_role;
GRANT ALL ON public.support_tickets TO service_role;
GRANT ALL ON public.transactions TO service_role;

ALTER TABLE public.bot_users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.crypto_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.transactions ENABLE ROW LEVEL SECURITY;

ALTER TABLE public.bot_users FORCE ROW LEVEL SECURITY;
ALTER TABLE public.crypto_payments FORCE ROW LEVEL SECURITY;
ALTER TABLE public.orders FORCE ROW LEVEL SECURITY;
ALTER TABLE public.support_tickets FORCE ROW LEVEL SECURITY;
ALTER TABLE public.transactions FORCE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "No client access to bot_users" ON public.bot_users;
CREATE POLICY "No client access to bot_users" ON public.bot_users
  AS RESTRICTIVE FOR ALL TO anon, authenticated
  USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS "No client access to crypto_payments" ON public.crypto_payments;
CREATE POLICY "No client access to crypto_payments" ON public.crypto_payments
  AS RESTRICTIVE FOR ALL TO anon, authenticated
  USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS "No client access to orders" ON public.orders;
CREATE POLICY "No client access to orders" ON public.orders
  AS RESTRICTIVE FOR ALL TO anon, authenticated
  USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS "No client access to products" ON public.products;
CREATE POLICY "No client access to products" ON public.products
  AS RESTRICTIVE FOR ALL TO anon, authenticated
  USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS "No client access to support_tickets" ON public.support_tickets;
CREATE POLICY "No client access to support_tickets" ON public.support_tickets
  AS RESTRICTIVE FOR ALL TO anon, authenticated
  USING (false) WITH CHECK (false);

DROP POLICY IF EXISTS "No client access to transactions" ON public.transactions;
CREATE POLICY "No client access to transactions" ON public.transactions
  AS RESTRICTIVE FOR ALL TO anon, authenticated
  USING (false) WITH CHECK (false);