
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS stock_quantity integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS low_stock_threshold integer NOT NULL DEFAULT 3,
  ADD COLUMN IF NOT EXISTS warranty text,
  ADD COLUMN IF NOT EXISTS delivery_type text NOT NULL DEFAULT 'auto';

ALTER TABLE public.bot_users
  ADD COLUMN IF NOT EXISTS referral_earnings numeric NOT NULL DEFAULT 0;

ALTER TABLE public.transactions
  ADD COLUMN IF NOT EXISTS proof_url text,
  ADD COLUMN IF NOT EXISTS sender_info text;

CREATE TABLE IF NOT EXISTS public.crypto_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  telegram_id bigint NOT NULL,
  provider text NOT NULL DEFAULT 'binance',
  expected_amount numeric NOT NULL DEFAULT 0,
  unique_amount numeric NOT NULL DEFAULT 0,
  address text,
  tx_hash text,
  status text NOT NULL DEFAULT 'pending',
  reconciled_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS crypto_payments_tx_hash_key ON public.crypto_payments (tx_hash) WHERE tx_hash IS NOT NULL;

GRANT ALL ON public.crypto_payments TO service_role;
ALTER TABLE public.crypto_payments ENABLE ROW LEVEL SECURITY;

CREATE TRIGGER update_crypto_payments_updated_at
BEFORE UPDATE ON public.crypto_payments
FOR EACH ROW EXECUTE FUNCTION public.update_updated_at_column();

INSERT INTO public.bot_settings (key, value) VALUES
  ('referral_commission_percent', '5'),
  ('bkash_number', '01XXXXXXXXX'),
  ('nagad_number', '01XXXXXXXXX'),
  ('usdt_bep20_address', ''),
  ('binance_pay_id', ''),
  ('usdt_rate_bdt', '125')
ON CONFLICT (key) DO NOTHING;
